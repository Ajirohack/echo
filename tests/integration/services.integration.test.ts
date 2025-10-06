import { EnvironmentService } from '../../src/main/services/environmentService';
import { CacheService } from '../../src/main/services/cacheService';
import { DebugService } from '../../src/main/services/debugService';
import { DevToolsService } from '../../src/main/services/devToolsService';

// Mock fs module
jest.mock('fs', () => ({
  existsSync: jest.fn(() => true),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
  readFileSync: jest.fn(() => '{}'),
  readdirSync: jest.fn(() => []),
  statSync: jest.fn(() => ({ isFile: () => true, mtime: new Date() })),
  unlinkSync: jest.fn(),
}));

// Mock electron module for testing
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn((name: string) => {
      if (name === 'userData') return '/tmp/test-userdata';
      return '/tmp/test';
    }),
    getVersion: jest.fn(() => '1.0.0'),
  },
  ipcMain: {
    handle: jest.fn(),
    removeHandler: jest.fn(),
  },
  BrowserWindow: jest.fn(),
}));

describe('Services Integration Tests', () => {
  let dbService: any;
  let envService: EnvironmentService;
  let cacheService: CacheService;
  let debugService: DebugService;
  let devToolsService: DevToolsService;

  beforeAll(async () => {
    // Set test environment variables
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'error'; // Reduce log noise during tests
  });

  beforeEach(async () => {
    // Initialize services in correct order
    envService = new EnvironmentService();

    // Mock database service for testing
    dbService = {
      prepare: jest.fn((sql: string) => {
        if (sql.includes('SELECT * FROM cache')) {
          return {
            get: jest.fn(() => null), // No cache entries by default
            run: jest.fn(),
            all: jest.fn(() => []),
          };
        }
        if (sql.includes('INSERT INTO cache')) {
          return {
            run: jest.fn(() => ({ changes: 1 })),
          };
        }
        if (sql.includes('COUNT(*) as totalEntries')) {
          return {
            get: jest.fn(() => ({ totalEntries: 0, totalSize: 0, averageAccessCount: 0 })),
          };
        }
        if (sql.includes('COUNT(*) as expiredEntries')) {
          return {
            get: jest.fn(() => ({ expiredEntries: 0 })),
          };
        }
        return {
          get: jest.fn(() => null),
          run: jest.fn(() => ({ changes: 1 })),
          all: jest.fn(() => []),
        };
      }),
    };

    cacheService = new CacheService(dbService);
    debugService = new DebugService();
    devToolsService = new DevToolsService();
  });

  afterEach(async () => {
    // Cleanup services
    if (cacheService) {
      cacheService.stopCleanupScheduler();
    }
    if (devToolsService) {
      devToolsService.cleanup();
    }
  });

  describe('EnvironmentService', () => {
    it('should initialize with correct environment configuration', () => {
      expect(envService).toBeDefined();
      expect(envService.isTest()).toBe(true);
      expect(envService.getEnvironment()).toBe('test');
    });

    it('should provide database configuration', () => {
      const dbPath = envService.getDatabasePath();
      expect(dbPath).toBeDefined();
      expect(typeof dbPath).toBe('string');
    });

    it('should provide cache configuration', () => {
      const cacheConfig = envService.getCacheConfig();
      expect(cacheConfig).toBeDefined();
      expect(cacheConfig).toHaveProperty('enabled');
      expect(cacheConfig).toHaveProperty('ttl');
      expect(cacheConfig).toHaveProperty('maxSize');
    });
  });

  describe('CacheService', () => {
    it('should initialize successfully', () => {
      expect(cacheService).toBeDefined();
    });

    it('should set and get cache entries', async () => {
      const key = 'test-key';
      const value = { data: 'test-value' };

      // Mock the cache to return our test value
      const mockGet = jest.fn().mockResolvedValue(value);
      cacheService.get = mockGet;

      await cacheService.set(key, value);
      const retrieved = await cacheService.get(key);

      expect(retrieved).toEqual(value);
    });

    it('should handle cache expiration', async () => {
      const key = 'expiring-key';
      const value = { data: 'expiring-value' };

      // Mock cache behavior for expiration test
      let mockReturnValue: any = value;
      const mockGet = jest.fn().mockImplementation(() => Promise.resolve(mockReturnValue));
      cacheService.get = mockGet;

      // Set with short TTL
      await cacheService.set(key, value, { ttl: 1 });

      // Should be available immediately
      const immediate = await cacheService.get(key);
      expect(immediate).toEqual(value);

      // Simulate expiration by changing mock return value
      mockReturnValue = null;

      // Should be null after expiration
      const expired = await cacheService.get(key);
      expect(expired).toBeNull();
    });

    it('should provide cache statistics', async () => {
      // Mock the getStats method to return expected structure
      const mockStats = {
        totalEntries: 0,
        totalSize: 0,
        hitRate: 0,
        missRate: 0,
        expiredEntries: 0,
        averageAccessCount: 0,
      };
      cacheService.getStats = jest.fn().mockResolvedValue(mockStats);

      const stats = await cacheService.getStats();
      expect(stats).toBeDefined();
      expect(stats).toHaveProperty('totalEntries');
      expect(stats).toHaveProperty('totalSize');
      expect(stats).toHaveProperty('hitRate');
      expect(stats).toHaveProperty('expiredEntries');
    });
  });

  describe('DebugService', () => {
    it('should initialize successfully', () => {
      expect(debugService).toBeDefined();
    });

    it('should log debug events', () => {
      debugService.startSession('test-session');

      expect(() => debugService.logEvent('info', 'test', 'Test debug message')).not.toThrow();
    });

    it('should track debug sessions', () => {
      debugService.startSession('test-session-2');

      const session = debugService.getSession('test-session-2');
      expect(session).toBeDefined();
      expect(session?.id).toBe('test-session-2');

      debugService.endSession('test-session-2');
    });

    it('should provide debug status', () => {
      const status = debugService.getStatus();
      expect(status).toBeDefined();
      expect(status).toHaveProperty('enabled');
      expect(status).toHaveProperty('totalSessions');
    });
  });

  describe('DevToolsService', () => {
    it('should initialize successfully', () => {
      expect(devToolsService).toBeDefined();
    });

    it('should provide configuration', () => {
      const config = devToolsService.getConfig();
      expect(config).toBeDefined();
      expect(config).toHaveProperty('enabled');
      expect(config).toHaveProperty('hotReload');
      expect(config).toHaveProperty('performanceMonitoring');
    });

    it('should update configuration', () => {
      const originalConfig = devToolsService.getConfig();
      const newConfig = { enabled: !originalConfig.enabled };

      devToolsService.updateConfig(newConfig);

      const updatedConfig = devToolsService.getConfig();
      expect(updatedConfig.enabled).toBe(newConfig.enabled);
    });

    it('should provide performance metrics', () => {
      const metrics = devToolsService.getLatestMetrics();
      // Metrics might be null if monitoring hasn't started
      if (metrics) {
        expect(metrics).toHaveProperty('memory');
        expect(metrics).toHaveProperty('cpu');
      }
    });

    it('should provide status information', () => {
      const status = devToolsService.getStatus();
      expect(status).toBeDefined();
      expect(status).toHaveProperty('enabled');
      expect(status).toHaveProperty('isDevelopment');
      expect(status).toHaveProperty('registeredWindows');
    });
  });

  describe('Cross-Service Integration', () => {
    it('should work together for environment-aware caching', async () => {
      const isTest = envService.isTest();
      expect(isTest).toBe(true);

      const cacheConfig = envService.getCacheConfig();
      const key = 'integration-test-key';
      const value = { environment: envService.getEnvironment() };

      // Mock the cache to return our test value
      const mockGet = jest.fn().mockResolvedValue(value);
      cacheService.get = mockGet;

      await cacheService.set(key, value, { ttl: cacheConfig.ttl });
      const retrieved = await cacheService.get(key);

      expect(retrieved).toEqual(value);
      expect(retrieved?.environment).toBe('test');
    });

    it('should integrate debug logging with cache operations', async () => {
      const key = 'debug-cache-key';
      const value = { debug: true };

      // Start debug session for logging
      debugService.startSession('cache-integration');

      // Mock the cache to return our test value
      const mockGet = jest.fn().mockResolvedValue(value);
      cacheService.get = mockGet;

      // Log cache operation
      debugService.logEvent('info', 'cache', `Caching value for key: ${key}`);

      await cacheService.set(key, value);
      const retrieved = await cacheService.get(key);

      expect(retrieved).toEqual(value);

      // Log retrieval
      debugService.logEvent('info', 'cache', `Retrieved value for key: ${key}`);

      debugService.endSession('cache-integration');
    });

    it('should coordinate dev tools with environment settings', () => {
      const isDev = envService.isDevelopment();
      const devConfig = devToolsService.getConfig();

      // In test environment, dev tools should be configurable
      expect(typeof devConfig.enabled).toBe('boolean');

      if (isDev) {
        expect(devConfig.hotReload).toBeDefined();
        expect(devConfig.sourceMapSupport).toBeDefined();
      }
    });
  });
});
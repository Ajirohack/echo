import {
  EnhancedPerformanceMetrics,
  PerformanceMetric,
} from '../../../src/main/services/enhancedPerformanceMetrics';
import { DatabaseService } from '../../../src/main/services/databaseService';

// Mock the logger
jest.mock('../../../src/main/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

describe('EnhancedPerformanceMetrics', () => {
  let performanceMetrics: EnhancedPerformanceMetrics;
  let mockDatabaseService: jest.Mocked<DatabaseService>;
  let mockPreparedStatement: any;

  beforeEach(async () => {
    jest.clearAllMocks();

    // Mock prepared statement
    mockPreparedStatement = {
      run: jest.fn().mockReturnValue({ changes: 5 }),
      all: jest.fn().mockReturnValue([]),
      get: jest.fn(),
    };

    // Mock database service
    mockDatabaseService = {
      prepare: jest.fn().mockReturnValue(mockPreparedStatement),
      transaction: jest.fn(),
      close: jest.fn(),
      run: jest.fn(),
    } as any;

    performanceMetrics = new EnhancedPerformanceMetrics(mockDatabaseService);
    // Wait a bit for async initialization
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

  describe('initialization', () => {
    it('should initialize with database service', () => {
      expect(performanceMetrics).toBeDefined();
    });

    it('should initialize database tables', () => {
      expect(mockDatabaseService.prepare).toHaveBeenCalled();
    });
  });

  describe('metric recording', () => {
    it('should record successful metric', async () => {
      const metric: Omit<PerformanceMetric, 'id' | 'createdAt'> = {
        requestId: 'req-1',
        providerId: 'test-provider',
        operation: 'synthesize',
        duration: 150,
        success: true,
        startTime: new Date(),
        endTime: new Date(),
      };

      await performanceMetrics.recordMetric(metric);

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO performance_metrics')
      );
      expect(mockPreparedStatement.run).toHaveBeenCalledWith(
        'test-provider',
        'req-1',
        'synthesize',
        expect.any(String),
        expect.any(String),
        150,
        1,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null
      );
    });

    it('should record failed metric', async () => {
      const metric: Omit<PerformanceMetric, 'id' | 'createdAt'> = {
        requestId: 'req-2',
        providerId: 'test-provider',
        operation: 'synthesize',
        duration: 5000,
        success: false,
        startTime: new Date(),
        endTime: new Date(),
        errorMessage: 'Connection timeout',
      };

      await performanceMetrics.recordMetric(metric);

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO performance_metrics')
      );
      expect(mockPreparedStatement.run).toHaveBeenCalledWith(
        'test-provider',
        'req-2',
        'synthesize',
        expect.any(String),
        expect.any(String),
        5000,
        0,
        'Connection timeout',
        null,
        null,
        null,
        null,
        null,
        null,
        null
      );
    });

    it('should record performance metric', async () => {
      const now = new Date();
      const metric: Omit<PerformanceMetric, 'id' | 'createdAt'> = {
        providerId: 'test-provider',
        requestId: 'req-123',
        operation: 'synthesize',
        startTime: new Date(now.getTime() - 1000),
        endTime: now,
        duration: 1000,
        success: true,
        requestSize: 100,
        responseSize: 2048,
      };

      await performanceMetrics.recordMetric(metric);

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO performance_metrics')
      );
      expect(mockPreparedStatement.run).toHaveBeenCalled();
    });

    it('should record failed metric with error message', async () => {
      const now = new Date();
      const metric: Omit<PerformanceMetric, 'id' | 'createdAt'> = {
        providerId: 'test-provider',
        requestId: 'req-124',
        operation: 'synthesize',
        startTime: new Date(now.getTime() - 5000),
        endTime: now,
        duration: 5000,
        success: false,
        errorMessage: 'Connection timeout',
        requestSize: 100,
        responseSize: 0,
      };

      await performanceMetrics.recordMetric(metric);

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO performance_metrics')
      );
      expect(mockPreparedStatement.run).toHaveBeenCalled();
    });

    it('should emit metric-recorded event', async () => {
      const metric: Omit<PerformanceMetric, 'id' | 'createdAt'> = {
        providerId: 'test-provider',
        requestId: 'req-125',
        operation: 'synthesize',
        startTime: new Date(),
        endTime: new Date(),
        duration: 200,
        success: true,
      };

      const eventSpy = jest.fn();
      performanceMetrics.on('metric-recorded', eventSpy);

      await performanceMetrics.recordMetric(metric);

      expect(eventSpy).toHaveBeenCalledWith(metric);
    });
  });

  describe('metric querying', () => {
    beforeEach(() => {
      // Mock query results
      mockPreparedStatement.all.mockReturnValue([
        {
          id: 1,
          provider_id: 'test-provider',
          request_id: 'req-123',
          operation: 'synthesize',
          start_time: new Date().toISOString(),
          end_time: new Date().toISOString(),
          duration: 150,
          success: 1,
          error_message: null,
          request_size: 100,
          response_size: 2048,
          voice_id: null,
          language: null,
          model: null,
          quality: null,
          metadata: null,
          created_at: new Date().toISOString(),
        },
      ]);
    });

    it('should query metrics without filters', async () => {
      const metrics = await performanceMetrics.queryMetrics({});

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('SELECT * FROM performance_metrics WHERE 1=1')
      );
      expect(mockPreparedStatement.all).toHaveBeenCalled();
      expect(Array.isArray(metrics)).toBe(true);
    });

    it('should query metrics with provider filter', async () => {
      const metrics = await performanceMetrics.queryMetrics({
        providerId: 'test-provider',
      });

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('AND provider_id = ?')
      );
      expect(mockPreparedStatement.all).toHaveBeenCalledWith('test-provider');
      expect(Array.isArray(metrics)).toBe(true);
    });

    it('should query metrics with time range', async () => {
      const startTime = new Date('2023-01-01');
      const endTime = new Date('2023-01-02');

      const metrics = await performanceMetrics.queryMetrics({
        startTime,
        endTime,
      });

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('AND start_time >= ?')
      );
      expect(mockPreparedStatement.all).toHaveBeenCalledWith(
        startTime.toISOString(),
        endTime.toISOString()
      );
      expect(Array.isArray(metrics)).toBe(true);
    });

    it('should query metrics with operation filter', async () => {
      const metrics = await performanceMetrics.queryMetrics({
        operation: 'synthesize',
      });

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('AND operation = ?')
      );
      expect(mockPreparedStatement.all).toHaveBeenCalledWith('synthesize');
      expect(Array.isArray(metrics)).toBe(true);
    });

    it('should query metrics with success filter', async () => {
      const metrics = await performanceMetrics.queryMetrics({
        success: true,
      });

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('AND success = ?')
      );
      expect(mockPreparedStatement.all).toHaveBeenCalledWith(1);
      expect(Array.isArray(metrics)).toBe(true);
    });

    it('should query metrics with limit and offset', async () => {
      const metrics = await performanceMetrics.queryMetrics({
        limit: 10,
        offset: 5,
      });

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(expect.stringContaining('LIMIT ?'));
      expect(mockPreparedStatement.all).toHaveBeenCalledWith(10, 5);
      expect(Array.isArray(metrics)).toBe(true);
    });

    it('should transform database rows to PerformanceMetric objects', async () => {
      const metrics = await performanceMetrics.queryMetrics({});

      expect(metrics).toHaveLength(1);
      expect(metrics[0]).toMatchObject({
        id: 1,
        providerId: 'test-provider',
        requestId: 'req-123',
        operation: 'synthesize',
        duration: 150,
        success: true,
        requestSize: 100,
        responseSize: 2048,
      });
      expect(metrics[0].startTime).toBeInstanceOf(Date);
      expect(metrics[0].endTime).toBeInstanceOf(Date);
      expect(metrics[0].createdAt).toBeInstanceOf(Date);
    });
  });

  describe('aggregated metrics', () => {
    beforeEach(() => {
      // Mock aggregated query results
      mockPreparedStatement.all.mockReturnValue([
        {
          id: 1,
          provider_id: 'test-provider',
          request_id: 'req-123',
          operation: 'synthesize',
          start_time: new Date().toISOString(),
          end_time: new Date().toISOString(),
          duration: 150,
          success: 1,
          error_message: null,
          request_size: 100,
          response_size: 2048,
          voice_id: 'voice-1',
          language: 'en-US',
          model: null,
          quality: null,
          metadata: null,
          created_at: new Date().toISOString(),
        },
      ]);
    });

    it('should get aggregated metrics', async () => {
      const startTime = new Date('2023-01-01');
      const endTime = new Date('2023-01-02');

      const aggregated = await performanceMetrics.getAggregatedMetrics(
        'test-provider',
        startTime,
        endTime
      );

      expect(mockDatabaseService.prepare).toHaveBeenCalled();
      expect(mockPreparedStatement.all).toHaveBeenCalled();
      expect(aggregated).toMatchObject({
        providerId: 'test-provider',
        timeRange: { start: startTime, end: endTime },
        totalRequests: 1,
        successfulRequests: 1,
        failedRequests: 0,
        successRate: 100,
      });
    });

    it('should calculate response time statistics', async () => {
      const startTime = new Date('2023-01-01');
      const endTime = new Date('2023-01-02');

      const aggregated = await performanceMetrics.getAggregatedMetrics(
        'test-provider',
        startTime,
        endTime
      );

      expect(aggregated.averageResponseTime).toBe(150);
      expect(aggregated.medianResponseTime).toBe(150);
      expect(aggregated.p95ResponseTime).toBe(150);
      expect(aggregated.p99ResponseTime).toBe(150);
    });

    it('should calculate usage breakdowns', async () => {
      const startTime = new Date('2023-01-01');
      const endTime = new Date('2023-01-02');

      const aggregated = await performanceMetrics.getAggregatedMetrics(
        'test-provider',
        startTime,
        endTime
      );

      expect(aggregated.operationBreakdown).toEqual({ synthesize: 1 });
      expect(aggregated.voiceUsage).toEqual({ 'voice-1': 1 });
      expect(aggregated.languageUsage).toEqual({ 'en-US': 1 });
    });

    it('should return empty metrics when no data found', async () => {
      mockPreparedStatement.all.mockReturnValue([]);

      const startTime = new Date('2023-01-01');
      const endTime = new Date('2023-01-02');

      const aggregated = await performanceMetrics.getAggregatedMetrics(
        'test-provider',
        startTime,
        endTime
      );

      expect(aggregated).toMatchObject({
        providerId: 'test-provider',
        timeRange: { start: startTime, end: endTime },
        totalRequests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        successRate: 0,
        averageResponseTime: 0,
        medianResponseTime: 0,
        p95ResponseTime: 0,
        p99ResponseTime: 0,
        minResponseTime: 0,
        maxResponseTime: 0,
        totalCharactersProcessed: 0,
        averageCharactersPerRequest: 0,
        throughput: 0,
        errorBreakdown: {},
        operationBreakdown: {},
        voiceUsage: {},
        languageUsage: {},
      });
    });
  });

  describe('alert management', () => {
    it('should get active alerts', async () => {
      mockPreparedStatement.all.mockReturnValue([
        {
          id: 'alert-1',
          type: 'high_latency',
          provider_id: 'test-provider',
          severity: 'high',
          message: 'High latency detected',
          value: 5500,
          threshold: 5000,
          timestamp: new Date().toISOString(),
          resolved: 0,
          resolved_at: null,
        },
      ]);

      const alerts = await performanceMetrics.getActiveAlerts();

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('SELECT * FROM performance_alerts WHERE resolved = 0')
      );
      expect(Array.isArray(alerts)).toBe(true);
      expect(alerts).toHaveLength(1);
    });

    it('should get alerts for specific provider', async () => {
      mockPreparedStatement.all.mockReturnValue([]);

      const alerts = await performanceMetrics.getActiveAlerts('test-provider');

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('WHERE resolved = 0')
      );
      expect(mockPreparedStatement.all).toHaveBeenCalledWith('test-provider');
      expect(Array.isArray(alerts)).toBe(true);
    });

    it('should resolve alert', async () => {
      await performanceMetrics.resolveAlert('alert-1');

      expect(mockDatabaseService.prepare).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE performance_alerts SET resolved = 1')
      );
      expect(mockPreparedStatement.run).toHaveBeenCalledWith(expect.any(String), 'alert-1');
    });
  });
});
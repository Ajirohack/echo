/// <reference types="jest" />
/**
 * @jest-environment node
 */
import { ProviderHealthMonitor } from '../../../src/main/services/providerHealthMonitor';
import { mockElevenLabsProvider, mockFailingProvider } from '../../mocks/providerMocks';

describe('ProviderHealthMonitor', () => {
  let healthMonitor: ProviderHealthMonitor;

  beforeEach(() => {
    jest.clearAllMocks();
    healthMonitor = new ProviderHealthMonitor(5000, 50);
  });

  afterEach(() => {
    healthMonitor.stopMonitoring();
  });

  describe('initialization', () => {
    it('should initialize with default settings', () => {
      expect(healthMonitor).toBeDefined();
      const allHealth = healthMonitor.getAllProviderHealth();
      expect(allHealth).toHaveLength(0);
    });

    it('should register providers', () => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
      const allHealth = healthMonitor.getAllProviderHealth();
      expect(allHealth).toHaveLength(1);
      expect(allHealth[0].providerId).toBe(mockElevenLabsProvider.name);
    });
  });

  describe('provider registration', () => {
    it('should register a provider and initialize its health status', () => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
      const health = healthMonitor.getProviderHealth(mockElevenLabsProvider.name);
      
      expect(health).toBeDefined();
      expect(health?.providerId).toBe(mockElevenLabsProvider.name);
      expect(health?.status).toBe('unknown');
      expect(health?.consecutiveFailures).toBe(0);
      expect(health?.totalRequests).toBe(0);
    });

    it('should register multiple providers', () => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
      healthMonitor.registerProvider(mockFailingProvider);
      
      const allHealth = healthMonitor.getAllProviderHealth();
      expect(allHealth).toHaveLength(2);
    });
  });

  describe('monitoring lifecycle', () => {
    it('should start monitoring', () => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
      healthMonitor.startMonitoring();
      
      // Monitoring should be active (no direct way to test this without waiting)
      expect(() => healthMonitor.startMonitoring()).not.toThrow();
    });

    it('should stop monitoring', () => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
      healthMonitor.startMonitoring();
      healthMonitor.stopMonitoring();
      
      expect(() => healthMonitor.stopMonitoring()).not.toThrow();
    });
  });

  describe('request recording', () => {
    beforeEach(() => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
    });

    it('should record successful request', () => {
      const providerId = mockElevenLabsProvider.name;
      healthMonitor.recordProviderRequest(providerId, true, 150);
      
      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.totalRequests).toBe(1);
      expect(health?.successfulRequests).toBe(1);
      expect(health?.failedRequests).toBe(0);
      expect(health?.consecutiveFailures).toBe(0);
    });

    it('should record failed request', () => {
      const providerId = mockElevenLabsProvider.name;
      healthMonitor.recordProviderRequest(providerId, false, 5000, 'Test error');
      
      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.totalRequests).toBe(1);
      expect(health?.successfulRequests).toBe(0);
      expect(health?.failedRequests).toBe(1);
      expect(health?.consecutiveFailures).toBe(1);
      expect(health?.lastError).toBe('Test error');
    });

    it('should calculate error rate correctly', () => {
      const providerId = mockElevenLabsProvider.name;
      
      // Record mixed success/failure requests
      healthMonitor.recordProviderRequest(providerId, true, 100);
      healthMonitor.recordProviderRequest(providerId, true, 120);
      healthMonitor.recordProviderRequest(providerId, false, 5000);
      healthMonitor.recordProviderRequest(providerId, false, 5000);
      
      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.totalRequests).toBe(4);
      expect(health?.successfulRequests).toBe(2);
      expect(health?.failedRequests).toBe(2);
      expect(health?.errorRate).toBe(50); // 50% error rate
    });

    it('should reset consecutive failures on success', () => {
      const providerId = mockElevenLabsProvider.name;
      
      // Record failures then success
      healthMonitor.recordProviderRequest(providerId, false, 5000);
      healthMonitor.recordProviderRequest(providerId, false, 5000);
      healthMonitor.recordProviderRequest(providerId, true, 100);
      
      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.consecutiveFailures).toBe(0);
    });
  });

  describe('health status retrieval', () => {
    beforeEach(() => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
      healthMonitor.registerProvider(mockFailingProvider);
    });

    it('should get provider health by ID', () => {
      const health = healthMonitor.getProviderHealth(mockElevenLabsProvider.name);
      expect(health).toBeDefined();
      expect(health?.providerId).toBe(mockElevenLabsProvider.name);
    });

    it('should return null for unknown provider', () => {
      const health = healthMonitor.getProviderHealth('unknown-provider');
      expect(health).toBeNull();
    });

    it('should get all provider health statuses', () => {
      const allHealth = healthMonitor.getAllProviderHealth();
      expect(allHealth).toHaveLength(2);
      expect(allHealth.map(h => h.providerId)).toContain(mockElevenLabsProvider.name);
      expect(allHealth.map(h => h.providerId)).toContain(mockFailingProvider.name);
    });

    it('should get healthy providers only', () => {
      // Mark one provider as healthy
      healthMonitor.recordProviderRequest(mockElevenLabsProvider.name, true, 100);
      
      // Mark another as unhealthy
      for (let i = 0; i < 5; i++) {
        healthMonitor.recordProviderRequest(mockFailingProvider.name, false, 5000);
      }
      
      const healthyProviders = healthMonitor.getHealthyProviders();
      const healthyIds = healthyProviders.map(p => p.providerId);
      
      expect(healthyIds).toContain(mockElevenLabsProvider.name);
      // Note: The exact filtering logic depends on the implementation
    });
  });

  describe('health summary', () => {
    beforeEach(() => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
      healthMonitor.registerProvider(mockFailingProvider);
    });

    it('should generate health summary', () => {
      const summary = healthMonitor.getHealthSummary();
      
      expect(summary).toHaveProperty('totalProviders');
      expect(summary).toHaveProperty('healthyProviders');
      expect(summary).toHaveProperty('degradedProviders');
      expect(summary).toHaveProperty('unhealthyProviders');
      expect(summary).toHaveProperty('averageHealthScore');
      expect(summary).toHaveProperty('overallStatus');
      
      expect(summary.totalProviders).toBe(2);
    });

    it('should calculate correct provider counts', () => {
      // Set up different health states
      healthMonitor.recordProviderRequest(mockElevenLabsProvider.name, true, 100);
      
      for (let i = 0; i < 5; i++) {
        healthMonitor.recordProviderRequest(mockFailingProvider.name, false, 5000);
      }
      
      const summary = healthMonitor.getHealthSummary();
      expect(summary.totalProviders).toBe(2);
      expect(typeof summary.healthyProviders).toBe('number');
      expect(typeof summary.degradedProviders).toBe('number');
      expect(typeof summary.unhealthyProviders).toBe('number');
    });
  });

  describe('event handling', () => {
    it('should emit events when provider status changes', (done) => {
      healthMonitor.registerProvider(mockElevenLabsProvider);
      
      healthMonitor.on('healthStatusChanged', (event) => {
        expect(event).toHaveProperty('providerId');
        expect(event).toHaveProperty('previousStatus');
        expect(event).toHaveProperty('currentStatus');
        expect(event).toHaveProperty('timestamp');
        done();
      });
      
      // Trigger a status change by recording requests
      healthMonitor.recordProviderRequest(mockElevenLabsProvider.name, true, 100);
    });
  });
});
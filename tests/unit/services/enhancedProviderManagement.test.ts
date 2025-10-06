import { ProviderHealthMonitor } from '../../../src/main/services/providerHealthMonitor';

describe('Enhanced Provider Management Systems', () => {
  let healthMonitor: ProviderHealthMonitor;

  beforeEach(() => {
    healthMonitor = new ProviderHealthMonitor();
  });

  afterEach(() => {
    if (healthMonitor) {
      healthMonitor.stopMonitoring();
    }
  });

  describe('Provider Health Monitoring', () => {
    test('should initialize health monitor correctly', () => {
      expect(healthMonitor).toBeDefined();
      expect(healthMonitor.getAllProviderHealth()).toEqual([]);
    });

    test('should track provider request metrics', () => {
      const providerId = 'test-provider';
      
      // Record some requests
      healthMonitor.recordProviderRequest(providerId, true, 100);
      healthMonitor.recordProviderRequest(providerId, true, 150);
      healthMonitor.recordProviderRequest(providerId, false, 200);

      const health = healthMonitor.getProviderHealth(providerId);
      expect(health).toBeDefined();
      expect(health?.totalRequests).toBe(3);
      expect(health?.successfulRequests).toBe(2);
      expect(health?.failedRequests).toBe(1);
      expect(health?.errorRate).toBeCloseTo(0.333, 2);
    });

    test('should calculate health scores correctly', () => {
      const providerId = 'test-provider';
      
      // Record successful requests
      for (let i = 0; i < 10; i++) {
        healthMonitor.recordProviderRequest(providerId, true, 100);
      }

      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.healthScore).toBeGreaterThan(0);
      expect(health?.errorRate).toBe(0);
    });

    test('should track consecutive failures', () => {
      const providerId = 'test-provider';
      
      // Record consecutive failures
      healthMonitor.recordProviderRequest(providerId, false, 1000);
      healthMonitor.recordProviderRequest(providerId, false, 1000);
      healthMonitor.recordProviderRequest(providerId, false, 1000);

      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.consecutiveFailures).toBe(3);

      // Record a success - should reset consecutive failures
      healthMonitor.recordProviderRequest(providerId, true, 100);
      const updatedHealth = healthMonitor.getProviderHealth(providerId);
      expect(updatedHealth?.consecutiveFailures).toBe(0);
    });

    test('should identify healthy providers', () => {
      // Record requests for multiple providers
      for (let i = 0; i < 10; i++) {
        healthMonitor.recordProviderRequest('healthy-provider', true, 100);
      }
      
      for (let i = 0; i < 10; i++) {
        healthMonitor.recordProviderRequest('unhealthy-provider', false, 1000);
      }

      const healthyProviders = healthMonitor.getHealthyProviders();
      const healthyIds = healthyProviders.map(p => p.providerId);
      
      expect(healthyIds).toContain('healthy-provider');
      expect(healthyIds).not.toContain('unhealthy-provider');
    });

    test('should calculate average response time correctly', () => {
      const providerId = 'test-provider';
      const responseTimes = [100, 200, 150, 300, 250];
      
      responseTimes.forEach(time => {
        healthMonitor.recordProviderRequest(providerId, true, time);
      });

      const health = healthMonitor.getProviderHealth(providerId);
      const expectedAverage = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
      expect(health?.averageResponseTime).toBe(expectedAverage);
    });

    test('should handle non-existent providers gracefully', () => {
      const health = healthMonitor.getProviderHealth('non-existent');
      expect(health).toBeNull();
    });

    test('should provide health summary', () => {
      // Add some providers with different health
      for (let i = 0; i < 10; i++) {
        healthMonitor.recordProviderRequest('healthy-1', true, 100);
        healthMonitor.recordProviderRequest('healthy-2', true, 150);
        healthMonitor.recordProviderRequest('unhealthy-1', false, 1000);
      }

      const summary = healthMonitor.getHealthSummary();
      expect(summary.totalProviders).toBeGreaterThan(0);
      expect(summary.healthyProviders).toBeGreaterThan(0);
      expect(summary.unhealthyProviders).toBeGreaterThan(0);
      expect(summary.overallStatus).toBeDefined();
    });
  });

  describe('Service Lifecycle', () => {
    test('should start and stop monitoring correctly', () => {
      expect(() => {
        healthMonitor.startMonitoring();
        healthMonitor.stopMonitoring();
      }).not.toThrow();
    });

    test('should handle multiple start/stop cycles', () => {
      expect(() => {
        healthMonitor.startMonitoring();
        healthMonitor.stopMonitoring();
        healthMonitor.startMonitoring();
        healthMonitor.stopMonitoring();
      }).not.toThrow();
    });
  });

  describe('Edge Cases', () => {
    test('should handle zero response time', () => {
      const providerId = 'test-provider';
      healthMonitor.recordProviderRequest(providerId, true, 0);
      
      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.averageResponseTime).toBe(0);
    });

    test('should handle very high response times', () => {
      const providerId = 'test-provider';
      const highResponseTime = 30000; // 30 seconds
      
      healthMonitor.recordProviderRequest(providerId, true, highResponseTime);
      
      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.averageResponseTime).toBe(highResponseTime);
    });

    test('should handle concurrent request recording', async () => {
      const providerId = 'concurrent-test-provider';
      
      // Simulate concurrent requests
      const promises = [];
      for (let i = 0; i < 50; i++) {
        promises.push(
          Promise.resolve().then(() => {
            healthMonitor.recordProviderRequest(
              providerId,
              Math.random() > 0.2,
              Math.random() * 1000
            );
          })
        );
      }

      await Promise.all(promises);

      const health = healthMonitor.getProviderHealth(providerId);
      expect(health?.totalRequests).toBe(50);
    });
  });
});
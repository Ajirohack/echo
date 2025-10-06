import { IProvider } from '../providers/providerInterface';
import { logger } from '../utils/logger';
import { EventEmitter } from 'events';

export interface ProviderHealthStatus {
  providerId: string;
  status: 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
  lastChecked: Date;
  lastSuccess: Date | null;
  lastFailure: Date | null;
  consecutiveFailures: number;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  averageResponseTime: number;
  uptime: number; // percentage
  errorRate: number; // percentage
  lastError?: string;
  healthScore: number; // 0-100
  capabilities: {
    voices: number;
    languages: string[];
    supportsStreaming: boolean;
  };
  metrics: {
    responseTimeHistory: number[];
    errorHistory: Array<{ timestamp: Date; error: string }>;
    uptimeHistory: Array<{ timestamp: Date; status: boolean }>;
  };
}

export interface ProviderHealthEvent {
  providerId: string;
  previousStatus: string;
  currentStatus: string;
  timestamp: Date;
  details?: Record<string, unknown>;
}

export interface HealthCheckOptions {
  timeout: number;
  retryCount: number;
  retryDelay: number;
  testText: string;
}

export class ProviderHealthMonitor extends EventEmitter {
  private healthStatuses = new Map<string, ProviderHealthStatus>();
  private healthCheckInterval: NodeJS.Timeout | null = null;
  private providers = new Map<string, IProvider>();
  private isMonitoring = false;

  private readonly defaultOptions: HealthCheckOptions = {
    timeout: 10000, // 10 seconds
    retryCount: 2,
    retryDelay: 1000, // 1 second
    testText: 'Health check test',
  };

  constructor(
    private checkIntervalMs: number = 30000, // 30 seconds
    private maxHistorySize: number = 100
  ) {
    super();
  }

  /**
   * Register a provider for health monitoring
   */
  public registerProvider(provider: IProvider): void {
    const providerId = provider.name;
    this.providers.set(providerId, provider);

    // Initialize health status
    const initialStatus: ProviderHealthStatus = {
      providerId,
      status: 'unknown',
      lastChecked: new Date(),
      lastSuccess: null,
      lastFailure: null,
      consecutiveFailures: 0,
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      averageResponseTime: 0,
      uptime: 0,
      errorRate: 0,
      healthScore: 0,
      capabilities: {
        voices: 0,
        languages: [],
        supportsStreaming: false,
      },
      metrics: {
        responseTimeHistory: [],
        errorHistory: [],
        uptimeHistory: [],
      },
    };

    this.healthStatuses.set(providerId, initialStatus);
    logger.info(`Registered provider for health monitoring: ${providerId}`);

    // Perform initial health check
    if (this.isMonitoring) {
      this.performProviderHealthCheck(providerId, provider).catch((error) => {
        logger.error(`Initial health check failed for ${providerId}:`, error);
      });
    }
  }

  /**
   * Start health monitoring
   */
  public startMonitoring(): void {
    if (this.isMonitoring) {
      logger.warn('Health monitoring is already running');
      return;
    }

    this.isMonitoring = true;
    logger.info(`Starting provider health monitoring (interval: ${this.checkIntervalMs}ms)`);

    // Perform initial health checks
    this.performHealthChecks().catch((error) => {
      logger.error('Initial health checks failed:', error);
    });

    // Set up periodic health checks
    this.healthCheckInterval = setInterval(() => {
      this.performHealthChecks().catch((error) => {
        logger.error('Periodic health checks failed:', error);
      });
    }, this.checkIntervalMs);
  }

  /**
   * Stop health monitoring
   */
  public stopMonitoring(): void {
    if (!this.isMonitoring) {
      return;
    }

    this.isMonitoring = false;
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }

    logger.info('Stopped provider health monitoring');
  }

  /**
   * Get health status for a specific provider
   */
  public getProviderHealth(providerId: string): ProviderHealthStatus | null {
    return this.healthStatuses.get(providerId) || null;
  }

  /**
   * Get health status for all providers
   */
  public getAllProviderHealth(): ProviderHealthStatus[] {
    return Array.from(this.healthStatuses.values());
  }

  /**
   * Get healthy providers sorted by health score
   */
  public getHealthyProviders(): ProviderHealthStatus[] {
    return this.getAllProviderHealth()
      .filter((status) => status.status === 'healthy')
      .sort((a, b) => b.healthScore - a.healthScore);
  }

  /**
   * Record a provider request result for metrics
   */
  public recordProviderRequest(
    providerId: string,
    success: boolean,
    responseTime: number,
    error?: string
  ): void {
    const status = this.healthStatuses.get(providerId);
    if (!status) {
      logger.warn(`Attempted to record request for unknown provider: ${providerId}`);
      return;
    }

    const now = new Date();
    status.totalRequests++;
    status.lastChecked = now;

    if (success) {
      status.successfulRequests++;
      status.lastSuccess = now;
      status.consecutiveFailures = 0;
    } else {
      status.failedRequests++;
      status.lastFailure = now;
      status.consecutiveFailures++;
      if (error) {
        status.lastError = error;
        status.metrics.errorHistory.push({ timestamp: now, error });
        if (status.metrics.errorHistory.length > this.maxHistorySize) {
          status.metrics.errorHistory.shift();
        }
      }
    }

    // Update response time metrics
    status.metrics.responseTimeHistory.push(responseTime);
    if (status.metrics.responseTimeHistory.length > this.maxHistorySize) {
      status.metrics.responseTimeHistory.shift();
    }
    status.averageResponseTime = this.calculateAverage(status.metrics.responseTimeHistory);

    // Update uptime metrics
    status.metrics.uptimeHistory.push({ timestamp: now, status: success });
    if (status.metrics.uptimeHistory.length > this.maxHistorySize) {
      status.metrics.uptimeHistory.shift();
    }

    // Calculate metrics
    status.errorRate = (status.failedRequests / status.totalRequests) * 100;
    status.uptime = (status.successfulRequests / status.totalRequests) * 100;

    // Update health status and score
    const previousStatus = status.status;
    this.updateHealthStatus(status);

    // Emit event if status changed
    if (previousStatus !== status.status) {
      const event: ProviderHealthEvent = {
        providerId,
        previousStatus,
        currentStatus: status.status,
        timestamp: now,
        details: { consecutiveFailures: status.consecutiveFailures, errorRate: status.errorRate },
      };
      this.emit('health-status-changed', event);
      logger.info(`Provider ${providerId} status changed: ${previousStatus} -> ${status.status}`);
    }
  }

  /**
   * Perform health checks for all registered providers
   */
  private async performHealthChecks(): Promise<void> {
    const promises = Array.from(this.providers.entries()).map(([providerId, provider]) =>
      this.performProviderHealthCheck(providerId, provider)
    );

    await Promise.allSettled(promises);
  }

  /**
   * Perform health check for a specific provider
   */
  private async performProviderHealthCheck(providerId: string, provider: IProvider): Promise<void> {
    const startTime = Date.now();
    let success = false;
    let error: string | undefined;

    try {
      // Get capabilities
      const capabilities = await this.timeoutPromise(
        provider.getCapabilities(),
        this.defaultOptions.timeout
      );

      // Update capabilities info
      const status = this.healthStatuses.get(providerId);
      if (status) {
        status.capabilities = {
          voices: capabilities.voices.length,
          languages: capabilities.languages,
          supportsStreaming: provider.supportsStreaming ? provider.supportsStreaming() : false,
        };
      }

      // Test synthesis (small test)
      if (capabilities.voices.length > 0) {
        const testVoice = capabilities.voices[0];
        await this.timeoutPromise(
          provider.synthesize(this.defaultOptions.testText, testVoice),
          this.defaultOptions.timeout
        );
      }

      success = true;
    } catch (err) {
      success = false;
      error = err instanceof Error ? err.message : String(err);
      logger.debug(`Health check failed for ${providerId}: ${error}`);
    }

    const responseTime = Date.now() - startTime;
    this.recordProviderRequest(providerId, success, responseTime, error);
  }

  /**
   * Update health status based on current metrics
   */
  private updateHealthStatus(status: ProviderHealthStatus): void {
    // Calculate health score (0-100)
    let healthScore = 100;

    // Penalize for consecutive failures
    if (status.consecutiveFailures > 0) {
      healthScore -= Math.min(status.consecutiveFailures * 10, 50);
    }

    // Penalize for high error rate
    if (status.errorRate > 0) {
      healthScore -= Math.min(status.errorRate, 30);
    }

    // Penalize for slow response times
    if (status.averageResponseTime > 5000) {
      healthScore -= Math.min(((status.averageResponseTime - 5000) / 1000) * 5, 20);
    }

    // Ensure score is within bounds
    healthScore = Math.max(0, Math.min(100, healthScore));
    status.healthScore = healthScore;

    // Determine status based on score and consecutive failures
    if (status.consecutiveFailures >= 3 || healthScore < 30) {
      status.status = 'unhealthy';
    } else if (status.consecutiveFailures >= 1 || healthScore < 70) {
      status.status = 'degraded';
    } else {
      status.status = 'healthy';
    }
  }

  /**
   * Calculate average of an array of numbers
   */
  private calculateAverage(numbers: number[]): number {
    if (numbers.length === 0) return 0;
    const sum = numbers.reduce((acc, num) => acc + num, 0);
    return sum / numbers.length;
  }

  /**
   * Add timeout to a promise
   */
  private timeoutPromise<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return Promise.race([
      promise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Health check timeout')), timeoutMs)
      ),
    ]);
  }

  /**
   * Get overall health summary
   */
  public getHealthSummary(): {
    totalProviders: number;
    healthyProviders: number;
    degradedProviders: number;
    unhealthyProviders: number;
    averageHealthScore: number;
    overallStatus: 'healthy' | 'degraded' | 'unhealthy';
  } {
    const statuses = this.getAllProviderHealth();
    const totalProviders = statuses.length;
    const healthyProviders = statuses.filter((s) => s.status === 'healthy').length;
    const degradedProviders = statuses.filter((s) => s.status === 'degraded').length;
    const unhealthyProviders = statuses.filter((s) => s.status === 'unhealthy').length;

    const averageHealthScore =
      totalProviders > 0 ? statuses.reduce((sum, s) => sum + s.healthScore, 0) / totalProviders : 0;

    let overallStatus: 'healthy' | 'degraded' | 'unhealthy';
    if (unhealthyProviders > totalProviders / 2) {
      overallStatus = 'unhealthy';
    } else if (degradedProviders + unhealthyProviders > 0) {
      overallStatus = 'degraded';
    } else {
      overallStatus = 'healthy';
    }

    return {
      totalProviders,
      healthyProviders,
      degradedProviders,
      unhealthyProviders,
      averageHealthScore,
      overallStatus,
    };
  }
}

export default ProviderHealthMonitor;

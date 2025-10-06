import { IProvider } from '../providers/providerInterface';
import ProviderHealthMonitor, { ProviderHealthStatus } from './providerHealthMonitor';
import { logger } from '../utils/logger';
import { EventEmitter } from 'events';

export interface FailoverEvent {
  fromProviderId: string;
  toProviderId: string;
  reason: string;
  timestamp: Date;
  requestId?: string;
}

export interface FailoverConfig {
  maxRetries: number;
  retryDelay: number;
  healthThreshold: number; // minimum health score to consider provider viable
  loadBalancingStrategy: 'round-robin' | 'health-weighted' | 'response-time';
  enableCircuitBreaker: boolean;
  circuitBreakerThreshold: number; // consecutive failures before opening circuit
  circuitBreakerTimeout: number; // time before attempting to close circuit (ms)
}

export interface CircuitBreakerState {
  providerId: string;
  state: 'closed' | 'open' | 'half-open';
  failureCount: number;
  lastFailureTime: Date | null;
  nextAttemptTime: Date | null;
}

export class ProviderFailoverService extends EventEmitter {
  private providers = new Map<string, IProvider>();
  private circuitBreakers = new Map<string, CircuitBreakerState>();
  private roundRobinIndex = 0;
  private requestCounts = new Map<string, number>();
  private config: FailoverConfig;

  private readonly defaultConfig: FailoverConfig = {
    maxRetries: 3,
    retryDelay: 1000,
    healthThreshold: 50,
    loadBalancingStrategy: 'health-weighted',
    enableCircuitBreaker: true,
    circuitBreakerThreshold: 5,
    circuitBreakerTimeout: 30000, // 30 seconds
  };

  constructor(
    private healthMonitor: ProviderHealthMonitor,
    config: Partial<FailoverConfig> = {}
  ) {
    super();
    this.config = { ...this.defaultConfig, ...config };

    // Listen to health status changes
    this.healthMonitor.on('health-status-changed', this.handleHealthStatusChange.bind(this));
  }

  /**
   * Register a provider for failover management
   */
  public registerProvider(provider: IProvider): void {
    const providerId = provider.name;
    this.providers.set(providerId, provider);
    this.requestCounts.set(providerId, 0);

    // Initialize circuit breaker
    if (this.config.enableCircuitBreaker) {
      this.circuitBreakers.set(providerId, {
        providerId,
        state: 'closed',
        failureCount: 0,
        lastFailureTime: null,
        nextAttemptTime: null,
      });
    }

    logger.info(`Registered provider for failover management: ${providerId}`);
  }

  /**
   * Get the best available provider based on current strategy
   */
  public async getBestProvider(excludeProviders: string[] = []): Promise<IProvider | null> {
    const availableProviders = this.getAvailableProviders(excludeProviders);

    if (availableProviders.length === 0) {
      logger.warn('No available providers for failover');
      return null;
    }

    let selectedProvider: IProvider | null = null;

    switch (this.config.loadBalancingStrategy) {
      case 'round-robin':
        selectedProvider = this.selectRoundRobin(availableProviders);
        break;
      case 'health-weighted':
        selectedProvider = this.selectHealthWeighted(availableProviders);
        break;
      case 'response-time':
        selectedProvider = this.selectByResponseTime(availableProviders);
        break;
      default:
        selectedProvider = availableProviders[0];
    }

    if (selectedProvider) {
      this.incrementRequestCount(selectedProvider.name);
    }

    return selectedProvider;
  }

  /**
   * Execute a request with automatic failover
   */
  public async executeWithFailover<T>(
    operation: (provider: IProvider) => Promise<T>,
    requestId?: string
  ): Promise<T> {
    const excludeProviders: string[] = [];
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.config.maxRetries; attempt++) {
      const provider = await this.getBestProvider(excludeProviders);

      if (!provider) {
        throw new Error('No available providers for request execution');
      }

      try {
        const startTime = Date.now();
        const result = await operation(provider);
        const responseTime = Date.now() - startTime;

        // Record successful request
        this.healthMonitor.recordProviderRequest(provider.name, true, responseTime);
        this.recordCircuitBreakerSuccess(provider.name);

        return result;
      } catch (error) {
        const responseTime = Date.now() - Date.now();
        lastError = error instanceof Error ? error : new Error(String(error));

        // Record failed request
        this.healthMonitor.recordProviderRequest(
          provider.name,
          false,
          responseTime,
          lastError.message
        );
        this.recordCircuitBreakerFailure(provider.name);

        // Emit failover event if we're going to try another provider
        if (attempt < this.config.maxRetries - 1) {
          excludeProviders.push(provider.name);
          const nextProvider = await this.getBestProvider(excludeProviders);

          if (nextProvider) {
            const failoverEvent: FailoverEvent = {
              fromProviderId: provider.name,
              toProviderId: nextProvider.name,
              reason: lastError.message,
              timestamp: new Date(),
              ...(requestId && { requestId }),
            };
            this.emit('failover', failoverEvent);
            logger.info(
              `Failing over from ${provider.name} to ${nextProvider.name}: ${lastError.message}`
            );
          }
        }

        // Wait before retry
        if (attempt < this.config.maxRetries - 1) {
          await this.delay(this.config.retryDelay * (attempt + 1));
        }
      }
    }

    throw lastError || new Error('All providers failed');
  }

  /**
   * Get available providers excluding unhealthy and circuit-broken ones
   */
  private getAvailableProviders(excludeProviders: string[] = []): IProvider[] {
    const healthyProviders = this.healthMonitor.getHealthyProviders();
    const availableProviders: IProvider[] = [];

    for (const healthStatus of healthyProviders) {
      if (excludeProviders.includes(healthStatus.providerId)) {
        continue;
      }

      // Check health threshold
      if (healthStatus.healthScore < this.config.healthThreshold) {
        continue;
      }

      // Check circuit breaker
      if (this.config.enableCircuitBreaker && this.isCircuitOpen(healthStatus.providerId)) {
        continue;
      }

      const provider = this.providers.get(healthStatus.providerId);
      if (provider) {
        availableProviders.push(provider);
      }
    }

    return availableProviders;
  }

  /**
   * Select provider using round-robin strategy
   */
  private selectRoundRobin(providers: IProvider[]): IProvider {
    const provider = providers[this.roundRobinIndex % providers.length];
    this.roundRobinIndex = (this.roundRobinIndex + 1) % providers.length;
    return provider;
  }

  /**
   * Select provider using health-weighted strategy
   */
  private selectHealthWeighted(providers: IProvider[]): IProvider {
    const healthStatuses = providers
      .map((p) => this.healthMonitor.getProviderHealth(p.name))
      .filter((h): h is ProviderHealthStatus => h !== null);

    if (healthStatuses.length === 0) {
      return providers[0];
    }

    // Calculate total weight
    const totalWeight = healthStatuses.reduce((sum, status) => sum + status.healthScore, 0);

    // Generate random number
    const random = Math.random() * totalWeight;

    // Select provider based on weight
    let currentWeight = 0;
    for (const status of healthStatuses) {
      currentWeight += status.healthScore;
      if (random <= currentWeight) {
        const provider = this.providers.get(status.providerId);
        if (provider) {
          return provider;
        }
      }
    }

    return providers[0];
  }

  /**
   * Select provider with best response time
   */
  private selectByResponseTime(providers: IProvider[]): IProvider {
    let bestProvider = providers[0];
    let bestResponseTime = Infinity;

    for (const provider of providers) {
      const health = this.healthMonitor.getProviderHealth(provider.name);
      if (health && health.averageResponseTime < bestResponseTime) {
        bestResponseTime = health.averageResponseTime;
        bestProvider = provider;
      }
    }

    return bestProvider;
  }

  /**
   * Check if circuit breaker is open for a provider
   */
  private isCircuitOpen(providerId: string): boolean {
    const circuitBreaker = this.circuitBreakers.get(providerId);
    if (!circuitBreaker) {
      return false;
    }

    const now = new Date();

    switch (circuitBreaker.state) {
      case 'closed':
        return false;
      case 'open':
        // Check if timeout has passed
        if (circuitBreaker.nextAttemptTime && now >= circuitBreaker.nextAttemptTime) {
          circuitBreaker.state = 'half-open';
          return false;
        }
        return true;
      case 'half-open':
        return false;
      default:
        return false;
    }
  }

  /**
   * Record circuit breaker success
   */
  private recordCircuitBreakerSuccess(providerId: string): void {
    if (!this.config.enableCircuitBreaker) {
      return;
    }

    const circuitBreaker = this.circuitBreakers.get(providerId);
    if (circuitBreaker) {
      circuitBreaker.failureCount = 0;
      circuitBreaker.state = 'closed';
      circuitBreaker.lastFailureTime = null;
      circuitBreaker.nextAttemptTime = null;
    }
  }

  /**
   * Record circuit breaker failure
   */
  private recordCircuitBreakerFailure(providerId: string): void {
    if (!this.config.enableCircuitBreaker) {
      return;
    }

    const circuitBreaker = this.circuitBreakers.get(providerId);
    if (!circuitBreaker) {
      return;
    }

    const now = new Date();
    circuitBreaker.failureCount++;
    circuitBreaker.lastFailureTime = now;

    if (circuitBreaker.failureCount >= this.config.circuitBreakerThreshold) {
      circuitBreaker.state = 'open';
      circuitBreaker.nextAttemptTime = new Date(now.getTime() + this.config.circuitBreakerTimeout);

      logger.warn(
        `Circuit breaker opened for provider ${providerId} after ${circuitBreaker.failureCount} failures`
      );
    }
  }

  /**
   * Handle health status changes from the health monitor
   */
  private handleHealthStatusChange(event: any): void {
    const { providerId, currentStatus, previousStatus } = event;

    if (previousStatus === 'healthy' && currentStatus !== 'healthy') {
      logger.warn(`Provider ${providerId} became unhealthy: ${previousStatus} -> ${currentStatus}`);
    } else if (previousStatus !== 'healthy' && currentStatus === 'healthy') {
      logger.info(`Provider ${providerId} recovered: ${previousStatus} -> ${currentStatus}`);

      // Reset circuit breaker if provider is healthy again
      this.recordCircuitBreakerSuccess(providerId);
    }
  }

  /**
   * Increment request count for load balancing
   */
  private incrementRequestCount(providerId: string): void {
    const currentCount = this.requestCounts.get(providerId) || 0;
    this.requestCounts.set(providerId, currentCount + 1);
  }

  /**
   * Get provider statistics
   */
  public getProviderStats(): Array<{
    providerId: string;
    requestCount: number;
    circuitBreakerState: string;
    isAvailable: boolean;
  }> {
    return Array.from(this.providers.keys()).map((providerId) => ({
      providerId,
      requestCount: this.requestCounts.get(providerId) || 0,
      circuitBreakerState: this.circuitBreakers.get(providerId)?.state || 'closed',
      isAvailable: this.getAvailableProviders().some((p) => p.name === providerId),
    }));
  }

  /**
   * Reset circuit breaker for a provider
   */
  public resetCircuitBreaker(providerId: string): void {
    const circuitBreaker = this.circuitBreakers.get(providerId);
    if (circuitBreaker) {
      circuitBreaker.state = 'closed';
      circuitBreaker.failureCount = 0;
      circuitBreaker.lastFailureTime = null;
      circuitBreaker.nextAttemptTime = null;
      logger.info(`Circuit breaker reset for provider ${providerId}`);
    }
  }

  /**
   * Utility method to delay execution
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export default ProviderFailoverService;

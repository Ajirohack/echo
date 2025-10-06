import { IProvider } from '../providers/providerInterface';
import ProviderHealthMonitor, { ProviderHealthStatus } from './providerHealthMonitor';
import { logger } from '../utils/logger';
import { EventEmitter } from 'events';

export interface AdvancedFailoverConfig {
  maxRetries: number;
  baseRetryDelay: number;
  maxRetryDelay: number;
  jitterEnabled: boolean;
  healthThreshold: number;
  loadBalancingStrategy:
    | 'round-robin'
    | 'health-weighted'
    | 'response-time'
    | 'least-connections'
    | 'adaptive';

  // Circuit Breaker Configuration
  enableCircuitBreaker: boolean;
  circuitBreakerThreshold: number;
  circuitBreakerTimeout: number;
  halfOpenMaxCalls: number;
  adaptiveThreshold: boolean;

  // Bulkhead Configuration
  enableBulkhead: boolean;
  maxConcurrentRequests: number;
  queueSize: number;

  // Timeout Configuration
  requestTimeout: number;
  adaptiveTimeout: boolean;
  timeoutMultiplier: number;

  // Health-based Recovery
  autoRecoveryEnabled: boolean;
  recoveryHealthThreshold: number;
  recoveryCheckInterval: number;
}

export interface EnhancedCircuitBreakerState {
  providerId: string;
  state: 'closed' | 'open' | 'half-open';
  failureCount: number;
  successCount: number;
  lastFailureTime: Date | null;
  nextAttemptTime: Date | null;
  consecutiveSuccesses: number;
  adaptiveThreshold: number;
  timeoutDuration: number;
}

export interface BulkheadState {
  providerId: string;
  activeRequests: number;
  queuedRequests: number;
  maxConcurrent: number;
  rejectedRequests: number;
}

export interface FailoverMetrics {
  providerId: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  averageResponseTime: number;
  circuitBreakerTrips: number;
  bulkheadRejections: number;
  timeouts: number;
  lastRequestTime: Date | null;
}

export interface AdvancedFailoverEvent {
  type:
    | 'failover'
    | 'circuit-breaker-opened'
    | 'circuit-breaker-closed'
    | 'bulkhead-rejection'
    | 'timeout'
    | 'recovery';
  fromProviderId?: string;
  toProviderId?: string;
  reason: string;
  timestamp: Date;
  requestId?: string;
  metrics?: Partial<FailoverMetrics>;
}

export class EnhancedFailoverService extends EventEmitter {
  private providers = new Map<string, IProvider>();
  private circuitBreakers = new Map<string, EnhancedCircuitBreakerState>();
  private bulkheads = new Map<string, BulkheadState>();
  private metrics = new Map<string, FailoverMetrics>();
  private roundRobinIndex = 0;
  private recoveryInterval: NodeJS.Timeout | null = null;
  private config: AdvancedFailoverConfig;

  // Synchronization locks for race condition prevention
  private circuitBreakerLocks = new Map<string, Promise<void>>();
  private bulkheadLocks = new Map<string, Promise<void>>();
  private metricsLocks = new Map<string, Promise<void>>();

  private readonly defaultConfig: AdvancedFailoverConfig = {
    maxRetries: 3,
    baseRetryDelay: 1000,
    maxRetryDelay: 30000,
    jitterEnabled: true,
    healthThreshold: 50,
    loadBalancingStrategy: 'adaptive',

    enableCircuitBreaker: true,
    circuitBreakerThreshold: 5,
    circuitBreakerTimeout: 30000,
    halfOpenMaxCalls: 3,
    adaptiveThreshold: true,

    enableBulkhead: true,
    maxConcurrentRequests: 10,
    queueSize: 50,

    requestTimeout: 30000,
    adaptiveTimeout: true,
    timeoutMultiplier: 1.5,

    autoRecoveryEnabled: true,
    recoveryHealthThreshold: 80,
    recoveryCheckInterval: 60000,
  };

  constructor(
    private healthMonitor: ProviderHealthMonitor,
    config: Partial<AdvancedFailoverConfig> = {}
  ) {
    super();
    this.config = { ...this.defaultConfig, ...config };

    // Listen to health status changes
    this.healthMonitor.on('health-status-changed', this.handleHealthStatusChange.bind(this));

    // Start auto-recovery if enabled
    if (this.config.autoRecoveryEnabled) {
      this.startAutoRecovery();
    }
  }

  /**
   * Register a provider for enhanced failover management
   */
  public registerProvider(provider: IProvider): void {
    const providerId = provider.name;
    this.providers.set(providerId, provider);

    // Initialize circuit breaker
    if (this.config.enableCircuitBreaker) {
      this.circuitBreakers.set(providerId, {
        providerId,
        state: 'closed',
        failureCount: 0,
        successCount: 0,
        lastFailureTime: null,
        nextAttemptTime: null,
        consecutiveSuccesses: 0,
        adaptiveThreshold: this.config.circuitBreakerThreshold,
        timeoutDuration: this.config.circuitBreakerTimeout,
      });
    }

    // Initialize bulkhead
    if (this.config.enableBulkhead) {
      this.bulkheads.set(providerId, {
        providerId,
        activeRequests: 0,
        queuedRequests: 0,
        maxConcurrent: this.config.maxConcurrentRequests,
        rejectedRequests: 0,
      });
    }

    // Initialize metrics
    this.metrics.set(providerId, {
      providerId,
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      averageResponseTime: 0,
      circuitBreakerTrips: 0,
      bulkheadRejections: 0,
      timeouts: 0,
      lastRequestTime: null,
    });

    logger.info(`Registered provider for enhanced failover management: ${providerId}`);
  }

  /**
   * Execute a request with enhanced failover capabilities
   */
  public async executeWithEnhancedFailover<T>(
    operation: (provider: IProvider) => Promise<T>,
    requestId?: string,
    customTimeout?: number
  ): Promise<T> {
    const excludeProviders: string[] = [];
    let lastError: Error | null = null;
    const startTime = Date.now();

    for (let attempt = 0; attempt < (this.config.maxRetries ?? 3); attempt++) {
      const provider = await this.getBestProvider(excludeProviders);

      if (!provider) {
        throw new Error('No available providers for request execution');
      }

      // Check bulkhead
      if (
        (this.config.enableBulkhead ?? false) &&
        !(await this.acquireBulkheadPermit(provider.name))
      ) {
        this.recordBulkheadRejection(provider.name);
        excludeProviders.push(provider.name);
        continue;
      }

      try {
        const timeout = customTimeout || this.calculateAdaptiveTimeout(provider.name);
        const result = await this.executeWithTimeout(operation, provider, timeout);

        // Record successful request
        await this.recordSuccess(provider.name, Date.now() - startTime);
        await this.releaseBulkheadPermit(provider.name);

        return result;
      } catch (error) {
        const responseTime = Date.now() - startTime;
        lastError = error instanceof Error ? error : new Error(String(error));

        // Record failed request
        await this.recordFailure(provider.name, responseTime, lastError);
        await this.releaseBulkheadPermit(provider.name);

        // Handle specific error types
        if (lastError.message.includes('timeout')) {
          this.recordTimeout(provider.name);
        }

        // Emit failover event if we're going to try another provider
        if (attempt < (this.config.maxRetries ?? 3) - 1) {
          excludeProviders.push(provider.name);
          const nextProvider = await this.getBestProvider(excludeProviders);

          if (nextProvider) {
            this.emitFailoverEvent({
              type: 'failover',
              fromProviderId: provider.name,
              toProviderId: nextProvider.name,
              reason: lastError.message,
              timestamp: new Date(),
              ...(requestId && { requestId }),
            });
          }
        }

        // Calculate retry delay with jitter
        if (attempt < (this.config.maxRetries ?? 3) - 1) {
          const delay = this.calculateRetryDelay(attempt);
          await this.delay(delay);
        }
      }
    }

    throw lastError || new Error('All providers failed after enhanced failover attempts');
  }

  /**
   * Get the best available provider using advanced selection strategies
   */
  public async getBestProvider(excludeProviders: string[] = []): Promise<IProvider | null> {
    const availableProviders = await this.getAvailableProviders(excludeProviders);

    if (availableProviders.length === 0) {
      logger.warn('No available providers for enhanced failover');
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
      case 'least-connections':
        selectedProvider = this.selectLeastConnections(availableProviders);
        break;
      case 'adaptive':
        selectedProvider = this.selectAdaptive(availableProviders);
        break;
      default:
        selectedProvider = availableProviders[0];
    }

    return selectedProvider;
  }

  /**
   * Acquire a lock for a specific resource to prevent race conditions
   */
  private async acquireLock(lockMap: Map<string, Promise<void>>, key: string): Promise<() => void> {
    // Wait for any existing lock to complete
    const existingLock = lockMap.get(key);
    if (existingLock) {
      await existingLock;
    }

    // Create a new lock
    let releaseLock: () => void;
    const lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    lockMap.set(key, lockPromise);

    return releaseLock!;
  }

  /**
   * Execute a function with a lock to prevent race conditions
   */
  private async withLock<T>(
    lockMap: Map<string, Promise<void>>,
    key: string,
    operation: () => T | Promise<T>
  ): Promise<T> {
    const releaseLock = await this.acquireLock(lockMap, key);
    try {
      return await operation();
    } finally {
      releaseLock();
      lockMap.delete(key);
    }
  }

  /**
   * Execute operation with timeout
   */
  private async executeWithTimeout<T>(
    operation: (provider: IProvider) => Promise<T>,
    provider: IProvider,
    timeout: number
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error(`Request timeout after ${timeout}ms`));
      }, timeout);

      operation(provider)
        .then((result) => {
          clearTimeout(timeoutId);
          resolve(result);
        })
        .catch((error) => {
          clearTimeout(timeoutId);
          reject(error);
        });
    });
  }

  /**
   * Calculate adaptive timeout based on provider performance
   */
  private calculateAdaptiveTimeout(providerId: string): number {
    if (!(this.config.adaptiveTimeout ?? false)) {
      return this.config.requestTimeout ?? 30000;
    }

    const health = this.healthMonitor.getProviderHealth(providerId);
    if (!health) {
      return this.config.requestTimeout ?? 30000;
    }

    // Adjust timeout based on average response time
    const adaptiveTimeout = Math.min(
      health.averageResponseTime * (this.config.timeoutMultiplier ?? 1.5),
      (this.config.requestTimeout ?? 30000) * 2
    );

    return Math.max(adaptiveTimeout, this.config.requestTimeout ?? 30000);
  }

  /**
   * Calculate retry delay with exponential backoff and jitter
   */
  private calculateRetryDelay(attempt: number): number {
    const exponentialDelay = Math.min(
      (this.config.baseRetryDelay ?? 1000) * Math.pow(2, attempt),
      this.config.maxRetryDelay ?? 30000
    );

    if (!(this.config.jitterEnabled ?? true)) {
      return exponentialDelay;
    }

    // Add jitter (±25% of the delay)
    const jitter = exponentialDelay * 0.25 * (Math.random() * 2 - 1);
    return Math.max(exponentialDelay + jitter, this.config.baseRetryDelay ?? 1000);
  }

  /**
   * Get available providers with enhanced filtering
   */
  private async getAvailableProviders(excludeProviders: string[] = []): Promise<IProvider[]> {
    const healthyProviders = this.healthMonitor.getHealthyProviders();
    const availableProviders: IProvider[] = [];

    for (const healthStatus of healthyProviders) {
      if (excludeProviders.includes(healthStatus.providerId)) {
        continue;
      }

      // Check health threshold
      if (healthStatus.healthScore < (this.config.healthThreshold ?? 50)) {
        continue;
      }

      // Check circuit breaker
      if (
        (this.config.enableCircuitBreaker ?? true) &&
        (await this.isCircuitOpen(healthStatus.providerId))
      ) {
        continue;
      }

      // Check bulkhead capacity
      if (
        (this.config.enableBulkhead ?? true) &&
        !this.hasBulkheadCapacity(healthStatus.providerId)
      ) {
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
   * Adaptive provider selection based on multiple factors
   */
  private selectAdaptive(providers: IProvider[]): IProvider {
    let bestProvider = providers[0];
    let bestScore = -1;

    for (const provider of providers) {
      const health = this.healthMonitor.getProviderHealth(provider.name);
      const metrics = this.metrics.get(provider.name);
      const bulkhead = this.bulkheads.get(provider.name);

      if (!health || !metrics) {
        continue;
      }

      // Calculate composite score
      const healthScore = health.healthScore / 100; // 0-1
      const responseTimeScore = Math.max(0, 1 - health.averageResponseTime / 10000); // 0-1
      const loadScore = bulkhead
        ? Math.max(0, 1 - bulkhead.activeRequests / bulkhead.maxConcurrent)
        : 1; // 0-1
      const reliabilityScore =
        metrics.totalRequests > 0 ? metrics.successfulRequests / metrics.totalRequests : 1; // 0-1

      const compositeScore =
        healthScore * 0.3 + responseTimeScore * 0.3 + loadScore * 0.2 + reliabilityScore * 0.2;

      if (compositeScore > bestScore) {
        bestScore = compositeScore;
        bestProvider = provider;
      }
    }

    return bestProvider;
  }

  /**
   * Select provider with least active connections
   */
  private selectLeastConnections(providers: IProvider[]): IProvider {
    let bestProvider = providers[0];
    let leastConnections = Infinity;

    for (const provider of providers) {
      const bulkhead = this.bulkheads.get(provider.name);
      const connections = bulkhead ? bulkhead.activeRequests : 0;

      if (connections < leastConnections) {
        leastConnections = connections;
        bestProvider = provider;
      }
    }

    return bestProvider;
  }

  // Additional methods for circuit breaker, bulkhead, metrics, etc.
  // [Implementation continues with enhanced circuit breaker logic, bulkhead management, auto-recovery, etc.]

  /**
   * Start auto-recovery monitoring
   */
  private startAutoRecovery(): void {
    this.recoveryInterval = setInterval(() => {
      this.checkForRecovery();
    }, this.config.recoveryCheckInterval);
  }

  /**
   * Check for provider recovery opportunities
   */
  private checkForRecovery(): void {
    for (const [providerId, circuitBreaker] of this.circuitBreakers) {
      if (circuitBreaker.state === 'open') {
        const health = this.healthMonitor.getProviderHealth(providerId);
        if (health && health.healthScore >= (this.config.recoveryHealthThreshold ?? 80)) {
          this.attemptRecovery(providerId);
        }
      }
    }
  }

  /**
   * Attempt to recover a provider
   */
  private attemptRecovery(providerId: string): void {
    const circuitBreaker = this.circuitBreakers.get(providerId);
    if (circuitBreaker && circuitBreaker.state === 'open') {
      circuitBreaker.state = 'half-open';
      circuitBreaker.consecutiveSuccesses = 0;

      this.emitFailoverEvent({
        type: 'recovery',
        toProviderId: providerId,
        reason: 'Auto-recovery attempt based on improved health metrics',
        timestamp: new Date(),
      });

      logger.info(`Attempting auto-recovery for provider ${providerId}`);
    }
  }

  // Utility methods for bulkhead, circuit breaker, metrics, etc.
  private async acquireBulkheadPermit(providerId: string): Promise<boolean> {
    return this.withLock(this.bulkheadLocks, providerId, () => {
      const bulkhead = this.bulkheads.get(providerId);
      if (!bulkhead) return true;

      if (bulkhead.activeRequests < bulkhead.maxConcurrent) {
        bulkhead.activeRequests++;
        return true;
      }

      return false;
    });
  }

  private async releaseBulkheadPermit(providerId: string): Promise<void> {
    return this.withLock(this.bulkheadLocks, providerId, () => {
      const bulkhead = this.bulkheads.get(providerId);
      if (bulkhead && bulkhead.activeRequests > 0) {
        bulkhead.activeRequests--;
      }
    });
  }

  private hasBulkheadCapacity(providerId: string): boolean {
    const bulkhead = this.bulkheads.get(providerId);
    return !bulkhead || bulkhead.activeRequests < bulkhead.maxConcurrent;
  }

  private async isCircuitOpen(providerId: string): Promise<boolean> {
    return this.withLock(this.circuitBreakerLocks, providerId, () => {
      const circuitBreaker = this.circuitBreakers.get(providerId);
      if (!circuitBreaker) return false;

      const now = new Date();

      switch (circuitBreaker.state) {
        case 'closed':
          return false;
        case 'open':
          if (circuitBreaker.nextAttemptTime && now >= circuitBreaker.nextAttemptTime) {
            circuitBreaker.state = 'half-open';
            circuitBreaker.consecutiveSuccesses = 0;
            return false;
          }
          return true;
        case 'half-open':
          return false;
        default:
          return false;
      }
    });
  }

  private async recordSuccess(providerId: string, responseTime: number): Promise<void> {
    // Update metrics with lock
    await this.withLock(this.metricsLocks, providerId, () => {
      const metrics = this.metrics.get(providerId);
      if (metrics) {
        metrics.totalRequests++;
        metrics.successfulRequests++;
        metrics.averageResponseTime =
          (metrics.averageResponseTime * (metrics.totalRequests - 1) + responseTime) /
          metrics.totalRequests;
        metrics.lastRequestTime = new Date();
      }
    });

    // Update circuit breaker with lock
    await this.withLock(this.circuitBreakerLocks, providerId, () => {
      const circuitBreaker = this.circuitBreakers.get(providerId);
      if (circuitBreaker) {
        circuitBreaker.successCount++;
        circuitBreaker.consecutiveSuccesses++;

        if (
          circuitBreaker.state === 'half-open' &&
          circuitBreaker.consecutiveSuccesses >= (this.config.halfOpenMaxCalls ?? 3)
        ) {
          circuitBreaker.state = 'closed';
          circuitBreaker.failureCount = 0;

          this.emitFailoverEvent({
            type: 'circuit-breaker-closed',
            toProviderId: providerId,
            reason: 'Circuit breaker closed after successful recovery',
            timestamp: new Date(),
          });
        }
      }
    });

    // Record with health monitor
    this.healthMonitor.recordProviderRequest(providerId, true, responseTime);
  }

  private async recordFailure(
    providerId: string,
    responseTime: number,
    error: Error
  ): Promise<void> {
    // Update metrics with lock
    await this.withLock(this.metricsLocks, providerId, () => {
      const metrics = this.metrics.get(providerId);
      if (metrics) {
        metrics.totalRequests++;
        metrics.failedRequests++;
        metrics.lastRequestTime = new Date();
      }
    });

    // Update circuit breaker with lock
    await this.withLock(this.circuitBreakerLocks, providerId, () => {
      const circuitBreaker = this.circuitBreakers.get(providerId);
      if (circuitBreaker) {
        circuitBreaker.failureCount++;
        circuitBreaker.consecutiveSuccesses = 0;

        const threshold =
          (this.config.adaptiveThreshold ?? true)
            ? circuitBreaker.adaptiveThreshold
            : (this.config.circuitBreakerThreshold ?? 5);

        if (circuitBreaker.failureCount >= threshold) {
          circuitBreaker.state = 'open';
          circuitBreaker.nextAttemptTime = new Date(Date.now() + circuitBreaker.timeoutDuration);

          const metrics = this.metrics.get(providerId);
          if (metrics) {
            metrics.circuitBreakerTrips++;
          }

          this.emitFailoverEvent({
            type: 'circuit-breaker-opened',
            fromProviderId: providerId,
            reason: `Circuit breaker opened after ${circuitBreaker.failureCount} failures`,
            timestamp: new Date(),
          });
        }
      }
    });

    // Record with health monitor
    this.healthMonitor.recordProviderRequest(providerId, false, responseTime, error.message);
  }

  private recordTimeout(providerId: string): void {
    const metrics = this.metrics.get(providerId);
    if (metrics) {
      metrics.timeouts++;
    }

    this.emitFailoverEvent({
      type: 'timeout',
      fromProviderId: providerId,
      reason: 'Request timeout',
      timestamp: new Date(),
    });
  }

  private recordBulkheadRejection(providerId: string): void {
    const metrics = this.metrics.get(providerId);
    const bulkhead = this.bulkheads.get(providerId);

    if (metrics) {
      metrics.bulkheadRejections++;
    }

    if (bulkhead) {
      bulkhead.rejectedRequests++;
    }

    this.emitFailoverEvent({
      type: 'bulkhead-rejection',
      fromProviderId: providerId,
      reason: 'Bulkhead capacity exceeded',
      timestamp: new Date(),
    });
  }

  private emitFailoverEvent(event: AdvancedFailoverEvent): void {
    this.emit('enhanced-failover-event', event);
    logger.info(`Enhanced failover event: ${event.type} - ${event.reason}`);
  }

  private selectRoundRobin(providers: IProvider[]): IProvider {
    const provider = providers[this.roundRobinIndex % providers.length];
    this.roundRobinIndex = (this.roundRobinIndex + 1) % providers.length;
    return provider;
  }

  private selectHealthWeighted(providers: IProvider[]): IProvider {
    const healthStatuses = providers
      .map((p) => this.healthMonitor.getProviderHealth(p.name))
      .filter((h): h is ProviderHealthStatus => h !== null);

    if (healthStatuses.length === 0) {
      return providers[0];
    }

    const totalWeight = healthStatuses.reduce((sum, status) => sum + status.healthScore, 0);
    const random = Math.random() * totalWeight;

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

  private handleHealthStatusChange(event: any): void {
    const { providerId, currentStatus, previousStatus } = event;

    if (previousStatus === 'healthy' && currentStatus !== 'healthy') {
      logger.warn(`Provider ${providerId} became unhealthy: ${previousStatus} -> ${currentStatus}`);
    } else if (previousStatus !== 'healthy' && currentStatus === 'healthy') {
      logger.info(`Provider ${providerId} recovered: ${previousStatus} -> ${currentStatus}`);

      // Consider auto-recovery
      if (this.config.autoRecoveryEnabled) {
        this.attemptRecovery(providerId);
      }
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get enhanced metrics for all providers
   */
  public getEnhancedMetrics(): FailoverMetrics[] {
    return Array.from(this.metrics.values());
  }

  /**
   * Get circuit breaker states
   */
  public getCircuitBreakerStates(): EnhancedCircuitBreakerState[] {
    return Array.from(this.circuitBreakers.values());
  }

  /**
   * Get bulkhead states
   */
  public getBulkheadStates(): BulkheadState[] {
    return Array.from(this.bulkheads.values());
  }

  /**
   * Reset circuit breaker for a provider
   */
  public resetCircuitBreaker(providerId: string): void {
    const circuitBreaker = this.circuitBreakers.get(providerId);
    if (circuitBreaker) {
      circuitBreaker.state = 'closed';
      circuitBreaker.failureCount = 0;
      circuitBreaker.consecutiveSuccesses = 0;
      circuitBreaker.lastFailureTime = null;
      circuitBreaker.nextAttemptTime = null;
      logger.info(`Enhanced circuit breaker reset for provider ${providerId}`);
    }
  }

  /**
   * Cleanup resources
   */
  public destroy(): void {
    if (this.recoveryInterval) {
      clearInterval(this.recoveryInterval);
      this.recoveryInterval = null;
    }
  }
}

export default EnhancedFailoverService;

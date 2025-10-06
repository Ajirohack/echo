import { EventEmitter } from 'events';
import { IProvider, TTSOptions } from '../providers/providerInterface';

export interface ErrorRecoveryConfig {
  maxRetries: number;
  retryDelayMs: number;
  exponentialBackoff: boolean;
  maxRetryDelayMs: number;
  enableProviderFailover: boolean;
  healthCheckIntervalMs: number;
  circuitBreakerThreshold: number;
  circuitBreakerTimeoutMs: number;
}

export interface RetryAttempt {
  attempt: number;
  provider: string;
  error: Error;
  timestamp: number;
  delayMs: number;
}

export interface ProviderHealth {
  providerId: string;
  isHealthy: boolean;
  lastError?: Error | undefined;
  errorCount: number;
  lastSuccessTimestamp: number;
  circuitBreakerOpen: boolean;
  circuitBreakerOpenedAt?: number | undefined;
}

export interface RecoverySession {
  sessionId: string;
  originalProvider: string;
  currentProvider: string;
  retryAttempts: RetryAttempt[];
  startTime: number;
  lastAttemptTime: number;
  isRecovering: boolean;
  maxRetries: number;
}

export class StreamingErrorRecovery extends EventEmitter {
  private config: ErrorRecoveryConfig;
  private providerHealth: Map<string, ProviderHealth> = new Map();
  private recoverySessions: Map<string, RecoverySession> = new Map();
  private healthCheckInterval?: NodeJS.Timeout;

  constructor(config: Partial<ErrorRecoveryConfig> = {}) {
    super();
    this.config = {
      maxRetries: 3,
      retryDelayMs: 1000,
      exponentialBackoff: true,
      maxRetryDelayMs: 10000,
      enableProviderFailover: true,
      healthCheckIntervalMs: 30000,
      circuitBreakerThreshold: 5,
      circuitBreakerTimeoutMs: 60000,
      ...config,
    };

    this.startHealthChecking();
  }

  public async handleStreamingError(
    sessionId: string,
    error: Error,
    provider: IProvider,
    _options: TTSOptions,
    availableProviders: IProvider[]
  ): Promise<{ shouldRetry: boolean; nextProvider?: IProvider; delayMs: number }> {
    const session = this.getOrCreateSession(sessionId, provider.name);

    // Update provider health
    this.updateProviderHealth(provider.name, false, error);

    // Record retry attempt
    const attempt: RetryAttempt = {
      attempt: session.retryAttempts.length + 1,
      provider: provider.name,
      error,
      timestamp: Date.now(),
      delayMs: this.calculateRetryDelay(session.retryAttempts.length),
    };

    session.retryAttempts.push(attempt);
    session.lastAttemptTime = Date.now();
    session.isRecovering = true;

    this.emit('retry-attempt', { sessionId, attempt });

    // Check if we should give up
    if (session.retryAttempts.length >= this.config.maxRetries) {
      this.emit('recovery-failed', { sessionId, session });
      return { shouldRetry: false, delayMs: 0 };
    }

    // Try provider failover if enabled
    if (this.config.enableProviderFailover) {
      const nextProvider = this.selectHealthyProvider(availableProviders, [provider.name]);
      if (nextProvider) {
        session.currentProvider = nextProvider.name;
        this.emit('provider-failover', {
          sessionId,
          fromProvider: provider.name,
          toProvider: nextProvider.name,
        });
        return { shouldRetry: true, nextProvider, delayMs: attempt.delayMs };
      }
    }

    // Retry with same provider if no failover available
    return { shouldRetry: true, delayMs: attempt.delayMs };
  }

  public async handleStreamingSuccess(sessionId: string, provider: IProvider): Promise<void> {
    // Update provider health
    this.updateProviderHealth(provider.name, true);

    // Clear recovery session
    const session = this.recoverySessions.get(sessionId);
    if (session) {
      session.isRecovering = false;
      this.emit('recovery-success', { sessionId, session });
      this.recoverySessions.delete(sessionId);
    }
  }

  public selectHealthyProvider(
    providers: IProvider[],
    excludeProviders: string[] = []
  ): IProvider | null {
    const healthyProviders = providers.filter((provider) => {
      if (excludeProviders.includes(provider.name)) {
        return false;
      }

      const health = this.providerHealth.get(provider.name);
      if (!health) {
        return true; // Unknown providers are considered healthy initially
      }

      // Check circuit breaker
      if (health.circuitBreakerOpen) {
        const now = Date.now();
        const timeSinceOpened = now - (health.circuitBreakerOpenedAt || 0);
        if (timeSinceOpened < this.config.circuitBreakerTimeoutMs) {
          return false; // Circuit breaker still open
        } else {
          // Reset circuit breaker
          health.circuitBreakerOpen = false;
          health.circuitBreakerOpenedAt = undefined;
          health.errorCount = 0;
        }
      }

      return health.isHealthy;
    });

    if (healthyProviders.length === 0) {
      return null;
    }

    // Sort by health score (fewer errors = better)
    healthyProviders.sort((a, b) => {
      const healthA = this.providerHealth.get(a.name);
      const healthB = this.providerHealth.get(b.name);
      const errorCountA = healthA?.errorCount || 0;
      const errorCountB = healthB?.errorCount || 0;
      return errorCountA - errorCountB;
    });

    return healthyProviders[0];
  }

  public getProviderHealth(providerId: string): ProviderHealth | null {
    return this.providerHealth.get(providerId) || null;
  }

  public getAllProviderHealth(): Map<string, ProviderHealth> {
    return new Map(this.providerHealth);
  }

  public getRecoverySession(sessionId: string): RecoverySession | null {
    return this.recoverySessions.get(sessionId) || null;
  }

  public clearRecoverySession(sessionId: string): void {
    this.recoverySessions.delete(sessionId);
  }

  public dispose(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }
    this.recoverySessions.clear();
    this.providerHealth.clear();
    this.removeAllListeners();
  }

  private getOrCreateSession(sessionId: string, providerId: string): RecoverySession {
    let session = this.recoverySessions.get(sessionId);
    if (!session) {
      session = {
        sessionId,
        originalProvider: providerId,
        currentProvider: providerId,
        retryAttempts: [],
        startTime: Date.now(),
        lastAttemptTime: Date.now(),
        isRecovering: false,
        maxRetries: this.config.maxRetries,
      };
      this.recoverySessions.set(sessionId, session);
    }
    return session;
  }

  private updateProviderHealth(
    providerId: string,
    success: boolean,
    error?: Error | undefined
  ): void {
    let health = this.providerHealth.get(providerId);
    if (!health) {
      health = {
        providerId,
        isHealthy: true,
        errorCount: 0,
        lastSuccessTimestamp: Date.now(),
        circuitBreakerOpen: false,
        lastError: undefined,
        circuitBreakerOpenedAt: undefined,
      };
      this.providerHealth.set(providerId, health);
    }

    if (success) {
      health.isHealthy = true;
      health.lastSuccessTimestamp = Date.now();
      health.errorCount = Math.max(0, health.errorCount - 1); // Gradually reduce error count
    } else {
      health.isHealthy = false;
      health.lastError = error;
      health.errorCount++;

      // Check circuit breaker threshold
      if (health.errorCount >= this.config.circuitBreakerThreshold && !health.circuitBreakerOpen) {
        health.circuitBreakerOpen = true;
        health.circuitBreakerOpenedAt = Date.now();
        this.emit('circuit-breaker-opened', { providerId, errorCount: health.errorCount });
      }
    }

    this.emit('provider-health-updated', { providerId, health });
  }

  private calculateRetryDelay(attemptNumber: number): number {
    let delay = this.config.retryDelayMs;

    if (this.config.exponentialBackoff) {
      delay = Math.min(
        this.config.retryDelayMs * Math.pow(2, attemptNumber),
        this.config.maxRetryDelayMs
      );
    }

    // Add jitter to prevent thundering herd
    const jitter = Math.random() * 0.1 * delay;
    return Math.floor(delay + jitter);
  }

  private startHealthChecking(): void {
    if (this.config.healthCheckIntervalMs > 0) {
      this.healthCheckInterval = setInterval(() => {
        this.performHealthCheck();
      }, this.config.healthCheckIntervalMs);
    }
  }

  private performHealthCheck(): void {
    const now = Date.now();

    for (const [providerId, health] of this.providerHealth) {
      // Reset circuit breaker if timeout has passed
      if (health.circuitBreakerOpen && health.circuitBreakerOpenedAt) {
        const timeSinceOpened = now - health.circuitBreakerOpenedAt;
        if (timeSinceOpened >= this.config.circuitBreakerTimeoutMs) {
          health.circuitBreakerOpen = false;
          health.circuitBreakerOpenedAt = undefined;
          health.errorCount = 0;
          health.isHealthy = true;
          this.emit('circuit-breaker-reset', { providerId });
        }
      }

      // Mark providers as potentially healthy if they haven't had errors recently
      const timeSinceLastSuccess = now - health.lastSuccessTimestamp;
      if (!health.isHealthy && timeSinceLastSuccess > this.config.circuitBreakerTimeoutMs) {
        health.isHealthy = true;
        health.errorCount = Math.max(0, health.errorCount - 1);
      }
    }
  }
}

export const createErrorRecoveryService = (
  config?: Partial<ErrorRecoveryConfig>
): StreamingErrorRecovery => {
  return new StreamingErrorRecovery(config);
};

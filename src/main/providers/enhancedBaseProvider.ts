import { EventEmitter } from 'events';
import { IProvider, TTSOptions, VoiceMeta, ProviderError } from './providerInterface';

export interface StreamingMetrics {
  sessionId: string;
  startTime: number;
  endTime?: number;
  totalChunks: number;
  totalBytes: number;
  averageChunkSize: number;
  latencyMs: number;
  throughputBps: number;
  errorCount: number;
  retryCount: number;
}

export interface EnhancedStreamingOptions extends TTSOptions {
  sessionId?: string;
  chunkSize?: number;
  enableMetrics?: boolean;
  enableErrorRecovery?: boolean;
  maxRetries?: number;
  retryDelayMs?: number;
}

export interface StreamingChunk {
  sessionId: string;
  sequenceNumber: number;
  data: Uint8Array;
  timestamp: number;
  isLast: boolean;
  metadata?: {
    sampleRate?: number;
    channels?: number;
    bitDepth?: number;
    format?: string;
  };
}

export abstract class EnhancedBaseProvider extends EventEmitter implements IProvider {
  public abstract readonly name: string;
  public health = { ok: true };

  protected streamingSessions = new Map<string, StreamingMetrics>();
  protected sessionTimeouts = new Map<string, NodeJS.Timeout>();
  protected defaultChunkSize = 4096;
  protected enableMetrics = true;
  protected enableErrorRecovery = true;
  protected maxConcurrentSessions = 100;
  protected sessionRetentionMs = 30000;

  constructor(
    protected config: {
      chunkSize?: number;
      enableMetrics?: boolean;
      enableErrorRecovery?: boolean;
      maxRetries?: number;
      retryDelayMs?: number;
      maxConcurrentSessions?: number;
      sessionRetentionMs?: number;
    } = {}
  ) {
    super();
    this.defaultChunkSize = config.chunkSize || this.defaultChunkSize;
    this.enableMetrics = config.enableMetrics ?? this.enableMetrics;
    this.enableErrorRecovery = config.enableErrorRecovery ?? this.enableErrorRecovery;
    this.maxConcurrentSessions = config.maxConcurrentSessions || this.maxConcurrentSessions;
    this.sessionRetentionMs = config.sessionRetentionMs || this.sessionRetentionMs;
  }

  // Abstract methods that must be implemented by concrete providers
  public abstract getCapabilities(): Promise<{ voices: VoiceMeta[]; languages: string[] }>;
  public abstract synthesize(text: string, options: TTSOptions): Promise<ArrayBuffer>;
  protected abstract performStreamingSynthesis(
    text: string,
    options: EnhancedStreamingOptions
  ): AsyncIterable<Uint8Array>;

  public supportsStreaming(): boolean {
    return true;
  }

  protected enforceSessionLimits(): void {
    if (this.streamingSessions.size >= this.maxConcurrentSessions) {
      // Remove oldest sessions first
      const sortedSessions = Array.from(this.streamingSessions.entries()).sort(
        ([, a], [, b]) => a.startTime - b.startTime
      );

      const sessionsToRemove = sortedSessions.slice(
        0,
        Math.floor(this.maxConcurrentSessions * 0.2)
      );

      for (const [sessionId] of sessionsToRemove) {
        this.cleanupSession(sessionId);
      }
    }
  }

  protected cleanupSession(sessionId: string): void {
    // Clear timeout if exists
    const timeout = this.sessionTimeouts.get(sessionId);
    if (timeout) {
      clearTimeout(timeout);
      this.sessionTimeouts.delete(sessionId);
    }

    // Remove session metrics
    this.streamingSessions.delete(sessionId);
  }

  protected scheduleSessionCleanup(sessionId: string): void {
    // Clear any existing timeout
    this.cleanupSession(sessionId);

    // Schedule new cleanup
    const timeout = setTimeout(() => {
      this.cleanupSession(sessionId);
    }, this.sessionRetentionMs);

    this.sessionTimeouts.set(sessionId, timeout);
  }

  public async *synthesizeStream(
    text: string,
    options: TTSOptions = {}
  ): AsyncIterable<Uint8Array> {
    const enhancedOptions: EnhancedStreamingOptions = {
      ...options,
      sessionId: (options as any).sessionId || this.generateSessionId(),
      chunkSize: this.defaultChunkSize,
      enableMetrics: this.enableMetrics,
      enableErrorRecovery: this.enableErrorRecovery,
    };

    const sessionId = enhancedOptions.sessionId!;
    let sequenceNumber = 0;
    let totalBytes = 0;
    let errorCount = 0;
    const retryCount = 0;

    // Initialize metrics
    if (this.enableMetrics) {
      // Enforce session limits before creating new session
      this.enforceSessionLimits();

      this.streamingSessions.set(sessionId, {
        sessionId,
        startTime: Date.now(),
        totalChunks: 0,
        totalBytes: 0,
        averageChunkSize: 0,
        latencyMs: 0,
        throughputBps: 0,
        errorCount: 0,
        retryCount: 0,
      });
    }

    this.emit('stream-started', { sessionId, text, options: enhancedOptions });

    try {
      const startTime = Date.now();
      let firstChunkTime: number | undefined;

      for await (const chunk of this.performStreamingSynthesis(text, enhancedOptions)) {
        if (!firstChunkTime) {
          firstChunkTime = Date.now();
        }

        const streamingChunk: StreamingChunk = {
          sessionId,
          sequenceNumber: sequenceNumber++,
          data: chunk,
          timestamp: Date.now(),
          isLast: false,
        };

        totalBytes += chunk.byteLength;

        // Update metrics
        if (this.enableMetrics) {
          const metrics = this.streamingSessions.get(sessionId);
          if (metrics) {
            metrics.totalChunks++;
            metrics.totalBytes = totalBytes;
            metrics.averageChunkSize = totalBytes / metrics.totalChunks;
            if (firstChunkTime) {
              metrics.latencyMs = firstChunkTime - startTime;
            }
          }
        }

        this.emit('stream-chunk', streamingChunk);
        yield chunk;

        // Small delay to prevent overwhelming the consumer
        await new Promise((resolve) => setTimeout(resolve, 1));
      }

      // Mark the last chunk
      if (sequenceNumber > 0) {
        this.emit('stream-chunk', {
          sessionId,
          sequenceNumber: sequenceNumber,
          data: new Uint8Array(0),
          timestamp: Date.now(),
          isLast: true,
        });
      }

      // Finalize metrics
      if (this.enableMetrics) {
        const metrics = this.streamingSessions.get(sessionId);
        if (metrics) {
          const endTime = Date.now();
          metrics.endTime = endTime;
          const durationMs = endTime - metrics.startTime;
          metrics.throughputBps = durationMs > 0 ? (totalBytes * 8 * 1000) / durationMs : 0;
          metrics.errorCount = errorCount;
          metrics.retryCount = retryCount;
        }
      }

      this.emit('stream-completed', { sessionId, totalChunks: sequenceNumber, totalBytes });
    } catch (error) {
      errorCount++;

      if (this.enableMetrics) {
        const metrics = this.streamingSessions.get(sessionId);
        if (metrics) {
          metrics.errorCount = errorCount;
          metrics.endTime = Date.now();
        }
      }

      this.emit('stream-error', { sessionId, error, errorCount });
      throw error;
    } finally {
      // Schedule cleanup after retention period
      if (this.enableMetrics) {
        this.scheduleSessionCleanup(sessionId);
      }
    }
  }

  public getStreamingMetrics(sessionId: string): StreamingMetrics | null {
    return this.streamingSessions.get(sessionId) || null;
  }

  public getAllStreamingMetrics(): Map<string, StreamingMetrics> {
    return new Map(this.streamingSessions);
  }

  public clearStreamingMetrics(sessionId?: string): void {
    if (sessionId) {
      this.cleanupSession(sessionId);
    } else {
      // Clear all sessions and timeouts
      for (const [id] of this.streamingSessions) {
        this.cleanupSession(id);
      }
    }
  }

  protected generateSessionId(): string {
    return `${this.name}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  protected async *createChunkedStream(
    buffer: ArrayBuffer,
    chunkSize: number = this.defaultChunkSize
  ): AsyncIterable<Uint8Array> {
    const uint8Array = new Uint8Array(buffer);

    for (let i = 0; i < uint8Array.length; i += chunkSize) {
      const chunk = uint8Array.slice(i, i + chunkSize);
      yield chunk;

      // Small delay between chunks for smoother streaming
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  protected async retryWithBackoff<T>(
    operation: () => Promise<T>,
    maxRetries: number = 3,
    baseDelayMs: number = 1000
  ): Promise<T> {
    let lastError: Error;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error as Error;

        if (attempt === maxRetries) {
          break;
        }

        // Exponential backoff with jitter
        const delay = baseDelayMs * Math.pow(2, attempt) + Math.random() * 1000;
        await new Promise((resolve) => setTimeout(resolve, delay));

        this.emit('retry-attempt', { attempt: attempt + 1, error, delay });
      }
    }

    throw new ProviderError(
      `Operation failed after ${maxRetries + 1} attempts: ${lastError!.message}`,
      this.name,
      false
    );
  }

  protected validateStreamingOptions(options: EnhancedStreamingOptions): void {
    if (options.chunkSize && (options.chunkSize < 1024 || options.chunkSize > 1024 * 1024)) {
      throw new ProviderError('Chunk size must be between 1KB and 1MB', this.name, false);
    }
  }

  protected handleStreamingError(error: Error, sessionId: string): ProviderError {
    const providerError =
      error instanceof ProviderError ? error : new ProviderError(error.message, this.name, true);

    this.emit('provider-error', { sessionId, error: providerError });
    return providerError;
  }

  public dispose(): void {
    // Clear all sessions and their timeouts
    this.clearStreamingMetrics();
    this.removeAllListeners();
  }
}

export default EnhancedBaseProvider;

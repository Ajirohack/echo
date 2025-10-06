import { IProvider, TTSOptions, VoiceMeta, ProviderError } from './providerInterface';

interface WrapperOptions {
  maxRetries?: number;
  backoffMs?: number;
  circuitBreakerThreshold?: number; // number of failures to open
  circuitBreakerResetMs?: number;
  chunkSizeBytes?: number; // for pseudo-streaming fallback
}

interface RetryableLike {
  retryable?: boolean;
}

function isRetryableLike(err: unknown): err is RetryableLike {
  return typeof err === 'object' && err !== null && 'retryable' in err;
}

export class ProviderWrapper implements IProvider {
  public name: string;
  public health = { ok: true };

  private failures = 0;
  private openedAt: number | null = null;

  constructor(
    private provider: IProvider,
    private opts: WrapperOptions = {}
  ) {
    this.name = provider.name;
    this.health = provider.health || { ok: true };
  }

  private isOpen() {
    if (!this.openedAt) return false;
    const resetMs = this.opts.circuitBreakerResetMs ?? 60_000;
    return Date.now() - this.openedAt < resetMs;
  }

  private recordFailure() {
    this.failures += 1;
    const threshold = this.opts.circuitBreakerThreshold ?? 5;
    if (this.failures >= threshold) {
      this.openedAt = Date.now();
      this.health.ok = false;
    }
  }

  private recordSuccess() {
    this.failures = 0;
    this.openedAt = null;
    this.health.ok = true;
  }

  supportsStreaming(): boolean {
    return typeof this.provider.supportsStreaming === 'function'
      ? this.provider.supportsStreaming()
      : false;
  }

  async *pseudoStreamFromBuffer(buf: ArrayBuffer): AsyncIterable<Uint8Array> {
    const chunkSize = this.opts.chunkSizeBytes ?? 32 * 1024;
    const view = new Uint8Array(buf);
    for (let offset = 0; offset < view.byteLength; offset += chunkSize) {
      yield view.subarray(offset, Math.min(offset + chunkSize, view.byteLength));
    }
  }

  async getCapabilities(): Promise<{ voices: VoiceMeta[]; languages: string[] }> {
    if (this.isOpen()) throw new ProviderError('Circuit open', this.name, false);

    try {
      const res = await this.provider.getCapabilities();
      this.recordSuccess();
      return res;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }

  async synthesize(text: string, options: TTSOptions): Promise<ArrayBuffer> {
    if (this.isOpen()) throw new ProviderError('Circuit open', this.name, false);

    const maxRetries = this.opts.maxRetries ?? 2;
    const backoff = this.opts.backoffMs ?? 500;

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        const res = await this.provider.synthesize(text, options);
        this.recordSuccess();
        return res;
      } catch (err) {
        const retryable = isRetryableLike(err) ? Boolean(err.retryable) : true;
        if (!retryable || attempt > maxRetries) {
          this.recordFailure();
          throw err;
        }
        await new Promise((r) => setTimeout(r, backoff * attempt));
      }
    }
    // Should never reach here
    throw new ProviderError('Synthesis retry loop exhausted', this.name, false);
  }

  async *synthesizeStream(text: string, options: TTSOptions): AsyncIterable<Uint8Array> {
    if (this.isOpen()) throw new ProviderError('Circuit open', this.name, false);

    const maxRetries = this.opts.maxRetries ?? 2;
    const backoff = this.opts.backoffMs ?? 500;

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        if (
          this.provider.supportsStreaming &&
          this.provider.supportsStreaming() &&
          this.provider.synthesizeStream
        ) {
          for await (const chunk of this.provider.synthesizeStream(text, options)) {
            yield chunk;
          }
        } else {
          // Fallback to full synthesize and pseudo-stream
          const buf = await this.provider.synthesize(text, options);
          for await (const chunk of this.pseudoStreamFromBuffer(buf)) {
            yield chunk;
          }
        }
        this.recordSuccess();
        return;
      } catch (err) {
        const retryable = isRetryableLike(err) ? Boolean(err.retryable) : true;
        if (!retryable || attempt > maxRetries) {
          this.recordFailure();
          throw err;
        }
        await new Promise((r) => setTimeout(r, backoff * attempt));
      }
    }
    throw new ProviderError('Streaming retry loop exhausted', this.name, false);
  }
}

export default ProviderWrapper;

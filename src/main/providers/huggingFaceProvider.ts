import { VoiceMeta, TTSOptions, ProviderError } from './providerInterface';
import { EnhancedBaseProvider, EnhancedStreamingOptions } from './enhancedBaseProvider';

// Hugging Face provider implementation using the Inference API.
// This implementation does NOT embed any keys — pass the API key from secure storage.
export class HuggingFaceProvider extends EnhancedBaseProvider {
  public readonly name = 'huggingface';

  // Default TTS model to use if not provided in options
  private defaultModel = 'microsoft/speecht5_tts';

  constructor(
    private apiKey: string,
    modelId?: string,
    config?: {
      chunkSize?: number;
      enableMetrics?: boolean;
      enableErrorRecovery?: boolean;
      maxRetries?: number;
      retryDelayMs?: number;
    }
  ) {
    super(config);
    if (modelId) this.defaultModel = modelId;
  }

  public override supportsStreaming(): boolean {
    // Implement chunked streaming for better user experience
    return true;
  }

  protected async *performStreamingSynthesis(
    text: string,
    options: EnhancedStreamingOptions
  ): AsyncIterable<Uint8Array> {
    // HuggingFace Inference API doesn't support true streaming, so we'll implement
    // a chunked approach: get the full audio buffer and yield it in chunks
    const buffer = await this.synthesize(text, options);

    // Use the enhanced base provider's chunked stream method
    yield* this.createChunkedStream(buffer, options.chunkSize || this.defaultChunkSize);
  }

  public override async getCapabilities(): Promise<{ voices: VoiceMeta[]; languages: string[] }> {
    // The Inference API doesn't provide a simple voices list for general TTS models,
    // so report a default synthetic voice. Consumers should allow selecting modelId.
    return {
      voices: [
        {
          id: this.defaultModel,
          name: `HuggingFace ${this.defaultModel}`,
          language: 'en',
          provider: this.name,
        },
      ],
      languages: ['en'],
    };
  }

  public override async synthesize(text: string, options: TTSOptions = {}): Promise<ArrayBuffer> {
    const model = options.modelId || this.defaultModel;
    const url = `https://api-inference.huggingface.co/models/${model}`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: 'audio/wav',
      'Content-Type': 'application/json',
    };

    // Hugging Face inference expects { inputs: text }
    const body = JSON.stringify({ inputs: text });

    try {
      const resp = await fetch(url, { method: 'POST', headers, body });

      // If model is loading, the service may return 503 — mark as retryable
      if (resp.status === 503) {
        throw new ProviderError('Model is loading, try again later', this.name, true);
      }

      if (!resp.ok) {
        const txt = await resp.text().catch(() => '');
        throw new Error(`HuggingFace inference error: ${resp.status} ${txt}`);
      }

      const buffer = await resp.arrayBuffer();
      this.health.ok = true;
      return buffer;
    } catch (err) {
      this.health.ok = false;
      // Re-throw ProviderError as-is for the wrapper to interpret retryable flag
      if (err instanceof ProviderError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      throw new ProviderError(message || 'HuggingFace error', this.name, false);
    }
  }
}

export default HuggingFaceProvider;

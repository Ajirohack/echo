// Removed unused import to fix linter

// Provider interface and shared types for TTS providers

export interface VoiceMeta {
  id: string;
  name: string;
  language: string;
  provider: string;
  quality?: number;
  gender?: 'male' | 'female' | 'neutral';
}

export interface TTSOptions {
  voiceId?: string;
  language?: string;
  rate?: number;
  pitch?: number;
  // Optional model identifier for providers like Hugging Face
  modelId?: string;
}

export interface IProvider {
  name: string;
  getCapabilities(): Promise<{ voices: VoiceMeta[]; languages: string[] }>;
  // Indicates whether this provider can return audio in a streaming manner
  supportsStreaming(): boolean;
  // Optional streaming synthesize: yields raw audio bytes in order
  synthesizeStream(text: string, options: TTSOptions): AsyncIterable<Uint8Array>;
  // Fallback full synthesis (non-streaming)
  synthesize(text: string, options: TTSOptions): Promise<ArrayBuffer>;
  health?: { ok: boolean; lastError?: string };
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public provider: string,
    public retryable: boolean = false
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

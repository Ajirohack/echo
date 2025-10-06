import { VoiceMeta, TTSOptions, ProviderError } from './providerInterface';
import { EnhancedBaseProvider, EnhancedStreamingOptions } from './enhancedBaseProvider';

interface ElevenVoice {
  voice_id: string;
  name: string;
  language?: string;
  quality?: number;
  gender?: string;
}

interface ElevenVoicesResponse {
  voices: ElevenVoice[];
}

export class ElevenLabsProvider extends EnhancedBaseProvider {
  public readonly name = 'elevenlabs';

  constructor(
    private apiKey: string,
    private defaultVoice?: string,
    config?: {
      chunkSize?: number;
      enableMetrics?: boolean;
      enableErrorRecovery?: boolean;
      maxRetries?: number;
      retryDelayMs?: number;
    }
  ) {
    super(config);
  }

  public override supportsStreaming(): boolean {
    // ElevenLabs supports streaming via specific endpoints
    return true;
  }

  protected async *performStreamingSynthesis(
    text: string,
    options: EnhancedStreamingOptions
  ): AsyncIterable<Uint8Array> {
    const voiceId = options.voiceId || this.defaultVoice || '21m00Tcm4TlvDq8ikWAM';
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'xi-api-key': this.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_monolingual_v1',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.8,
        },
      }),
    });

    if (!response.ok) {
      throw new ProviderError(
        `Streaming synthesis failed: ${response.status}`,
        this.name,
        response.status >= 500
      );
    }

    if (!response.body) {
      throw new ProviderError('No response body for streaming', this.name, false);
    }

    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          yield value;
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  public override async getCapabilities(): Promise<{ voices: VoiceMeta[]; languages: string[] }> {
    const response = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': this.apiKey },
    });

    if (!response.ok) {
      throw new ProviderError(
        `ElevenLabs API error: ${response.status}`,
        this.name,
        response.status >= 500
      );
    }

    const data = (await response.json()) as ElevenVoicesResponse;
    const voices: VoiceMeta[] = data.voices.map((voice) => ({
      id: voice.voice_id,
      name: voice.name,
      language: voice.language || 'en',
      provider: this.name,
      quality: voice.quality ?? 80,
      gender: this.mapGender(voice.gender),
    }));

    // Build unique languages without relying on iterator spread to avoid TS2802
    const unique = new Set<string>();
    voices.forEach((v) => unique.add(v.language));
    const languages: string[] = [];
    unique.forEach((lang) => languages.push(lang));

    return { voices, languages };
  }

  public override async synthesize(text: string, options: TTSOptions = {}): Promise<ArrayBuffer> {
    const voiceId = options.voiceId || this.defaultVoice || '21m00Tcm4TlvDq8ikWAM';
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'xi-api-key': this.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_monolingual_v1',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.8,
        },
      }),
    });

    if (!response.ok) {
      throw new ProviderError(
        `Synthesis failed: ${response.status}`,
        this.name,
        response.status >= 500
      );
    }

    return await response.arrayBuffer();
  }

  private mapGender(gender: string | undefined): 'male' | 'female' | 'neutral' {
    if (!gender) return 'neutral';
    if (gender.toLowerCase().includes('male')) return 'male';
    if (gender.toLowerCase().includes('female')) return 'female';
    return 'neutral';
  }
}

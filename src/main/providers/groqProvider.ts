// Groq provider implementation has been disabled per recent changes.
// If you later obtain Groq API access, re-enable and implement the provider here.

/*
import { IProvider, VoiceMeta, TTSOptions } from './providerInterface';

export class GroqProvider implements IProvider {
  public readonly name = 'groq';
  public health = { ok: true };

  constructor(private apiKey: string) {}

  async getCapabilities(): Promise<{ voices: VoiceMeta[]; languages: string[] }> {
    return {
      voices: [{ id: 'groq-default', name: 'Groq Default', language: 'en', provider: this.name }],
      languages: ['en'],
    };
  }

  async synthesize(text: string, options: TTSOptions = {}): Promise<ArrayBuffer> {
    const encoder = new TextEncoder();
    return encoder.encode(`GROQ:${text}`).buffer as ArrayBuffer;
  }
}

export default GroqProvider;
*/

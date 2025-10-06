import { IProvider, VoiceMeta } from '../../../src/main/providers/providerInterface';

export const mockElevenLabsProvider: IProvider = {
  name: 'elevenlabs',
  health: { ok: true },
  getCapabilities: async () => ({
    voices: [
      { id: 'voice-1', name: 'Test Voice', language: 'en', provider: 'elevenlabs' } as VoiceMeta,
    ],
    languages: ['en'],
  }),
  synthesize: async (text: string) => {
    const buf = new ArrayBuffer(10);
    return buf;
  },
};

export const mockFailingProvider: IProvider = {
  name: 'failing',
  health: { ok: true },
  getCapabilities: async () => ({ voices: [], languages: [] }),
  synthesize: async () => {
    const err: any = new Error('Provider error');
    err.retryable = false;
    throw err;
  },
};

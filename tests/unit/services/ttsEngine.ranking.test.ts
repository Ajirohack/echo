import { TTSEngine } from '../../../src/main/services/ttsEngine';
import { describe, it, expect } from '@jest/globals';

class DummyDataAccess {
  requests: any[] = [];
  createRequest(r: any) {
    this.requests.push(r);
  }
  updateRequest(id: string, patch: any) {
    const req = this.requests.find((r) => r.id === id);
    if (req) Object.assign(req, patch);
  }
}

describe('TTSEngine provider selection ranking', () => {
  const makeProvider = (name: string, opts: { streaming: boolean; voices?: string[]; languages?: string[] }) => ({
    name,
    health: { ok: true },
    getCapabilities: async () => ({
      voices: (opts.voices || []).map((id) => ({ id, name: id, language: 'en', provider: name })),
      languages: opts.languages ?? ['en'],
    }),
    supportsStreaming: () => opts.streaming,
    synthesize: async () => new ArrayBuffer(8),
  });

  it('prefers streaming provider when voices match equally', async () => {
    const A = makeProvider('A', { streaming: false, voices: ['v1'], languages: ['en'] });
    const B = makeProvider('B', { streaming: true, voices: ['v1'], languages: ['en'] });
    const dataAccess = new DummyDataAccess();
    const engine = new TTSEngine([A as any, B as any], dataAccess as any);

    const res = await engine.synthesize({ text: 'hi', voiceId: 'v1', language: 'en' });
    expect(res).toBeInstanceOf(ArrayBuffer);
    expect(dataAccess.requests[0].provider).toBe('B');
    expect(dataAccess.requests[0].status).toBe('completed');
  });

  it('preferred list can outweigh streaming bonus', async () => {
    const A = makeProvider('A', { streaming: false, voices: ['v1'], languages: ['en'] });
    const B = makeProvider('B', { streaming: true, voices: ['v1'], languages: ['en'] });
    const dataAccess = new DummyDataAccess();
    const engine = new TTSEngine([A as any, B as any], dataAccess as any);

    const res = await engine.synthesize({ text: 'hi', voiceId: 'v1', language: 'en', preferred: ['A','X','Y'] });
    expect(res).toBeInstanceOf(ArrayBuffer);
    expect(dataAccess.requests[0].provider).toBe('A');
    expect(dataAccess.requests[0].status).toBe('completed');
  });
});
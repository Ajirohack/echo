import { TTSEngine } from '../../../src/main/services/ttsEngine';

const streamingProvider = {
  name: 'streaming',
  health: { ok: true },
  getCapabilities: async () => ({ voices: [], languages: [] }),
  synthesize: async (text: string) => {
    // Simulate streaming result by returning an ArrayBuffer
    const buf = new ArrayBuffer(1024);
    return buf;
  },
};

class DummyDataAccess {
  requests: any[] = [];
  createRequest(r: any) {
    this.requests.push(r);
  }
  updateRequest(id: string, patch: any) {
    const req = this.requests.find((r) => r.id === id);
    if (req) Object.assign(req, patch);
  }
  getAllRequests() {
    return this.requests;
  }
}

describe('TTSEngine streaming behavior', () => {
  it('accepts ArrayBuffer from provider and completes request', async () => {
    const dataAccess = new DummyDataAccess();
    const engine = new TTSEngine([streamingProvider as any], dataAccess as any);

    const res = await engine.synthesize({
      text: 'Hello',
      provider: 'streaming',
      language: 'en',
      voiceId: 'v1',
      status: 'pending' as any,
    });
    expect(res).toBeInstanceOf(ArrayBuffer);
    expect(dataAccess.requests[0].status).toBe('completed');
  });
});

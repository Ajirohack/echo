import { TTSEngine } from '../../../src/main/services/ttsEngine';
import { mockElevenLabsProvider, mockFailingProvider } from '../../mocks/providerMocks';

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

describe('TTSEngine', () => {
  it('synthesizes with first available provider', async () => {
    const dataAccess = new DummyDataAccess();
    const engine = new TTSEngine([mockElevenLabsProvider], dataAccess as any);

    const result = await engine.synthesize({
      text: 'Hello',
      provider: 'elevenlabs',
      language: 'en',
      voiceId: 'voice-1',
      status: 'pending' as any,
    });
    expect(result).toBeInstanceOf(ArrayBuffer);
    expect(dataAccess.requests[0].status).toBe('completed');
  });

  it('fails over to second provider when first fails', async () => {
    const dataAccess = new DummyDataAccess();
    const engine = new TTSEngine([mockFailingProvider, mockElevenLabsProvider], dataAccess as any);

    const result = await engine.synthesize({
      text: 'Hello',
      provider: 'elevenlabs',
      language: 'en',
      voiceId: 'voice-1',
      status: 'pending' as any,
    });
    expect(result).toBeInstanceOf(ArrayBuffer);
    expect(dataAccess.requests[0].status).toBe('completed');
  });
});

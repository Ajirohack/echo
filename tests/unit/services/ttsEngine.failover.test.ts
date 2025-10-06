import { TTSEngine } from '../../../src/main/services/ttsEngine';
import { IProvider } from '../../../src/main/providers/providerInterface';
import { logger } from '../../../src/main/utils/logger';

// Mock logger to avoid console output during tests
jest.mock('../../../src/main/utils/logger', () => ({
  logger: {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
  },
}));

class DummyDataAccess {
  requests: any[] = [];
  createRequest(r: any) {
    this.requests.push(r);
    return r.id;
  }
  updateRequest(id: string, patch: any) {
    const req = this.requests.find((r) => r.id === id);
    if (req) Object.assign(req, patch);
  }
  getAllRequests() {
    return this.requests;
  }
}

describe('TTSEngine Failover and Error Handling', () => {
  let dataAccess: DummyDataAccess;

  beforeEach(() => {
    dataAccess = new DummyDataAccess();
    jest.clearAllMocks();
  });

  describe('Provider Health Management', () => {
    it('marks provider as unhealthy when synthesis fails', async () => {
      const failingProvider: IProvider = {
        name: 'failing',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Synthesis failed');
        },
      };

      const workingProvider: IProvider = {
        name: 'working',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([failingProvider, workingProvider], dataAccess as any);

      await engine.synthesize({
        text: 'Hello',
        language: 'en',
      });

      expect(failingProvider.health?.ok).toBe(false);
      expect(failingProvider.health?.lastError).toBe('Synthesis failed');
      expect(workingProvider.health?.ok).toBe(true);
    });

    it('preserves error details in provider health', async () => {
      const provider: IProvider = {
        name: 'error-provider',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          const error = new Error('Detailed error message');
          (error as any).code = 'API_ERROR';
          throw error;
        },
      };

      const engine = new TTSEngine([provider], dataAccess as any);

      try {
        await engine.synthesize({
          text: 'Hello',
          language: 'en',
        });
      } catch (error) {
        // Expected to fail
      }

      expect(provider.health?.ok).toBe(false);
      expect(provider.health?.lastError).toBe('Detailed error message');
    });

    it('handles non-Error objects thrown by providers', async () => {
      const provider: IProvider = {
        name: 'string-error-provider',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw 'String error message';
        },
      };

      const engine = new TTSEngine([provider], dataAccess as any);

      try {
        await engine.synthesize({
          text: 'Hello',
          language: 'en',
        });
      } catch (error) {
        // Expected to fail
      }

      expect(provider.health?.ok).toBe(false);
      expect(provider.health?.lastError).toBe('String error message');
    });
  });

  describe('Multiple Provider Failover', () => {
    it('tries all providers in order until one succeeds', async () => {
      const provider1: IProvider = {
        name: 'provider1',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Provider 1 failed');
        },
      };

      const provider2: IProvider = {
        name: 'provider2',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Provider 2 failed');
        },
      };

      const provider3: IProvider = {
        name: 'provider3',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([provider1, provider2, provider3], dataAccess as any);

      const result = await engine.synthesize({
        text: 'Hello',
        language: 'en',
      });

      expect(result).toBeInstanceOf(ArrayBuffer);
      expect(provider1.health?.ok).toBe(false);
      expect(provider2.health?.ok).toBe(false);
      expect(provider3.health?.ok).toBe(true);
      expect(dataAccess.requests[0].status).toBe('completed');
    });

    it('updates request provider as it fails over', async () => {
      const provider1: IProvider = {
        name: 'provider1',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Provider 1 failed');
        },
      };

      const provider2: IProvider = {
        name: 'provider2',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([provider1, provider2], dataAccess as any);

      await engine.synthesize({
        text: 'Hello',
        language: 'en',
      });

      expect(dataAccess.requests[0].provider).toBe('provider2');
    });

    it('throws "All providers failed" when all providers fail', async () => {
      const provider1: IProvider = {
        name: 'provider1',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Provider 1 failed');
        },
      };

      const provider2: IProvider = {
        name: 'provider2',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Provider 2 failed');
        },
      };

      const engine = new TTSEngine([provider1, provider2], dataAccess as any);

      await expect(
        engine.synthesize({
          text: 'Hello',
          language: 'en',
        })
      ).rejects.toThrow('All providers failed');

      expect(dataAccess.requests[0].status).toBe('failed');
    });
  });

  describe('Streaming Failover', () => {
    it('fails over from streaming to non-streaming provider', async () => {
      const streamingProvider: IProvider = {
        name: 'streaming',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => true,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Streaming failed');
        },
        synthesize: async () => {
          throw new Error('Should not be called');
        },
      };

      const regularProvider: IProvider = {
        name: 'regular',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(1024),
      };

      const engine = new TTSEngine([streamingProvider, regularProvider], dataAccess as any);

      const chunks: Uint8Array[] = [];
      for await (const chunk of engine.speakStream({
        text: 'Hello',
        language: 'en',
      })) {
        chunks.push(chunk);
      }

      expect(chunks.length).toBeGreaterThan(0);
      expect(streamingProvider.health?.ok).toBe(false);
      expect(regularProvider.health?.ok).toBe(true);
    });

    it('handles streaming provider that yields some chunks then fails', async () => {
      const partialStreamingProvider: IProvider = {
        name: 'partial-streaming',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => true,
        synthesizeStream: async function* () {
          yield new Uint8Array([1, 2, 3]);
          yield new Uint8Array([4, 5, 6]);
          throw new Error('Stream interrupted');
        },
        synthesize: async () => {
          throw new Error('Should not be called');
        },
      };

      const backupProvider: IProvider = {
        name: 'backup',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(1024),
      };

      const engine = new TTSEngine([partialStreamingProvider, backupProvider], dataAccess as any);

      const chunks: Uint8Array[] = [];
      for await (const chunk of engine.speakStream({
        text: 'Hello',
        language: 'en',
      })) {
        chunks.push(chunk);
      }

      expect(chunks.length).toBeGreaterThan(0);
      expect(partialStreamingProvider.health?.ok).toBe(false);
    });

    it('throws last error when all streaming providers fail', async () => {
      const provider1: IProvider = {
        name: 'stream1',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => true,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Stream 1 failed');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const provider2: IProvider = {
        name: 'stream2',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => true,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Stream 2 failed');
        },
        synthesize: async () => {
          throw new Error('Stream 2 failed');
        },
      };

      const engine = new TTSEngine([provider1, provider2], dataAccess as any);

      const streamIterable = engine.speakStream({
        text: 'Hello',
        language: 'en',
      });

      // Consume the stream and expect it to throw the last error
      await expect(async () => {
        const chunks: Uint8Array[] = [];
        for await (const chunk of streamIterable) {
          chunks.push(chunk);
        }
      }).rejects.toThrow('Stream 2 failed');
    });
  });

  describe('Edge Cases and Error Scenarios', () => {
    it('handles empty provider list', async () => {
      const engine = new TTSEngine([], dataAccess as any);

      await expect(
        engine.synthesize({
          text: 'Hello',
          language: 'en',
        })
      ).rejects.toThrow('No healthy providers available');
    });

    it('handles providers without health property', async () => {
      const providerWithoutHealth: IProvider = {
        name: 'no-health',
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Provider failed');
        },
      };

      const workingProvider: IProvider = {
        name: 'working',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([providerWithoutHealth, workingProvider], dataAccess as any);

      const result = await engine.synthesize({
        text: 'Hello',
        language: 'en',
      });

      expect(result).toBeInstanceOf(ArrayBuffer);
      expect(workingProvider.health?.ok).toBe(true);
    });

    it('handles provider getCapabilities failure gracefully', async () => {
      const provider: IProvider = {
        name: 'caps-fail',
        health: { ok: true },
        getCapabilities: async () => {
          throw new Error('Capabilities failed');
        },
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([provider], dataAccess as any);

      const voices = await engine.getAvailableVoices();
      expect(voices).toEqual([]);
      expect(logger.error).toHaveBeenCalledWith(
        'Failed to get voices from caps-fail:',
        expect.any(Error)
      );
    });

    it('handles provider summary generation with failures', async () => {
      const failingProvider: IProvider = {
        name: 'failing',
        health: { ok: false, lastError: 'Previous error' },
        getCapabilities: async () => {
          throw new Error('Capabilities failed');
        },
        supportsStreaming: () => true,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const workingProvider: IProvider = {
        name: 'working',
        health: { ok: true },
        getCapabilities: async () => ({
          voices: [{ id: 'v1', name: 'Voice 1', language: 'en', provider: 'working' }],
          languages: ['en'],
        }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([failingProvider, workingProvider], dataAccess as any);

      const summaries = await engine.getProviderSummaries();

      expect(summaries).toHaveLength(2);
      expect(summaries[0]).toEqual({
        name: 'failing',
        voices: [],
        languages: [],
        supportsStreaming: true,
        health: 'unhealthy',
      });
      expect(summaries[1]).toEqual({
        name: 'working',
        voices: [{ id: 'v1', name: 'Voice 1', language: 'en', provider: 'working' }],
        languages: ['en'],
        supportsStreaming: false,
        health: 'healthy',
      });
    });

    it('handles providers without supportsStreaming method', async () => {
      const provider: IProvider = {
        name: 'no-streaming-method',
        health: { ok: true },
        getCapabilities: async () => ({
          voices: [],
          languages: ['en'],
        }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([provider], dataAccess as any);

      const summaries = await engine.getProviderSummaries();
      expect(summaries[0].supportsStreaming).toBe(false);
    });

    it('logs errors appropriately during failover', async () => {
      const provider1: IProvider = {
        name: 'provider1',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Provider 1 error');
        },
      };

      const provider2: IProvider = {
        name: 'provider2',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([provider1, provider2], dataAccess as any);

      await engine.synthesize({
        text: 'Hello',
        language: 'en',
      });

      expect(logger.error).toHaveBeenCalledWith('Provider provider1 failed:', expect.any(Error));
    });
  });

  describe('Request Status Management', () => {
    it('sets request status to failed when all providers fail', async () => {
      const provider: IProvider = {
        name: 'failing',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => {
          throw new Error('Provider failed');
        },
      };

      const engine = new TTSEngine([provider], dataAccess as any);

      try {
        await engine.synthesize({
          text: 'Hello',
          language: 'en',
        });
      } catch (error) {
        // Expected to fail
      }

      expect(dataAccess.requests[0].status).toBe('failed');
    });

    it('sets request status to completed on successful synthesis', async () => {
      const provider: IProvider = {
        name: 'working',
        health: { ok: true },
        getCapabilities: async () => ({ voices: [], languages: ['en'] }),
        supportsStreaming: () => false,
        synthesizeStream: async function* () {
          yield new Uint8Array([]);
          throw new Error('Not implemented');
        },
        synthesize: async () => new ArrayBuffer(10),
      };

      const engine = new TTSEngine([provider], dataAccess as any);

      await engine.synthesize({
        text: 'Hello',
        language: 'en',
      });

      expect(dataAccess.requests[0].status).toBe('completed');
    });
  });
});

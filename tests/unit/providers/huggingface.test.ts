/// <reference types="jest" />
/**
 * @jest-environment node
 */
import HuggingFaceProvider from '../../../src/main/providers/huggingFaceProvider';
import { ProviderError } from '../../../src/main/providers/providerInterface';

describe('HuggingFaceProvider', () => {
  let provider: any;

  beforeEach(() => {
    provider = new HuggingFaceProvider('test-key');
    global.fetch = jest.fn();
  });

  it('supportsStreaming returns true', () => {
    expect(provider.supportsStreaming()).toBe(true);
  });

  it('getCapabilities returns synthetic voice and languages', async () => {
    const caps = await provider.getCapabilities();
    expect(caps.voices.length).toBe(1);
    expect(caps.voices[0].id).toBeDefined();
    expect(caps.languages).toEqual(['en']);
  });

  it('synthesize returns ArrayBuffer on success', async () => {
    const fakeBuffer = new ArrayBuffer(8);
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(fakeBuffer),
    });

    const buf = await provider.synthesize('Hello world');
    expect(buf).toBeInstanceOf(ArrayBuffer);
  });

  it('synthesize throws retryable ProviderError on 503 model loading', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 503 });

    try {
      await provider.synthesize('Delayed');
      fail('Expected synthesize to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ProviderError);
      expect((err as ProviderError).retryable).toBe(true);
    }
  });

  it('synthesize throws non-retryable ProviderError with message on other errors', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: () => Promise.resolve('bad request'),
    });

    try {
      await provider.synthesize('Bad');
      fail('Expected synthesize to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ProviderError);
      const pe = err as ProviderError;
      expect(pe.retryable).toBe(false);
      expect(pe.message).toBe('HuggingFace inference error: 400 bad request');
    }
  });
});
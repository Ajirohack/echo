/// <reference types="jest" />
/**
 * @jest-environment node
 */
import { ElevenLabsProvider } from '../../../src/main/providers/elevenLabsProvider';

describe('ElevenLabsProvider', () => {
  let provider: any;

  beforeEach(() => {
    provider = new ElevenLabsProvider('test-key');
    global.fetch = jest.fn();
  });

  it('supportsStreaming returns true', () => {
    expect(provider.supportsStreaming()).toBe(true);
  });

  it('getCapabilities returns voices', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ voices: [{ voice_id: 'v1', name: 'V1' }] }),
    });

    const caps = await provider.getCapabilities();
    expect(caps.voices.length).toBeGreaterThan(0);
    expect(Array.isArray(caps.languages)).toBe(true);
  });

  it('getCapabilities throws Error when API returns non-ok', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 401 });
    await expect(provider.getCapabilities()).rejects.toThrow('ElevenLabs API error: 401');
  });

  it('synthesize returns ArrayBuffer', async () => {
    const fakeBuffer = new ArrayBuffer(16);
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(fakeBuffer),
    });

    const buf = await provider.synthesize('Hello', { voiceId: 'v1' });
    expect(buf).toBeInstanceOf(ArrayBuffer);
  });

  it('synthesize throws Error on non-ok response', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 500 });
    await expect(provider.synthesize('Hello', { voiceId: 'v1' })).rejects.toThrow(
      'Synthesis failed: 500'
    );
  });
});

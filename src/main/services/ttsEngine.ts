import { IProvider, TTSOptions, VoiceMeta } from '../providers/providerInterface';
import { DataAccess } from './dataAccess';
import { logger } from '../utils/logger';

export interface TTSRequest {
  id: string;
  text: string;
  voiceId?: string;
  provider: string;
  language: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
}

export type ProviderCandidate = {
  provider: IProvider;
  score: number;
  exactVoice: boolean;
};

export class TTSEngine {
  constructor(
    private providers: IProvider[],
    private dataAccess: DataAccess
  ) {}

  // Rank providers based on voice match, streaming support, and health
  async selectProviders(opts: {
    voiceId?: string;
    language?: string;
    preferred?: string[];
  }): Promise<ProviderCandidate[]> {
    const preferred = opts.preferred ?? [];
    const snapshots = await Promise.all(
      this.providers.map(async (p) => {
        try {
          const caps = await p.getCapabilities();
          return { p, caps, healthy: p.health?.ok !== false };
        } catch {
          return { p, caps: { voices: [], languages: [] }, healthy: false };
        }
      })
    );

    const candidates: ProviderCandidate[] = snapshots
      .filter(
        (s) =>
          s.healthy &&
          (!opts.language ||
            s.caps.languages.length === 0 ||
            (opts.language ? s.caps.languages.includes(opts.language) : true))
      )
      .map((s) => {
        const exactVoice = opts.voiceId ? s.caps.voices.some((v) => v.id === opts.voiceId) : false;
        let score = 0;
        if (exactVoice) score += 100;
        if (s.p.supportsStreaming && s.p.supportsStreaming()) score += 20;
        const prefIndex = preferred.indexOf(s.p.name);
        if (prefIndex >= 0) score += 10 * (preferred.length - prefIndex);
        return { provider: s.p, score, exactVoice } as ProviderCandidate;
      })
      .sort((a, b) => b.score - a.score);

    return candidates;
  }

  async synthesize(input: {
    text: string;
    voiceId?: string;
    language: string;
    preferred?: string[];
  }): Promise<ArrayBuffer> {
    // Select providers
    const selOpts: { voiceId?: string; language?: string; preferred?: string[] } = {};
    if (input.voiceId) selOpts.voiceId = input.voiceId;
    if (input.language) selOpts.language = input.language;
    if (input.preferred) selOpts.preferred = input.preferred;

    const candidates = await this.selectProviders(selOpts);
    if (candidates.length === 0) throw new Error('No healthy providers available');

    // Create request with the top candidate; may update provider if we fail over
    const initialProvider = candidates[0].provider.name;
    const baseCreate = {
      text: input.text,
      provider: initialProvider,
      language: input.language,
      status: 'processing' as const,
    };
    const createPayload = input.voiceId ? { ...baseCreate, voiceId: input.voiceId } : baseCreate;
    const requestId = this.dataAccess.createRequest(createPayload);
    try {
      for (let i = 0; i < candidates.length; i++) {
        const provider = candidates[i].provider;
        try {
          const ttsOpts: TTSOptions = {
            rate: 1.0,
            pitch: 1.0,
            ...(input.voiceId ? { voiceId: input.voiceId } : {}),
            ...(input.language ? { language: input.language } : {}),
          };
          const audioBuffer = await provider.synthesize(input.text, ttsOpts);
          this.dataAccess.updateRequest(requestId, { status: 'completed' });
          return audioBuffer;
        } catch (error) {
          logger.error(`Provider ${provider.name} failed:`, error);
          if (provider.health) {
            provider.health.ok = false;
            provider.health.lastError = error instanceof Error ? error.message : String(error);
          }
          if (i + 1 < candidates.length) {
            this.dataAccess.updateRequest(requestId, { provider: candidates[i + 1].provider.name });
          }
          continue;
        }
      }

      throw new Error('All providers failed');
    } catch (error) {
      this.dataAccess.updateRequest(requestId, { status: 'failed' });
      throw error;
    }
  }

  // Streaming-first entry point: returns an async iterable of bytes
  async *speakStream(opts: {
    text: string;
    voiceId?: string;
    language?: string;
    preferred?: string[];
  }): AsyncIterable<Uint8Array> {
    const selOpts: { voiceId?: string; language?: string; preferred?: string[] } = {};
    if (opts.voiceId) selOpts.voiceId = opts.voiceId;
    if (opts.language) selOpts.language = opts.language;
    if (opts.preferred) selOpts.preferred = opts.preferred;

    const candidates = await this.selectProviders(selOpts);
    if (candidates.length === 0) throw new Error('No healthy providers available');

    const text = opts.text;
    const ttsOpts: TTSOptions = {
      rate: 1.0,
      pitch: 1.0,
      ...(opts.voiceId ? { voiceId: opts.voiceId } : {}),
      ...(opts.language ? { language: opts.language } : {}),
    };

    let lastErr: unknown = undefined;

    for (const cand of candidates) {
      const p = cand.provider;
      try {
        if (p.supportsStreaming && p.supportsStreaming()) {
          // Direct streaming
          for await (const chunk of p.synthesizeStream(text, ttsOpts)) {
            yield chunk;
          }
          return;
        }
        // Fallback to full synthesis and pseudo-stream
        const full = await p.synthesize(text, ttsOpts);
        const view = new Uint8Array(full);
        const chunkSize = 64 * 1024;
        for (let i = 0; i < view.byteLength; i += chunkSize) {
          yield view.subarray(i, Math.min(i + chunkSize, view.byteLength));
        }
        return;
      } catch (err) {
        lastErr = err;
        if (p.health) {
          p.health.ok = false;
          p.health.lastError = err instanceof Error ? err.message : String(err);
        }
        continue;
      }
    }

    throw lastErr || new Error('All providers failed');
  }

  async getAvailableVoices(): Promise<VoiceMeta[]> {
    const allVoices: VoiceMeta[] = [];

    for (const provider of this.providers) {
      try {
        const capabilities = await provider.getCapabilities();
        allVoices.push(...capabilities.voices);
      } catch (error) {
        logger.error(`Failed to get voices from ${provider.name}:`, error);
      }
    }

    return allVoices;
  }

  // Provider capabilities summaries
  async getProviderSummaries(): Promise<
    {
      name: string;
      voices: VoiceMeta[];
      languages: string[];
      supportsStreaming: boolean;
      health: 'healthy' | 'degraded' | 'unhealthy';
    }[]
  > {
    const summaries: {
      name: string;
      voices: VoiceMeta[];
      languages: string[];
      supportsStreaming: boolean;
      health: 'healthy' | 'degraded' | 'unhealthy';
    }[] = [];

    for (const p of this.providers) {
      try {
        const caps = await p.getCapabilities();
        const supports = typeof p.supportsStreaming === 'function' ? p.supportsStreaming() : false;
        const health = p.health?.ok === false ? 'unhealthy' : 'healthy';
        summaries.push({
          name: p.name,
          voices: caps.voices,
          languages: caps.languages,
          supportsStreaming: supports,
          health,
        });
      } catch (err) {
        const supports = typeof p.supportsStreaming === 'function' ? p.supportsStreaming() : false;
        summaries.push({
          name: p.name,
          voices: [],
          languages: [],
          supportsStreaming: supports,
          health: 'unhealthy',
        });
      }
    }

    return summaries;
  }
}

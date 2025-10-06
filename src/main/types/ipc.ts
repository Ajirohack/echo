// Shared IPC types for main and preload layers
import type { VoiceMeta } from '@/main/providers/providerInterface';

export type StartStreamPayload = {
  text: string;
  voiceId?: string;
  language?: string;
  preferred?: string[];
};

export type TTSStartStreamResponse = {
  started: boolean;
};

export type ApiKeyValidation = {
  valid: boolean;
  message?: string;
};

export type ProviderCapabilities = {
  name: string;
  voices: VoiceMeta[];
  languages: string[];
  supportsStreaming: boolean;
  health: 'healthy' | 'degraded' | 'unhealthy';
};

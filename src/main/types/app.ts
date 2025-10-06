// Shared application-wide types
export interface AppSettings {
  providers: {
    elevenlabs: { present: boolean; defaultVoice: string; apiKey?: string };
    huggingface: { present: boolean; defaultModel: string; apiKey?: string };
    groq: { present: boolean; apiKey?: string };
  };
  audio: {
    defaultVoice: string;
    playbackRate: number;
    volume: number;
  };
  ui: {
    theme: 'light' | 'dark' | 'system';
    language: string;
    highContrast?: boolean;
    paperTexture?: boolean;
  };
  privacy: {
    telemetry: boolean;
    cacheAudio: boolean;
    localModel: boolean;
  };
}

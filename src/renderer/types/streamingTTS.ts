import { VoiceMeta } from '@/main/providers/providerInterface';

// Electron API event types (matching preload.ts definitions)
export interface StreamStartedData {
  sessionId: string;
}

export interface StreamChunk {
  data: Uint8Array;
  sequenceNumber: number;
  timestamp: number;
  isLast: boolean;
}

export interface StreamCompletedData {
  sessionId: string;
  totalChunks: number;
  duration: number;
}

export interface StreamErrorData {
  sessionId: string;
  error: string;
}

// Component props
export interface StreamingTTSInterfaceProps {
  voices: VoiceMeta[];
  selectedVoice?: VoiceMeta | undefined;
  onVoiceChange: (voice: VoiceMeta) => void;
  className?: string;
}

// Session state
export type StreamingStatus = 'idle' | 'starting' | 'streaming' | 'paused' | 'completed' | 'error';

export interface StreamingSession {
  id: string;
  text: string;
  status: StreamingStatus;
  progress: number;
  bufferLevel: number;
  errorMessage?: string;
  startTime?: number;
  totalChunks?: number;
  processedChunks: number;
}

// Import enhanced metrics types
import { EnhancedStreamingMetrics, RealTimeMetrics } from '../../shared/types/metrics';

// Basic streaming metrics (for backward compatibility)
export interface StreamingMetrics {
  latency: number;
  throughput: number;
  errorRate: number;
  bufferHealth: number;
}

// Enhanced streaming metrics with performance monitoring
export type { EnhancedStreamingMetrics, RealTimeMetrics };

// Audio service configuration
export interface AudioServiceConfig {
  bufferSize: number;
  minBufferThreshold: number;
  enableErrorRecovery: boolean;
  retryAttempts: number;
}

// Control states
export interface StreamingControls {
  canStart: boolean;
  canPause: boolean;
  canResume: boolean;
  canStop: boolean;
}

// UI state
export interface StreamingUIState {
  volume: number;
  enableRealTimeMode: boolean;
  showAdvancedControls: boolean;
  showMetrics: boolean;
}

import { logger } from '../utils/logger';

interface WindowWithWebKitAudioContext extends Window {
  webkitAudioContext?: typeof AudioContext;
}

export interface StreamingAudioConfig {
  bufferSize: number;
  minBufferThreshold: number;
  maxBufferSize: number;
  sampleRate: number;
  channels: number;
  enableErrorRecovery: boolean;
  retryAttempts: number;
  retryDelay: number;
}

export interface AudioChunk {
  data: Uint8Array;
  sequenceId: number;
  timestamp: number;
  isLast?: boolean;
}

export interface StreamingAudioState {
  isPlaying: boolean;
  isPaused: boolean;
  bufferLevel: number;
  totalDuration: number;
  currentTime: number;
  isBuffering: boolean;
}

export type StreamingAudioEventType =
  | 'stateChange'
  | 'bufferUpdate'
  | 'playbackStart'
  | 'playbackEnd'
  | 'error'
  | 'warning';

export interface StreamingAudioEvent {
  type: StreamingAudioEventType;
  data?: unknown;
  error?: string;
}

const DEFAULT_CONFIG: StreamingAudioConfig = {
  bufferSize: 4096,
  minBufferThreshold: 0.5,
  maxBufferSize: 1024 * 1024 * 10, // 10MB
  sampleRate: 44100,
  channels: 2,
  enableErrorRecovery: true,
  retryAttempts: 3,
  retryDelay: 1000,
};

export class StreamingAudioService {
  private audioContext: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private config: StreamingAudioConfig;
  private audioChunks: AudioChunk[] = [];
  private processedChunks = new Set<number>();
  private audioBuffers: AudioBuffer[] = [];
  private currentBufferIndex = 0;
  private state: StreamingAudioState;
  private eventListeners = new Map<
    StreamingAudioEventType,
    Set<(event: StreamingAudioEvent) => void>
  >();
  private isInitialized = false;

  constructor(config: Partial<StreamingAudioConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.state = {
      isPlaying: false,
      isPaused: false,
      bufferLevel: 0,
      totalDuration: 0,
      currentTime: 0,
      isBuffering: false,
    };
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) {
      logger.warn('StreamingAudioService is already initialized.');
      return;
    }

    try {
      const AudioContextClass =
        window.AudioContext || (window as WindowWithWebKitAudioContext).webkitAudioContext;
      if (!AudioContextClass) {
        throw new Error('AudioContext not supported. Please use a modern browser.');
      }
      this.audioContext = new AudioContextClass({
        sampleRate: this.config.sampleRate,
      });

      this.gainNode = this.audioContext.createGain();
      this.gainNode.connect(this.audioContext.destination);

      this.isInitialized = true;
      logger.info('StreamingAudioService initialized successfully.');
    } catch (error) {
      logger.error('Failed to initialize StreamingAudioService:', error);
      this.emitEvent('error', {
        error: 'Failed to initialize audio context.',
      });
      throw new Error('Failed to initialize audio context.');
    }
  }

  addChunk(chunk: AudioChunk): void {
    if (!this.isInitialized) {
      logger.warn('StreamingAudioService not initialized. Please call initialize() first.');
      return;
    }

    if (this.processedChunks.has(chunk.sequenceId)) {
      logger.warn(`Chunk with sequenceId ${chunk.sequenceId} already processed.`);
      return;
    }

    this.audioChunks.push(chunk);
    this.processAudioChunks();
  }

  addEventListener(
    type: StreamingAudioEventType,
    listener: (event: StreamingAudioEvent) => void
  ): void {
    if (!this.eventListeners.has(type)) {
      this.eventListeners.set(type, new Set());
    }
    this.eventListeners.get(type)?.add(listener);
  }

  removeEventListener(
    type: StreamingAudioEventType,
    listener: (event: StreamingAudioEvent) => void
  ): void {
    this.eventListeners.get(type)?.delete(listener);
  }

  private emitEvent(type: StreamingAudioEventType, data?: unknown): void {
    const listeners = this.eventListeners.get(type);
    if (listeners) {
      const event: StreamingAudioEvent = { type, data };
      listeners.forEach((listener) => {
        try {
          listener(event);
        } catch (error) {
          logger.error(`Error in event listener for type "${type}":`, error);
        }
      });
    }
  }

  private async processAudioChunks(): Promise<void> {
    if (!this.audioContext) return;

    try {
      const unprocessedChunks = this.audioChunks.filter(
        (chunk) => !this.processedChunks.has(chunk.sequenceId)
      );

      if (unprocessedChunks.length === 0) return;

      unprocessedChunks.sort((a, b) => a.sequenceId - b.sequenceId);

      const combinedData = this.combineChunks(unprocessedChunks);

      unprocessedChunks.forEach((chunk) => {
        this.processedChunks.add(chunk.sequenceId);
      });

      const audioBuffer = await this.decodeAudioData(combinedData);

      if (audioBuffer) {
        this.appendToAudioBuffer(audioBuffer);

        if (!this.state.isPlaying && !this.state.isPaused && this.shouldStartPlayback()) {
          this.play();
        }
      }
    } catch (error) {
      logger.error('Error processing audio chunks:', error);
      this.emitEvent('error', { error: 'Failed to process audio chunks' });
    }
  }

  private async decodeAudioData(data: Uint8Array): Promise<AudioBuffer | null> {
    if (!this.audioContext) return null;

    try {
      const arrayBuffer = data.buffer.slice(
        data.byteOffset,
        data.byteOffset + data.byteLength
      ) as ArrayBuffer;
      return await this.audioContext.decodeAudioData(arrayBuffer);
    } catch (error) {
      logger.warn('Failed to decode standard audio format, attempting PCM conversion:', error);
      return this.convertPCMToAudioBuffer(data);
    }
  }

  private convertPCMToAudioBuffer(data: Uint8Array): AudioBuffer | null {
    if (!this.audioContext) return null;

    try {
      const samples = data.length / 2; // 16-bit samples
      const audioBuffer = this.audioContext.createBuffer(
        this.config.channels,
        samples / this.config.channels,
        this.config.sampleRate
      );

      for (let channel = 0; channel < this.config.channels; channel++) {
        const channelData = audioBuffer.getChannelData(channel);
        for (let i = 0; i < channelData.length; i++) {
          const sampleIndex = i * this.config.channels + channel;
          const sample = data[sampleIndex * 2] | (data[sampleIndex * 2 + 1] << 8);
          channelData[i] = sample < 32768 ? sample / 32768 : (sample - 65536) / 32768;
        }
      }

      return audioBuffer;
    } catch (error) {
      logger.error('Failed to convert PCM data to AudioBuffer:', error);
      this.emitEvent('error', { error: 'Failed to convert PCM data' });
      return null;
    }
  }

  private combineChunks(chunks: AudioChunk[]): Uint8Array {
    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.data.length, 0);
    const combined = new Uint8Array(totalLength);
    let offset = 0;

    for (const chunk of chunks) {
      combined.set(chunk.data, offset);
      offset += chunk.data.length;
    }

    return combined;
  }

  private appendToAudioBuffer(audioBuffer: AudioBuffer): void {
    this.audioBuffers.push(audioBuffer);
    this.updateBufferState();
    this.emitEvent('bufferUpdate', {
      bufferLevel: this.state.bufferLevel,
      totalDuration: this.state.totalDuration,
    });
  }

  private shouldStartPlayback(): boolean {
    return this.state.bufferLevel >= this.config.minBufferThreshold;
  }

  private updateBufferState(): void {
    const totalDuration = this.audioBuffers.reduce((sum, buffer) => sum + buffer.duration, 0);
    this.state.bufferLevel = totalDuration;
    this.state.totalDuration = totalDuration;
  }

  async play(): Promise<void> {
    if (!this.audioContext || !this.gainNode) {
      logger.warn('Cannot play: audio context not ready. Please initialize first.');
      return;
    }

    if (this.audioBuffers.length === 0) {
      logger.warn('Cannot play: no audio buffers available.');
      return;
    }

    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }

    if (this.state.isPlaying) {
      logger.warn('Playback is already in progress.');
      return;
    }

    this.state.isPlaying = true;
    this.state.isPaused = false;
    this.state.isBuffering = false;

    this.playNextBuffer();
    this.emitEvent('playbackStart');
    this.emitEvent('stateChange', this.state);
  }

  private playNextBuffer(): void {
    if (
      !this.audioContext ||
      !this.gainNode ||
      this.currentBufferIndex >= this.audioBuffers.length
    ) {
      this.handlePlaybackEnd();
      return;
    }

    const audioBuffer = this.audioBuffers[this.currentBufferIndex];
    this.sourceNode = this.audioContext.createBufferSource();
    this.sourceNode.buffer = audioBuffer;
    this.sourceNode.connect(this.gainNode);

    this.sourceNode.onended = () => {
      this.currentBufferIndex++;
      if (this.state.isPlaying && !this.state.isPaused) {
        this.playNextBuffer();
      }
    };

    this.sourceNode.start();
  }

  pause(): void {
    if (!this.state.isPlaying) return;

    if (this.sourceNode) {
      this.sourceNode.stop();
      this.sourceNode = null;
    }

    this.state.isPlaying = false;
    this.state.isPaused = true;
    this.emitEvent('stateChange', this.state);
  }

  stop(): void {
    if (this.sourceNode) {
      this.sourceNode.stop();
      this.sourceNode = null;
    }

    this.state.isPlaying = false;
    this.state.isPaused = false;
    this.currentBufferIndex = 0;
    this.emitEvent('stateChange', this.state);
  }

  setVolume(volume: number): void {
    if (this.gainNode) {
      this.gainNode.gain.value = Math.max(0, Math.min(1, volume));
    }
  }

  getState(): StreamingAudioState {
    return { ...this.state };
  }

  reset(): void {
    this.stop();
    this.audioChunks = [];
    this.processedChunks.clear();
    this.audioBuffers = [];
    this.currentBufferIndex = 0;
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    this.state = {
      isPlaying: false,
      isPaused: false,
      bufferLevel: 0,
      totalDuration: 0,
      currentTime: 0,
      isBuffering: false,
    };
    this.emitEvent('stateChange', this.state);
  }

  private handlePlaybackEnd(): void {
    this.state.isPlaying = false;
    this.state.isPaused = false;
    this.emitEvent('playbackEnd');
    this.emitEvent('stateChange', this.state);
  }

  dispose(): void {
    this.reset();
    this.eventListeners.clear();

    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
      this.audioContext = null;
    }

    this.isInitialized = false;
    logger.info('StreamingAudioService disposed.');
  }
}

import { useState, useCallback, useRef } from 'react';
import {
  StreamingAudioService,
  StreamingAudioConfig,
  AudioChunk,
} from '../services/streamingAudioService';

export interface UseAudioPlaybackReturn {
  audioService: StreamingAudioService | null;
  isPlaying: boolean;
  isPaused: boolean;
  volume: number;
  currentTime: number;
  totalDuration: number;
  bufferLevel: number;
  initializeAudioService: (config: StreamingAudioConfig) => Promise<void>;
  playAudio: () => void;
  pauseAudio: () => void;
  stopAudio: () => void;
  setVolume: (volume: number) => void;
  addAudioChunk: (chunk: AudioChunk) => void;
  resetAudio: () => void;
}

export const useAudioPlayback = (): UseAudioPlaybackReturn => {
  const [audioService, setAudioService] = useState<StreamingAudioService | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [volume, setVolumeState] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0);
  const [bufferLevel, setBufferLevel] = useState(0);

  const serviceRef = useRef<StreamingAudioService | null>(null);

  const initializeAudioService = useCallback(async (config: StreamingAudioConfig) => {
    const service = new StreamingAudioService(config);
    await service.initialize();

    setAudioService(service);
    serviceRef.current = service;

    // Set up event listeners
    service.addEventListener('stateChange', () => {
      const state = service.getState();
      setIsPlaying(state.isPlaying);
      setIsPaused(state.isPaused);
      setCurrentTime(state.currentTime);
      setTotalDuration(state.totalDuration);
      setBufferLevel(state.bufferLevel);
    });
  }, []);

  const playAudio = useCallback(() => {
    if (serviceRef.current) {
      serviceRef.current.play();
      setIsPlaying(true);
      setIsPaused(false);
    }
  }, []);

  const pauseAudio = useCallback(() => {
    if (serviceRef.current) {
      serviceRef.current.pause();
      setIsPlaying(false);
      setIsPaused(true);
    }
  }, []);

  const stopAudio = useCallback(() => {
    if (serviceRef.current) {
      serviceRef.current.stop();
      setIsPlaying(false);
      setIsPaused(false);
      setCurrentTime(0);
    }
  }, []);

  const setVolume = useCallback((newVolume: number) => {
    const clampedVolume = Math.max(0, Math.min(1, newVolume));
    setVolumeState(clampedVolume);
    if (serviceRef.current) {
      serviceRef.current.setVolume(clampedVolume);
    }
  }, []);

  const addAudioChunk = useCallback((chunk: AudioChunk) => {
    if (serviceRef.current) {
      serviceRef.current.addChunk(chunk);
      const state = serviceRef.current.getState();
      setBufferLevel(state.bufferLevel);
    }
  }, []);

  const resetAudio = useCallback(() => {
    if (serviceRef.current) {
      serviceRef.current.reset();
      setIsPlaying(false);
      setIsPaused(false);
      setCurrentTime(0);
      setTotalDuration(0);
      setBufferLevel(0);
    }
  }, []);

  return {
    audioService,
    isPlaying,
    isPaused,
    volume,
    currentTime,
    totalDuration,
    bufferLevel,
    initializeAudioService,
    playAudio,
    pauseAudio,
    stopAudio,
    setVolume,
    addAudioChunk,
    resetAudio,
  };
};

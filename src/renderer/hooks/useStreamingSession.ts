import { useState, useCallback } from 'react';
import { StreamingSession, StreamingSessionStatus } from '../types/streamingTTS';

export interface UseStreamingSessionReturn {
  session: StreamingSession;
  startSession: (text: string, voice: string) => void;
  updateSessionStatus: (status: StreamingSessionStatus) => void;
  updateSessionProgress: (chunksReceived: number, totalChunks?: number) => void;
  handleSessionError: (error: string) => void;
  resetSession: () => void;
}

export const useStreamingSession = (): UseStreamingSessionReturn => {
  const generateSessionId = useCallback(() => {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }, []);

  const [session, setSession] = useState<StreamingSession>({
    id: '',
    status: 'idle',
    text: '',
    voice: '',
    chunksReceived: 0,
    totalChunks: 0,
    startTime: 0,
    error: null,
  });

  const startSession = useCallback(
    (text: string, voice: string) => {
      const newSessionId = generateSessionId();
      setSession({
        id: newSessionId,
        status: 'starting',
        text,
        voice,
        chunksReceived: 0,
        totalChunks: 0,
        startTime: Date.now(),
        error: null,
      });
    },
    [generateSessionId]
  );

  const updateSessionStatus = useCallback((status: StreamingSessionStatus) => {
    setSession((prev) => ({
      ...prev,
      status,
    }));
  }, []);

  const updateSessionProgress = useCallback((chunksReceived: number, totalChunks?: number) => {
    setSession((prev) => ({
      ...prev,
      chunksReceived,
      totalChunks: totalChunks ?? prev.totalChunks,
    }));
  }, []);

  const handleSessionError = useCallback((error: string) => {
    setSession((prev) => ({
      ...prev,
      status: 'error',
      error,
    }));
  }, []);

  const resetSession = useCallback(() => {
    setSession({
      id: '',
      status: 'idle',
      text: '',
      voice: '',
      chunksReceived: 0,
      totalChunks: 0,
      startTime: 0,
      error: null,
    });
  }, []);

  return {
    session,
    startSession,
    updateSessionStatus,
    updateSessionProgress,
    handleSessionError,
    resetSession,
  };
};

import { BrowserWindow } from 'electron';
import { TTSEngine } from './ttsEngine';
import { logger } from '../utils/logger';

export interface StreamingChunk {
  data: Uint8Array;
  sequenceId: number;
  timestamp: number;
  isLast?: boolean;
  metadata?: {
    provider: string;
    voiceId?: string;
    format?: string;
    sampleRate?: number;
    channels?: number;
  };
}

export interface StreamingSession {
  id: string;
  paused: boolean;
  cancelled: boolean;
  startTime: number;
  totalChunks: number;
  processedChunks: number;
  errorCount: number;
  lastChunkTime: number;
  retryAttempts: number;
  maxRetries: number;
}

export interface StreamingConfig {
  maxRetries: number;
  retryDelay: number;
  chunkTimeout: number;
  maxConcurrentStreams: number;
  bufferSize: number;
  enableErrorRecovery: boolean;
}

const DEFAULT_CONFIG: StreamingConfig = {
  maxRetries: 3,
  retryDelay: 1000,
  chunkTimeout: 5000,
  maxConcurrentStreams: 5,
  bufferSize: 64 * 1024, // 64KB
  enableErrorRecovery: true,
};

export class EnhancedStreamingService {
  private sessions = new Map<string, StreamingSession>();
  private config: StreamingConfig;

  constructor(
    private mainWindow: BrowserWindow,
    private ttsEngine: TTSEngine,
    config: Partial<StreamingConfig> = {}
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async startStream(
    text: string,
    options: {
      voiceId?: string;
      language?: string;
      preferred?: string[];
      sessionId?: string;
    }
  ): Promise<{ sessionId: string; started: boolean }> {
    const sessionId = options.sessionId || this.generateSessionId();

    // Check concurrent stream limit
    if (this.sessions.size >= this.config.maxConcurrentStreams) {
      throw new Error('Maximum concurrent streams reached');
    }

    // Create new session
    const session: StreamingSession = {
      id: sessionId,
      paused: false,
      cancelled: false,
      startTime: Date.now(),
      totalChunks: 0,
      processedChunks: 0,
      errorCount: 0,
      lastChunkTime: Date.now(),
      retryAttempts: 0,
      maxRetries: this.config.maxRetries,
    };

    this.sessions.set(sessionId, session);

    // Start streaming in background
    this.processStream(sessionId, text, options).catch((error) => {
      logger.error(`Stream ${sessionId} failed:`, error);
      this.handleStreamError(sessionId, error);
    });

    return { sessionId, started: true };
  }

  pauseStream(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (session && !session.cancelled) {
      session.paused = true;
      this.sendEvent('stream-paused', { sessionId });
      return true;
    }
    return false;
  }

  resumeStream(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (session && !session.cancelled) {
      session.paused = false;
      this.sendEvent('stream-resumed', { sessionId });
      return true;
    }
    return false;
  }

  cancelStream(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.cancelled = true;
      this.sessions.delete(sessionId);
      this.sendEvent('stream-cancelled', { sessionId });
      return true;
    }
    return false;
  }

  getSessionInfo(sessionId: string): StreamingSession | null {
    return this.sessions.get(sessionId) || null;
  }

  getAllSessions(): StreamingSession[] {
    return Array.from(this.sessions.values());
  }

  private async processStream(
    sessionId: string,
    text: string,
    options: {
      voiceId?: string;
      language?: string;
      preferred?: string[];
    }
  ): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    try {
      let sequenceId = 0;
      let hasStarted = false;

      for await (const chunk of this.ttsEngine.speakStream({
        text,
        language: options.language || 'en',
        ...(options.voiceId ? { voiceId: options.voiceId } : {}),
        ...(options.preferred ? { preferred: options.preferred } : {}),
      })) {
        // Check if session is still valid
        if (!this.sessions.has(sessionId) || session.cancelled) {
          break;
        }

        // Handle pause
        await this.waitForResume(session);

        if (session.cancelled) break;

        // Create enhanced chunk with metadata
        const enhancedChunk: StreamingChunk = {
          data: chunk,
          sequenceId: sequenceId++,
          timestamp: Date.now(),
          metadata: {
            provider: 'unknown', // TODO: Get from TTS engine
            format: 'audio/wav', // TODO: Get actual format
          },
        };

        // Send chunk with retry logic
        await this.sendChunkWithRetry(sessionId, enhancedChunk);

        session.processedChunks++;
        session.lastChunkTime = Date.now();

        if (!hasStarted) {
          hasStarted = true;
          this.sendEvent('stream-started', { sessionId });
        }

        // Check for timeout
        if (Date.now() - session.lastChunkTime > this.config.chunkTimeout) {
          throw new Error('Chunk timeout exceeded');
        }
      }

      // Mark last chunk
      if (session.processedChunks > 0) {
        const lastChunk: StreamingChunk = {
          data: new Uint8Array(0),
          sequenceId: sequenceId,
          timestamp: Date.now(),
          isLast: true,
        };
        await this.sendChunkWithRetry(sessionId, lastChunk);
      }

      this.sendEvent('stream-completed', {
        sessionId,
        totalChunks: session.processedChunks,
        duration: Date.now() - session.startTime,
      });
    } catch (error) {
      await this.handleStreamError(sessionId, error);
    } finally {
      this.sessions.delete(sessionId);
    }
  }

  private async sendChunkWithRetry(sessionId: string, chunk: StreamingChunk): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    let attempts = 0;
    const maxAttempts = this.config.enableErrorRecovery ? this.config.maxRetries : 1;

    while (attempts < maxAttempts) {
      try {
        this.sendEvent('stream-chunk', { sessionId, chunk });
        return;
      } catch (error) {
        attempts++;
        session.errorCount++;

        if (attempts >= maxAttempts) {
          throw error;
        }

        logger.warn(`Chunk send failed (attempt ${attempts}/${maxAttempts}):`, error);
        await this.delay(this.config.retryDelay * attempts);
      }
    }
  }

  private async waitForResume(session: StreamingSession): Promise<void> {
    while (session.paused && !session.cancelled) {
      await this.delay(100);
    }
  }

  private async handleStreamError(sessionId: string, error: unknown): Promise<void> {
    const session = this.sessions.get(sessionId);
    const errorMessage = error instanceof Error ? error.message : String(error);

    logger.error(`Stream ${sessionId} error:`, error);

    if (session && this.config.enableErrorRecovery && session.retryAttempts < session.maxRetries) {
      session.retryAttempts++;
      logger.info(
        `Retrying stream ${sessionId} (attempt ${session.retryAttempts}/${session.maxRetries})`
      );

      await this.delay(this.config.retryDelay * session.retryAttempts);

      // TODO: Implement retry logic for specific error types
      this.sendEvent('stream-retry', {
        sessionId,
        attempt: session.retryAttempts,
        error: errorMessage,
      });
    } else {
      this.sendEvent('stream-error', { sessionId, error: errorMessage });
      this.sessions.delete(sessionId);
    }
  }

  private sendEvent(eventName: string, data: any): void {
    try {
      this.mainWindow.webContents.send(`tts:${eventName}`, data);
    } catch (error) {
      logger.error(`Failed to send event ${eventName}:`, error);
    }
  }

  private generateSessionId(): string {
    return `stream_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // Cleanup methods
  cleanup(): void {
    for (const sessionId of this.sessions.keys()) {
      this.cancelStream(sessionId);
    }
    this.sessions.clear();
  }

  // Statistics and monitoring
  getStats(): {
    activeSessions: number;
    totalChunksProcessed: number;
    totalErrors: number;
    averageChunkTime: number;
  } {
    const sessions = Array.from(this.sessions.values());
    const totalChunks = sessions.reduce((sum, s) => sum + s.processedChunks, 0);
    const totalErrors = sessions.reduce((sum, s) => sum + s.errorCount, 0);
    const totalTime = sessions.reduce((sum, s) => sum + (Date.now() - s.startTime), 0);

    return {
      activeSessions: sessions.length,
      totalChunksProcessed: totalChunks,
      totalErrors,
      averageChunkTime: totalChunks > 0 ? totalTime / totalChunks : 0,
    };
  }
}

import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import { logger } from '../utils/logger';

export interface DebugInfo {
  timestamp: number;
  environment: string;
  version: string;
  platform: string;
  arch: string;
  nodeVersion: string;
  electronVersion: string;
  memory: {
    used: number;
    total: number;
    external: number;
    heapUsed: number;
    heapTotal: number;
  };
  performance: {
    uptime: number;
    cpuUsage: NodeJS.CpuUsage;
  };
  providers: ProviderDebugInfo[];
  cache: CacheDebugInfo;
  database: DatabaseDebugInfo;
  audio: AudioDebugInfo;
}

export interface ProviderDebugInfo {
  name: string;
  status: 'healthy' | 'unhealthy' | 'unknown';
  lastRequest: number | null;
  requestCount: number;
  errorCount: number;
  averageLatency: number;
  capabilities: Record<string, unknown>;
}

export interface CacheDebugInfo {
  enabled: boolean;
  size: number;
  hitRate: number;
  entries: number;
  memoryUsage: number;
}

export interface DatabaseDebugInfo {
  path: string;
  size: number;
  tables: string[];
  connections: number;
  lastBackup: number | null;
}

export interface AudioDebugInfo {
  format: string;
  sampleRate: number;
  channels: number;
  bitRate: number;
  cacheEnabled: boolean;
  activeStreams: number;
}

export interface DebugSession {
  id: string;
  startTime: number;
  endTime?: number;
  events: DebugEvent[];
  metadata: Record<string, unknown>;
}

export interface DebugEvent {
  timestamp: number;
  type: 'info' | 'warning' | 'error' | 'performance';
  category: string;
  message: string;
  data?: Record<string, unknown>;
  stackTrace?: string;
}

export class DebugService {
  private sessions: Map<string, DebugSession> = new Map();
  private currentSession: DebugSession | null = null;
  private debugEnabled: boolean = false;
  private debugLevel: 'basic' | 'detailed' | 'verbose' = 'basic';
  private debugDir: string;

  constructor() {
    this.debugDir = path.join(app.getPath('userData'), 'debug');
    this.ensureDebugDirectory();
    this.initializeDebugMode();
  }

  /**
   * Initialize debug mode based on environment
   */
  private initializeDebugMode(): void {
    const isDevelopment = process.env.NODE_ENV === 'development';
    const debugFlag = process.env.DEBUG_ENABLED === 'true';

    this.debugEnabled = isDevelopment || debugFlag;
    this.debugLevel = (process.env.DEBUG_LEVEL as any) || 'basic';

    if (this.debugEnabled) {
      logger.info('Debug mode enabled', { level: this.debugLevel });
      this.startSession('main');
    }
  }

  /**
   * Ensure debug directory exists
   */
  private ensureDebugDirectory(): void {
    if (!fs.existsSync(this.debugDir)) {
      fs.mkdirSync(this.debugDir, { recursive: true });
    }
  }

  /**
   * Start a new debug session
   */
  startSession(sessionId: string, metadata: Record<string, unknown> = {}): void {
    const session: DebugSession = {
      id: sessionId,
      startTime: Date.now(),
      events: [],
      metadata,
    };

    this.sessions.set(sessionId, session);
    this.currentSession = session;

    this.logEvent('info', 'debug', `Debug session started: ${sessionId}`, metadata);
  }

  /**
   * End a debug session
   */
  endSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.endTime = Date.now();
      this.logEvent('info', 'debug', `Debug session ended: ${sessionId}`);

      if (this.currentSession?.id === sessionId) {
        this.currentSession = null;
      }
    }
  }

  /**
   * Log a debug event
   */
  logEvent(
    type: DebugEvent['type'],
    category: string,
    message: string,
    data?: Record<string, unknown>,
    includeStack: boolean = false
  ): void {
    if (!this.debugEnabled || !this.currentSession) {
      return;
    }

    const event: DebugEvent = {
      timestamp: Date.now(),
      type,
      category,
      message,
      ...(data && { data }),
    };

    if (includeStack && type === 'error') {
      const stack = new Error().stack;
      if (stack) {
        event.stackTrace = stack;
      }
    }

    this.currentSession.events.push(event);

    // Log to console in development
    if (process.env.NODE_ENV === 'development') {
      const logMethod = type === 'error' ? 'error' : type === 'warning' ? 'warn' : 'info';
      logger[logMethod](`[DEBUG:${category}] ${message}`, data);
    }
  }

  /**
   * Get comprehensive debug information
   */
  async getDebugInfo(): Promise<DebugInfo> {
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();

    return {
      timestamp: Date.now(),
      environment: process.env.NODE_ENV || 'unknown',
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      electronVersion: process.versions.electron || 'unknown',
      memory: {
        used: memoryUsage.rss,
        total: memoryUsage.rss + memoryUsage.external,
        external: memoryUsage.external,
        heapUsed: memoryUsage.heapUsed,
        heapTotal: memoryUsage.heapTotal,
      },
      performance: {
        uptime: process.uptime(),
        cpuUsage,
      },
      providers: await this.getProviderDebugInfo(),
      cache: await this.getCacheDebugInfo(),
      database: await this.getDatabaseDebugInfo(),
      audio: await this.getAudioDebugInfo(),
    };
  }

  /**
   * Get provider debug information
   */
  private async getProviderDebugInfo(): Promise<ProviderDebugInfo[]> {
    // This would integrate with the provider system
    // For now, return mock data
    return [
      {
        name: 'elevenlabs',
        status: 'healthy',
        lastRequest: Date.now() - 30000,
        requestCount: 150,
        errorCount: 2,
        averageLatency: 1200,
        capabilities: { streaming: true, voices: 25 },
      },
      {
        name: 'huggingface',
        status: 'healthy',
        lastRequest: Date.now() - 60000,
        requestCount: 75,
        errorCount: 0,
        averageLatency: 2500,
        capabilities: { streaming: false, voices: 10 },
      },
    ];
  }

  /**
   * Get cache debug information
   */
  private async getCacheDebugInfo(): Promise<CacheDebugInfo> {
    // This would integrate with the cache system
    return {
      enabled: true,
      size: 1024 * 1024 * 50, // 50MB
      hitRate: 0.85,
      entries: 1250,
      memoryUsage: 1024 * 1024 * 45, // 45MB
    };
  }

  /**
   * Get database debug information
   */
  private async getDatabaseDebugInfo(): Promise<DatabaseDebugInfo> {
    // This would integrate with the database system
    const dbPath = path.join(app.getPath('userData'), 'app.db');
    let size = 0;

    try {
      if (fs.existsSync(dbPath)) {
        size = fs.statSync(dbPath).size;
      }
    } catch (error) {
      // Ignore errors
    }

    return {
      path: dbPath,
      size,
      tables: ['settings', 'cache', 'audio_files', 'providers'],
      connections: 1,
      lastBackup: Date.now() - 86400000, // 24 hours ago
    };
  }

  /**
   * Get audio debug information
   */
  private async getAudioDebugInfo(): Promise<AudioDebugInfo> {
    // This would integrate with the audio system
    return {
      format: 'mp3',
      sampleRate: 44100,
      channels: 2,
      bitRate: 128,
      cacheEnabled: true,
      activeStreams: 0,
    };
  }

  /**
   * Export debug session to file
   */
  exportSession(sessionId: string): string {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    const filename = `debug-session-${sessionId}-${Date.now()}.json`;
    const filepath = path.join(this.debugDir, filename);

    const exportData = {
      session,
      debugInfo: null as DebugInfo | null,
      exportTime: Date.now(),
    };

    // Include current debug info if session is active
    if (session.endTime === undefined) {
      this.getDebugInfo().then((debugInfo) => {
        exportData.debugInfo = debugInfo;
        fs.writeFileSync(filepath, JSON.stringify(exportData, null, 2));
      });
    } else {
      fs.writeFileSync(filepath, JSON.stringify(exportData, null, 2));
    }

    return filepath;
  }

  /**
   * Get all debug sessions
   */
  getSessions(): DebugSession[] {
    return Array.from(this.sessions.values());
  }

  /**
   * Get specific debug session
   */
  getSession(sessionId: string): DebugSession | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Clear old debug sessions
   */
  clearOldSessions(maxAge: number = 86400000): void {
    // 24 hours default
    const cutoff = Date.now() - maxAge;

    for (const [sessionId, session] of this.sessions.entries()) {
      if (session.endTime && session.endTime < cutoff) {
        this.sessions.delete(sessionId);
      }
    }
  }

  /**
   * Generate debug report
   */
  async generateReport(): Promise<string> {
    const debugInfo = await this.getDebugInfo();
    const sessions = this.getSessions();

    const report = {
      generatedAt: Date.now(),
      debugInfo,
      sessions: sessions.slice(-10), // Last 10 sessions
      summary: {
        totalSessions: sessions.length,
        activeSessions: sessions.filter((s) => !s.endTime).length,
        totalEvents: sessions.reduce((sum, s) => sum + s.events.length, 0),
        errorEvents: sessions.reduce(
          (sum, s) => sum + s.events.filter((e) => e.type === 'error').length,
          0
        ),
      },
    };

    const filename = `debug-report-${Date.now()}.json`;
    const filepath = path.join(this.debugDir, filename);

    fs.writeFileSync(filepath, JSON.stringify(report, null, 2));

    return filepath;
  }

  /**
   * Enable/disable debug mode
   */
  setDebugEnabled(enabled: boolean): void {
    this.debugEnabled = enabled;

    if (enabled && !this.currentSession) {
      this.startSession('manual');
    } else if (!enabled && this.currentSession) {
      this.endSession(this.currentSession.id);
    }
  }

  /**
   * Set debug level
   */
  setDebugLevel(level: 'basic' | 'detailed' | 'verbose'): void {
    this.debugLevel = level;
    this.logEvent('info', 'debug', `Debug level changed to: ${level}`);
  }

  /**
   * Get debug status
   */
  getStatus(): {
    enabled: boolean;
    level: string;
    currentSession: string | null;
    totalSessions: number;
    debugDir: string;
  } {
    return {
      enabled: this.debugEnabled,
      level: this.debugLevel,
      currentSession: this.currentSession?.id || null,
      totalSessions: this.sessions.size,
      debugDir: this.debugDir,
    };
  }

  /**
   * Performance timing utility
   */
  time(label: string): () => void {
    const start = process.hrtime.bigint();

    return () => {
      const end = process.hrtime.bigint();
      const duration = Number(end - start) / 1000000; // Convert to milliseconds

      this.logEvent('performance', 'timing', `${label}: ${duration.toFixed(2)}ms`, {
        label,
        duration,
        start: Number(start),
        end: Number(end),
      });
    };
  }

  /**
   * Memory snapshot utility
   */
  memorySnapshot(label: string): void {
    const memory = process.memoryUsage();

    this.logEvent('performance', 'memory', `Memory snapshot: ${label}`, {
      label,
      ...memory,
      timestamp: Date.now(),
    });
  }

  /**
   * Cleanup debug files
   */
  cleanup(maxAge: number = 604800000): void {
    // 7 days default
    const cutoff = Date.now() - maxAge;

    try {
      const files = fs.readdirSync(this.debugDir);

      for (const file of files) {
        const filepath = path.join(this.debugDir, file);
        const stats = fs.statSync(filepath);

        if (stats.mtime.getTime() < cutoff) {
          fs.unlinkSync(filepath);
        }
      }
    } catch (error) {
      logger.error('Failed to cleanup debug files', { error });
    }
  }
}

export default DebugService;

import { logger } from '../utils/logger';
import { app } from 'electron';
import * as fs from 'fs/promises';
import * as path from 'path';

export interface AuditEvent {
  id: string;
  timestamp: Date;
  eventType: AuditEventType;
  userId?: string;
  sessionId?: string;
  source: string;
  action: string;
  resource?: string;
  details: Record<string, unknown>;
  severity: AuditSeverity;
  outcome: AuditOutcome;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

export enum AuditEventType {
  AUTHENTICATION = 'authentication',
  AUTHORIZATION = 'authorization',
  DATA_ACCESS = 'data_access',
  DATA_MODIFICATION = 'data_modification',
  SYSTEM_EVENT = 'system_event',
  SECURITY_EVENT = 'security_event',
  TTS_REQUEST = 'tts_request',
  CONFIGURATION_CHANGE = 'configuration_change',
  ERROR = 'error',
}

export enum AuditSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum AuditOutcome {
  SUCCESS = 'success',
  FAILURE = 'failure',
  PARTIAL = 'partial',
  UNKNOWN = 'unknown',
}

interface AuditEventInput {
  eventType: AuditEventType;
  source: string;
  action: string;
  resource?: string;
  details: Record<string, unknown>;
  severity: AuditSeverity;
  outcome: AuditOutcome;
  userId?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

export class AuditService {
  private static instance: AuditService;
  private auditLogPath: string;
  private sessionId: string;
  private eventQueue: AuditEvent[] = [];
  private isFlushingQueue = false;
  private readonly maxQueueSize = 100;
  private readonly flushInterval = 5000;
  private flushTimer: NodeJS.Timeout | undefined;

  private constructor() {
    this.sessionId = this.generateSessionId();

    // Handle test environment where app might not be available
    try {
      this.auditLogPath = path.join(app.getPath('userData'), 'logs', 'audit.log');
    } catch (error) {
      // Fallback for test environment
      this.auditLogPath = path.join('/tmp', 'test-audit.log');
    }

    this.initializeAuditLog();
    this.startPeriodicFlush();
  }

  static getInstance(): AuditService {
    if (!AuditService.instance) {
      AuditService.instance = new AuditService();
    }
    return AuditService.instance;
  }

  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private async initializeAuditLog(): Promise<void> {
    try {
      const logDir = path.dirname(this.auditLogPath);
      await fs.mkdir(logDir, { recursive: true });

      await this.logEvent({
        eventType: AuditEventType.SYSTEM_EVENT,
        source: 'audit_service',
        action: 'session_start',
        details: { sessionId: this.sessionId },
        severity: AuditSeverity.LOW,
        outcome: AuditOutcome.SUCCESS,
      });
    } catch (error) {
      logger.error('Failed to initialize audit log:', error);
    }
  }

  private startPeriodicFlush(): void {
    // Don't start timers in test environment
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    this.flushTimer = setInterval(() => {
      this.flushQueue();
    }, this.flushInterval);
  }

  async logEvent(eventData: AuditEventInput): Promise<void> {
    const event: AuditEvent = {
      id: this.generateEventId(),
      timestamp: new Date(),
      sessionId: this.sessionId,
      ...eventData,
    };

    this.eventQueue.push(event);

    if (event.severity === AuditSeverity.CRITICAL) {
      await this.flushQueue();
    } else if (this.eventQueue.length >= this.maxQueueSize) {
      await this.flushQueue();
    }
  }

  private async flushQueue(): Promise<void> {
    if (this.isFlushingQueue || this.eventQueue.length === 0) {
      return;
    }

    this.isFlushingQueue = true;
    const eventsToFlush = [...this.eventQueue];
    this.eventQueue = [];

    try {
      const logEntries = eventsToFlush.map((event) => JSON.stringify(event)).join('\n') + '\n';
      await fs.appendFile(this.auditLogPath, logEntries, 'utf8');
    } catch (error) {
      logger.error('Failed to flush audit events:', error);
      this.eventQueue.unshift(...eventsToFlush);
    } finally {
      this.isFlushingQueue = false;
    }
  }

  private generateEventId(): string {
    return `audit_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  async logTTSRequest(
    text: string,
    voiceId?: string,
    provider?: string,
    outcome: AuditOutcome = AuditOutcome.SUCCESS
  ): Promise<void> {
    const eventData: AuditEventInput = {
      eventType: AuditEventType.TTS_REQUEST,
      source: 'tts_engine',
      action: 'synthesize',
      details: {
        textLength: text.length,
        voiceId,
        provider,
      },
      severity: AuditSeverity.LOW,
      outcome,
    };

    if (provider) {
      eventData.resource = provider;
    }

    await this.logEvent(eventData);
  }

  async logSecurityEvent(
    action: string,
    details: Record<string, unknown>,
    severity: AuditSeverity = AuditSeverity.HIGH
  ): Promise<void> {
    await this.logEvent({
      eventType: AuditEventType.SECURITY_EVENT,
      source: 'security_service',
      action,
      details,
      severity,
      outcome: AuditOutcome.SUCCESS,
    });
  }

  async logValidationFailure(field: string, value: unknown, reason: string): Promise<void> {
    await this.logEvent({
      eventType: AuditEventType.SECURITY_EVENT,
      source: 'validation_service',
      action: 'validation_failure',
      details: {
        field,
        value:
          typeof value === 'string' ? value.substring(0, 100) : String(value).substring(0, 100),
        reason,
      },
      severity: AuditSeverity.MEDIUM,
      outcome: AuditOutcome.FAILURE,
    });
  }

  async logConfigurationChange(
    setting: string,
    oldValue: unknown,
    newValue: unknown
  ): Promise<void> {
    await this.logEvent({
      eventType: AuditEventType.CONFIGURATION_CHANGE,
      source: 'settings_service',
      action: 'setting_change',
      resource: setting,
      details: {
        setting,
        oldValue,
        newValue,
      },
      severity: AuditSeverity.MEDIUM,
      outcome: AuditOutcome.SUCCESS,
    });
  }

  async logError(
    source: string,
    action: string,
    error: Error,
    severity: AuditSeverity = AuditSeverity.HIGH
  ): Promise<void> {
    await this.logEvent({
      eventType: AuditEventType.ERROR,
      source,
      action,
      details: {
        errorMessage: error.message,
        errorStack: error.stack,
        errorName: error.name,
      },
      severity,
      outcome: AuditOutcome.FAILURE,
    });
  }

  async logDataAccess(
    resource: string,
    action: string,
    details?: Record<string, unknown>
  ): Promise<void> {
    await this.logEvent({
      eventType: AuditEventType.DATA_ACCESS,
      source: 'data_service',
      action,
      resource,
      details: details || {},
      severity: AuditSeverity.LOW,
      outcome: AuditOutcome.SUCCESS,
    });
  }

  async getAuditLogs(
    startDate?: Date,
    endDate?: Date,
    eventType?: AuditEventType
  ): Promise<AuditEvent[]> {
    try {
      const logContent = await fs.readFile(this.auditLogPath, 'utf8');
      const lines = logContent.split('\n').filter((line) => line.trim());

      let events = lines
        .map((line) => {
          try {
            return JSON.parse(line) as AuditEvent;
          } catch {
            return null;
          }
        })
        .filter((event) => event !== null) as AuditEvent[];

      if (startDate) {
        events = events.filter((event) => new Date(event.timestamp) >= startDate);
      }
      if (endDate) {
        events = events.filter((event) => new Date(event.timestamp) <= endDate);
      }
      if (eventType) {
        events = events.filter((event) => event.eventType === eventType);
      }

      return events;
    } catch (error) {
      logger.error('Failed to read audit logs:', error);
      return [];
    }
  }

  async cleanup(): Promise<void> {
    try {
      if (this.flushTimer) {
        clearInterval(this.flushTimer);
        this.flushTimer = undefined;
      }
      await this.flushQueue();
      await this.logEvent({
        eventType: AuditEventType.SYSTEM_EVENT,
        source: 'AuditService',
        action: 'cleanup',
        details: { queueSize: this.eventQueue.length },
        severity: AuditSeverity.LOW,
        outcome: AuditOutcome.SUCCESS,
      });
    } catch (error) {
      logger.error('Failed to cleanup audit service:', error);
    }
  }
}

export default AuditService;

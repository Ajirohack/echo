import { DatabaseService } from './databaseService';
import { logger } from '../utils/logger';
import { EventEmitter } from 'events';
import {
  PerformanceMetric,
  AggregatedMetrics,
  MetricsQuery,
  PerformanceAlert,
  AlertThresholds,
} from '../../shared/types/metrics';

export class EnhancedPerformanceMetrics extends EventEmitter {
  private alerts = new Map<string, PerformanceAlert>();
  private alertThresholds: AlertThresholds = {
    highLatencyMs: 5000,
    highErrorRatePercent: 10,
    lowThroughputRpm: 5,
    consecutiveFailures: 5,
  };

  constructor(private databaseService: DatabaseService) {
    super();
    this.initializeDatabase();
  }

  /**
   * Initialize database tables for metrics storage
   */
  private async initializeDatabase(): Promise<void> {
    try {
      const createMetricsTable = this.databaseService.prepare(`
        CREATE TABLE IF NOT EXISTS performance_metrics (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          provider_id TEXT NOT NULL,
          request_id TEXT NOT NULL,
          operation TEXT NOT NULL,
          start_time DATETIME NOT NULL,
          end_time DATETIME NOT NULL,
          duration INTEGER NOT NULL,
          success BOOLEAN NOT NULL,
          error_message TEXT,
          request_size INTEGER,
          response_size INTEGER,
          voice_id TEXT,
          language TEXT,
          model TEXT,
          quality TEXT,
          metadata TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      createMetricsTable.run();

      const createAlertsTable = this.databaseService.prepare(`
        CREATE TABLE IF NOT EXISTS performance_alerts (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          provider_id TEXT NOT NULL,
          severity TEXT NOT NULL,
          message TEXT NOT NULL,
          value REAL NOT NULL,
          threshold REAL NOT NULL,
          timestamp DATETIME NOT NULL,
          resolved BOOLEAN DEFAULT FALSE,
          resolved_at DATETIME
        )
      `);
      createAlertsTable.run();

      // Create indexes
      const createIndexes = [
        'CREATE INDEX IF NOT EXISTS idx_provider_time ON performance_metrics (provider_id, start_time)',
        'CREATE INDEX IF NOT EXISTS idx_operation ON performance_metrics (operation)',
        'CREATE INDEX IF NOT EXISTS idx_success ON performance_metrics (success)',
        'CREATE INDEX IF NOT EXISTS idx_provider_alerts ON performance_alerts (provider_id, resolved)',
        'CREATE INDEX IF NOT EXISTS idx_timestamp ON performance_alerts (timestamp)',
      ];

      createIndexes.forEach((indexSql) => {
        this.databaseService.prepare(indexSql).run();
      });

      logger.info('Performance metrics database initialized');
    } catch (error) {
      logger.error('Failed to initialize performance metrics database:', error);
      throw error;
    }
  }

  /**
   * Record a performance metric
   */
  public async recordMetric(metric: Omit<PerformanceMetric, 'id' | 'createdAt'>): Promise<void> {
    try {
      const metadataJson = metric.metadata ? JSON.stringify(metric.metadata) : null;

      const insertStmt = this.databaseService.prepare(
        `INSERT INTO performance_metrics (
          provider_id, request_id, operation, start_time, end_time, duration,
          success, error_message, request_size, response_size, voice_id,
          language, model, quality, metadata
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      insertStmt.run(
        metric.providerId,
        metric.requestId,
        metric.operation,
        metric.startTime.toISOString(),
        metric.endTime.toISOString(),
        metric.duration,
        metric.success ? 1 : 0,
        metric.errorMessage || null,
        metric.requestSize || null,
        metric.responseSize || null,
        metric.voiceId || null,
        metric.language || null,
        metric.model || null,
        metric.quality || null,
        metadataJson
      );

      // Check for performance alerts
      await this.checkPerformanceAlerts(metric.providerId);

      this.emit('metric-recorded', metric);
    } catch (error) {
      logger.error('Failed to record performance metric:', error);
      throw error;
    }
  }

  /**
   * Query performance metrics
   */
  public async queryMetrics(query: MetricsQuery): Promise<PerformanceMetric[]> {
    try {
      let sql = 'SELECT * FROM performance_metrics WHERE 1=1';
      const params: any[] = [];

      if (query.providerId) {
        sql += ' AND provider_id = ?';
        params.push(query.providerId);
      }

      if (query.operation) {
        sql += ' AND operation = ?';
        params.push(query.operation);
      }

      if (query.startTime) {
        sql += ' AND start_time >= ?';
        params.push(query.startTime.toISOString());
      }

      if (query.endTime) {
        sql += ' AND end_time <= ?';
        params.push(query.endTime.toISOString());
      }

      if (query.success !== undefined) {
        sql += ' AND success = ?';
        params.push(query.success ? 1 : 0);
      }

      if (query.voiceId) {
        sql += ' AND voice_id = ?';
        params.push(query.voiceId);
      }

      if (query.language) {
        sql += ' AND language = ?';
        params.push(query.language);
      }

      sql += ' ORDER BY start_time DESC';

      if (query.limit) {
        sql += ' LIMIT ?';
        params.push(query.limit);
      }

      if (query.offset) {
        sql += ' OFFSET ?';
        params.push(query.offset);
      }

      const stmt = this.databaseService.prepare(sql);
      const rows = stmt.all(...params);

      return rows.map((row: any) => ({
        id: row.id,
        providerId: row.provider_id,
        requestId: row.request_id,
        operation: row.operation,
        startTime: new Date(row.start_time),
        endTime: new Date(row.end_time),
        duration: row.duration,
        success: Boolean(row.success),
        errorMessage: row.error_message,
        requestSize: row.request_size,
        responseSize: row.response_size,
        voiceId: row.voice_id,
        language: row.language,
        model: row.model,
        quality: row.quality,
        metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
        createdAt: new Date(row.created_at),
      }));
    } catch (error) {
      logger.error('Failed to query performance metrics:', error);
      throw error;
    }
  }

  /**
   * Get aggregated metrics for a provider and time range
   */
  public async getAggregatedMetrics(
    providerId: string,
    startTime: Date,
    endTime: Date
  ): Promise<AggregatedMetrics> {
    try {
      const metrics = await this.queryMetrics({
        providerId,
        startTime,
        endTime,
      });

      if (metrics.length === 0) {
        return this.createEmptyAggregatedMetrics(providerId, startTime, endTime);
      }

      const successfulRequests = metrics.filter((m) => m.success);
      const failedRequests = metrics.filter((m) => !m.success);
      const durations = metrics.map((m) => m.duration).sort((a, b) => a - b);

      // Calculate percentiles
      const p95Index = Math.floor(durations.length * 0.95);
      const p99Index = Math.floor(durations.length * 0.99);
      const medianIndex = Math.floor(durations.length * 0.5);

      // Calculate throughput (requests per minute)
      const timeRangeMinutes = (endTime.getTime() - startTime.getTime()) / (1000 * 60);
      const throughput = timeRangeMinutes > 0 ? metrics.length / timeRangeMinutes : 0;

      // Error breakdown
      const errorBreakdown: Record<string, number> = {};
      failedRequests.forEach((metric) => {
        const error = metric.errorMessage || 'Unknown error';
        errorBreakdown[error] = (errorBreakdown[error] || 0) + 1;
      });

      // Operation breakdown
      const operationBreakdown: Record<string, number> = {};
      metrics.forEach((metric) => {
        operationBreakdown[metric.operation] = (operationBreakdown[metric.operation] || 0) + 1;
      });

      // Voice usage
      const voiceUsage: Record<string, number> = {};
      metrics.forEach((metric) => {
        if (metric.voiceId) {
          voiceUsage[metric.voiceId] = (voiceUsage[metric.voiceId] || 0) + 1;
        }
      });

      // Language usage
      const languageUsage: Record<string, number> = {};
      metrics.forEach((metric) => {
        if (metric.language) {
          languageUsage[metric.language] = (languageUsage[metric.language] || 0) + 1;
        }
      });

      const totalCharacters = metrics.reduce((sum, m) => sum + (m.requestSize || 0), 0);

      return {
        providerId,
        timeRange: { start: startTime, end: endTime },
        totalRequests: metrics.length,
        successfulRequests: successfulRequests.length,
        failedRequests: failedRequests.length,
        successRate: (successfulRequests.length / metrics.length) * 100,
        averageResponseTime: durations.reduce((sum, d) => sum + d, 0) / durations.length,
        medianResponseTime: durations[medianIndex] || 0,
        p95ResponseTime: durations[p95Index] || 0,
        p99ResponseTime: durations[p99Index] || 0,
        minResponseTime: Math.min(...durations),
        maxResponseTime: Math.max(...durations),
        totalCharactersProcessed: totalCharacters,
        averageCharactersPerRequest: totalCharacters / metrics.length,
        throughput,
        errorBreakdown,
        operationBreakdown,
        voiceUsage,
        languageUsage,
      };
    } catch (error) {
      logger.error('Failed to get aggregated metrics:', error);
      throw error;
    }
  }

  /**
   * Check for performance alerts
   */
  private async checkPerformanceAlerts(providerId: string): Promise<void> {
    try {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

      const recentMetrics = await this.queryMetrics({
        providerId,
        startTime: oneHourAgo,
        endTime: now,
      });

      if (recentMetrics.length === 0) {
        return;
      }

      // Check high latency
      const averageLatency =
        recentMetrics.reduce((sum, m) => sum + m.duration, 0) / recentMetrics.length;
      if (averageLatency > this.alertThresholds.highLatencyMs) {
        await this.createAlert({
          type: 'high_latency',
          providerId,
          severity: 'high',
          message: `High average latency detected: ${averageLatency.toFixed(0)}ms`,
          value: averageLatency,
          threshold: this.alertThresholds.highLatencyMs,
        });
      }

      // Check error rate
      const failedRequests = recentMetrics.filter((m) => !m.success).length;
      const errorRate = (failedRequests / recentMetrics.length) * 100;
      if (errorRate > this.alertThresholds.highErrorRatePercent) {
        await this.createAlert({
          type: 'high_error_rate',
          providerId,
          severity: 'critical',
          message: `High error rate detected: ${errorRate.toFixed(1)}%`,
          value: errorRate,
          threshold: this.alertThresholds.highErrorRatePercent,
        });
      }

      // Check throughput
      const throughput = recentMetrics.length / 60; // requests per minute
      if (throughput < this.alertThresholds.lowThroughputRpm) {
        await this.createAlert({
          type: 'low_throughput',
          providerId,
          severity: 'medium',
          message: `Low throughput detected: ${throughput.toFixed(1)} RPM`,
          value: throughput,
          threshold: this.alertThresholds.lowThroughputRpm,
        });
      }

      // Check consecutive failures
      const recentFailures = recentMetrics
        .slice(0, this.alertThresholds.consecutiveFailures)
        .every((m) => !m.success);
      if (recentFailures && recentMetrics.length >= this.alertThresholds.consecutiveFailures) {
        await this.createAlert({
          type: 'provider_down',
          providerId,
          severity: 'critical',
          message: `Provider appears to be down: ${this.alertThresholds.consecutiveFailures} consecutive failures`,
          value: this.alertThresholds.consecutiveFailures,
          threshold: this.alertThresholds.consecutiveFailures,
        });
      }
    } catch (error) {
      logger.error('Failed to check performance alerts:', error);
    }
  }

  /**
   * Create a performance alert
   */
  private async createAlert(
    alertData: Omit<PerformanceAlert, 'id' | 'timestamp' | 'resolved'>
  ): Promise<void> {
    const alertId = `${alertData.type}_${alertData.providerId}_${Date.now()}`;
    const alert: PerformanceAlert = {
      id: alertId,
      timestamp: new Date(),
      resolved: false,
      ...alertData,
    };

    try {
      const insertStmt = this.databaseService.prepare(
        `INSERT INTO performance_alerts (
          id, type, provider_id, severity, message, value, threshold, timestamp, resolved
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      insertStmt.run(
        alert.id,
        alert.type,
        alert.providerId,
        alert.severity,
        alert.message,
        alert.value,
        alert.threshold,
        alert.timestamp.toISOString(),
        alert.resolved ? 1 : 0
      );

      this.alerts.set(alertId, alert);
      this.emit('alert-created', alert);
      logger.warn(`Performance alert created: ${alert.message}`);
    } catch (error) {
      logger.error('Failed to create performance alert:', error);
    }
  }

  /**
   * Get active alerts
   */
  public async getActiveAlerts(providerId?: string): Promise<PerformanceAlert[]> {
    try {
      let sql = 'SELECT * FROM performance_alerts WHERE resolved = 0';
      const params: any[] = [];

      if (providerId) {
        sql += ' AND provider_id = ?';
        params.push(providerId);
      }

      sql += ' ORDER BY timestamp DESC';

      const stmt = this.databaseService.prepare(sql);
      const rows = stmt.all(...params);

      return rows.map((row: any) => {
        const alert: PerformanceAlert = {
          id: row.id,
          type: row.type,
          providerId: row.provider_id,
          severity: row.severity,
          message: row.message,
          value: row.value,
          threshold: row.threshold,
          timestamp: new Date(row.timestamp),
          resolved: Boolean(row.resolved),
        };

        if (row.resolved_at) {
          alert.resolvedAt = new Date(row.resolved_at);
        }

        return alert;
      });
    } catch (error) {
      logger.error('Failed to get active alerts:', error);
      throw error;
    }
  }

  /**
   * Resolve an alert
   */
  public async resolveAlert(alertId: string): Promise<void> {
    try {
      const resolvedAt = new Date();
      const updateStmt = this.databaseService.prepare(
        'UPDATE performance_alerts SET resolved = 1, resolved_at = ? WHERE id = ?'
      );
      updateStmt.run(resolvedAt.toISOString(), alertId);

      const alert = this.alerts.get(alertId);
      if (alert) {
        alert.resolved = true;
        alert.resolvedAt = resolvedAt;
        this.emit('alert-resolved', alert);
      }

      logger.info(`Performance alert resolved: ${alertId}`);
    } catch (error) {
      logger.error('Failed to resolve performance alert:', error);
      throw error;
    }
  }

  /**
   * Update alert thresholds
   */
  public updateAlertThresholds(thresholds: Partial<AlertThresholds>): void {
    this.alertThresholds = { ...this.alertThresholds, ...thresholds };
    logger.info('Alert thresholds updated:', this.alertThresholds);
  }

  /**
   * Clean up old metrics (older than specified days)
   */
  public async cleanupOldMetrics(daysToKeep: number = 30): Promise<number> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

      const deleteStmt = this.databaseService.prepare(
        'DELETE FROM performance_metrics WHERE created_at < ?'
      );
      const result = deleteStmt.run(cutoffDate.toISOString());

      const deletedCount = (result as any).changes || 0;
      logger.info(`Cleaned up ${deletedCount} old performance metrics`);
      return deletedCount;
    } catch (error) {
      logger.error('Failed to cleanup old metrics:', error);
      throw error;
    }
  }

  /**
   * Create empty aggregated metrics structure
   */
  private createEmptyAggregatedMetrics(
    providerId: string,
    startTime: Date,
    endTime: Date
  ): AggregatedMetrics {
    return {
      providerId,
      timeRange: { start: startTime, end: endTime },
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      successRate: 0,
      averageResponseTime: 0,
      medianResponseTime: 0,
      p95ResponseTime: 0,
      p99ResponseTime: 0,
      minResponseTime: 0,
      maxResponseTime: 0,
      totalCharactersProcessed: 0,
      averageCharactersPerRequest: 0,
      throughput: 0,
      errorBreakdown: {},
      operationBreakdown: {},
      voiceUsage: {},
      languageUsage: {},
    };
  }
}

export default EnhancedPerformanceMetrics;

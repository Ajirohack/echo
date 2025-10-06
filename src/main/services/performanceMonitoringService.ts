import { DatabaseService } from './databaseService';
import { logger } from '../utils/logger';
import * as os from 'os';
import * as process from 'process';
import {
  LegacyPerformanceMetric,
  SystemMetrics,
  ProviderMetrics,
  ApplicationMetrics,
  PerformanceAlert,
  AlertSeverity,
  AlertType,
} from '../../shared/types/metrics';

// Legacy alert interface for backward compatibility
interface LegacyPerformanceAlert {
  id: string;
  type: 'warning' | 'critical';
  metric: string;
  threshold: number;
  currentValue: number;
  message: string;
  timestamp: Date;
  resolved: boolean;
}

export class PerformanceMonitoringService {
  private metrics: Map<string, LegacyPerformanceMetric[]> = new Map();
  private alerts: LegacyPerformanceAlert[] = [];
  private thresholds: Map<string, { warning: number; critical: number }> = new Map();
  private monitoringInterval: NodeJS.Timeout | null = null;
  private startTime: Date = new Date();
  private requestCounts: Map<string, number> = new Map();
  private responseTimes: Map<string, number[]> = new Map();

  constructor(private db: DatabaseService) {
    this.initializeThresholds();
    this.startMonitoring();
  }

  private initializeThresholds(): void {
    // System thresholds
    this.thresholds.set('cpu_usage', { warning: 70, critical: 90 });
    this.thresholds.set('memory_usage', { warning: 80, critical: 95 });
    this.thresholds.set('disk_usage', { warning: 85, critical: 95 });

    // Provider thresholds
    this.thresholds.set('provider_latency', { warning: 5000, critical: 10000 });
    this.thresholds.set('provider_error_rate', { warning: 10, critical: 25 });
    this.thresholds.set('provider_success_rate', { warning: 90, critical: 75 });

    // Application thresholds
    this.thresholds.set('error_rate', { warning: 5, critical: 15 });
    this.thresholds.set('response_time', { warning: 2000, critical: 5000 });
  }

  private startMonitoring(): void {
    // Collect metrics every 30 seconds
    this.monitoringInterval = setInterval(() => {
      this.collectSystemMetrics();
      this.checkAlerts();
      this.cleanupOldMetrics();
    }, 30000);

    // Initial collection
    this.collectSystemMetrics();
  }

  public stopMonitoring(): void {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }
  }

  public recordMetric(metric: Omit<LegacyPerformanceMetric, 'id' | 'timestamp'>): void {
    const fullMetric: LegacyPerformanceMetric = {
      ...metric,
      id: this.generateId(),
      timestamp: new Date(),
    };

    const key = `${metric.category}_${metric.name}`;
    const metrics = this.metrics.get(key) || [];
    metrics.push(fullMetric);

    // Keep only last 1000 metrics per type
    if (metrics.length > 1000) {
      metrics.shift();
    }

    this.metrics.set(key, metrics);

    // Store in database for persistence
    this.storeMetricInDatabase(fullMetric);

    // Check for alerts
    this.checkMetricAlert(fullMetric);
  }

  public recordProviderRequest(
    providerId: string,
    startTime: number,
    success: boolean,
    error?: Error
  ): void {
    const responseTime = Date.now() - startTime;

    // Update request counts
    const currentCount = this.requestCounts.get(providerId) || 0;
    this.requestCounts.set(providerId, currentCount + 1);

    // Update response times
    const responseTimes = this.responseTimes.get(providerId) || [];
    responseTimes.push(responseTime);
    if (responseTimes.length > 100) {
      responseTimes.shift();
    }
    this.responseTimes.set(providerId, responseTimes);

    // Record metrics
    this.recordMetric({
      name: 'request_latency',
      value: responseTime,
      unit: 'ms',
      category: 'provider',
      metadata: { providerId, success, error: error?.message },
    });

    this.recordMetric({
      name: 'request_success',
      value: success ? 1 : 0,
      unit: 'boolean',
      category: 'provider',
      metadata: { providerId },
    });
  }

  public getSystemMetrics(): SystemMetrics {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const memUsage = process.memoryUsage();

    return {
      cpu: {
        usage: this.getCpuUsage(),
        loadAverage: os.loadavg(),
      },
      memory: {
        used: usedMem,
        total: totalMem,
        percentage: (usedMem / totalMem) * 100,
        heapUsed: memUsage.heapUsed,
        heapTotal: memUsage.heapTotal,
      },
      disk: {
        available: 0, // Would need platform-specific implementation
        total: 0,
        percentage: 0,
      },
      network: {
        interfaces: os.networkInterfaces(),
      },
    };
  }

  public getProviderMetrics(providerId: string): ProviderMetrics {
    const requestCount = this.requestCounts.get(providerId) || 0;
    const responseTimes = this.responseTimes.get(providerId) || [];

    const successMetrics = this.getMetricsByName('provider', 'request_success').filter(
      (m) => m.metadata?.providerId === providerId
    );

    const successCount = successMetrics.filter((m) => m.value === 1).length;
    const totalRequests = successMetrics.length;
    const successRate = totalRequests > 0 ? (successCount / totalRequests) * 100 : 100;
    const errorRate = 100 - successRate;

    const averageLatency =
      responseTimes.length > 0
        ? responseTimes.reduce((sum, time) => sum + time, 0) / responseTimes.length
        : 0;

    const lastResponseTime = responseTimes.length > 0 ? responseTimes[responseTimes.length - 1] : 0;

    // Calculate health score based on success rate and latency
    const healthScore = this.calculateHealthScore(successRate, averageLatency);

    return {
      providerId,
      requestCount,
      successRate,
      averageLatency,
      errorRate,
      lastResponseTime,
      healthScore,
    };
  }

  public getApplicationMetrics(): ApplicationMetrics {
    const uptime = Date.now() - this.startTime.getTime();
    const totalRequests = Array.from(this.requestCounts.values()).reduce(
      (sum, count) => sum + count,
      0
    );
    const requestsPerMinute = totalRequests / (uptime / 60000) || 0;

    const errorMetrics = this.getMetricsByName('application', 'error');
    const errorCount = errorMetrics.length;

    return {
      uptime,
      requestsPerMinute,
      activeConnections: 0, // Would track active connections
      cacheHitRate: 0, // Would track cache performance
      databaseConnections: 1, // Current implementation uses single connection
      errorCount,
    };
  }

  public getMetricsByName(category: string, name: string): LegacyPerformanceMetric[] {
    const key = `${category}_${name}`;
    return this.metrics.get(key) || [];
  }

  public getMetricsSummary(timeframe: '1h' | '24h' | '7d' = '1h'): Record<string, unknown> {
    const now = new Date();
    const cutoff = new Date(now.getTime() - this.getTimeframeMs(timeframe));

    const summary: Record<string, unknown> = {};

    for (const [key, metrics] of this.metrics.entries()) {
      const recentMetrics = metrics.filter((m) => m.timestamp >= cutoff);

      if (recentMetrics.length > 0) {
        const values = recentMetrics.map((m) => m.value);
        summary[key] = {
          count: recentMetrics.length,
          average: values.reduce((sum, val) => sum + val, 0) / values.length,
          min: Math.min(...values),
          max: Math.max(...values),
          latest: recentMetrics[recentMetrics.length - 1].value,
        };
      }
    }

    return summary;
  }

  public getActiveAlerts(): LegacyPerformanceAlert[] {
    return this.alerts.filter((alert) => !alert.resolved);
  }

  public resolveAlert(alertId: string): void {
    const alert = this.alerts.find((a) => a.id === alertId);
    if (alert) {
      alert.resolved = true;
      logger.info(`Performance alert resolved: ${alert.message}`);
    }
  }

  private collectSystemMetrics(): void {
    const systemMetrics = this.getSystemMetrics();

    // Record CPU metrics
    this.recordMetric({
      name: 'cpu_usage',
      value: systemMetrics.cpu.usage,
      unit: 'percentage',
      category: 'system',
    });

    // Record memory metrics
    this.recordMetric({
      name: 'memory_usage',
      value: systemMetrics.memory.percentage,
      unit: 'percentage',
      category: 'system',
    });

    this.recordMetric({
      name: 'heap_used',
      value: systemMetrics.memory.heapUsed,
      unit: 'bytes',
      category: 'system',
    });

    // Record load average
    if (systemMetrics.cpu.loadAverage.length > 0) {
      this.recordMetric({
        name: 'load_average',
        value: systemMetrics.cpu.loadAverage[0],
        unit: 'ratio',
        category: 'system',
      });
    }
  }

  private getCpuUsage(): number {
    // Simplified CPU usage calculation
    // In a real implementation, you'd track CPU usage over time
    const cpus = os.cpus();
    let totalIdle = 0;
    let totalTick = 0;

    cpus.forEach((cpu) => {
      for (const type in cpu.times) {
        totalTick += cpu.times[type as keyof typeof cpu.times];
      }
      totalIdle += cpu.times.idle;
    });

    return 100 - (totalIdle / totalTick) * 100;
  }

  private calculateHealthScore(successRate: number, averageLatency: number): number {
    // Health score based on success rate (70%) and latency (30%)
    const successScore = successRate;
    const latencyScore = Math.max(0, 100 - averageLatency / 100); // Penalize high latency

    return Math.round(successScore * 0.7 + latencyScore * 0.3);
  }

  private checkMetricAlert(metric: LegacyPerformanceMetric): void {
    const thresholdKey = `${metric.category}_${metric.name}`
      .replace('_usage', '')
      .replace('_rate', '');
    const threshold = this.thresholds.get(thresholdKey);

    if (!threshold) return;

    let alertType: 'warning' | 'critical' | null = null;

    if (metric.value >= threshold.critical) {
      alertType = 'critical';
    } else if (metric.value >= threshold.warning) {
      alertType = 'warning';
    }

    if (alertType) {
      const alert: LegacyPerformanceAlert = {
        id: this.generateId(),
        type: alertType,
        metric: `${metric.category}.${metric.name}`,
        threshold: alertType === 'critical' ? threshold.critical : threshold.warning,
        currentValue: metric.value,
        message: `${metric.category} ${metric.name} is ${alertType}: ${metric.value}${metric.unit} (threshold: ${alertType === 'critical' ? threshold.critical : threshold.warning}${metric.unit})`,
        timestamp: new Date(),
        resolved: false,
      };

      this.alerts.push(alert);
      logger.warn(`Performance alert: ${alert.message}`);

      // Keep only last 100 alerts
      if (this.alerts.length > 100) {
        this.alerts.shift();
      }
    }
  }

  private checkAlerts(): void {
    // Auto-resolve alerts that are no longer triggered
    const activeAlerts = this.alerts.filter((alert) => !alert.resolved);

    for (const alert of activeAlerts) {
      const [category, name] = alert.metric.split('.');
      const recentMetrics = this.getMetricsByName(category, name).filter(
        (m) => m.timestamp.getTime() > Date.now() - 300000
      ); // Last 5 minutes

      if (recentMetrics.length > 0) {
        const latestValue = recentMetrics[recentMetrics.length - 1].value;

        // Resolve if value is below warning threshold
        const thresholdKey = alert.metric
          .replace('.', '_')
          .replace('_usage', '')
          .replace('_rate', '');
        const threshold = this.thresholds.get(thresholdKey);

        if (threshold && latestValue < threshold.warning) {
          this.resolveAlert(alert.id);
        }
      }
    }
  }

  private cleanupOldMetrics(): void {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24 hours ago

    for (const [key, metrics] of this.metrics.entries()) {
      const filteredMetrics = metrics.filter((m) => m.timestamp >= cutoff);
      this.metrics.set(key, filteredMetrics);
    }

    // Clean up old alerts
    this.alerts = this.alerts.filter(
      (alert) => alert.timestamp.getTime() > Date.now() - 7 * 24 * 60 * 60 * 1000 // Keep for 7 days
    );
  }

  private storeMetricInDatabase(metric: LegacyPerformanceMetric): void {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO analytics (id, event_type, event_name, data, metadata, timestamp)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      stmt.run(
        metric.id,
        'performance_metric',
        `${metric.category}.${metric.name}`,
        JSON.stringify({
          value: metric.value,
          unit: metric.unit,
          category: metric.category,
        }),
        JSON.stringify(metric.metadata || {}),
        metric.timestamp.toISOString()
      );
    } catch (error) {
      logger.error('Failed to store metric in database:', error);
    }
  }

  private getTimeframeMs(timeframe: '1h' | '24h' | '7d'): number {
    switch (timeframe) {
      case '1h':
        return 60 * 60 * 1000;
      case '24h':
        return 24 * 60 * 60 * 1000;
      case '7d':
        return 7 * 24 * 60 * 60 * 1000;
      default:
        return 60 * 60 * 1000;
    }
  }

  private generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  public destroy(): void {
    this.stopMonitoring();
    this.metrics.clear();
    this.alerts = [];
    this.requestCounts.clear();
    this.responseTimes.clear();
  }
}

export default PerformanceMonitoringService;

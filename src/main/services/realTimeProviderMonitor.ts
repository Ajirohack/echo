import { EventEmitter } from 'events';
import { BrowserWindow } from 'electron';
import ProviderHealthMonitor, {
  ProviderHealthStatus,
  ProviderHealthEvent,
} from './providerHealthMonitor';
import ProviderFailoverService, { FailoverEvent } from './providerFailoverService';
import { PerformanceAlert, AlertType, AlertSeverity } from '../../shared/types/metrics';
import { logger } from '../utils/logger';

export interface RealTimeMetrics {
  timestamp: Date;
  providerId: string;
  responseTime: number;
  successRate: number;
  errorRate: number;
  healthScore: number;
  status: 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
  activeRequests: number;
  queuedRequests: number;
}

export interface SystemHealthSummary {
  totalProviders: number;
  healthyProviders: number;
  degradedProviders: number;
  unhealthyProviders: number;
  averageResponseTime: number;
  totalRequests: number;
  successRate: number;
  activeAlerts: number;
  lastUpdated: Date;
}

export class RealTimeProviderMonitor extends EventEmitter {
  private mainWindow: BrowserWindow | null = null;
  private updateInterval: NodeJS.Timeout | null = null;
  private isMonitoring = false;
  private activeAlerts = new Map<string, PerformanceAlert>();
  private metricsHistory = new Map<string, RealTimeMetrics[]>();
  private requestCounters = new Map<string, { active: number; queued: number }>();

  private readonly UPDATE_INTERVAL_MS = 5000; // 5 seconds
  private readonly HISTORY_SIZE = 100; // Keep last 100 data points per provider
  private readonly ALERT_THRESHOLDS = {
    responseTime: { warning: 2000, critical: 5000 }, // ms
    errorRate: { warning: 5, critical: 15 }, // percentage
    healthScore: { warning: 70, critical: 50 }, // 0-100
  };

  constructor(
    private healthMonitor: ProviderHealthMonitor,
    private failoverService: ProviderFailoverService
  ) {
    super();
    this.setupEventListeners();
  }

  /**
   * Set the main window for sending real-time updates
   */
  public setMainWindow(window: BrowserWindow): void {
    this.mainWindow = window;
  }

  /**
   * Start real-time monitoring
   */
  public startMonitoring(): void {
    if (this.isMonitoring) {
      logger.warn('Real-time provider monitoring is already running');
      return;
    }

    this.isMonitoring = true;
    this.updateInterval = setInterval(() => {
      this.collectAndBroadcastMetrics();
    }, this.UPDATE_INTERVAL_MS);

    logger.info('Real-time provider monitoring started');
    this.emit('monitoring-started');
  }

  /**
   * Stop real-time monitoring
   */
  public stopMonitoring(): void {
    if (!this.isMonitoring) {
      return;
    }

    this.isMonitoring = false;
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }

    logger.info('Real-time provider monitoring stopped');
    this.emit('monitoring-stopped');
  }

  /**
   * Record a provider request for real-time tracking
   */
  public recordProviderRequest(
    providerId: string,
    type: 'start' | 'complete' | 'error',
    responseTime?: number
  ): void {
    const counters = this.requestCounters.get(providerId) || { active: 0, queued: 0 };

    switch (type) {
      case 'start':
        counters.active++;
        break;
      case 'complete':
      case 'error':
        counters.active = Math.max(0, counters.active - 1);
        break;
    }

    this.requestCounters.set(providerId, counters);

    // Broadcast immediate update for request activity
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('provider:request-activity', {
        providerId,
        type,
        activeRequests: counters.active,
        queuedRequests: counters.queued,
        responseTime,
        timestamp: new Date(),
      });
    }
  }

  /**
   * Get current real-time metrics for all providers
   */
  public getCurrentMetrics(): RealTimeMetrics[] {
    const allHealth = this.healthMonitor.getAllProviderHealth();
    return allHealth.map((health) => this.convertHealthToRealTimeMetrics(health));
  }

  /**
   * Get system health summary
   */
  public getSystemHealthSummary(): SystemHealthSummary {
    const allHealth = this.healthMonitor.getAllProviderHealth();
    const healthyCount = allHealth.filter((h) => h.status === 'healthy').length;
    const degradedCount = allHealth.filter((h) => h.status === 'degraded').length;
    const unhealthyCount = allHealth.filter((h) => h.status === 'unhealthy').length;

    const totalRequests = allHealth.reduce((sum, h) => sum + h.totalRequests, 0);
    const successfulRequests = allHealth.reduce((sum, h) => sum + h.successfulRequests, 0);
    const avgResponseTime =
      allHealth.length > 0
        ? allHealth.reduce((sum, h) => sum + h.averageResponseTime, 0) / allHealth.length
        : 0;

    return {
      totalProviders: allHealth.length,
      healthyProviders: healthyCount,
      degradedProviders: degradedCount,
      unhealthyProviders: unhealthyCount,
      averageResponseTime: avgResponseTime,
      totalRequests,
      successRate: totalRequests > 0 ? (successfulRequests / totalRequests) * 100 : 100,
      activeAlerts: this.activeAlerts.size,
      lastUpdated: new Date(),
    };
  }

  /**
   * Get metrics history for a specific provider
   */
  public getProviderMetricsHistory(providerId: string): RealTimeMetrics[] {
    return this.metricsHistory.get(providerId) || [];
  }

  /**
   * Get all active alerts
   */
  public getActiveAlerts(): PerformanceAlert[] {
    return Array.from(this.activeAlerts.values());
  }

  /**
   * Resolve an alert
   */
  public resolveAlert(alertId: string): boolean {
    const alert = this.activeAlerts.get(alertId);
    if (alert) {
      alert.resolved = true;
      this.activeAlerts.delete(alertId);

      // Broadcast alert resolution
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('provider:alert-resolved', alert);
      }

      this.emit('alert-resolved', alert);
      return true;
    }
    return false;
  }

  /**
   * Setup event listeners for health monitor and failover service
   */
  private setupEventListeners(): void {
    // Listen to health status changes
    this.healthMonitor.on('health-status-changed', (event: ProviderHealthEvent) => {
      this.handleHealthStatusChange(event);
    });

    // Listen to failover events
    this.failoverService.on('failover-occurred', (event: FailoverEvent) => {
      this.handleFailoverEvent(event);
    });
  }

  /**
   * Collect metrics and broadcast to connected clients
   */
  private async collectAndBroadcastMetrics(): Promise<void> {
    try {
      const currentMetrics = this.getCurrentMetrics();
      const systemSummary = this.getSystemHealthSummary();

      // Update metrics history
      currentMetrics.forEach((metric) => {
        const history = this.metricsHistory.get(metric.providerId) || [];
        history.push(metric);

        // Keep only recent history
        if (history.length > this.HISTORY_SIZE) {
          history.shift();
        }

        this.metricsHistory.set(metric.providerId, history);
      });

      // Check for alerts
      this.checkForAlerts(currentMetrics);

      // Broadcast updates to renderer
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('provider:metrics-update', {
          metrics: currentMetrics,
          systemSummary,
          alerts: this.getActiveAlerts(),
          timestamp: new Date(),
        });

        // Also broadcast system health update for UI components
        this.mainWindow.webContents.send('health:systemUpdate', {
          overallStatus:
            systemSummary.healthyProviders === systemSummary.totalProviders
              ? 'healthy'
              : systemSummary.unhealthyProviders > 0
                ? 'unhealthy'
                : 'degraded',
          healthyProviders: systemSummary.healthyProviders,
          totalProviders: systemSummary.totalProviders,
          providers: currentMetrics.map((metric) => ({
            id: metric.providerId,
            status: metric.status,
            responseTime: metric.responseTime,
            healthScore: metric.healthScore,
            errorRate: metric.errorRate,
          })),
        });
      }

      // Emit events for other services
      this.emit('metrics-updated', { metrics: currentMetrics, systemSummary });
    } catch (error) {
      logger.error('Error collecting real-time metrics:', error);
    }
  }

  /**
   * Convert health status to real-time metrics
   */
  private convertHealthToRealTimeMetrics(health: ProviderHealthStatus): RealTimeMetrics {
    const counters = this.requestCounters.get(health.providerId) || { active: 0, queued: 0 };

    return {
      timestamp: new Date(),
      providerId: health.providerId,
      responseTime: health.averageResponseTime,
      successRate:
        health.totalRequests > 0 ? (health.successfulRequests / health.totalRequests) * 100 : 100,
      errorRate: health.errorRate,
      healthScore: health.healthScore,
      status: health.status,
      activeRequests: counters.active,
      queuedRequests: counters.queued,
    };
  }

  /**
   * Handle health status changes
   */
  private handleHealthStatusChange(event: ProviderHealthEvent): void {
    logger.info(
      `Provider ${event.providerId} status changed: ${event.previousStatus} -> ${event.currentStatus}`
    );

    // Create alert for significant status changes
    if (
      (event.previousStatus === 'healthy' && event.currentStatus !== 'healthy') ||
      (event.previousStatus !== 'unhealthy' && event.currentStatus === 'unhealthy')
    ) {
      this.createAlert({
        providerId: event.providerId,
        type: 'provider_down',
        severity: event.currentStatus === 'unhealthy' ? 'critical' : 'medium',
        message: `Provider status changed from ${event.previousStatus} to ${event.currentStatus}`,
        value: 0,
        threshold: 0,
      });
    }

    // Broadcast status change
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('provider:status-changed', event);

      // Also broadcast specific health update event for UI components
      const providerHealth = this.healthMonitor.getProviderHealth(event.providerId);
      if (providerHealth) {
        this.mainWindow.webContents.send('health:update', {
          providerId: event.providerId,
          health: {
            id: providerHealth.providerId,
            status: providerHealth.status,
            responseTime: providerHealth.averageResponseTime,
            healthScore: providerHealth.healthScore,
            errorRate: providerHealth.errorRate,
            ...(providerHealth.status !== 'healthy' &&
              providerHealth.lastError && {
                error: providerHealth.lastError,
              }),
          },
        });
      }
    }

    this.emit('provider-status-changed', event);
  }

  /**
   * Handle failover events
   */
  private handleFailoverEvent(event: FailoverEvent): void {
    logger.warn(
      `Failover occurred: ${event.fromProviderId} -> ${event.toProviderId}. Reason: ${event.reason}`
    );

    // Create alert for failover
    this.createAlert({
      providerId: event.fromProviderId,
      type: 'availability',
      severity: 'high',
      message: `Failover from ${event.fromProviderId} to ${event.toProviderId}: ${event.reason}`,
      value: 0,
      threshold: 0,
    });

    // Broadcast failover event
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('provider:failover-occurred', event);
    }

    this.emit('failover-occurred', event);
  }

  /**
   * Check for performance alerts
   */
  private checkForAlerts(metrics: RealTimeMetrics[]): void {
    metrics.forEach((metric) => {
      // Check response time alerts
      if (metric.responseTime > this.ALERT_THRESHOLDS.responseTime.critical) {
        this.createAlert({
          providerId: metric.providerId,
          type: 'high_latency',
          severity: 'critical',
          message: `Critical response time: ${metric.responseTime.toFixed(0)}ms`,
          value: metric.responseTime,
          threshold: this.ALERT_THRESHOLDS.responseTime.critical,
        });
      } else if (metric.responseTime > this.ALERT_THRESHOLDS.responseTime.warning) {
        this.createAlert({
          providerId: metric.providerId,
          type: 'high_latency',
          severity: 'medium',
          message: `High response time: ${metric.responseTime.toFixed(0)}ms`,
          value: metric.responseTime,
          threshold: this.ALERT_THRESHOLDS.responseTime.warning,
        });
      }

      // Check error rate alerts
      if (metric.errorRate > this.ALERT_THRESHOLDS.errorRate.critical) {
        this.createAlert({
          providerId: metric.providerId,
          type: 'high_error_rate',
          severity: 'critical',
          message: `Critical error rate: ${metric.errorRate.toFixed(1)}%`,
          value: metric.errorRate,
          threshold: this.ALERT_THRESHOLDS.errorRate.critical,
        });
      } else if (metric.errorRate > this.ALERT_THRESHOLDS.errorRate.warning) {
        this.createAlert({
          providerId: metric.providerId,
          type: 'high_error_rate',
          severity: 'medium',
          message: `High error rate: ${metric.errorRate.toFixed(1)}%`,
          value: metric.errorRate,
          threshold: this.ALERT_THRESHOLDS.errorRate.warning,
        });
      }

      // Check health score alerts
      if (metric.healthScore < this.ALERT_THRESHOLDS.healthScore.critical) {
        this.createAlert({
          providerId: metric.providerId,
          type: 'provider_down',
          severity: 'critical',
          message: `Critical health score: ${metric.healthScore.toFixed(0)}%`,
          value: metric.healthScore,
          threshold: this.ALERT_THRESHOLDS.healthScore.critical,
        });
      } else if (metric.healthScore < this.ALERT_THRESHOLDS.healthScore.warning) {
        this.createAlert({
          providerId: metric.providerId,
          type: 'low_throughput',
          severity: 'medium',
          message: `Low health score: ${metric.healthScore.toFixed(0)}%`,
          value: metric.healthScore,
          threshold: this.ALERT_THRESHOLDS.healthScore.warning,
        });
      }
    });
  }

  /**
   * Create a new alert
   */
  private createAlert(
    alertData: Omit<PerformanceAlert, 'id' | 'timestamp' | 'resolved' | 'resolvedAt'>
  ): void {
    const alertId = `${alertData.providerId}-${alertData.type}-${Date.now()}`;

    // Check if similar alert already exists
    const existingAlert = Array.from(this.activeAlerts.values()).find(
      (alert) =>
        alert.providerId === alertData.providerId &&
        alert.type === alertData.type &&
        !alert.resolved
    );

    if (existingAlert) {
      // Update existing alert
      existingAlert.value = alertData.value;
      existingAlert.message = alertData.message;
      existingAlert.timestamp = new Date();
      return;
    }

    const alert: PerformanceAlert = {
      id: alertId,
      ...alertData,
      timestamp: new Date(),
      resolved: false,
    };

    this.activeAlerts.set(alertId, alert);

    // Broadcast new alert
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('provider:new-alert', alert);
    }

    this.emit('alert-created', alert);
    logger.warn(`New provider alert: ${alert.message}`);
  }
}

export default RealTimeProviderMonitor;

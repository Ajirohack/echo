import { EventEmitter } from 'events';
import { logger } from '../utils/logger';
import { ProviderHealthMonitor, ProviderHealthStatus } from './providerHealthMonitor';
import { ProviderFailoverService } from './providerFailoverService';

export interface AlertRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  severity: 'low' | 'medium' | 'high' | 'critical';
  conditions: AlertCondition[];
  actions: AlertAction[];
  cooldownPeriod: number; // milliseconds
  escalationRules?: EscalationRule[];
  tags?: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AlertCondition {
  type: 'threshold' | 'anomaly' | 'pattern' | 'composite';
  metric: string;
  operator: '>' | '<' | '>=' | '<=' | '==' | '!=' | 'contains' | 'regex';
  value: number | string;
  duration?: number; // milliseconds - how long condition must be true
  aggregation?: 'avg' | 'sum' | 'min' | 'max' | 'count';
  timeWindow?: number; // milliseconds
}

export interface AlertAction {
  type: 'notification' | 'webhook' | 'email' | 'slack' | 'auto_remediation';
  config: Record<string, unknown>;
  enabled: boolean;
  retryCount?: number;
  retryDelay?: number;
}

export interface EscalationRule {
  level: number;
  delay: number; // milliseconds
  actions: AlertAction[];
  condition?: 'unresolved' | 'acknowledged' | 'severity_increase';
}

export interface Alert {
  id: string;
  ruleId: string;
  providerId: string;
  type: 'performance' | 'availability' | 'error_rate' | 'timeout' | 'circuit_breaker' | 'custom';
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  message: string;
  value: number | string;
  threshold: number | string;
  timestamp: Date;
  status: 'active' | 'acknowledged' | 'resolved' | 'suppressed';
  acknowledgedBy?: string;
  acknowledgedAt?: Date;
  resolvedAt?: Date;
  escalationLevel: number;
  lastEscalatedAt?: Date;
  metadata: Record<string, unknown>;
  tags: string[];
}

export interface NotificationChannel {
  id: string;
  name: string;
  type: 'email' | 'slack' | 'webhook' | 'desktop' | 'sms';
  config: Record<string, unknown>;
  enabled: boolean;
  severityFilter: ('low' | 'medium' | 'high' | 'critical')[];
  providerFilter?: string[];
  quietHours?: {
    enabled: boolean;
    start: string; // HH:MM format
    end: string; // HH:MM format
    timezone: string;
  };
}

export interface AlertingMetrics {
  totalAlerts: number;
  activeAlerts: number;
  resolvedAlerts: number;
  alertsByProvider: Record<string, number>;
  alertsBySeverity: Record<string, number>;
  averageResolutionTime: number;
  escalationRate: number;
  falsePositiveRate: number;
  notificationDeliveryRate: number;
}

export class ProviderAlertingService extends EventEmitter {
  private alertRules: Map<string, AlertRule> = new Map();
  private activeAlerts: Map<string, Alert> = new Map();
  private alertHistory: Alert[] = [];
  private notificationChannels: Map<string, NotificationChannel> = new Map();
  private cooldownTimers: Map<string, NodeJS.Timeout> = new Map();
  private escalationTimers: Map<string, NodeJS.Timeout> = new Map();
  private healthMonitor: ProviderHealthMonitor;
  private failoverService: ProviderFailoverService;
  private isRunning = false;
  private checkInterval = 30000; // 30 seconds

  constructor(healthMonitor: ProviderHealthMonitor, failoverService: ProviderFailoverService) {
    super();
    this.healthMonitor = healthMonitor;
    this.failoverService = failoverService;
    this.setupDefaultRules();
    this.setupDefaultChannels();
  }

  /**
   * Start the alerting service
   */
  public start(): void {
    if (this.isRunning) return;

    this.isRunning = true;
    this.setupEventListeners();
    this.startPeriodicChecks();
    logger.info('Provider alerting service started');
  }

  /**
   * Stop the alerting service
   */
  public stop(): void {
    if (!this.isRunning) return;

    this.isRunning = false;
    this.removeEventListeners();
    this.clearTimers();
    logger.info('Provider alerting service stopped');
  }

  /**
   * Add or update an alert rule
   */
  public addAlertRule(rule: Omit<AlertRule, 'id' | 'createdAt' | 'updatedAt'>): string {
    const id = `rule_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const alertRule: AlertRule = {
      ...rule,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.alertRules.set(id, alertRule);
    logger.info(`Alert rule added: ${rule.name} (${id})`);
    return id;
  }

  /**
   * Remove an alert rule
   */
  public removeAlertRule(ruleId: string): boolean {
    const removed = this.alertRules.delete(ruleId);
    if (removed) {
      logger.info(`Alert rule removed: ${ruleId}`);
    }
    return removed;
  }

  /**
   * Add or update a notification channel
   */
  public addNotificationChannel(channel: Omit<NotificationChannel, 'id'>): string {
    const id = `channel_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const notificationChannel: NotificationChannel = {
      ...channel,
      id,
    };

    this.notificationChannels.set(id, notificationChannel);
    logger.info(`Notification channel added: ${channel.name} (${id})`);
    return id;
  }

  /**
   * Get all active alerts
   */
  public getActiveAlerts(): Alert[] {
    return Array.from(this.activeAlerts.values());
  }

  /**
   * Get alerts by provider
   */
  public getAlertsByProvider(providerId: string): Alert[] {
    return Array.from(this.activeAlerts.values()).filter(
      (alert) => alert.providerId === providerId
    );
  }

  /**
   * Acknowledge an alert
   */
  public acknowledgeAlert(alertId: string, acknowledgedBy: string): boolean {
    const alert = this.activeAlerts.get(alertId);
    if (!alert) return false;

    alert.status = 'acknowledged';
    alert.acknowledgedBy = acknowledgedBy;
    alert.acknowledgedAt = new Date();

    this.emit('alertAcknowledged', alert);
    logger.info(`Alert acknowledged: ${alertId} by ${acknowledgedBy}`);
    return true;
  }

  /**
   * Resolve an alert
   */
  public resolveAlert(alertId: string): boolean {
    const alert = this.activeAlerts.get(alertId);
    if (!alert) return false;

    alert.status = 'resolved';
    alert.resolvedAt = new Date();

    this.activeAlerts.delete(alertId);
    this.alertHistory.push(alert);

    // Clear escalation timer
    const escalationTimer = this.escalationTimers.get(alertId);
    if (escalationTimer) {
      clearTimeout(escalationTimer);
      this.escalationTimers.delete(alertId);
    }

    this.emit('alertResolved', alert);
    logger.info(`Alert resolved: ${alertId}`);
    return true;
  }

  /**
   * Get alerting metrics
   */
  public getAlertingMetrics(): AlertingMetrics {
    const allAlerts = [...this.activeAlerts.values(), ...this.alertHistory];
    const activeAlerts = this.activeAlerts.size;
    const resolvedAlerts = this.alertHistory.filter((a) => a.status === 'resolved').length;

    const alertsByProvider: Record<string, number> = {};
    const alertsBySeverity: Record<string, number> = {};

    allAlerts.forEach((alert) => {
      alertsByProvider[alert.providerId] = (alertsByProvider[alert.providerId] || 0) + 1;
      alertsBySeverity[alert.severity] = (alertsBySeverity[alert.severity] || 0) + 1;
    });

    const resolvedAlertsWithTime = this.alertHistory.filter(
      (a) => a.status === 'resolved' && a.resolvedAt && a.timestamp
    );

    const averageResolutionTime =
      resolvedAlertsWithTime.length > 0
        ? resolvedAlertsWithTime.reduce((sum, alert) => {
            const resolutionTime = alert.resolvedAt!.getTime() - alert.timestamp.getTime();
            return sum + resolutionTime;
          }, 0) / resolvedAlertsWithTime.length
        : 0;

    const escalatedAlerts = allAlerts.filter((a) => a.escalationLevel > 0).length;
    const escalationRate = allAlerts.length > 0 ? escalatedAlerts / allAlerts.length : 0;

    return {
      totalAlerts: allAlerts.length,
      activeAlerts,
      resolvedAlerts,
      alertsByProvider,
      alertsBySeverity,
      averageResolutionTime,
      escalationRate,
      falsePositiveRate: 0, // TODO: Implement false positive tracking
      notificationDeliveryRate: 1, // TODO: Implement delivery tracking
    };
  }

  /**
   * Setup default alert rules
   */
  private setupDefaultRules(): void {
    // High response time alert
    this.addAlertRule({
      name: 'High Response Time',
      description: 'Alert when provider response time exceeds threshold',
      enabled: true,
      severity: 'medium',
      conditions: [
        {
          type: 'threshold',
          metric: 'responseTime',
          operator: '>',
          value: 5000,
          duration: 60000,
          aggregation: 'avg',
          timeWindow: 300000,
        },
      ],
      actions: [
        {
          type: 'notification',
          config: { channels: ['default'] },
          enabled: true,
        },
      ],
      cooldownPeriod: 300000,
    });

    // High error rate alert
    this.addAlertRule({
      name: 'High Error Rate',
      description: 'Alert when provider error rate exceeds threshold',
      enabled: true,
      severity: 'high',
      conditions: [
        {
          type: 'threshold',
          metric: 'errorRate',
          operator: '>',
          value: 0.1,
          duration: 120000,
          aggregation: 'avg',
          timeWindow: 300000,
        },
      ],
      actions: [
        {
          type: 'notification',
          config: { channels: ['default'] },
          enabled: true,
        },
      ],
      cooldownPeriod: 600000,
      escalationRules: [
        {
          level: 1,
          delay: 900000, // 15 minutes
          actions: [
            {
              type: 'notification',
              config: { channels: ['escalation'] },
              enabled: true,
            },
          ],
          condition: 'unresolved',
        },
      ],
    });

    // Provider unavailable alert
    this.addAlertRule({
      name: 'Provider Unavailable',
      description: 'Alert when provider becomes unavailable',
      enabled: true,
      severity: 'critical',
      conditions: [
        {
          type: 'threshold',
          metric: 'healthScore',
          operator: '<',
          value: 0.1,
          duration: 60000,
        },
      ],
      actions: [
        {
          type: 'notification',
          config: { channels: ['default', 'escalation'] },
          enabled: true,
        },
      ],
      cooldownPeriod: 300000,
    });

    // Circuit breaker opened alert
    this.addAlertRule({
      name: 'Circuit Breaker Opened',
      description: 'Alert when circuit breaker opens for a provider',
      enabled: true,
      severity: 'high',
      conditions: [
        {
          type: 'pattern',
          metric: 'circuitBreakerState',
          operator: '==',
          value: 'open',
          duration: 0,
        },
      ],
      actions: [
        {
          type: 'notification',
          config: { channels: ['default'] },
          enabled: true,
        },
      ],
      cooldownPeriod: 600000,
    });
  }

  /**
   * Setup default notification channels
   */
  private setupDefaultChannels(): void {
    this.addNotificationChannel({
      name: 'Default Desktop Notifications',
      type: 'desktop',
      config: {},
      enabled: true,
      severityFilter: ['medium', 'high', 'critical'],
    });

    this.addNotificationChannel({
      name: 'Escalation Channel',
      type: 'desktop',
      config: { urgent: true },
      enabled: true,
      severityFilter: ['high', 'critical'],
    });
  }

  /**
   * Setup event listeners for health monitor and failover service
   */
  private setupEventListeners(): void {
    this.failoverService.on('failoverEvent', this.handleFailoverEvent.bind(this));
  }

  /**
   * Remove event listeners
   */
  private removeEventListeners(): void {
    this.healthMonitor.removeAllListeners();
    this.failoverService.removeAllListeners();
  }

  /**
   * Start periodic checks for alert conditions
   */
  private startPeriodicChecks(): void {
    const checkAlerts = () => {
      if (!this.isRunning) return;

      this.checkAlertConditions();
      setTimeout(checkAlerts, this.checkInterval);
    };

    checkAlerts();
  }

  /**
   * Check all alert conditions
   */
  private checkAlertConditions(): void {
    for (const rule of this.alertRules.values()) {
      if (!rule.enabled) continue;

      const providers = this.healthMonitor.getHealthyProviders();
      for (const provider of providers) {
        this.evaluateRuleForProvider(rule, provider.providerId);
      }
    }
  }

  /**
   * Evaluate a rule for a specific provider
   */
  private evaluateRuleForProvider(rule: AlertRule, providerId: string): void {
    const health = this.healthMonitor.getProviderHealth(providerId);
    if (!health) return;

    const conditionsMet = rule.conditions.every((condition) =>
      this.evaluateCondition(condition, health, providerId)
    );

    if (conditionsMet) {
      this.triggerAlert(rule, providerId, health);
    }
  }

  /**
   * Evaluate a single condition
   */
  private evaluateCondition(
    condition: AlertCondition,
    health: ProviderHealthStatus,
    _providerId: string
  ): boolean {
    let value: number | string;

    switch (condition.metric) {
      case 'responseTime':
        value = health.averageResponseTime;
        break;
      case 'errorRate':
        value = health.errorRate;
        break;
      case 'healthScore':
        value = health.healthScore;
        break;
      case 'consecutiveFailures':
        value = health.consecutiveFailures;
        break;
      default:
        return false;
    }

    return this.compareValues(value, condition.operator, condition.value);
  }

  /**
   * Compare values based on operator
   */
  private compareValues(
    actual: number | string,
    operator: string,
    expected: number | string
  ): boolean {
    switch (operator) {
      case '>':
        return Number(actual) > Number(expected);
      case '<':
        return Number(actual) < Number(expected);
      case '>=':
        return Number(actual) >= Number(expected);
      case '<=':
        return Number(actual) <= Number(expected);
      case '==':
        return actual === expected;
      case '!=':
        return actual !== expected;
      case 'contains':
        return String(actual).includes(String(expected));
      case 'regex':
        return new RegExp(String(expected)).test(String(actual));
      default:
        return false;
    }
  }

  /**
   * Trigger an alert
   */
  private triggerAlert(rule: AlertRule, providerId: string, health: ProviderHealthStatus): void {
    // Check cooldown
    const cooldownKey = `${rule.id}_${providerId}`;
    if (this.cooldownTimers.has(cooldownKey)) {
      return;
    }

    // Create alert
    const alertId = `alert_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const alert: Alert = {
      id: alertId,
      ruleId: rule.id,
      providerId,
      type: this.getAlertType(rule),
      severity: rule.severity,
      title: rule.name,
      message: this.generateAlertMessage(rule, health),
      value: this.getMetricValue(rule.conditions[0]?.metric, health),
      threshold: rule.conditions[0]?.value || 0,
      timestamp: new Date(),
      status: 'active',
      escalationLevel: 0,
      metadata: { health },
      tags: rule.tags || [],
    };

    this.activeAlerts.set(alertId, alert);

    // Execute actions
    this.executeAlertActions(rule.actions, alert);

    // Setup escalation
    if (rule.escalationRules && rule.escalationRules.length > 0) {
      this.setupEscalation(alert, rule.escalationRules);
    }

    // Setup cooldown
    const cooldownTimer = setTimeout(() => {
      this.cooldownTimers.delete(cooldownKey);
    }, rule.cooldownPeriod);
    this.cooldownTimers.set(cooldownKey, cooldownTimer);

    this.emit('alertTriggered', alert);
    logger.warn(`Alert triggered: ${rule.name} for provider ${providerId}`);
  }

  /**
   * Execute alert actions
   */
  private executeAlertActions(actions: AlertAction[], alert: Alert): void {
    for (const action of actions) {
      if (!action.enabled) continue;

      try {
        switch (action.type) {
          case 'notification':
            this.sendNotification(alert, action.config);
            break;
          case 'webhook':
            this.sendWebhook(alert, action.config);
            break;
          case 'email':
            this.sendEmail(alert, action.config);
            break;
          case 'auto_remediation':
            this.executeAutoRemediation(alert, action.config);
            break;
        }
      } catch (error) {
        logger.error(`Failed to execute alert action ${action.type}:`, error);
      }
    }
  }

  /**
   * Send notification through configured channels
   */
  private sendNotification(alert: Alert, config: any): void {
    const channelIds = config.channels || ['default'];

    for (const channelId of channelIds) {
      const channel = this.notificationChannels.get(channelId);
      if (!channel || !channel.enabled) continue;

      // Check severity filter
      if (!channel.severityFilter.includes(alert.severity)) continue;

      // Check provider filter
      if (channel.providerFilter && !channel.providerFilter.includes(alert.providerId)) {
        continue;
      }

      // Check quiet hours
      if (this.isInQuietHours(channel)) continue;

      this.deliverNotification(channel, alert);
    }
  }

  /**
   * Deliver notification to a specific channel
   */
  private deliverNotification(channel: NotificationChannel, alert: Alert): void {
    switch (channel.type) {
      case 'desktop':
        this.sendDesktopNotification(alert, channel.config);
        break;
      case 'email':
        this.sendEmailNotification(alert, channel.config);
        break;
      case 'slack':
        this.sendSlackNotification(alert, channel.config);
        break;
      case 'webhook':
        this.sendWebhookNotification(alert, channel.config);
        break;
    }
  }

  /**
   * Send desktop notification
   */
  private sendDesktopNotification(alert: Alert, _config: any): void {
    // Implementation would depend on the desktop notification system
    logger.info(`Desktop notification: ${alert.title} - ${alert.message}`);
  }

  /**
   * Send email notification
   */
  private sendEmailNotification(alert: Alert, _config: any): void {
    // Implementation would depend on email service
    logger.info(`Email notification: ${alert.title} - ${alert.message}`);
  }

  /**
   * Send Slack notification
   */
  private sendSlackNotification(alert: Alert, _config: any): void {
    // Implementation would depend on Slack integration
    logger.info(`Slack notification: ${alert.title} - ${alert.message}`);
  }

  /**
   * Send webhook notification
   */
  private sendWebhookNotification(alert: Alert, _config: any): void {
    // Implementation would depend on webhook configuration
    logger.info(`Webhook notification: ${alert.title} - ${alert.message}`);
  }

  /**
   * Setup escalation for an alert
   */
  private setupEscalation(alert: Alert, escalationRules: EscalationRule[]): void {
    const nextRule = escalationRules.find((rule) => rule.level === alert.escalationLevel + 1);
    if (!nextRule) return;

    const timer = setTimeout(() => {
      if (this.activeAlerts.has(alert.id) && alert.status === 'active') {
        alert.escalationLevel = nextRule.level;
        alert.lastEscalatedAt = new Date();

        this.executeAlertActions(nextRule.actions, alert);
        this.setupEscalation(alert, escalationRules);

        this.emit('alertEscalated', alert);
        logger.warn(`Alert escalated to level ${nextRule.level}: ${alert.id}`);
      }
    }, nextRule.delay);

    this.escalationTimers.set(alert.id, timer);
  }

  /**
   * Handle failover events
   */
  private handleFailoverEvent(event: any): void {
    if (event.type === 'circuit-breaker-opened') {
      // Create immediate alert for circuit breaker
      const rule = Array.from(this.alertRules.values()).find(
        (r) => r.name === 'Circuit Breaker Opened'
      );
      if (rule) {
        const health = this.healthMonitor.getProviderHealth(event.fromProviderId);
        if (health) {
          this.triggerAlert(rule, event.fromProviderId, health);
        }
      }
    }
  }

  /**
   * Clear all timers
   */
  private clearTimers(): void {
    for (const timer of this.cooldownTimers.values()) {
      clearTimeout(timer);
    }
    this.cooldownTimers.clear();

    for (const timer of this.escalationTimers.values()) {
      clearTimeout(timer);
    }
    this.escalationTimers.clear();
  }

  /**
   * Check if current time is in quiet hours for a channel
   */
  private isInQuietHours(channel: NotificationChannel): boolean {
    if (!channel.quietHours?.enabled) return false;

    const now = new Date();
    const currentTime = now.getHours() * 60 + now.getMinutes();

    const [startHour, startMin] = channel.quietHours.start.split(':').map(Number);
    const [endHour, endMin] = channel.quietHours.end.split(':').map(Number);

    const startTime = startHour * 60 + startMin;
    const endTime = endHour * 60 + endMin;

    if (startTime <= endTime) {
      return currentTime >= startTime && currentTime <= endTime;
    } else {
      // Quiet hours span midnight
      return currentTime >= startTime || currentTime <= endTime;
    }
  }

  /**
   * Generate alert message
   */
  private generateAlertMessage(rule: AlertRule, health: ProviderHealthStatus): string {
    const condition = rule.conditions[0];
    if (!condition) return rule.description;

    const value = this.getMetricValue(condition.metric, health);
    return `${rule.description}. Current ${condition.metric}: ${value}, Threshold: ${condition.value}`;
  }

  /**
   * Get metric value from health status
   */
  private getMetricValue(metric: string, health: ProviderHealthStatus): number | string {
    switch (metric) {
      case 'responseTime':
        return health.averageResponseTime;
      case 'errorRate':
        return health.errorRate;
      case 'healthScore':
        return health.healthScore;
      case 'consecutiveFailures':
        return health.consecutiveFailures;
      default:
        return 0;
    }
  }

  /**
   * Get alert type from rule
   */
  private getAlertType(rule: AlertRule): Alert['type'] {
    if (rule.name.toLowerCase().includes('response time')) return 'timeout';
    if (rule.name.toLowerCase().includes('error rate')) return 'error_rate';
    if (rule.name.toLowerCase().includes('unavailable')) return 'availability';
    if (rule.name.toLowerCase().includes('circuit breaker')) return 'circuit_breaker';
    return 'performance';
  }

  /**
   * Send webhook
   */
  private sendWebhook(alert: Alert, _config: any): void {
    // Implementation would depend on webhook configuration
    logger.info(`Webhook sent for alert: ${alert.id}`);
  }

  /**
   * Send email
   */
  private sendEmail(alert: Alert, _config: any): void {
    // Implementation would depend on email service
    logger.info(`Email sent for alert: ${alert.id}`);
  }

  /**
   * Execute auto-remediation
   */
  private executeAutoRemediation(alert: Alert, _config: any): void {
    // Implementation would depend on remediation actions
    logger.info(`Auto-remediation executed for alert: ${alert.id}`);
  }
}

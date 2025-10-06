import React, { useState, useEffect, useCallback } from 'react';
import { logger } from '../utils/logger';
import type { AggregatedMetrics, PerformanceAlert, ProviderHealthStatus } from '../types/metrics';

interface ProviderMetricsDashboardProps {
  onBack: () => void;
}

type TimeRange = '1h' | '6h' | '24h' | '7d' | '30d';

export const ProviderMetricsDashboard: React.FC<ProviderMetricsDashboardProps> = ({ onBack }) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'metrics' | 'alerts' | 'health'>(
    'overview'
  );
  const [selectedTimeRange, setSelectedTimeRange] = useState<TimeRange>('24h');
  const [selectedProvider, setSelectedProvider] = useState<string>('all');
  const [metrics, setMetrics] = useState<AggregatedMetrics[]>([]);
  const [alerts, setAlerts] = useState<PerformanceAlert[]>([]);
  const [healthStatuses, setHealthStatuses] = useState<ProviderHealthStatus[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const hasElectron = typeof window !== 'undefined' && typeof window.electronAPI !== 'undefined';

  const getTimeRangeMs = (range: TimeRange): number => {
    switch (range) {
      case '1h':
        return 60 * 60 * 1000;
      case '6h':
        return 6 * 60 * 60 * 1000;
      case '24h':
        return 24 * 60 * 60 * 1000;
      case '7d':
        return 7 * 24 * 60 * 60 * 1000;
      case '30d':
        return 30 * 24 * 60 * 60 * 1000;
      default:
        return 24 * 60 * 60 * 1000;
    }
  };

  const loadMetrics = useCallback(async () => {
    if (!hasElectron || !window.electronAPI) {
      setError('Metrics dashboard requires Electron environment');
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      const now = new Date();
      const startTime = new Date(now.getTime() - getTimeRangeMs(selectedTimeRange));

      // Use new enhanced metrics IPC calls
      const metricsData = await window.electronAPI.getAggregatedMetrics({
        startTime: startTime.toISOString(),
        endTime: now.toISOString(),
        providerId: selectedProvider === 'all' ? undefined : selectedProvider,
      });

      // Use new enhanced alerts IPC call
      const alertsData = await window.electronAPI.getMetricsAlerts(
        selectedProvider === 'all' ? undefined : selectedProvider
      );

      // Keep using existing health status call as it's still valid
      const healthData = await window.electronAPI.getProviderHealthStatuses();

      setMetrics(Array.isArray(metricsData) ? metricsData : [metricsData].filter(Boolean));
      setAlerts(alertsData || []);
      setHealthStatuses(healthData || []);
    } catch (err) {
      logger.error('Failed to load metrics:', err);
      setError(err instanceof Error ? err.message : 'Failed to load metrics');
    } finally {
      setIsLoading(false);
    }
  }, [hasElectron, selectedTimeRange, selectedProvider]);

  useEffect(() => {
    loadMetrics();

    const interval = setInterval(loadMetrics, 30000);
    return () => clearInterval(interval);
  }, [loadMetrics]);

  const resolveAlert = async (alertId: string) => {
    if (!hasElectron || !window.electronAPI) return;

    try {
      await window.electronAPI.resolveAlert(alertId);
      await loadMetrics();
    } catch (err) {
      logger.error('Failed to resolve alert:', err);
    }
  };

  const formatDuration = (ms: number): string => {
    if (ms < 1000) return `${ms.toFixed(0)}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${(ms / 60000).toFixed(1)}m`;
  };

  const formatNumber = (num: number): string => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toFixed(0);
  };

  const getStatusColor = (status: string): string => {
    switch (status) {
      case 'healthy':
        return '#28a745';
      case 'degraded':
        return '#ffc107';
      case 'unhealthy':
        return '#dc3545';
      default:
        return '#6c757d';
    }
  };

  const getSeverityColor = (severity: string): string => {
    switch (severity) {
      case 'low':
        return '#17a2b8';
      case 'medium':
        return '#ffc107';
      case 'high':
        return '#fd7e14';
      case 'critical':
        return '#dc3545';
      default:
        return '#6c757d';
    }
  };

  const renderOverview = () => {
    const totalMetrics = metrics.reduce(
      (acc, m) => ({
        totalRequests: acc.totalRequests + m.totalRequests,
        successfulRequests: acc.successfulRequests + m.successfulRequests,
        failedRequests: acc.failedRequests + m.failedRequests,
        averageResponseTime: acc.averageResponseTime + m.averageResponseTime,
        totalCharactersProcessed: acc.totalCharactersProcessed + m.totalCharactersProcessed,
      }),
      {
        totalRequests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        averageResponseTime: 0,
        totalCharactersProcessed: 0,
      }
    );

    const avgResponseTime =
      metrics.length > 0 ? totalMetrics.averageResponseTime / metrics.length : 0;
    const successRate =
      totalMetrics.totalRequests > 0
        ? (totalMetrics.successfulRequests / totalMetrics.totalRequests) * 100
        : 0;

    return (
      <div className="metrics-overview">
        <div className="metrics-grid">
          <div className="metric-card">
            <div className="metric-value">{formatNumber(totalMetrics.totalRequests)}</div>
            <div className="metric-label">Total Requests</div>
          </div>
          <div className="metric-card">
            <div
              className="metric-value"
              style={{
                color: successRate >= 95 ? '#28a745' : successRate >= 90 ? '#ffc107' : '#dc3545',
              }}
            >
              {successRate.toFixed(1)}%
            </div>
            <div className="metric-label">Success Rate</div>
          </div>
          <div className="metric-card">
            <div className="metric-value">{formatDuration(avgResponseTime)}</div>
            <div className="metric-label">Avg Response Time</div>
          </div>
          <div className="metric-card">
            <div className="metric-value">
              {formatNumber(totalMetrics.totalCharactersProcessed)}
            </div>
            <div className="metric-label">Characters Processed</div>
          </div>
        </div>

        <div className="provider-health-grid">
          {healthStatuses.map((status) => (
            <div key={status.providerId} className="provider-health-card">
              <div className="provider-header">
                <h4>{status.providerId}</h4>
                <div
                  className="status-indicator"
                  style={{ backgroundColor: getStatusColor(status.status) }}
                >
                  {status.status}
                </div>
              </div>
              <div className="health-metrics">
                <div className="health-metric">
                  <span>Health Score:</span>
                  <span>{(status.healthScore * 100).toFixed(0)}%</span>
                </div>
                <div className="health-metric">
                  <span>Response Time:</span>
                  <span>{formatDuration(status.responseTime)}</span>
                </div>
                <div className="health-metric">
                  <span>Error Rate:</span>
                  <span>{(status.errorRate * 100).toFixed(1)}%</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {alerts.length > 0 && (
          <div className="alerts-summary">
            <h3>Active Alerts ({alerts.length})</h3>
            <div className="alerts-list">
              {alerts.slice(0, 5).map((alert) => (
                <div key={alert.id} className="alert-item">
                  <div
                    className="alert-severity"
                    style={{ backgroundColor: getSeverityColor(alert.severity) }}
                  >
                    {alert.severity}
                  </div>
                  <div className="alert-content">
                    <div className="alert-message">{alert.message}</div>
                    <div className="alert-time">{new Date(alert.timestamp).toLocaleString()}</div>
                  </div>
                  <button className="resolve-btn" onClick={() => resolveAlert(alert.id)}>
                    Resolve
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMetrics = () => (
    <div className="detailed-metrics">
      {metrics.map((metric) => (
        <div key={metric.providerId} className="provider-metrics-card">
          <h3>{metric.providerId}</h3>

          <div className="metrics-section">
            <h4>Performance</h4>
            <div className="metrics-grid">
              <div className="metric-item">
                <span>Total Requests:</span>
                <span>{formatNumber(metric.totalRequests)}</span>
              </div>
              <div className="metric-item">
                <span>Success Rate:</span>
                <span>{metric.successRate.toFixed(1)}%</span>
              </div>
              <div className="metric-item">
                <span>Avg Response Time:</span>
                <span>{formatDuration(metric.averageResponseTime)}</span>
              </div>
              <div className="metric-item">
                <span>P95 Response Time:</span>
                <span>{formatDuration(metric.p95ResponseTime)}</span>
              </div>
              <div className="metric-item">
                <span>Throughput:</span>
                <span>{metric.throughput.toFixed(1)} RPM</span>
              </div>
              <div className="metric-item">
                <span>Characters Processed:</span>
                <span>{formatNumber(metric.totalCharactersProcessed)}</span>
              </div>
            </div>
          </div>

          {Object.keys(metric.errorBreakdown).length > 0 && (
            <div className="metrics-section">
              <h4>Error Breakdown</h4>
              <div className="error-list">
                {Object.entries(metric.errorBreakdown).map(([error, count]) => (
                  <div key={error} className="error-item">
                    <span className="error-message">{error}</span>
                    <span className="error-count">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {Object.keys(metric.voiceUsage).length > 0 && (
            <div className="metrics-section">
              <h4>Voice Usage</h4>
              <div className="usage-list">
                {Object.entries(metric.voiceUsage)
                  .sort(([, a], [, b]) => (b as number) - (a as number))
                  .slice(0, 5)
                  .map(([voice, count]) => (
                    <div key={voice} className="usage-item">
                      <span className="usage-name">{voice}</span>
                      <span className="usage-count">{count as number}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );

  const renderAlerts = () => (
    <div className="alerts-view">
      <div className="alerts-header">
        <h3>Active Alerts ({alerts.length})</h3>
        <button onClick={loadMetrics} className="refresh-btn">
          🔄 Refresh
        </button>
      </div>

      {alerts.length === 0 ? (
        <div className="no-alerts">
          <div className="no-alerts-icon">✅</div>
          <div className="no-alerts-message">No active alerts</div>
        </div>
      ) : (
        <div className="alerts-list">
          {alerts.map((alert) => (
            <div key={alert.id} className="alert-card">
              <div className="alert-header">
                <div
                  className="alert-severity-badge"
                  style={{ backgroundColor: getSeverityColor(alert.severity) }}
                >
                  {alert.severity.toUpperCase()}
                </div>
                <div className="alert-type">{alert.type.replace('_', ' ').toUpperCase()}</div>
                <div className="alert-timestamp">{new Date(alert.timestamp).toLocaleString()}</div>
              </div>

              <div className="alert-body">
                <div className="alert-provider">Provider: {alert.providerId}</div>
                <div className="alert-message">{alert.message}</div>
                <div className="alert-details">
                  Value: {alert.value.toFixed(2)} | Threshold: {alert.threshold.toFixed(2)}
                </div>
              </div>

              <div className="alert-actions">
                <button className="resolve-alert-btn" onClick={() => resolveAlert(alert.id)}>
                  Resolve Alert
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderHealth = () => (
    <div className="health-view">
      <div className="health-grid">
        {healthStatuses.map((status) => (
          <div key={status.providerId} className="health-card">
            <div className="health-header">
              <h3>{status.providerId}</h3>
              <div
                className="health-status"
                style={{ backgroundColor: getStatusColor(status.status) }}
              >
                {status.status.toUpperCase()}
              </div>
            </div>

            <div className="health-details">
              <div className="health-score">
                <div className="score-label">Health Score</div>
                <div className="score-value">{(status.healthScore * 100).toFixed(0)}%</div>
                <div className="score-bar">
                  <div
                    className="score-fill"
                    style={{
                      width: `${status.healthScore * 100}%`,
                      backgroundColor:
                        status.healthScore > 0.8
                          ? '#28a745'
                          : status.healthScore > 0.6
                            ? '#ffc107'
                            : '#dc3545',
                    }}
                  />
                </div>
              </div>

              <div className="health-metrics">
                <div className="health-metric-item">
                  <span>Last Check:</span>
                  <span>{new Date(status.lastCheck).toLocaleString()}</span>
                </div>
                <div className="health-metric-item">
                  <span>Response Time:</span>
                  <span>{formatDuration(status.responseTime)}</span>
                </div>
                <div className="health-metric-item">
                  <span>Error Rate:</span>
                  <span>{(status.errorRate * 100).toFixed(1)}%</span>
                </div>
                <div className="health-metric-item">
                  <span>Consecutive Failures:</span>
                  <span>{status.consecutiveFailures}</span>
                </div>
              </div>

              {status.capabilities.length > 0 && (
                <div className="capabilities">
                  <div className="capabilities-label">Capabilities:</div>
                  <div className="capabilities-list">
                    {status.capabilities.map((capability) => (
                      <span key={capability} className="capability-tag">
                        {capability}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="metrics-dashboard">
      <div className="sidebar">
        <div className="sidebar-header">
          <h2>Cross-Desktop TTS</h2>
        </div>
        <nav className="sidebar-nav">
          <button onClick={onBack}>🗣️ Speak</button>
          <button onClick={onBack}>⚙️ Settings</button>
          <button className="active">📊 Metrics</button>
          <button onClick={onBack}>ℹ️ About</button>
        </nav>
      </div>

      <div className="main-content">
        <div className="content-header">
          <h1>Provider Metrics Dashboard</h1>
          <div className="header-controls">
            <select
              value={selectedTimeRange}
              onChange={(e) => setSelectedTimeRange(e.target.value as TimeRange)}
              className="time-range-select"
              aria-label="Select time range for metrics"
            >
              <option value="1h">Last Hour</option>
              <option value="6h">Last 6 Hours</option>
              <option value="24h">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>

            <select
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value)}
              className="provider-select"
              aria-label="Select provider to filter metrics"
            >
              <option value="all">All Providers</option>
              {healthStatuses.map((status) => (
                <option key={status.providerId} value={status.providerId}>
                  {status.providerId}
                </option>
              ))}
            </select>

            <button onClick={onBack} className="back-btn">
              ← Back
            </button>
          </div>
        </div>

        <div className="dashboard-tabs">
          <button
            className={activeTab === 'overview' ? 'tab-active' : 'tab'}
            onClick={() => setActiveTab('overview')}
          >
            Overview
          </button>
          <button
            className={activeTab === 'metrics' ? 'tab-active' : 'tab'}
            onClick={() => setActiveTab('metrics')}
          >
            Detailed Metrics
          </button>
          <button
            className={activeTab === 'alerts' ? 'tab-active' : 'tab'}
            onClick={() => setActiveTab('alerts')}
          >
            Alerts ({alerts.length})
          </button>
          <button
            className={activeTab === 'health' ? 'tab-active' : 'tab'}
            onClick={() => setActiveTab('health')}
          >
            Health Status
          </button>
        </div>

        <div className="dashboard-content">
          {isLoading && <div className="loading">Loading metrics...</div>}

          {error && (
            <div className="error-message">
              <span>⚠️</span> {error}
            </div>
          )}

          {!isLoading && !error && (
            <>
              {activeTab === 'overview' && renderOverview()}
              {activeTab === 'metrics' && renderMetrics()}
              {activeTab === 'alerts' && renderAlerts()}
              {activeTab === 'health' && renderHealth()}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

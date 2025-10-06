import React, { useState, useEffect, useCallback } from 'react';
import { logger } from '../utils/logger';
import type { RealTimeMetrics, PerformanceAlert } from '../types/metrics';

interface RealTimeMetricsDisplayProps {
  providerId?: string;
  refreshInterval?: number;
  className?: string;
}

export const RealTimeMetricsDisplay: React.FC<RealTimeMetricsDisplayProps> = ({
  providerId,
  refreshInterval = 5000,
  className = '',
}) => {
  const [metrics, setMetrics] = useState<RealTimeMetrics[]>([]);
  const [alerts, setAlerts] = useState<PerformanceAlert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);

  const hasElectron = typeof window !== 'undefined' && typeof window.electronAPI !== 'undefined';

  const loadRealTimeMetrics = useCallback(async () => {
    if (!hasElectron || !window.electronAPI) {
      setError('Real-time metrics require Electron environment');
      setIsLoading(false);
      return;
    }

    try {
      setError(null);

      // Use new enhanced real-time metrics IPC call
      const metricsData = await window.electronAPI.getRealTimeMetrics();
      const alertsData = await window.electronAPI.getMetricsAlerts();

      setMetrics(Array.isArray(metricsData) ? metricsData : [metricsData].filter(Boolean));
      setAlerts(alertsData || []);
    } catch (err) {
      logger.error('Failed to load real-time metrics:', err);
      setError(err instanceof Error ? err.message : 'Failed to load real-time metrics');
    } finally {
      setIsLoading(false);
    }
  }, [hasElectron, providerId]);

  const subscribeToMetrics = useCallback(async () => {
    if (!hasElectron || !window.electronAPI || isSubscribed) return;

    try {
      await window.electronAPI.subscribeToMetrics();
      setIsSubscribed(true);
      logger.info('Subscribed to real-time metrics updates');
    } catch (err) {
      logger.error('Failed to subscribe to metrics:', err);
    }
  }, [hasElectron, providerId, isSubscribed]);

  const unsubscribeFromMetrics = useCallback(async () => {
    if (!hasElectron || !window.electronAPI || !isSubscribed) return;

    try {
      await window.electronAPI.unsubscribeFromMetrics();
      setIsSubscribed(false);
      logger.info('Unsubscribed from real-time metrics updates');
    } catch (err) {
      logger.error('Failed to unsubscribe from metrics:', err);
    }
  }, [hasElectron, providerId, isSubscribed]);

  useEffect(() => {
    loadRealTimeMetrics();
    subscribeToMetrics();

    const interval = setInterval(loadRealTimeMetrics, refreshInterval);

    return () => {
      clearInterval(interval);
      unsubscribeFromMetrics();
    };
  }, [loadRealTimeMetrics, subscribeToMetrics, unsubscribeFromMetrics, refreshInterval]);

  const formatLatency = (ms: number): string => {
    if (ms < 1000) return `${ms.toFixed(0)}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const formatThroughput = (rpm: number): string => {
    return `${rpm.toFixed(1)} RPM`;
  };

  const getHealthColor = (score: number): string => {
    if (score >= 0.9) return 'text-green-600';
    if (score >= 0.7) return 'text-yellow-600';
    if (score >= 0.5) return 'text-orange-600';
    return 'text-red-600';
  };

  const getHealthStatus = (score: number): string => {
    if (score >= 0.9) return 'Excellent';
    if (score >= 0.7) return 'Good';
    if (score >= 0.5) return 'Fair';
    return 'Poor';
  };

  if (error) {
    return (
      <div className={`real-time-metrics-error ${className}`}>
        <div className="error-message">
          <span className="text-red-600">⚠️ {error}</span>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className={`real-time-metrics-loading ${className}`}>
        <div className="loading-spinner">Loading real-time metrics...</div>
      </div>
    );
  }

  return (
    <div className={`real-time-metrics ${className}`}>
      <div className="metrics-header">
        <h3 className="text-lg font-semibold mb-4">
          Real-Time Metrics
          {isSubscribed && <span className="ml-2 text-green-500">🔴 Live</span>}
        </h3>
      </div>

      {metrics.length === 0 ? (
        <div className="no-metrics">
          <p className="text-gray-500">No real-time metrics available</p>
        </div>
      ) : (
        <div className="metrics-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {metrics.map((metric) => (
            <div
              key={metric.providerId}
              className="metric-card bg-white p-4 rounded-lg shadow-sm border"
            >
              <div className="metric-header mb-3">
                <h4 className="font-medium text-gray-900">{metric.providerId}</h4>
                <span className="text-xs text-gray-500">
                  {new Date(metric.timestamp).toLocaleTimeString()}
                </span>
              </div>

              <div className="metric-stats space-y-2">
                <div className="stat-item flex justify-between">
                  <span className="text-gray-600">Response Time:</span>
                  <span className="font-medium">{formatLatency(metric.responseTime)}</span>
                </div>

                <div className="stat-item flex justify-between">
                  <span className="text-gray-600">Success Rate:</span>
                  <span className="font-medium">{(metric.successRate * 100).toFixed(1)}%</span>
                </div>

                <div className="stat-item flex justify-between">
                  <span className="text-gray-600">Throughput:</span>
                  <span className="font-medium">{formatThroughput(metric.throughput)}</span>
                </div>

                <div className="stat-item flex justify-between">
                  <span className="text-gray-600">Error Rate:</span>
                  <span className="font-medium">{(metric.errorRate * 100).toFixed(1)}%</span>
                </div>

                <div className="stat-item flex justify-between">
                  <span className="text-gray-600">Health Score:</span>
                  <span className={`font-medium ${getHealthColor(metric.healthScore)}`}>
                    {getHealthStatus(metric.healthScore)} ({(metric.healthScore * 100).toFixed(0)}%)
                  </span>
                </div>

                {metric.activeConnections !== undefined && (
                  <div className="stat-item flex justify-between">
                    <span className="text-gray-600">Active Connections:</span>
                    <span className="font-medium">{metric.activeConnections}</span>
                  </div>
                )}

                {metric.cpuUsage !== undefined && (
                  <div className="stat-item flex justify-between">
                    <span className="text-gray-600">CPU Usage:</span>
                    <span className="font-medium">{(metric.cpuUsage * 100).toFixed(1)}%</span>
                  </div>
                )}

                {metric.memoryUsage !== undefined && (
                  <div className="stat-item flex justify-between">
                    <span className="text-gray-600">Memory Usage:</span>
                    <span className="font-medium">{(metric.memoryUsage * 100).toFixed(1)}%</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {alerts.length > 0 && (
        <div className="alerts-section mt-6">
          <h4 className="text-md font-semibold mb-3 text-red-600">
            Active Alerts ({alerts.length})
          </h4>
          <div className="alerts-list space-y-2">
            {alerts.slice(0, 3).map((alert) => (
              <div
                key={alert.id}
                className="alert-item bg-red-50 border border-red-200 rounded-md p-3"
              >
                <div className="flex justify-between items-start">
                  <div className="alert-content">
                    <div className="alert-message font-medium text-red-800">{alert.message}</div>
                    <div className="alert-details text-sm text-red-600">
                      {alert.type} - {alert.severity} severity
                    </div>
                    <div className="alert-time text-xs text-red-500">
                      {new Date(alert.timestamp).toLocaleString()}
                    </div>
                  </div>
                  <div className="alert-severity">
                    <span
                      className={`px-2 py-1 rounded text-xs font-medium ${
                        alert.severity === 'critical'
                          ? 'bg-red-600 text-white'
                          : alert.severity === 'high'
                            ? 'bg-red-500 text-white'
                            : alert.severity === 'medium'
                              ? 'bg-yellow-500 text-white'
                              : 'bg-gray-500 text-white'
                      }`}
                    >
                      {alert.severity}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

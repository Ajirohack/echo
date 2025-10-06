import React, { useState, useEffect, useCallback, useRef } from 'react';
import { logger } from '../utils/logger';
import { PerformanceAlert } from '../../shared/types/metrics';
import '../styles/EnhancedProviderDashboard.css';

// Enhanced interfaces for real-time monitoring
interface RealTimeMetrics {
  providerId: string;
  timestamp: Date;
  responseTime: number;
  successRate: number;
  throughput: number;
  activeConnections: number;
  errorRate: number;
  healthScore: number;
  cpuUsage?: number;
  memoryUsage?: number;
}

interface ChartDataPoint {
  timestamp: Date;
  value: number;
  providerId?: string;
}

interface SystemHealthSummary {
  totalProviders: number;
  healthyProviders: number;
  degradedProviders: number;
  unhealthyProviders: number;
  totalRequests: number;
  successfulRequests: number;
  averageResponseTime: number;
  systemHealthScore: number;
  alertCount: number;
  criticalAlertCount: number;
}

interface EnhancedProviderDashboardProps {
  onBack: () => void;
}

type DashboardView = 'overview' | 'real-time' | 'analytics' | 'alerts' | 'health';
type TimeRange = '5m' | '15m' | '1h' | '6h' | '24h' | '7d';

export const EnhancedProviderDashboard: React.FC<EnhancedProviderDashboardProps> = ({ onBack }) => {
  const [activeView, setActiveView] = useState<DashboardView>('overview');
  const [selectedTimeRange, setSelectedTimeRange] = useState<TimeRange>('1h');
  const [selectedProvider, setSelectedProvider] = useState<string>('all');
  const [realTimeMetrics, setRealTimeMetrics] = useState<RealTimeMetrics[]>([]);
  const [chartData, setChartData] = useState<{
    responseTime: ChartDataPoint[];
    throughput: ChartDataPoint[];
    errorRate: ChartDataPoint[];
    healthScore: ChartDataPoint[];
  }>({
    responseTime: [],
    throughput: [],
    errorRate: [],
    healthScore: [],
  });
  const [alerts, setAlerts] = useState<PerformanceAlert[]>([]);
  const [systemHealth, setSystemHealth] = useState<SystemHealthSummary | null>(null);
  const [isLiveMode, setIsLiveMode] = useState(true);
  const [refreshInterval, setRefreshInterval] = useState(5000); // 5 seconds
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const hasElectron =
    typeof window !== 'undefined' && typeof (window as any).electronAPI !== 'undefined';

  // Real-time data fetching
  const fetchRealTimeData = useCallback(async () => {
    if (!hasElectron) return;

    try {
      const [metricsData, alertsData, healthData] = await Promise.all([
        (window as any).electronAPI.getProviderMetrics(),
        (window as any).electronAPI.getProviderAlerts(),
        (window as any).electronAPI.getSystemHealth(),
      ]);

      if (metricsData) {
        setRealTimeMetrics(metricsData);
        updateChartData(metricsData);
      }
      if (alertsData) setAlerts(alertsData);
      if (healthData) setSystemHealth(healthData);
    } catch (error) {
      logger.error('Failed to fetch real-time data:', error);
    }
  }, [hasElectron]);

  // Update chart data with new metrics
  const updateChartData = useCallback(
    (metrics: RealTimeMetrics[]) => {
      const now = new Date();
      const timeLimit = getTimeLimitForRange(selectedTimeRange);

      setChartData((prev) => {
        const newData = { ...prev };

        metrics.forEach((metric) => {
          // Add new data points
          newData.responseTime.push({
            timestamp: metric.timestamp,
            value: metric.responseTime,
            providerId: metric.providerId,
          });
          newData.throughput.push({
            timestamp: metric.timestamp,
            value: metric.throughput,
            providerId: metric.providerId,
          });
          newData.errorRate.push({
            timestamp: metric.timestamp,
            value: metric.errorRate,
            providerId: metric.providerId,
          });
          newData.healthScore.push({
            timestamp: metric.timestamp,
            value: metric.healthScore,
            providerId: metric.providerId,
          });
        });

        // Remove old data points
        Object.keys(newData).forEach((key) => {
          newData[key as keyof typeof newData] = newData[key as keyof typeof newData]
            .filter((point) => now.getTime() - point.timestamp.getTime() <= timeLimit)
            .slice(-100); // Keep last 100 points max
        });

        return newData;
      });
    },
    [selectedTimeRange]
  );

  // Get time limit in milliseconds for the selected range
  const getTimeLimitForRange = (range: TimeRange): number => {
    const limits = {
      '5m': 5 * 60 * 1000,
      '15m': 15 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '6h': 6 * 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
    };
    return limits[range];
  };

  // Setup real-time updates
  useEffect(() => {
    if (isLiveMode) {
      fetchRealTimeData();
      intervalRef.current = setInterval(fetchRealTimeData, refreshInterval);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isLiveMode, refreshInterval, fetchRealTimeData]);

  // Format utilities
  const formatNumber = (num: number): string => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  const formatDuration = (ms: number): string => {
    if (ms < 1000) return `${ms.toFixed(0)}ms`;
    return `${(ms / 1000).toFixed(2)}s`;
  };

  // Simple SVG Chart Component
  const LineChart: React.FC<{
    data: ChartDataPoint[];
    width: number;
    height: number;
    color: string;
    title: string;
    unit: string;
  }> = ({ data, width, height, color, title, unit }) => {
    if (data.length === 0) return null;

    const margin = { top: 20, right: 20, bottom: 30, left: 40 };
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;

    const minValue = Math.min(...data.map((d) => d.value));
    const maxValue = Math.max(...data.map((d) => d.value));
    const valueRange = maxValue - minValue || 1;

    const minTime = Math.min(...data.map((d) => d.timestamp.getTime()));
    const maxTime = Math.max(...data.map((d) => d.timestamp.getTime()));
    const timeRange = maxTime - minTime || 1;

    const getX = (timestamp: Date) =>
      margin.left + ((timestamp.getTime() - minTime) / timeRange) * chartWidth;

    const getY = (value: number) =>
      margin.top + chartHeight - ((value - minValue) / valueRange) * chartHeight;

    const pathData = data
      .map((point, index) => {
        const x = getX(point.timestamp);
        const y = getY(point.value);
        return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
      })
      .join(' ');

    return (
      <div className="chart-container">
        <h4 className="chart-title">{title}</h4>
        <svg width={width} height={height}>
          {/* Grid lines */}
          <defs>
            <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e0e0e0" strokeWidth="1" />
            </pattern>
          </defs>
          <rect
            width={chartWidth}
            height={chartHeight}
            x={margin.left}
            y={margin.top}
            fill="url(#grid)"
          />

          {/* Chart line */}
          <path
            d={pathData}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data points */}
          {data.map((point, index) => (
            <circle
              key={index}
              cx={getX(point.timestamp)}
              cy={getY(point.value)}
              r="3"
              fill={color}
            />
          ))}

          {/* Axes */}
          <line
            x1={margin.left}
            y1={margin.top + chartHeight}
            x2={margin.left + chartWidth}
            y2={margin.top + chartHeight}
            stroke="#333"
            strokeWidth="1"
          />
          <line
            x1={margin.left}
            y1={margin.top}
            x2={margin.left}
            y2={margin.top + chartHeight}
            stroke="#333"
            strokeWidth="1"
          />

          {/* Y-axis labels */}
          <text x={margin.left - 10} y={margin.top} textAnchor="end" fontSize="12" fill="#666">
            {maxValue.toFixed(1)}
            {unit}
          </text>
          <text
            x={margin.left - 10}
            y={margin.top + chartHeight}
            textAnchor="end"
            fontSize="12"
            fill="#666"
          >
            {minValue.toFixed(1)}
            {unit}
          </text>
        </svg>
      </div>
    );
  };

  // Render overview with system health summary
  const renderOverview = () => {
    if (!systemHealth) return <div>Loading system health...</div>;

    return (
      <div className="dashboard-overview">
        <div className="system-health-summary">
          <div className="health-cards">
            <div className="health-card">
              <div className="health-value">{systemHealth.totalProviders}</div>
              <div className="health-label">Total Providers</div>
            </div>
            <div className="health-card">
              <div className="health-value healthy">{systemHealth.healthyProviders}</div>
              <div className="health-label">Healthy</div>
            </div>
            <div className="health-card">
              <div className="health-value degraded">{systemHealth.degradedProviders}</div>
              <div className="health-label">Degraded</div>
            </div>
            <div className="health-card">
              <div className="health-value unhealthy">{systemHealth.unhealthyProviders}</div>
              <div className="health-label">Unhealthy</div>
            </div>
          </div>

          <div className="performance-summary">
            <div className="perf-metric">
              <span>Total Requests:</span>
              <span>{formatNumber(systemHealth.totalRequests)}</span>
            </div>
            <div className="perf-metric">
              <span>Success Rate:</span>
              <span>
                {((systemHealth.successfulRequests / systemHealth.totalRequests) * 100).toFixed(1)}%
              </span>
            </div>
            <div className="perf-metric">
              <span>Avg Response Time:</span>
              <span>{formatDuration(systemHealth.averageResponseTime)}</span>
            </div>
            <div className="perf-metric">
              <span>System Health Score:</span>
              <span>{(systemHealth.systemHealthScore * 100).toFixed(0)}%</span>
            </div>
          </div>
        </div>

        {alerts.length > 0 && (
          <div className="alerts-overview">
            <h3>Active Alerts ({alerts.length})</h3>
            <div className="alert-summary">
              <div className="alert-count critical">
                <span>{systemHealth.criticalAlertCount}</span>
                <span>Critical</span>
              </div>
              <div className="alert-count total">
                <span>{systemHealth.alertCount}</span>
                <span>Total</span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Render real-time charts
  const renderRealTimeCharts = () => (
    <div className="real-time-charts">
      <div className="charts-grid">
        <LineChart
          data={chartData.responseTime}
          width={400}
          height={200}
          color="#007bff"
          title="Response Time"
          unit="ms"
        />
        <LineChart
          data={chartData.throughput}
          width={400}
          height={200}
          color="#28a745"
          title="Throughput"
          unit="/s"
        />
        <LineChart
          data={chartData.errorRate}
          width={400}
          height={200}
          color="#dc3545"
          title="Error Rate"
          unit="%"
        />
        <LineChart
          data={chartData.healthScore}
          width={400}
          height={200}
          color="#17a2b8"
          title="Health Score"
          unit="%"
        />
      </div>
    </div>
  );

  // Render provider analytics
  const renderAnalytics = () => (
    <div className="provider-analytics">
      <div className="analytics-grid">
        {realTimeMetrics.map((metric) => (
          <div key={metric.providerId} className="provider-analytics-card">
            <h4>{metric.providerId}</h4>
            <div className="analytics-metrics">
              <div className="metric">
                <span>Response Time:</span>
                <span>{formatDuration(metric.responseTime)}</span>
              </div>
              <div className="metric">
                <span>Success Rate:</span>
                <span>{(metric.successRate * 100).toFixed(1)}%</span>
              </div>
              <div className="metric">
                <span>Throughput:</span>
                <span>{metric.throughput.toFixed(1)}/s</span>
              </div>
              <div className="metric">
                <span>Active Connections:</span>
                <span>{metric.activeConnections}</span>
              </div>
              <div className="metric">
                <span>Health Score:</span>
                <span>{(metric.healthScore * 100).toFixed(0)}%</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  // Render alerts view
  const renderAlerts = () => (
    <div className="alerts-view">
      <div className="alerts-header">
        <h3>Provider Alerts</h3>
        <div className="alert-filters">
          <select
            onChange={(e) => setSelectedProvider(e.target.value)}
            value={selectedProvider}
            aria-label="Filter alerts by provider"
          >
            <option value="all">All Providers</option>
            {realTimeMetrics.map((metric) => (
              <option key={metric.providerId} value={metric.providerId}>
                {metric.providerId}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="alerts-list">
        {alerts
          .filter((alert) => selectedProvider === 'all' || alert.providerId === selectedProvider)
          .map((alert) => (
            <div key={alert.id} className="alert-card">
              <div className="alert-header">
                <div className={`alert-severity ${alert.severity}`}>{alert.severity}</div>
                <div className="alert-type">{alert.type}</div>
                <div className="alert-provider">{alert.providerId}</div>
              </div>
              <div className="alert-content">
                <div className="alert-message">{alert.message}</div>
                <div className="alert-details">
                  <span>Value: {alert.value}</span>
                  <span>Threshold: {alert.threshold}</span>
                  <span>Time: {alert.timestamp.toLocaleString()}</span>
                </div>
              </div>
              {!alert.resolved && (
                <button
                  className="resolve-alert-btn"
                  onClick={() => {
                    // Handle alert resolution
                    setAlerts((prev) =>
                      prev.map((a) =>
                        a.id === alert.id ? { ...a, resolved: true, resolvedAt: new Date() } : a
                      )
                    );
                  }}
                >
                  Resolve
                </button>
              )}
            </div>
          ))}
      </div>
    </div>
  );

  return (
    <div className="enhanced-provider-dashboard">
      <div className="dashboard-header">
        <div className="header-left">
          <button onClick={onBack} className="back-btn">
            ← Back
          </button>
          <h2>Enhanced Provider Dashboard</h2>
        </div>

        <div className="header-controls">
          <div className="live-mode-toggle">
            <label>
              <input
                type="checkbox"
                checked={isLiveMode}
                onChange={(e) => setIsLiveMode(e.target.checked)}
              />
              Live Mode
            </label>
          </div>

          <select
            onChange={(e) => setRefreshInterval(Number(e.target.value))}
            value={refreshInterval}
            disabled={!isLiveMode}
            aria-label="Set refresh interval"
          >
            <option value={1000}>1s</option>
            <option value={5000}>5s</option>
            <option value={10000}>10s</option>
            <option value={30000}>30s</option>
          </select>

          <select
            value={selectedTimeRange}
            onChange={(e) => setSelectedTimeRange(e.target.value as TimeRange)}
            aria-label="Select time range"
          >
            <option value="5m">5 minutes</option>
            <option value="15m">15 minutes</option>
            <option value="1h">1 hour</option>
            <option value="6h">6 hours</option>
            <option value="24h">24 hours</option>
            <option value="7d">7 days</option>
          </select>
        </div>
      </div>

      <div className="dashboard-nav">
        {(['overview', 'real-time', 'analytics', 'alerts'] as DashboardView[]).map((view) => (
          <button
            key={view}
            className={`nav-btn ${activeView === view ? 'active' : ''}`}
            onClick={() => setActiveView(view)}
          >
            {view.charAt(0).toUpperCase() + view.slice(1).replace('-', ' ')}
          </button>
        ))}
      </div>

      <div className="dashboard-content">
        {activeView === 'overview' && renderOverview()}
        {activeView === 'real-time' && renderRealTimeCharts()}
        {activeView === 'analytics' && renderAnalytics()}
        {activeView === 'alerts' && renderAlerts()}
      </div>

      <style>{`
        .enhanced-provider-dashboard {
          padding: 20px;
          background: #f8f9fa;
          min-height: 100vh;
        }

        .dashboard-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
          padding: 15px;
          background: white;
          border-radius: 8px;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
        }

        .header-left {
          display: flex;
          align-items: center;
          gap: 15px;
        }

        .back-btn {
          padding: 8px 16px;
          background: #6c757d;
          color: white;
          border: none;
          border-radius: 4px;
          cursor: pointer;
        }

        .header-controls {
          display: flex;
          align-items: center;
          gap: 15px;
        }

        .live-mode-toggle label {
          display: flex;
          align-items: center;
          gap: 5px;
        }

        .dashboard-nav {
          display: flex;
          gap: 10px;
          margin-bottom: 20px;
        }

        .nav-btn {
          padding: 10px 20px;
          background: white;
          border: 1px solid #dee2e6;
          border-radius: 4px;
          cursor: pointer;
          transition: all 0.2s;
        }

        .nav-btn.active {
          background: #007bff;
          color: white;
          border-color: #007bff;
        }

        .dashboard-content {
          background: white;
          border-radius: 8px;
          padding: 20px;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
        }

        .health-cards {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
          gap: 15px;
          margin-bottom: 20px;
        }

        .health-card {
          padding: 20px;
          background: #f8f9fa;
          border-radius: 8px;
          text-align: center;
        }

        .health-value {
          font-size: 2em;
          font-weight: bold;
          margin-bottom: 5px;
        }

        .health-label {
          color: #6c757d;
          font-size: 0.9em;
        }

        .performance-summary {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
          gap: 15px;
        }

        .perf-metric {
          display: flex;
          justify-content: space-between;
          padding: 10px;
          background: #f8f9fa;
          border-radius: 4px;
        }

        .charts-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
          gap: 20px;
        }

        .chart-container {
          background: #f8f9fa;
          border-radius: 8px;
          padding: 15px;
        }

        .chart-title {
          margin: 0 0 10px 0;
          color: #333;
        }

        .analytics-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
          gap: 20px;
        }

        .provider-analytics-card {
          padding: 20px;
          background: #f8f9fa;
          border-radius: 8px;
        }

        .analytics-metrics {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .metric {
          display: flex;
          justify-content: space-between;
        }

        .alerts-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
        }

        .alerts-list {
          display: flex;
          flex-direction: column;
          gap: 15px;
        }

        .alert-card {
          padding: 15px;
          border: 1px solid #dee2e6;
          border-radius: 8px;
          background: white;
        }

        .alert-header {
          display: flex;
          gap: 10px;
          margin-bottom: 10px;
        }

        .alert-severity {
          padding: 4px 8px;
          border-radius: 4px;
          color: white;
          font-size: 0.8em;
          font-weight: bold;
        }

        .alert-type,
        .alert-provider {
          padding: 4px 8px;
          background: #e9ecef;
          border-radius: 4px;
          font-size: 0.8em;
        }

        .alert-details {
          display: flex;
          gap: 15px;
          font-size: 0.9em;
          color: #6c757d;
          margin-top: 10px;
        }

        .resolve-alert-btn {
          padding: 6px 12px;
          background: #28a745;
          color: white;
          border: none;
          border-radius: 4px;
          cursor: pointer;
          margin-top: 10px;
        }

        .alerts-overview {
          margin-top: 20px;
          padding: 20px;
          background: #f8f9fa;
          border-radius: 8px;
        }

        .alert-summary {
          display: flex;
          gap: 20px;
          margin-top: 10px;
        }

        .alert-count {
          text-align: center;
          padding: 15px;
          border-radius: 8px;
          background: white;
        }

        .alert-count.critical {
          border-left: 4px solid #dc3545;
        }

        .alert-count.total {
          border-left: 4px solid #007bff;
        }

        .alert-count span:first-child {
          display: block;
          font-size: 1.5em;
          font-weight: bold;
        }

        .alert-count span:last-child {
          font-size: 0.9em;
          color: #6c757d;
        }
      `}</style>
    </div>
  );
};

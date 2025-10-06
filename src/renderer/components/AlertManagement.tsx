import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  AlertRule,
  NotificationChannel,
  AlertingMetrics,
} from '../../main/services/providerAlertingService';

interface AlertManagementProps {
  className?: string;
}

type ActiveView = 'alerts' | 'rules' | 'channels' | 'metrics';

interface AlertFilters {
  severity: string[];
  status: string[];
  provider: string[];
  timeRange: string;
}

const AlertManagement: React.FC<AlertManagementProps> = ({ className = '' }) => {
  const [activeView, setActiveView] = useState<ActiveView>('alerts');
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [metrics, setMetrics] = useState<AlertingMetrics | null>(null);
  const [alertRules, _setAlertRules] = useState<AlertRule[]>([]);
  const [notificationChannels, _setNotificationChannels] = useState<NotificationChannel[]>([]);
  const [filters, setFilters] = useState<AlertFilters>({
    severity: [],
    status: [],
    provider: [],
    timeRange: '24h',
  });
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);
  const [showCreateRule, setShowCreateRule] = useState(false);
  const [showCreateChannel, setShowCreateChannel] = useState(false);

  // Fetch data
  const fetchAlerts = useCallback(async () => {
    try {
      if (window.electronAPI?.providerAlertingService) {
        const activeAlerts = await window.electronAPI.providerAlertingService.getActiveAlerts();
        setAlerts(activeAlerts);
      }
    } catch (error) {
      // console.error('Failed to fetch alerts:', error);
    }
  }, []);

  const fetchMetrics = useCallback(async () => {
    try {
      if (window.electronAPI?.providerAlertingService) {
        const alertingMetrics =
          await window.electronAPI.providerAlertingService.getAlertingMetrics();
        setMetrics(alertingMetrics);
      }
    } catch (error) {
      // console.error('Failed to fetch metrics:', error);
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
    fetchMetrics();

    const interval = setInterval(() => {
      fetchAlerts();
      fetchMetrics();
    }, 30000); // Update every 30 seconds

    return () => clearInterval(interval);
  }, [fetchAlerts, fetchMetrics]);

  // Filter alerts
  const filteredAlerts = alerts.filter((alert) => {
    if (filters.severity.length > 0 && !filters.severity.includes(alert.severity)) {
      return false;
    }
    if (filters.status.length > 0 && !filters.status.includes(alert.status)) {
      return false;
    }
    if (filters.provider.length > 0 && !filters.provider.includes(alert.providerId)) {
      return false;
    }
    return true;
  });

  // Handle alert actions
  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      if (window.electronAPI?.providerAlertingService) {
        await window.electronAPI.providerAlertingService.acknowledgeAlert(alertId, 'user');
        fetchAlerts();
      }
    } catch (error) {
      // console.error('Failed to acknowledge alert:', error);
    }
  };

  const handleResolveAlert = async (alertId: string) => {
    try {
      if (window.electronAPI?.providerAlertingService) {
        await window.electronAPI.providerAlertingService.resolveAlert(alertId);
        fetchAlerts();
      }
    } catch (error) {
      // console.error('Failed to resolve alert:', error);
    }
  };

  // Get severity color
  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical':
        return 'text-red-600 bg-red-100';
      case 'high':
        return 'text-orange-600 bg-orange-100';
      case 'medium':
        return 'text-yellow-600 bg-yellow-100';
      case 'low':
        return 'text-blue-600 bg-blue-100';
      default:
        return 'text-gray-600 bg-gray-100';
    }
  };

  // Get status color
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'text-red-600 bg-red-100';
      case 'acknowledged':
        return 'text-yellow-600 bg-yellow-100';
      case 'resolved':
        return 'text-green-600 bg-green-100';
      case 'suppressed':
        return 'text-gray-600 bg-gray-100';
      default:
        return 'text-gray-600 bg-gray-100';
    }
  };

  // Render alerts view
  const renderAlertsView = () => (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-white p-4 rounded-lg shadow">
        <h3 className="text-lg font-semibold mb-4">Filters</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Severity</label>
            <select
              multiple
              title="Severity Filter"
              className="w-full p-2 border border-gray-300 rounded-md"
              value={filters.severity}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  severity: Array.from(e.target.selectedOptions, (option) => option.value),
                }))
              }
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Status</label>
            <select
              multiple
              title="Status Filter"
              className="w-full p-2 border border-gray-300 rounded-md"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: Array.from(e.target.selectedOptions, (option) => option.value),
                }))
              }
            >
              <option value="active">Active</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
              <option value="suppressed">Suppressed</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Time Range</label>
            <select
              className="w-full p-2 border border-gray-300 rounded-md"
              title="Time Range Filter"
              value={filters.timeRange}
              onChange={(e) => setFilters((prev) => ({ ...prev, timeRange: e.target.value }))}
            >
              <option value="1h">Last Hour</option>
              <option value="24h">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              onClick={() =>
                setFilters({ severity: [], status: [], provider: [], timeRange: '24h' })
              }
              className="px-4 py-2 bg-gray-500 text-white rounded-md hover:bg-gray-600"
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {/* Alerts List */}
      <div className="bg-white rounded-lg shadow">
        <div className="p-4 border-b border-gray-200">
          <h3 className="text-lg font-semibold">Active Alerts ({filteredAlerts.length})</h3>
        </div>
        <div className="divide-y divide-gray-200">
          {filteredAlerts.length === 0 ? (
            <div className="p-8 text-center text-gray-500">No alerts match the current filters</div>
          ) : (
            filteredAlerts.map((alert) => (
              <div key={alert.id} className="p-4 hover:bg-gray-50">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center space-x-2 mb-2">
                      <span
                        className={`px-2 py-1 text-xs font-medium rounded-full ${getSeverityColor(alert.severity)}`}
                      >
                        {alert.severity.toUpperCase()}
                      </span>
                      <span
                        className={`px-2 py-1 text-xs font-medium rounded-full ${getStatusColor(alert.status)}`}
                      >
                        {alert.status.toUpperCase()}
                      </span>
                      <span className="text-sm text-gray-500">{alert.providerId}</span>
                    </div>
                    <h4 className="text-lg font-medium text-gray-900 mb-1">{alert.title}</h4>
                    <p className="text-sm text-gray-600 mb-2">{alert.message}</p>
                    <div className="flex items-center space-x-4 text-xs text-gray-500">
                      <span>Triggered: {new Date(alert.timestamp).toLocaleString()}</span>
                      {alert.acknowledgedAt && (
                        <span>Acknowledged: {new Date(alert.acknowledgedAt).toLocaleString()}</span>
                      )}
                      {alert.escalationLevel > 0 && (
                        <span className="text-orange-600">
                          Escalation Level: {alert.escalationLevel}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex space-x-2 ml-4">
                    {alert.status === 'active' && (
                      <>
                        <button
                          onClick={() => handleAcknowledgeAlert(alert.id)}
                          className="px-3 py-1 text-sm bg-yellow-500 text-white rounded hover:bg-yellow-600"
                        >
                          Acknowledge
                        </button>
                        <button
                          onClick={() => handleResolveAlert(alert.id)}
                          className="px-3 py-1 text-sm bg-green-500 text-white rounded hover:bg-green-600"
                        >
                          Resolve
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => setSelectedAlert(alert)}
                      className="px-3 py-1 text-sm bg-blue-500 text-white rounded hover:bg-blue-600"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  // Render metrics view
  const renderMetricsView = () => (
    <div className="space-y-6">
      {metrics && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Total Alerts</h3>
              <p className="text-3xl font-bold text-blue-600">{metrics.totalAlerts}</p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Active Alerts</h3>
              <p className="text-3xl font-bold text-red-600">{metrics.activeAlerts}</p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Resolved Alerts</h3>
              <p className="text-3xl font-bold text-green-600">{metrics.resolvedAlerts}</p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Avg Resolution Time</h3>
              <p className="text-3xl font-bold text-purple-600">
                {Math.round(metrics.averageResolutionTime / 60000)}m
              </p>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Alerts by Severity */}
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Alerts by Severity</h3>
              <div className="space-y-3">
                {Object.entries(metrics.alertsBySeverity).map(([severity, count]) => (
                  <div key={severity} className="flex items-center justify-between">
                    <span
                      className={`px-2 py-1 text-xs font-medium rounded-full ${getSeverityColor(severity)}`}
                    >
                      {severity.toUpperCase()}
                    </span>
                    <span className="text-lg font-semibold">{count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Alerts by Provider */}
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Alerts by Provider</h3>
              <div className="space-y-3">
                {Object.entries(metrics.alertsByProvider).map(([provider, count]) => (
                  <div key={provider} className="flex items-center justify-between">
                    <span className="text-sm font-medium text-gray-700">{provider}</span>
                    <span className="text-lg font-semibold">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Additional Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Escalation Rate</h3>
              <p className="text-2xl font-bold text-orange-600">
                {(metrics.escalationRate * 100).toFixed(1)}%
              </p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">False Positive Rate</h3>
              <p className="text-2xl font-bold text-yellow-600">
                {(metrics.falsePositiveRate * 100).toFixed(1)}%
              </p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Notification Delivery</h3>
              <p className="text-2xl font-bold text-green-600">
                {(metrics.notificationDeliveryRate * 100).toFixed(1)}%
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );

  // Render rules view
  const renderRulesView = () => (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold">Alert Rules</h3>
        <button
          onClick={() => setShowCreateRule(true)}
          className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600"
        >
          Create Rule
        </button>
      </div>
      <div className="bg-white rounded-lg shadow">
        <div className="divide-y divide-gray-200">
          {alertRules.map((rule: AlertRule) => (
            <div key={rule.id} className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <h4 className="text-lg font-medium text-gray-900">{rule.name}</h4>
                  <p className="text-sm text-gray-600 mt-1">{rule.description}</p>
                  <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                    <span className={`px-2 py-1 rounded-full ${getSeverityColor(rule.severity)}`}>
                      {rule.severity.toUpperCase()}
                    </span>
                    <span>Conditions: {rule.conditions.length}</span>
                    <span>Actions: {rule.actions.length}</span>
                    {rule.escalationRules && (
                      <span>Escalation Levels: {rule.escalationRules.length}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <label className="flex items-center">
                    <input type="checkbox" checked={rule.enabled} className="mr-2" readOnly />
                    <span className="text-sm">Enabled</span>
                  </label>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  // Render channels view
  const renderChannelsView = () => (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold">Notification Channels</h3>
        <button
          onClick={() => setShowCreateChannel(true)}
          className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600"
        >
          Add Channel
        </button>
      </div>
      <div className="bg-white rounded-lg shadow">
        <div className="divide-y divide-gray-200">
          {notificationChannels.map((channel: NotificationChannel) => (
            <div key={channel.id} className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <h4 className="text-lg font-medium text-gray-900">{channel.name}</h4>
                  <p className="text-sm text-gray-600 mt-1">Type: {channel.type}</p>
                  <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                    <span>Severities: {channel.severityFilter.join(', ')}</span>
                    {channel.providerFilter && (
                      <span>Providers: {channel.providerFilter.join(', ')}</span>
                    )}
                    {channel.quietHours?.enabled && (
                      <span>
                        Quiet Hours: {channel.quietHours.start} - {channel.quietHours.end}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <label className="flex items-center">
                    <input type="checkbox" checked={channel.enabled} className="mr-2" readOnly />
                    <span className="text-sm">Enabled</span>
                  </label>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className={`p-6 ${className}`}>
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Alert Management</h2>
        <p className="text-gray-600">
          Monitor and manage provider alerts, rules, and notifications
        </p>
      </div>

      {/* Navigation */}
      <div className="mb-6">
        <nav className="flex space-x-4">
          {[
            { key: 'alerts', label: 'Alerts' },
            { key: 'rules', label: 'Rules' },
            { key: 'channels', label: 'Channels' },
            { key: 'metrics', label: 'Metrics' },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveView(tab.key as ActiveView)}
              className={`px-4 py-2 rounded-md font-medium ${
                activeView === tab.key
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Content */}
      <div>
        {activeView === 'alerts' && renderAlertsView()}
        {activeView === 'rules' && renderRulesView()}
        {activeView === 'channels' && renderChannelsView()}
        {activeView === 'metrics' && renderMetricsView()}
      </div>

      {/* Alert Details Modal */}
      {selectedAlert && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-2xl w-full mx-4 max-h-96 overflow-y-auto">
            <div className="flex justify-between items-start mb-4">
              <h3 className="text-xl font-semibold">Alert Details</h3>
              <button
                onClick={() => setSelectedAlert(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">Title</label>
                <p className="text-lg">{selectedAlert.title}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Message</label>
                <p>{selectedAlert.message}</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Severity</label>
                  <span
                    className={`px-2 py-1 text-xs font-medium rounded-full ${getSeverityColor(selectedAlert.severity)}`}
                  >
                    {selectedAlert.severity.toUpperCase()}
                  </span>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Status</label>
                  <span
                    className={`px-2 py-1 text-xs font-medium rounded-full ${getStatusColor(selectedAlert.status)}`}
                  >
                    {selectedAlert.status.toUpperCase()}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Provider</label>
                  <p>{selectedAlert.providerId}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Type</label>
                  <p>{selectedAlert.type}</p>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Triggered</label>
                <p>{new Date(selectedAlert.timestamp).toLocaleString()}</p>
              </div>
              {selectedAlert.metadata && (
                <div>
                  <label className="block text-sm font-medium text-gray-700">Metadata</label>
                  <pre className="bg-gray-100 p-2 rounded text-xs overflow-x-auto">
                    {JSON.stringify(selectedAlert.metadata, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showCreateRule && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-2xl w-full mx-4">
            <h3 className="text-xl font-semibold mb-4">Create Alert Rule</h3>
            {/* Rule creation form goes here */}
            <button onClick={() => setShowCreateRule(false)}>Close</button>
          </div>
        </div>
      )}

      {showCreateChannel && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-2xl w-full mx-4">
            <h3 className="text-xl font-semibold mb-4">Create Notification Channel</h3>
            {/* Channel creation form goes here */}
            <button onClick={() => setShowCreateChannel(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AlertManagement;

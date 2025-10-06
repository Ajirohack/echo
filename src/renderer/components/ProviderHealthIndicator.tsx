import React, { useEffect, useState } from 'react';
import { logger } from '../utils/logger';

interface ProviderHealth {
  ok: boolean;
  lastCheck: string;
  responseTime?: number;
  error?: string;
}

interface ProviderHealthIndicatorProps {
  providerId?: string;
  showLabel?: boolean;
  size?: 'small' | 'medium' | 'large';
  className?: string;
}

interface SystemHealth {
  overallStatus: 'healthy' | 'degraded' | 'unhealthy';
  healthyProviders: number;
  totalProviders: number;
  providers: Record<string, ProviderHealth>;
}

export const ProviderHealthIndicator: React.FC<ProviderHealthIndicatorProps> = ({
  providerId,
  showLabel = false,
  size = 'medium',
  className = '',
}) => {
  const [health, setHealth] = useState<ProviderHealth | null>(null);
  const [systemHealth, setSystemHealth] = useState<SystemHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        setLoading(true);
        setError(null);

        // Check if electronAPI is available (not available in web development environment)
        if (!window.electronAPI) {
          setError('Electron API not available (development mode)');
          setLoading(false);
          return;
        }

        if (providerId) {
          // Fetch specific provider health
          const providerHealth = await window.electronAPI.getProviderHealth(providerId);
          setHealth(providerHealth);
        } else {
          // Fetch system health
          const sysHealth = await window.electronAPI.getSystemHealth();
          setSystemHealth(sysHealth);
        }
      } catch (error) {
        logger.error('Failed to fetch health data:', error);
        setError(error instanceof Error ? error.message : 'Failed to fetch health data');
      } finally {
        setLoading(false);
      }
    };

    // Initial fetch
    fetchHealth();

    // Set up real-time event listeners
    const handleHealthUpdate = (data: { providerId: string; health: any }) => {
      try {
        if (providerId && data.providerId === providerId) {
          // Update specific provider health
          const convertedHealth: ProviderHealth = {
            ok: data.health.status === 'healthy',
            lastCheck: data.health.lastCheck || new Date().toISOString(),
            responseTime: data.health.responseTime,
            ...(data.health.status !== 'healthy' && { error: `Status: ${data.health.status}` }),
          };
          setHealth(convertedHealth);
          setError(null); // Clear any previous errors
        }
      } catch (error) {
        logger.error('Error handling health update:', error);
        setError('Failed to process health update');
      }
    };

    const handleSystemHealthUpdate = (data: SystemHealth) => {
      try {
        if (!providerId) {
          // Update system health
          setSystemHealth(data);
          setError(null); // Clear any previous errors
        }
      } catch (error) {
        logger.error('Error handling system health update:', error);
        setError('Failed to process system health update');
      }
    };

    // Subscribe to real-time updates (only if electronAPI is available)
    if (window.electronAPI) {
      if (providerId) {
        window.electronAPI.onHealthUpdate(handleHealthUpdate);
      } else {
        window.electronAPI.onSystemHealthUpdate(handleSystemHealthUpdate);
      }
    }

    // Fallback: periodic refresh every 60 seconds (reduced frequency since we have real-time updates)
    const interval = setInterval(fetchHealth, 60000);

    return () => {
      clearInterval(interval);
      // Unsubscribe from events
      if (window.electronAPI) {
        if (providerId) {
          window.electronAPI.offHealthUpdate(handleHealthUpdate);
        } else {
          window.electronAPI.offSystemHealthUpdate(handleSystemHealthUpdate);
        }
      }
    };
  }, [providerId]);

  const getStatusColor = (status: string | boolean): string => {
    if (typeof status === 'boolean') {
      return status ? '#10b981' : '#ef4444'; // green for healthy, red for unhealthy
    }

    switch (status) {
      case 'healthy':
        return '#10b981'; // green
      case 'degraded':
        return '#f59e0b'; // yellow
      case 'unhealthy':
        return '#ef4444'; // red
      default:
        return '#6b7280'; // gray
    }
  };

  const getStatusText = (status: string | boolean): string => {
    if (typeof status === 'boolean') {
      return status ? 'Healthy' : 'Unhealthy';
    }

    switch (status) {
      case 'healthy':
        return 'All Systems Healthy';
      case 'degraded':
        return 'Some Issues Detected';
      case 'unhealthy':
        return 'System Unhealthy';
      default:
        return 'Unknown Status';
    }
  };

  const getSizeClasses = () => {
    switch (size) {
      case 'small':
        return 'w-2 h-2';
      case 'large':
        return 'w-4 h-4';
      default:
        return 'w-3 h-3';
    }
  };

  if (loading) {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <div className={`${getSizeClasses()} rounded-full bg-gray-300 animate-pulse`} />
        {showLabel && <span className="text-sm text-gray-500">Loading...</span>}
      </div>
    );
  }

  if (error) {
    return (
      <div className={`flex items-center gap-2 ${className}`} title={`Error: ${error}`}>
        <div className={`${getSizeClasses()} rounded-full bg-red-500 border-2 border-red-300`} />
        {showLabel && <span className="text-sm text-red-600">Error</span>}
      </div>
    );
  }

  const currentStatus = providerId ? health?.ok : systemHealth?.overallStatus;
  const statusColor = getStatusColor(currentStatus || false);
  const statusText = providerId
    ? health?.ok
      ? 'Healthy'
      : 'Unhealthy'
    : getStatusText(systemHealth?.overallStatus || 'unknown');

  const tooltipText = providerId
    ? `Provider: ${providerId}\nStatus: ${statusText}\nLast Check: ${health?.lastCheck || 'Unknown'}\n${health?.responseTime ? `Response Time: ${health.responseTime}ms` : ''}\n${health?.error ? `Error: ${health.error}` : ''}`
    : `System Status: ${statusText}\nHealthy Providers: ${systemHealth?.healthyProviders || 0}/${systemHealth?.totalProviders || 0}`;

  return (
    <div className={`flex items-center gap-2 ${className}`} title={tooltipText}>
      <div
        className={`${getSizeClasses()} rounded-full border-2 border-white shadow-sm`}
        style={{ backgroundColor: statusColor }}
      />
      {showLabel && (
        <span className="text-sm font-medium" style={{ color: statusColor }}>
          {providerId ? providerId : statusText}
        </span>
      )}
      {!providerId && systemHealth && showLabel && (
        <span className="text-xs text-gray-500">
          ({systemHealth.healthyProviders}/{systemHealth.totalProviders})
        </span>
      )}
    </div>
  );
};

export default ProviderHealthIndicator;

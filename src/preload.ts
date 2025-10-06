import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import type { AppSettings } from '@/main/types/app';
import type { VoiceMeta } from '@/main/providers/providerInterface';
import type {
  StartStreamPayload,
  ApiKeyValidation,
  ProviderCapabilities,
  TTSStartStreamResponse,
} from '@/main/types/ipc';
import type { Alert, AlertingMetrics } from '@/main/services/providerAlertingService';

// Type conversion functions
function convertAlertToPerformanceAlert(alert: Alert): any {
  return {
    id: alert.id,
    type:
      alert.type === 'performance'
        ? 'high_latency'
        : alert.type === 'error_rate'
          ? 'high_error_rate'
          : alert.type === 'availability'
            ? 'provider_down'
            : 'low_throughput',
    providerId: alert.providerId,
    severity: alert.severity,
    message: alert.message,
    value: typeof alert.value === 'number' ? alert.value : 0,
    threshold: typeof alert.threshold === 'number' ? alert.threshold : 0,
    timestamp: alert.timestamp,
    resolved: alert.status === 'resolved',
    resolvedAt: alert.resolvedAt,
  };
}

function convertProviderHealthToStatus(health: ProviderHealth, providerId: string): any {
  return {
    providerId,
    ok: health.status === 'healthy',
    lastCheck: health.lastCheck.toISOString(),
    responseTime: health.responseTime,
    error: health.status !== 'healthy' ? `Status: ${health.status}` : undefined,
    status: health.status,
    errorRate: health.errorRate,
    consecutiveFailures: health.consecutiveFailures,
    healthScore: health.healthScore,
    capabilities: health.capabilities,
    metadata: health.metadata,
  };
}

// Define a more specific type for provider health
export interface ProviderHealth {
  // I will also export this interface for consistency
  status: 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
  lastCheck: Date;
  responseTime: number;
  errorRate: number;
  consecutiveFailures: number;
  healthScore: number;
  capabilities: string[];
  metadata?: Record<string, unknown>;
}

// All the APIs are defined in the Interfade. Expose them to the renderer process.
export interface ElectronAPI {
  // TTS operations
  synthesize: (text: string, voiceId?: string) => Promise<ArrayBuffer>;
  getVoices: () => Promise<VoiceMeta[]>;
  cancelSynthesis: (requestId: string) => Promise<void>;
  pauseSynthesis: (requestId: string) => Promise<void>;
  resumeSynthesis: (requestId: string) => Promise<void>;
  startStream: (payload: StartStreamPayload) => Promise<TTSStartStreamResponse>;

  // Settings operations
  getSettings: () => Promise<AppSettings>;
  setSettings: (settings: Partial<AppSettings>) => Promise<void>;
  validateApiKey: (provider: string, key: string) => Promise<ApiKeyValidation>;
  storeApiKey: (provider: string, key: string) => Promise<{ success: boolean }>;
  getApiKey: (provider: string) => Promise<{ present: boolean }>;

  // Provider operations
  getProviderCapabilities: (provider?: string) => Promise<ProviderCapabilities[]>;

  // Health operations
  getProviderHealth: (providerId: string) => Promise<{
    ok: boolean;
    lastCheck: string;
    responseTime?: number;
    error?: string;
  }>;
  getAllProviderHealth: () => Promise<Record<string, ProviderHealth>>;
  getProviderHealthStatuses: () => Promise<any[]>;
  getHealthyProviders: () => Promise<string[]>;
  getSystemHealth: () => Promise<{
    overallStatus: 'healthy' | 'degraded' | 'unhealthy';
    healthyProviders: number;
    totalProviders: number;
    providers: Record<
      string,
      {
        ok: boolean;
        lastCheck: string;
        responseTime?: number;
        error?: string;
      }
    >;
  }>;

  // Metrics operations
  getAggregatedMetrics: (options: {
    startTime: string;
    endTime: string;
    providerId?: string | undefined;
  }) => Promise<any[]>;
  getActiveAlerts: (providerId?: string) => Promise<any[]>;
  resolveAlert: (alertId: string) => Promise<void>;

  // Enhanced metrics operations
  getRealTimeMetrics: () => Promise<any>;
  getMetricsAlerts: () => Promise<any[]>;
  recordMetric: (metric: any) => Promise<{ success: boolean }>;
  clearMetrics: (providerId?: string) => Promise<{ success: boolean }>;
  subscribeToMetrics: () => Promise<{ success: boolean }>;
  unsubscribeFromMetrics: () => Promise<{ success: boolean }>;

  // Real-time monitoring operations
  getCurrentMetrics: () => Promise<any[]>;
  getSystemHealthSummary: () => Promise<any>;
  getProviderMetricsHistory: (providerId: string) => Promise<any[]>;
  getMonitoringActiveAlerts: () => Promise<any[]>;
  resolveMonitoringAlert: (alertId: string) => Promise<boolean>;

  // System operations
  platform: string;
  getVersion: () => Promise<string>;
  openDevTools: () => void;
  reload: () => void;

  // Event listeners
  on: <T = unknown>(event: string, callback: (data: T) => void) => void;
  off: <T = unknown>(event: string, callback: (data: T) => void) => void;

  // Health update event listeners
  onHealthUpdate: (
    callback: (data: { providerId: string; health: ProviderHealth }) => void
  ) => void;
  offHealthUpdate: (
    callback: (data: { providerId: string; health: ProviderHealth }) => void
  ) => void;
  onSystemHealthUpdate: (callback: (data: any) => void) => void;
  offSystemHealthUpdate: (callback: (data: any) => void) => void;
  onStreamChunk: (callback: (chunk: Uint8Array) => void) => void;
  onStreamEnd: (callback: () => void) => void;
  onStreamError: (callback: (message: string) => void) => void;

  // Enhanced streaming event listeners
  onStreamStarted: (callback: (data: { sessionId: string }) => void) => void;
  onStreamPaused: (callback: (data: { sessionId: string }) => void) => void;
  onStreamResumed: (callback: (data: { sessionId: string }) => void) => void;
  onStreamCancelled: (callback: (data: { sessionId: string }) => void) => void;
  onStreamCompleted: (
    callback: (data: { sessionId: string; totalChunks: number; duration: number }) => void
  ) => void;
  onStreamRetry: (
    callback: (data: { sessionId: string; attempt: number; error: string }) => void
  ) => void;
  onEnhancedStreamChunk: (callback: (data: { sessionId: string; chunk: unknown }) => void) => void;

  // Provider alerting service
  providerAlertingService: {
    getActiveAlerts: () => Promise<Alert[]>;
    getAlertingMetrics: () => Promise<AlertingMetrics>;
    acknowledgeAlert: (alertId: string, user: string) => Promise<void>;
    resolveAlert: (alertId: string) => Promise<void>;
  };
}

// Local registry to map original callbacks to wrapped listeners so that off() can remove them reliably
type RendererListener = (event: IpcRendererEvent, data: unknown) => void;
type DataCallback = (data: unknown) => void;
const listenerRegistry = new Map<string, Map<DataCallback, RendererListener>>();

// Expose the API to the renderer process
const electronAPI: ElectronAPI = {
  // TTS operations
  synthesize: (text: string, voiceId?: string) =>
    ipcRenderer.invoke('tts:synthesize', text, voiceId),
  startStream: (payload: StartStreamPayload) => ipcRenderer.invoke('tts:startStream', payload),

  getVoices: () => ipcRenderer.invoke('tts:getVoices'),

  cancelSynthesis: (requestId: string) => ipcRenderer.invoke('tts:cancel', requestId),

  pauseSynthesis: (requestId: string) => ipcRenderer.invoke('tts:pause', requestId),

  resumeSynthesis: (requestId: string) => ipcRenderer.invoke('tts:resume', requestId),

  // Settings operations
  getSettings: () => ipcRenderer.invoke('settings:get'),

  setSettings: (settings: Partial<AppSettings>) => ipcRenderer.invoke('settings:set', settings),

  validateApiKey: (provider: string, key: string) =>
    ipcRenderer.invoke('settings:validateApiKey', provider, key),
  storeApiKey: (provider: string, key: string) =>
    ipcRenderer.invoke('settings:storeApiKey', provider, key),
  getApiKey: (provider: string) => ipcRenderer.invoke('settings:getApiKey', provider),

  // Provider operations
  getProviderCapabilities: (provider?: string) =>
    ipcRenderer.invoke('providers:getCapabilities', provider),

  // Health operations
  getProviderHealth: async (providerId: string) => {
    const health = (await ipcRenderer.invoke(
      'health:getProviderHealth',
      providerId
    )) as ProviderHealth;
    const result: {
      ok: boolean;
      lastCheck: string;
      responseTime?: number;
      error?: string;
    } = {
      ok: health.status === 'healthy',
      lastCheck: health.lastCheck.toISOString(),
    };

    if (health.responseTime !== undefined) {
      result.responseTime = health.responseTime;
    }

    if (health.status !== 'healthy') {
      result.error = `Status: ${health.status}`;
    }

    return result;
  },
  getAllProviderHealth: () =>
    ipcRenderer.invoke('health:getAllProviderHealth') as Promise<Record<string, ProviderHealth>>,
  getProviderHealthStatuses: async () => {
    const healthData = (await ipcRenderer.invoke('health:getAllProviderHealth')) as Record<
      string,
      ProviderHealth
    >;
    return Object.entries(healthData).map(([providerId, health]) =>
      convertProviderHealthToStatus(health, providerId)
    );
  },
  getHealthyProviders: () => ipcRenderer.invoke('health:getHealthyProviders') as Promise<string[]>,
  getSystemHealth: async () => {
    const systemHealth = (await ipcRenderer.invoke('health:getSystemHealth')) as {
      overallStatus: 'healthy' | 'degraded' | 'unhealthy';
      healthyProviders: number;
      totalProviders: number;
      providers: Record<string, ProviderHealth>;
    };

    // Convert provider health data to match expected interface
    const convertedProviders: Record<string, any> = {};
    for (const [providerId, health] of Object.entries(systemHealth.providers)) {
      convertedProviders[providerId] = {
        ok: health.status === 'healthy',
        lastCheck: health.lastCheck.toISOString(),
        responseTime: health.responseTime,
        error: health.status !== 'healthy' ? `Status: ${health.status}` : undefined,
      };
    }

    return {
      ...systemHealth,
      providers: convertedProviders,
    };
  },

  // Metrics and alerts operations
  getAggregatedMetrics: (options: {
    startTime: string;
    endTime: string;
    providerId?: string | undefined;
  }) => ipcRenderer.invoke('metrics:getAggregated', options),
  getActiveAlerts: async (providerId?: string) => {
    const alerts = (await ipcRenderer.invoke('alerting:getActiveAlerts', providerId)) as Alert[];
    return alerts.map(convertAlertToPerformanceAlert);
  },
  resolveAlert: (alertId: string) => ipcRenderer.invoke('alerting:resolveAlert', alertId),

  // Enhanced metrics operations
  getRealTimeMetrics: () => ipcRenderer.invoke('metrics:getRealTime'),
  getMetricsAlerts: () => ipcRenderer.invoke('metrics:getAlerts'),
  recordMetric: (metric: any) => ipcRenderer.invoke('metrics:record', metric),
  clearMetrics: (providerId?: string) => ipcRenderer.invoke('metrics:clear', providerId),
  subscribeToMetrics: () => ipcRenderer.invoke('metrics:subscribe'),
  unsubscribeFromMetrics: () => ipcRenderer.invoke('metrics:unsubscribe'),

  // Real-time monitoring operations
  getCurrentMetrics: () => ipcRenderer.invoke('monitoring:getCurrentMetrics'),
  getSystemHealthSummary: () => ipcRenderer.invoke('monitoring:getSystemHealthSummary'),
  getProviderMetricsHistory: (providerId: string) =>
    ipcRenderer.invoke('monitoring:getProviderMetricsHistory', providerId),
  getMonitoringActiveAlerts: () => ipcRenderer.invoke('monitoring:getActiveAlerts'),
  resolveMonitoringAlert: (alertId: string) =>
    ipcRenderer.invoke('monitoring:resolveAlert', alertId),

  // System operations
  platform: process.platform,

  getVersion: () => ipcRenderer.invoke('app:getVersion'),

  openDevTools: () => ipcRenderer.invoke('devtools:open'),

  reload: () => ipcRenderer.invoke('app:reload'),

  // Event listeners
  on: (event, callback) => {
    const wrapped: RendererListener = (_: IpcRendererEvent, data: unknown) => {
      // Forward typed data to consumer
      (callback as DataCallback)(data);
    };
    let perEvent = listenerRegistry.get(event);
    if (!perEvent) {
      perEvent = new Map();
      listenerRegistry.set(event, perEvent);
    }
    perEvent.set(callback as DataCallback, wrapped);
    ipcRenderer.on(event, wrapped);
  },
  off: (event, callback) => {
    const perEvent = listenerRegistry.get(event);
    const wrapped = perEvent?.get(callback as DataCallback);
    if (wrapped) {
      ipcRenderer.off(event, wrapped);
      perEvent?.delete(callback as DataCallback);
      if (perEvent && perEvent.size === 0) listenerRegistry.delete(event);
    }
  },

  // Health update event listeners
  onHealthUpdate: (callback: (data: { providerId: string; health: ProviderHealth }) => void) => {
    const wrapped: RendererListener = (_: IpcRendererEvent, data: unknown) => {
      callback(data as { providerId: string; health: ProviderHealth });
    };
    let perEvent = listenerRegistry.get('health:update');
    if (!perEvent) {
      perEvent = new Map();
      listenerRegistry.set('health:update', perEvent);
    }
    perEvent.set(callback as DataCallback, wrapped);
    ipcRenderer.on('health:update', wrapped);
  },
  offHealthUpdate: (callback: (data: { providerId: string; health: ProviderHealth }) => void) => {
    const perEvent = listenerRegistry.get('health:update');
    const wrapped = perEvent?.get(callback as DataCallback);
    if (wrapped) {
      ipcRenderer.off('health:update', wrapped);
      perEvent?.delete(callback as DataCallback);
      if (perEvent && perEvent.size === 0) listenerRegistry.delete('health:update');
    }
  },
  onSystemHealthUpdate: (callback: (data: any) => void) => {
    const wrapped: RendererListener = (_: IpcRendererEvent, data: unknown) => {
      callback(data);
    };
    let perEvent = listenerRegistry.get('health:systemUpdate');
    if (!perEvent) {
      perEvent = new Map();
      listenerRegistry.set('health:systemUpdate', perEvent);
    }
    perEvent.set(callback as DataCallback, wrapped);
    ipcRenderer.on('health:systemUpdate', wrapped);
  },
  offSystemHealthUpdate: (callback: (data: any) => void) => {
    const perEvent = listenerRegistry.get('health:systemUpdate');
    const wrapped = perEvent?.get(callback as DataCallback);
    if (wrapped) {
      ipcRenderer.off('health:systemUpdate', wrapped);
      perEvent?.delete(callback as DataCallback);
      if (perEvent && perEvent.size === 0) listenerRegistry.delete('health:systemUpdate');
    }
  },
  onStreamChunk: (callback: (chunk: Uint8Array) => void) => {
    ipcRenderer.on('tts:stream-chunk', (_: IpcRendererEvent, data: unknown) =>
      callback(data as Uint8Array)
    );
  },
  onStreamEnd: (callback: () => void) => {
    ipcRenderer.on('tts:stream-end', () => callback());
  },
  onStreamError: (callback: (message: string) => void) => {
    ipcRenderer.on('tts:stream-error', (_: IpcRendererEvent, msg: unknown) =>
      callback(String(msg))
    );
  },

  // Enhanced streaming event handlers
  onStreamStarted: (callback: (data: { sessionId: string }) => void) => {
    ipcRenderer.on('tts:stream-started', (_: IpcRendererEvent, data: unknown) =>
      callback(data as { sessionId: string })
    );
  },
  onStreamPaused: (callback: (data: { sessionId: string }) => void) => {
    ipcRenderer.on('tts:stream-paused', (_: IpcRendererEvent, data: unknown) =>
      callback(data as { sessionId: string })
    );
  },
  onStreamResumed: (callback: (data: { sessionId: string }) => void) => {
    ipcRenderer.on('tts:stream-resumed', (_: IpcRendererEvent, data: unknown) =>
      callback(data as { sessionId: string })
    );
  },
  onStreamCancelled: (callback: (data: { sessionId: string }) => void) => {
    ipcRenderer.on('tts:stream-cancelled', (_: IpcRendererEvent, data: unknown) =>
      callback(data as { sessionId: string })
    );
  },
  onStreamCompleted: (
    callback: (data: { sessionId: string; totalChunks: number; duration: number }) => void
  ) => {
    ipcRenderer.on('tts:stream-completed', (_: IpcRendererEvent, data: unknown) =>
      callback(data as { sessionId: string; totalChunks: number; duration: number })
    );
  },
  onStreamRetry: (
    callback: (data: { sessionId: string; attempt: number; error: string }) => void
  ) => {
    ipcRenderer.on('tts:stream-retry', (_: IpcRendererEvent, data: unknown) =>
      callback(data as { sessionId: string; attempt: number; error: string })
    );
  },
  onEnhancedStreamChunk: (callback: (data: { sessionId: string; chunk: unknown }) => void) => {
    ipcRenderer.on('tts:enhanced-stream-chunk', (_: IpcRendererEvent, data: unknown) =>
      callback(data as { sessionId: string; chunk: unknown })
    );
  },

  // Provider alerting service
  providerAlertingService: {
    getActiveAlerts: () => ipcRenderer.invoke('alerting:getActiveAlerts'),
    getAlertingMetrics: () => ipcRenderer.invoke('alerting:getAlertingMetrics'),
    acknowledgeAlert: (alertId: string, user: string) =>
      ipcRenderer.invoke('alerting:acknowledgeAlert', alertId, user),
    resolveAlert: (alertId: string) => ipcRenderer.invoke('alerting:resolveAlert', alertId),
  },
};

// Expose the API through contextBridge
contextBridge.exposeInMainWorld('electronAPI', electronAPI);

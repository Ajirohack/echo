/**
 * Shared metrics types for consistent typing across main and renderer processes
 */

// Base performance metric interface
export interface PerformanceMetric {
  id?: number;
  providerId: string;
  requestId: string;
  operation: 'synthesize' | 'getCapabilities' | 'healthCheck';
  startTime: Date;
  endTime: Date;
  duration: number; // milliseconds
  success: boolean;
  errorMessage?: string;
  requestSize?: number; // characters for text, bytes for other data
  responseSize?: number; // bytes
  voiceId?: string;
  language?: string;
  model?: string;
  quality?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

// Legacy performance metric for backward compatibility
export interface LegacyPerformanceMetric {
  id: string;
  name: string;
  value: number;
  unit: string;
  category: 'system' | 'provider' | 'application' | 'user';
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

// System metrics interface
export interface SystemMetrics {
  cpu: {
    usage: number;
    loadAverage: number[];
  };
  memory: {
    used: number;
    total: number;
    percentage: number;
    heapUsed: number;
    heapTotal: number;
  };
  disk: {
    available: number;
    total: number;
    percentage: number;
  };
  network: {
    interfaces: Record<string, unknown>;
  };
}

// Provider metrics interface
export interface ProviderMetrics {
  providerId: string;
  requestCount: number;
  successRate: number;
  averageLatency: number;
  errorRate: number;
  lastResponseTime: number;
  healthScore: number;
}

// Application metrics interface
export interface ApplicationMetrics {
  uptime: number;
  requestsPerMinute: number;
  activeConnections: number;
  cacheHitRate: number;
  databaseConnections: number;
  errorCount: number;
}

// Aggregated metrics interface
export interface AggregatedMetrics {
  providerId: string;
  timeRange: {
    start: Date;
    end: Date;
  };
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  successRate: number; // percentage
  averageResponseTime: number;
  medianResponseTime: number;
  p95ResponseTime: number;
  p99ResponseTime: number;
  minResponseTime: number;
  maxResponseTime: number;
  totalCharactersProcessed: number;
  averageCharactersPerRequest: number;
  throughput: number; // requests per minute
  errorBreakdown: Record<string, number>;
  operationBreakdown: Record<string, number>;
  voiceUsage: Record<string, number>;
  languageUsage: Record<string, number>;
}

// Performance alert types
export type AlertType = 'high_latency' | 'high_error_rate' | 'low_throughput' | 'provider_down';
export type AlertSeverity = 'low' | 'medium' | 'high' | 'critical';

// Performance alert interface
export interface PerformanceAlert {
  id: string;
  type: AlertType;
  providerId: string;
  severity: AlertSeverity;
  message: string;
  value: number;
  threshold: number;
  timestamp: Date;
  resolved: boolean;
  resolvedAt?: Date;
}

// Provider health status interface
export interface ProviderHealthStatus {
  providerId: string;
  status: 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
  lastCheck: Date;
  responseTime: number;
  errorRate: number;
  consecutiveFailures: number;
  healthScore: number;
  capabilities: string[];
  metadata?: Record<string, unknown>;
}

// Metrics query interface
export interface MetricsQuery {
  providerId?: string;
  operation?: string;
  startTime?: Date;
  endTime?: Date;
  success?: boolean;
  voiceId?: string;
  language?: string;
  limit?: number;
  offset?: number;
}

// Alert thresholds interface
export interface AlertThresholds {
  highLatencyMs: number;
  highErrorRatePercent: number;
  lowThroughputRpm: number;
  consecutiveFailures: number;
}

// Real-time metrics interface for UI updates
export interface RealTimeMetrics {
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

// Enhanced streaming metrics interface
export interface EnhancedStreamingMetrics {
  // Basic streaming metrics
  latency: number;
  throughput: number;
  errorRate: number;
  bufferHealth: number;

  // Enhanced performance metrics
  requestId: string;
  providerId: string;
  startTime: Date;
  duration: number;
  success: boolean;
  requestSize?: number;
  responseSize?: number;
  voiceId?: string;
  language?: string;
  model?: string;
  quality?: string;

  // Real-time metrics
  realTimeData?: RealTimeMetrics;
}

// Time range type for metrics queries
export type TimeRange = '1h' | '6h' | '24h' | '7d' | '30d';

// Metrics event types for IPC communication
export interface MetricsEventData {
  type: 'metric_recorded' | 'alert_created' | 'alert_resolved' | 'real_time_update';
  data: PerformanceMetric | PerformanceAlert | RealTimeMetrics;
  timestamp: Date;
}

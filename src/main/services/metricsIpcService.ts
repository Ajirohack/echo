import { ipcMain, BrowserWindow } from 'electron';
import { PerformanceMonitoringService } from './performanceMonitoringService';
import { EnhancedPerformanceMetrics } from './enhancedPerformanceMetrics';
import {
  PerformanceMetric,
  AggregatedMetrics,
  PerformanceAlert,
  MetricsQuery,
  RealTimeMetrics,
  MetricsEventData,
  SystemMetrics,
  ProviderMetrics,
} from '../../shared/types/metrics';
import { logger } from '../utils/logger';

export class MetricsIpcService {
  private performanceService: PerformanceMonitoringService;
  private enhancedMetrics: EnhancedPerformanceMetrics;
  private metricsUpdateInterval: NodeJS.Timeout | null = null;
  private readonly UPDATE_INTERVAL = 1000; // 1 second

  constructor(
    performanceService: PerformanceMonitoringService,
    enhancedMetrics: EnhancedPerformanceMetrics
  ) {
    this.performanceService = performanceService;
    this.enhancedMetrics = enhancedMetrics;
    this.setupIpcHandlers();
    this.startRealTimeUpdates();
  }

  private setupIpcHandlers(): void {
    // Get aggregated metrics
    ipcMain.handle(
      'metrics:getAggregated',
      async (event, providerId: string, startTime: Date, endTime: Date) => {
        try {
          return await this.enhancedMetrics.getAggregatedMetrics(providerId, startTime, endTime);
        } catch (error) {
          logger.error('Failed to get aggregated metrics:', error);
          throw error;
        }
      }
    );

    // Get real-time metrics
    ipcMain.handle('metrics:getRealTime', async () => {
      try {
        const systemMetrics = this.performanceService.getSystemMetrics();
        const alerts = this.enhancedMetrics.getActiveAlerts();

        // Get metrics for all known providers
        const providerIds = ['openai', 'elevenlabs', 'azure', 'google']; // Add your provider IDs
        const providerMetrics: ProviderMetrics[] = providerIds.map((id) =>
          this.performanceService.getProviderMetrics(id)
        );

        // For now, return metrics for the first active provider or a default
        const activeProvider =
          providerMetrics.find((p) => p.requestCount > 0) || providerMetrics[0];

        const realTimeMetrics: RealTimeMetrics = {
          providerId: activeProvider.providerId,
          timestamp: new Date(),
          responseTime: activeProvider.averageLatency,
          successRate: activeProvider.successRate,
          throughput: 0, // Calculate based on recent metrics
          activeConnections: 1, // Would need actual connection tracking
          errorRate: activeProvider.errorRate,
          healthScore: activeProvider.healthScore,
          cpuUsage: systemMetrics.cpu.usage,
          memoryUsage: systemMetrics.memory.percentage,
        };

        return realTimeMetrics;
      } catch (error) {
        logger.error('Failed to get real-time metrics:', error);
        throw error;
      }
    });

    // Get performance alerts
    ipcMain.handle('metrics:getAlerts', async () => {
      try {
        return await this.enhancedMetrics.getActiveAlerts();
      } catch (error) {
        logger.error('Failed to get alerts:', error);
        throw error;
      }
    });

    // Record a performance metric
    ipcMain.handle('metrics:record', async (event, metric: PerformanceMetric) => {
      try {
        await this.enhancedMetrics.recordMetric(metric);
        return { success: true };
      } catch (error) {
        logger.error('Failed to record metric:', error);
        throw error;
      }
    });

    // Clear metrics for a provider
    ipcMain.handle('metrics:clear', async (event, providerId?: string) => {
      try {
        if (providerId) {
          // Clear metrics functionality would need to be implemented in enhanced metrics
          logger.warn('Clear metrics not implemented in enhanced service');
        } else {
          logger.warn('Clear all metrics not implemented');
        }
        return { success: true };
      } catch (error) {
        logger.error('Failed to clear metrics:', error);
        throw error;
      }
    });

    // Subscribe to real-time updates
    ipcMain.handle('metrics:subscribe', (event) => {
      logger.info('Renderer subscribed to real-time metrics updates');
      return { success: true };
    });

    // Unsubscribe from real-time updates
    ipcMain.handle('metrics:unsubscribe', (event) => {
      logger.info('Renderer unsubscribed from real-time metrics updates');
      return { success: true };
    });
  }

  private startRealTimeUpdates(): void {
    if (this.metricsUpdateInterval) {
      clearInterval(this.metricsUpdateInterval);
    }

    this.metricsUpdateInterval = setInterval(async () => {
      try {
        const realTimeMetrics = await this.getRealTimeMetrics();
        this.broadcastMetricsUpdate(realTimeMetrics);
      } catch (error) {
        logger.error('Failed to broadcast real-time metrics:', error);
      }
    }, this.UPDATE_INTERVAL);
  }

  private async getRealTimeMetrics(): Promise<RealTimeMetrics> {
    const systemMetrics = this.performanceService.getSystemMetrics();
    const alerts = this.enhancedMetrics.getActiveAlerts();

    // Get metrics for all known providers
    const providerIds = ['openai', 'elevenlabs', 'azure', 'google'];
    const providerMetrics: ProviderMetrics[] = providerIds.map((id) =>
      this.performanceService.getProviderMetrics(id)
    );

    // For now, return metrics for the first active provider or a default
    const activeProvider = providerMetrics.find((p) => p.requestCount > 0) || providerMetrics[0];

    return {
      providerId: activeProvider.providerId,
      timestamp: new Date(),
      responseTime: activeProvider.averageLatency,
      successRate: activeProvider.successRate,
      throughput: 0,
      activeConnections: 1,
      errorRate: activeProvider.errorRate,
      healthScore: activeProvider.healthScore,
      cpuUsage: systemMetrics.cpu.usage,
      memoryUsage: systemMetrics.memory.percentage,
    };
  }

  private broadcastMetricsUpdate(metrics: RealTimeMetrics): void {
    const allWindows = BrowserWindow.getAllWindows();
    const eventData: MetricsEventData = {
      type: 'real_time_update',
      data: metrics,
      timestamp: new Date(),
    };

    allWindows.forEach((window) => {
      if (!window.isDestroyed()) {
        window.webContents.send('metrics:update', eventData);
      }
    });
  }

  private calculateOverallSuccessRate(providerMetrics: ProviderMetrics[]): number {
    const totalRequests = providerMetrics.reduce((sum, p) => sum + p.requestCount, 0);
    const successfulRequests = providerMetrics.reduce(
      (sum, p) => sum + Math.round((p.requestCount * p.successRate) / 100),
      0
    );
    return totalRequests > 0 ? (successfulRequests / totalRequests) * 100 : 100;
  }

  private calculateAverageLatency(providerMetrics: ProviderMetrics[]): number {
    const activeProviders = providerMetrics.filter(
      (p) => p.requestCount > 0 && p.averageLatency > 0
    );
    if (activeProviders.length === 0) return 0;

    const totalLatency = activeProviders.reduce((sum, p) => sum + p.averageLatency, 0);
    return totalLatency / activeProviders.length;
  }

  public stopRealTimeUpdates(): void {
    if (this.metricsUpdateInterval) {
      clearInterval(this.metricsUpdateInterval);
      this.metricsUpdateInterval = null;
    }
  }

  public destroy(): void {
    this.stopRealTimeUpdates();
    ipcMain.removeAllListeners('metrics:getAggregated');
    ipcMain.removeAllListeners('metrics:getRealTime');
    ipcMain.removeAllListeners('metrics:getAlerts');
    ipcMain.removeAllListeners('metrics:record');
    ipcMain.removeAllListeners('metrics:clear');
    ipcMain.removeAllListeners('metrics:subscribe');
    ipcMain.removeAllListeners('metrics:unsubscribe');
  }
}

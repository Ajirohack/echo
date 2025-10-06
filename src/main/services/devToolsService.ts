import { BrowserWindow, ipcMain, app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { logger } from '../utils/logger';

export interface DevToolsConfig {
  enabled: boolean;
  hotReload: boolean;
  performanceMonitoring: boolean;
  memoryProfiling: boolean;
  networkLogging: boolean;
  autoOpenDevTools: boolean;
  sourceMapSupport: boolean;
}

export interface PerformanceMetrics {
  timestamp: number;
  memory: {
    used: number;
    total: number;
    heap: number;
  };
  cpu: {
    usage: number;
    loadAverage: number[];
  };
  network: {
    requests: number;
    errors: number;
    averageLatency: number;
  };
  rendering: {
    fps: number;
    frameDrops: number;
    paintTime: number;
  };
}

export class DevToolsService {
  private config: DevToolsConfig;
  private windows: Set<BrowserWindow> = new Set();
  private performanceInterval: NodeJS.Timeout | null = null;
  private metricsHistory: PerformanceMetrics[] = [];
  private hotReloadWatcher: fs.FSWatcher | null = null;
  private isDevelopment: boolean;

  constructor() {
    this.isDevelopment = process.env.NODE_ENV === 'development';
    this.config = this.loadConfig();
    this.initializeDevTools();
  }

  /**
   * Load development tools configuration
   */
  private loadConfig(): DevToolsConfig {
    const defaultConfig: DevToolsConfig = {
      enabled: this.isDevelopment,
      hotReload: this.isDevelopment,
      performanceMonitoring: this.isDevelopment,
      memoryProfiling: false,
      networkLogging: this.isDevelopment,
      autoOpenDevTools: false,
      sourceMapSupport: this.isDevelopment,
    };

    try {
      const configPath = path.join(app.getPath('userData'), 'devtools.json');
      if (fs.existsSync(configPath)) {
        const userConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        return { ...defaultConfig, ...userConfig };
      }
    } catch (error) {
      logger.warn('Failed to load devtools config, using defaults', { error });
    }

    return defaultConfig;
  }

  /**
   * Save development tools configuration
   */
  private saveConfig(): void {
    try {
      const configPath = path.join(app.getPath('userData'), 'devtools.json');
      fs.writeFileSync(configPath, JSON.stringify(this.config, null, 2));
    } catch (error) {
      logger.error('Failed to save devtools config', { error });
    }
  }

  /**
   * Initialize development tools
   */
  private initializeDevTools(): void {
    if (!this.config.enabled) {
      return;
    }

    this.setupIpcHandlers();

    if (this.config.performanceMonitoring) {
      this.startPerformanceMonitoring();
    }

    if (this.config.hotReload) {
      this.setupHotReload();
    }

    logger.info('DevTools initialized', { config: this.config });
  }

  /**
   * Setup IPC handlers for devtools communication
   */
  private setupIpcHandlers(): void {
    ipcMain.handle('devtools:getConfig', () => this.config);

    ipcMain.handle('devtools:updateConfig', (_, newConfig: Partial<DevToolsConfig>) => {
      this.updateConfig(newConfig);
    });

    ipcMain.handle('devtools:getMetrics', () => this.getLatestMetrics());

    ipcMain.handle('devtools:getMetricsHistory', (_, count: number = 100) => {
      return this.metricsHistory.slice(-count);
    });

    ipcMain.handle('devtools:clearMetrics', () => {
      this.metricsHistory = [];
    });

    ipcMain.handle('devtools:exportMetrics', () => {
      return this.exportMetrics();
    });

    ipcMain.handle('devtools:reload', () => {
      this.reloadAllWindows();
    });

    ipcMain.handle('devtools:toggleDevTools', (_, windowId?: number) => {
      this.toggleDevTools(windowId);
    });
  }

  /**
   * Register a browser window with devtools
   */
  registerWindow(window: BrowserWindow): void {
    this.windows.add(window);

    if (this.config.autoOpenDevTools && this.isDevelopment) {
      window.webContents.openDevTools();
    }

    // Setup window-specific devtools features
    if (this.config.networkLogging) {
      this.setupNetworkLogging(window);
    }

    window.on('closed', () => {
      this.windows.delete(window);
    });

    logger.debug('Window registered with DevTools', { windowId: window.id });
  }

  /**
   * Setup network logging for a window
   */
  private setupNetworkLogging(window: BrowserWindow): void {
    const { webContents } = window;

    webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
      logger.warn('Network request failed', {
        errorCode,
        errorDescription,
        url: validatedURL,
        windowId: window.id,
      });
    });

    webContents.on('did-finish-load', () => {
      logger.debug('Page loaded successfully', { windowId: window.id });
    });
  }

  /**
   * Start performance monitoring
   */
  private startPerformanceMonitoring(): void {
    if (this.performanceInterval) {
      return;
    }

    this.performanceInterval = setInterval(() => {
      this.collectMetrics();
    }, 5000); // Collect metrics every 5 seconds

    logger.info('Performance monitoring started');
  }

  /**
   * Stop performance monitoring
   */
  private stopPerformanceMonitoring(): void {
    if (this.performanceInterval) {
      clearInterval(this.performanceInterval);
      this.performanceInterval = null;
      logger.info('Performance monitoring stopped');
    }
  }

  /**
   * Collect performance metrics
   */
  private collectMetrics(): void {
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();
    const loadAverage = require('os').loadavg();

    const metrics: PerformanceMetrics = {
      timestamp: Date.now(),
      memory: {
        used: memoryUsage.rss,
        total: memoryUsage.rss + memoryUsage.external,
        heap: memoryUsage.heapUsed,
      },
      cpu: {
        usage: (cpuUsage.user + cpuUsage.system) / 1000000, // Convert to seconds
        loadAverage,
      },
      network: {
        requests: 0, // Would be populated by network monitoring
        errors: 0,
        averageLatency: 0,
      },
      rendering: {
        fps: 60, // Would be measured from renderer process
        frameDrops: 0,
        paintTime: 0,
      },
    };

    this.metricsHistory.push(metrics);

    // Keep only last 1000 metrics to prevent memory issues
    if (this.metricsHistory.length > 1000) {
      this.metricsHistory = this.metricsHistory.slice(-1000);
    }

    // Send metrics to all registered windows
    this.broadcastMetrics(metrics);
  }

  /**
   * Broadcast metrics to all windows
   */
  private broadcastMetrics(metrics: PerformanceMetrics): void {
    for (const window of this.windows) {
      if (!window.isDestroyed()) {
        window.webContents.send('devtools:metrics', metrics);
      }
    }
  }

  /**
   * Setup hot reload functionality
   */
  private setupHotReload(): void {
    if (!this.isDevelopment) {
      return;
    }

    const watchPaths = [path.join(process.cwd(), 'src'), path.join(process.cwd(), 'assets')];

    for (const watchPath of watchPaths) {
      if (fs.existsSync(watchPath)) {
        try {
          const watcher = fs.watch(watchPath, { recursive: true }, (eventType, filename) => {
            if (filename && this.shouldTriggerReload(filename)) {
              logger.info('File changed, triggering reload', { filename, eventType });
              this.reloadAllWindows();
            }
          });

          this.hotReloadWatcher = watcher;
          logger.info('Hot reload watcher setup', { path: watchPath });
        } catch (error) {
          logger.warn('Failed to setup hot reload watcher', { path: watchPath, error });
        }
      }
    }
  }

  /**
   * Check if file change should trigger reload
   */
  private shouldTriggerReload(filename: string): boolean {
    const reloadExtensions = ['.js', '.ts', '.html', '.css', '.scss', '.vue', '.jsx', '.tsx'];
    const ext = path.extname(filename);
    return reloadExtensions.includes(ext);
  }

  /**
   * Reload all registered windows
   */
  private reloadAllWindows(): void {
    for (const window of this.windows) {
      if (!window.isDestroyed()) {
        window.webContents.reload();
      }
    }
    logger.info('All windows reloaded');
  }

  /**
   * Toggle dev tools for a specific window or all windows
   */
  private toggleDevTools(windowId?: number): void {
    if (windowId) {
      const window = Array.from(this.windows).find((w) => w.id === windowId);
      if (window && !window.isDestroyed()) {
        window.webContents.toggleDevTools();
      }
    } else {
      for (const window of this.windows) {
        if (!window.isDestroyed()) {
          window.webContents.toggleDevTools();
        }
      }
    }
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<DevToolsConfig>): void {
    const oldConfig = { ...this.config };
    this.config = { ...this.config, ...newConfig };

    // Handle config changes
    if (oldConfig.performanceMonitoring !== this.config.performanceMonitoring) {
      if (this.config.performanceMonitoring) {
        this.startPerformanceMonitoring();
      } else {
        this.stopPerformanceMonitoring();
      }
    }

    if (oldConfig.hotReload !== this.config.hotReload) {
      if (this.config.hotReload) {
        this.setupHotReload();
      } else if (this.hotReloadWatcher) {
        this.hotReloadWatcher.close();
        this.hotReloadWatcher = null;
      }
    }

    this.saveConfig();
    logger.info('DevTools config updated', { oldConfig, newConfig: this.config });
  }

  /**
   * Get latest performance metrics
   */
  getLatestMetrics(): PerformanceMetrics | null {
    return this.metricsHistory.length > 0
      ? this.metricsHistory[this.metricsHistory.length - 1]
      : null;
  }

  /**
   * Export metrics to file
   */
  exportMetrics(): string {
    const exportData = {
      exportTime: Date.now(),
      config: this.config,
      metrics: this.metricsHistory,
      summary: {
        totalMetrics: this.metricsHistory.length,
        timeRange:
          this.metricsHistory.length > 0
            ? {
                start: this.metricsHistory[0].timestamp,
                end: this.metricsHistory[this.metricsHistory.length - 1].timestamp,
              }
            : null,
      },
    };

    const filename = `devtools-metrics-${Date.now()}.json`;
    const filepath = path.join(app.getPath('userData'), 'debug', filename);

    // Ensure debug directory exists
    const debugDir = path.dirname(filepath);
    if (!fs.existsSync(debugDir)) {
      fs.mkdirSync(debugDir, { recursive: true });
    }

    fs.writeFileSync(filepath, JSON.stringify(exportData, null, 2));
    return filepath;
  }

  /**
   * Get current configuration
   */
  getConfig(): DevToolsConfig {
    return { ...this.config };
  }

  /**
   * Get development tools status
   */
  getStatus(): {
    enabled: boolean;
    isDevelopment: boolean;
    registeredWindows: number;
    performanceMonitoring: boolean;
    hotReload: boolean;
    metricsCount: number;
  } {
    return {
      enabled: this.config.enabled,
      isDevelopment: this.isDevelopment,
      registeredWindows: this.windows.size,
      performanceMonitoring: this.performanceInterval !== null,
      hotReload: this.hotReloadWatcher !== null,
      metricsCount: this.metricsHistory.length,
    };
  }

  /**
   * Cleanup resources
   */
  cleanup(): void {
    this.stopPerformanceMonitoring();

    if (this.hotReloadWatcher) {
      this.hotReloadWatcher.close();
      this.hotReloadWatcher = null;
    }

    this.windows.clear();
    logger.info('DevTools cleanup completed');
  }
}

export default DevToolsService;

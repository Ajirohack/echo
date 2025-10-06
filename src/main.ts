import { app, BrowserWindow } from 'electron';
import * as path from 'path';
import { TTSEngine } from './main/services/ttsEngine';
import { ElevenLabsProvider } from './main/providers/elevenLabsProvider';
import { HuggingFaceProvider } from './main/providers/huggingFaceProvider';
// Groq provider disabled; see providers/groqProvider.ts
// import { GroqProvider } from './providers/groqProvider';
import { DatabaseService } from './main/services/databaseService';
import { DataAccess } from './main/services/dataAccess';
import { setupIPC } from './main/ipc';
import SecurityService from './main/services/securityService';
import ProviderWrapper from './main/providers/providerWrapper';
import ProviderHealthMonitor from './main/services/providerHealthMonitor';
import { ProviderAlertingService } from './main/services/providerAlertingService';
import { ProviderFailoverService } from './main/services/providerFailoverService';
import RealTimeProviderMonitor from './main/services/realTimeProviderMonitor';
import { PerformanceMonitoringService } from './main/services/performanceMonitoringService';
import { EnhancedPerformanceMetrics } from './main/services/enhancedPerformanceMetrics';
import { MetricsIpcService } from './main/services/metricsIpcService';
import { logger } from './main/utils/logger';

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    icon: path.join(__dirname, '../assets/icons/icon.png'),
    title: 'Cross-Desktop TTS',
  });

  const isDev = process.env.NODE_ENV === 'development';
  const startUrl = isDev
    ? 'http://localhost:5173'
    : `file://${path.join(__dirname, '../build/renderer/index.html')}`;

  mainWindow.loadURL(startUrl);

  if (isDev) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Initialize TTS engine after window is ready
  mainWindow.webContents.once('did-finish-load', () => {
    initializeTTSEngine();
  });
}

async function initializeTTSEngine(): Promise<void> {
  try {
    // Initialize database
    const dbService = new DatabaseService();
    const dataAccess = new DataAccess(dbService);

    // Initialize providers (load API keys from secure storage)
    const security = new SecurityService();
    const elevenKey = await security.getApiKey('elevenlabs');

    const providers = [] as ProviderWrapper[];
    if (elevenKey) {
      // Pull default voice from settings if available
      let elDefaultVoice: string | undefined = undefined;
      try {
        const row = dataAccess.getSetting('app.settings');
        if (row && row.type === 'json') {
          const parsed = JSON.parse(row.value) as {
            providers?: { elevenlabs?: { defaultVoice?: string } };
            audio?: { defaultVoice?: string };
          };
          elDefaultVoice =
            parsed?.providers?.elevenlabs?.defaultVoice || parsed?.audio?.defaultVoice;
        }
      } catch {
        // Ignore settings parsing errors - use default voice
      }

      const eleven = new ElevenLabsProvider(elevenKey, elDefaultVoice);
      const wrapped = new ProviderWrapper(eleven, {
        maxRetries: 2,
        backoffMs: 500,
        circuitBreakerThreshold: 5,
        circuitBreakerResetMs: 60000,
      });
      providers.push(wrapped);
    } else {
      logger.warn('ElevenLabs API key not found in secure storage; provider not initialized');
    }

    // HuggingFace
    const hfKey = await security.getApiKey('huggingface');
    if (hfKey) {
      // Try to load default HF model from settings
      let hfDefaultModel: string | undefined = undefined;
      try {
        const row = dataAccess.getSetting('app.settings');
        if (row && row.type === 'json') {
          const parsed = JSON.parse(row.value) as {
            providers?: { huggingface?: { defaultModel?: string } };
          };
          hfDefaultModel = parsed?.providers?.huggingface?.defaultModel;
        }
      } catch {
        // Ignore settings parsing errors - use default model
      }

      const hf = new HuggingFaceProvider(hfKey, hfDefaultModel);
      providers.push(new ProviderWrapper(hf, { maxRetries: 2, backoffMs: 500 }));
    }

    // Groq provider is currently disabled (implementation commented out)
    // const groqKey = await security.getApiKey('groq');
    // if (groqKey) {
    //   const gp = new GroqProvider(groqKey);
    //   providers.push(new ProviderWrapper(gp, { maxRetries: 2, backoffMs: 500 }));
    // }

    // Initialize provider health monitor
    const healthMonitor = new ProviderHealthMonitor();

    // Register providers with health monitor
    providers.forEach((provider) => {
      healthMonitor.registerProvider(provider);
    });

    // Start health monitoring
    healthMonitor.startMonitoring();

    // Initialize provider failover service
    const failoverService = new ProviderFailoverService(healthMonitor, {
      maxRetries: 3,
      retryDelay: 1000,
      healthThreshold: 50,
      loadBalancingStrategy: 'health-weighted',
      enableCircuitBreaker: true,
      circuitBreakerThreshold: 5,
      circuitBreakerTimeout: 30000,
    });

    // Register providers with failover service
    providers.forEach((provider) => {
      failoverService.registerProvider(provider);
    });

    // Initialize real-time provider monitor
    const realTimeMonitor = new RealTimeProviderMonitor(healthMonitor, failoverService);
    if (mainWindow) {
      realTimeMonitor.setMainWindow(mainWindow);
    }
    realTimeMonitor.startMonitoring();

    // Initialize alerting service
    const alertingService = new ProviderAlertingService(healthMonitor, failoverService);
    alertingService.start();

    // Initialize performance monitoring services
    const performanceService = new PerformanceMonitoringService(dbService);
    const enhancedMetrics = new EnhancedPerformanceMetrics(dbService);
    const metricsIpcService = new MetricsIpcService(performanceService, enhancedMetrics);

    // Initialize TTS engine
    const ttsEngine = new TTSEngine(providers, dataAccess);

    // Setup IPC handlers
    if (!mainWindow) {
      throw new Error('Main window not initialized');
    }
    setupIPC(mainWindow, ttsEngine, dataAccess, healthMonitor, alertingService, realTimeMonitor);

    logger.info('TTS engine initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize TTS engine:', error);
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('before-quit', () => {
  // Cleanup before exit
  logger.info('Application shutting down...');
});

import { BrowserWindow, ipcMain, app } from 'electron';
import { TTSEngine } from './services/ttsEngine';
import { DataAccess } from './services/dataAccess';
import SecurityService from './services/securityService';
import ValidationService from './services/validationService';
import AuditService, { AuditOutcome, AuditSeverity } from './services/auditService';
import ProviderHealthMonitor from './services/providerHealthMonitor';
import { ProviderAlertingService } from './services/providerAlertingService';
import RealTimeProviderMonitor from './services/realTimeProviderMonitor';
import { logger } from './utils/logger';
import { AppSettings } from './types/app';

// Using shared AppSettings type from ./types/app

export function setupIPC(
  mainWindow: BrowserWindow,
  ttsEngine: TTSEngine,
  dataAccess: DataAccess,
  healthMonitor: ProviderHealthMonitor,
  alertingService: ProviderAlertingService,
  realTimeMonitor: RealTimeProviderMonitor
): void {
  const security = new SecurityService();
  const auditService = AuditService.getInstance();

  // Clean up previous handlers (hot-reload safe) using removeHandler when available
  const channels = [
    'tts:synthesize',
    'tts:getVoices',
    'tts:getRequests',
    'tts:startStream',
    'tts:cancel',
    'tts:pause',
    'tts:resume',
    'settings:get',
    'settings:set',
    'settings:validateApiKey',
    'settings:storeApiKey',
    'settings:getApiKey',
    'providers:getCapabilities',
    'devtools:open',
    'app:reload',
    'app:getVersion',
    'tts:deleteRequest',
    'window:minimize',
    'window:maximize',
    'alerting:getActiveAlerts',
    'alerting:getAlertingMetrics',
    'alerting:acknowledgeAlert',
    'alerting:resolveAlert',
  ];
  const ipcMaybe = ipcMain as unknown as { removeHandler?: (channel: string) => void };
  const maybeRemove = ipcMaybe.removeHandler;
  if (typeof maybeRemove === 'function') {
    for (const ch of channels) {
      try {
        maybeRemove(ch);
      } catch {
        // ignore cleanup errors
      }
    }
  }

  // Streaming session state (single active session)
  let currentStreamSession: { paused: boolean; cancelled: boolean } | null = null;

  // TTS Synthesis
  ipcMain.handle('tts:synthesize', async (_, text: string, voiceId?: string) => {
    try {
      // Validate input
      const textValidation = ValidationService.validateText(text);
      if (!textValidation.isValid) {
        await auditService.logValidationFailure(
          'text',
          text,
          textValidation.errors[0]?.message || 'Invalid text'
        );
        throw new Error(`Invalid text: ${textValidation.errors[0]?.message}`);
      }

      if (voiceId) {
        const voiceValidation = ValidationService.validateVoiceId(voiceId);
        if (!voiceValidation.isValid) {
          await auditService.logValidationFailure(
            'voiceId',
            voiceId,
            voiceValidation.errors[0]?.message || 'Invalid voice ID'
          );
          throw new Error(`Invalid voice ID: ${voiceValidation.errors[0]?.message}`);
        }
      }

      // Determine default voice from settings if not provided
      let resolvedVoice: string | undefined = voiceId;
      if (!resolvedVoice) {
        try {
          const row = dataAccess.getSetting('app.settings');
          if (row && row.type === 'json') {
            const parsed = JSON.parse(row.value) as Partial<AppSettings>;
            resolvedVoice =
              parsed?.audio?.defaultVoice || parsed?.providers?.elevenlabs?.defaultVoice;
          }
        } catch {
          // Ignore settings errors
        }
      }

      const base = { text: textValidation.data!, language: 'en' } as {
        text: string;
        language: string;
        voiceId?: string;
      };
      const payload = resolvedVoice ? { ...base, voiceId: resolvedVoice } : base;

      const audioBuffer = await ttsEngine.synthesize(payload);

      // Log successful synthesis
      await auditService.logTTSRequest(
        textValidation.data!,
        resolvedVoice,
        'synthesis',
        AuditOutcome.SUCCESS
      );

      return audioBuffer;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('Synthesis error:', error);

      // Log synthesis error
      if (error instanceof Error) {
        await auditService.logError(
          'tts_synthesize',
          'synthesis_failed',
          error,
          AuditSeverity.HIGH
        );
      }

      throw new Error(`Synthesis failed: ${msg}`);
    }
  });

  // Start streaming synthesis
  ipcMain.handle(
    'tts:startStream',
    async (
      _,
      payload: { text: string; voiceId?: string; language?: string; preferred?: string[] }
    ) => {
      try {
        // Comprehensive validation using ValidationService
        const validation = ValidationService.validateTTSRequest(payload);
        if (!validation.isValid) {
          const errorMsg = validation.errors.map((e) => e.message).join(', ');
          await auditService.logValidationFailure('tts_request', payload, errorMsg);
          throw new Error(`Validation failed: ${errorMsg}`);
        }

        const validatedPayload = validation.data!;
        currentStreamSession = { paused: false, cancelled: false };
        // Run the streaming in the background
        (async () => {
          try {
            // Determine default voice from settings if not provided
            let resolvedVoice: string | undefined = validatedPayload.voiceId;
            if (!resolvedVoice) {
              try {
                const row = dataAccess.getSetting('app.settings');
                if (row && row.type === 'json') {
                  const parsed = JSON.parse(row.value) as Partial<AppSettings>;
                  resolvedVoice =
                    parsed?.audio?.defaultVoice || parsed?.providers?.elevenlabs?.defaultVoice;
                }
              } catch {
                // Ignore settings errors
              }
            }

            // Log streaming request start
            await auditService.logTTSRequest(
              validatedPayload.text,
              resolvedVoice,
              'streaming',
              AuditOutcome.SUCCESS
            );

            for await (const chunk of ttsEngine.speakStream({
              text: validatedPayload.text,
              // language is required for our flow; default to 'en'
              language: payload.language || 'en',
              // Only include optional fields when present to satisfy exactOptionalPropertyTypes
              ...(resolvedVoice ? { voiceId: resolvedVoice } : {}),
              ...(payload.preferred ? { preferred: payload.preferred } : {}),
            })) {
              // Handle pause
              while (
                currentStreamSession &&
                currentStreamSession.paused &&
                !currentStreamSession.cancelled
              ) {
                await new Promise((resolve) => setTimeout(resolve, 100));
              }
              // Handle cancel
              if (!currentStreamSession || currentStreamSession.cancelled) {
                break;
              }
              mainWindow.webContents.send('tts:stream-chunk', chunk);
            }
            mainWindow.webContents.send('tts:stream-end');
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            mainWindow.webContents.send('tts:stream-error', msg);
          } finally {
            currentStreamSession = null;
          }
        })();
        return { started: true };
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        logger.error('Start stream error:', error);
        throw new Error(`Start stream failed: ${msg}`);
      }
    }
  );

  // Get available voices
  ipcMain.handle('tts:getVoices', async () => {
    try {
      return await ttsEngine.getAvailableVoices();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get voices:', error);
      throw new Error(`Failed to get voices: ${msg}`);
    }
  });

  // Get request history
  ipcMain.handle('tts:getRequests', async () => {
    try {
      return dataAccess.getAllRequests();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get requests:', error);
      throw new Error(`Failed to get requests: ${msg}`);
    }
  });

  // TTS control operations
  ipcMain.handle('tts:cancel', async () => {
    if (currentStreamSession) {
      currentStreamSession.cancelled = true;
    }
  });

  ipcMain.handle('tts:pause', async () => {
    if (currentStreamSession) {
      currentStreamSession.paused = true;
    }
  });

  ipcMain.handle('tts:resume', async () => {
    if (currentStreamSession) {
      currentStreamSession.paused = false;
    }
  });

  // Settings operations
  ipcMain.handle('settings:get', async () => {
    // Retrieve settings and populate API keys from secure storage
    const elevenRaw = await security.getApiKey('elevenlabs');
    const huggingRaw = await security.getApiKey('huggingface');
    const groqRaw = await security.getApiKey('groq');

    // Try loading persisted app settings
    let appSettings: Partial<AppSettings> | undefined = undefined;
    try {
      const row = dataAccess.getSetting('app.settings');
      if (row && row.type === 'json') {
        const parsed = JSON.parse(row.value);
        if (parsed && typeof parsed === 'object') {
          appSettings = parsed as Partial<AppSettings>;
        }
      }
    } catch (e) {
      logger.warn('Failed to parse stored app settings, using defaults');
    }

    const defaults: AppSettings = {
      providers: {
        elevenlabs: {
          present: !!elevenRaw,
          defaultVoice: '21m00Tcm4TlvDq8ikWAM',
        },
        huggingface: {
          present: !!huggingRaw,
          defaultModel: 'microsoft/speecht5_tts',
        },
        groq: { present: !!groqRaw },
      },
      audio: {
        defaultVoice: '21m00Tcm4TlvDq8ikWAM',
        playbackRate: 1.0,
        volume: 0.8,
      },
      ui: {
        theme: 'system',
        language: 'en',
      },
      privacy: {
        telemetry: false,
        cacheAudio: true,
        localModel: false,
      },
    };

    return appSettings ? { ...defaults, ...appSettings } : defaults;
  });

  ipcMain.handle('settings:set', async (_, settings: Partial<AppSettings>) => {
    try {
      // Store API keys in secure storage if provided
      if (settings?.providers) {
        const p = settings.providers;
        if (p.elevenlabs?.apiKey) await security.storeApiKey('elevenlabs', p.elevenlabs.apiKey);
        if (p.huggingface?.apiKey) await security.storeApiKey('huggingface', p.huggingface.apiKey);
        if (p.groq?.apiKey) await security.storeApiKey('groq', p.groq.apiKey);
      }

      // Persist other settings to database
      const clone: Partial<AppSettings> = { ...settings };
      if (clone.providers) {
        // Strip any secrets before persistence
        if (clone.providers.elevenlabs) delete clone.providers.elevenlabs.apiKey;
        if (clone.providers.huggingface) delete clone.providers.huggingface.apiKey;
        if (clone.providers.groq) delete clone.providers.groq.apiKey;
      }
      dataAccess.setSetting('app.settings', JSON.stringify(clone), 'json');
      logger.info('Settings updated');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('Failed to store settings:', err);
      throw new Error(msg);
    }
  });

  ipcMain.handle('settings:validateApiKey', async (_, provider: string, apiKey: string) => {
    try {
      const result = await security.validateApiKey(provider, apiKey);
      return {
        valid: result.valid,
        message: result.message || (result.valid ? 'API key is valid' : 'Invalid API key'),
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('API key validation failed:', err);
      return { valid: false, message: msg };
    }
  });

  ipcMain.handle('settings:storeApiKey', async (_, provider: string, apiKey: string) => {
    try {
      await security.storeApiKey(provider, apiKey);
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('Failed to store API key:', err);
      return { success: false, message: msg };
    }
  });

  ipcMain.handle('settings:getApiKey', async (_, provider: string) => {
    try {
      const key = await security.getApiKey(provider);
      return { present: !!key };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('Failed to get API key:', err);
      return { present: false, message: msg };
    }
  });

  // Provider operations
  ipcMain.handle('providers:getCapabilities', async () => {
    try {
      return await ttsEngine.getProviderSummaries();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('Failed to get provider capabilities:', err);
      throw new Error(msg);
    }
  });

  // Delete request
  ipcMain.handle('tts:deleteRequest', async (_, id: string) => {
    try {
      dataAccess.deleteRequest(id);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('Failed to delete request:', error);
      throw new Error(`Failed to delete request: ${msg}`);
    }
  });

  // Window controls
  ipcMain.handle('window:minimize', () => {
    mainWindow.minimize();
  });

  ipcMain.handle('window:maximize', () => {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });

  ipcMain.handle('window:close', () => {
    mainWindow.close();
  });

  // Dev tools
  ipcMain.handle('devtools:open', () => {
    mainWindow.webContents.openDevTools();
  });

  // // App operations
  ipcMain.handle('app:reload', () => {
    mainWindow.reload();
  });

  ipcMain.handle('app:getVersion', () => {
    return app.getVersion();
  });

  // Provider health operations
  ipcMain.handle('health:getProviderHealth', async (_, providerId: string) => {
    return healthMonitor.getProviderHealth(providerId);
  });

  ipcMain.handle('health:getAllProviderHealth', async () => {
    const healthArray = healthMonitor.getAllProviderHealth();
    const healthObject: Record<string, unknown> = {};
    healthArray.forEach((health) => {
      healthObject[health.providerId] = {
        ok: health.status === 'healthy',
        lastCheck: health.lastChecked,
        responseTime: health.averageResponseTime,
        error: health.lastError,
      };
    });
    return healthObject;
  });

  ipcMain.handle('health:getHealthyProviders', async () => {
    return healthMonitor.getHealthyProviders().map((h) => h.providerId);
  });

  ipcMain.handle('health:getSystemHealth', async () => {
    const allHealth = healthMonitor.getAllProviderHealth();
    const healthyCount = allHealth.filter((h) => h.status === 'healthy').length;
    const totalCount = allHealth.length;

    const providersObject: Record<string, unknown> = {};
    allHealth.forEach((health) => {
      providersObject[health.providerId] = {
        ok: health.status === 'healthy',
        lastCheck: health.lastChecked,
        responseTime: health.averageResponseTime,
        error: health.lastError,
      };
    });

    return {
      overallStatus:
        healthyCount === totalCount ? 'healthy' : healthyCount > 0 ? 'degraded' : 'unhealthy',
      healthyProviders: healthyCount,
      totalProviders: totalCount,
      providers: providersObject,
    };
  });

  // Provider alerting service
  ipcMain.handle('alerting:getActiveAlerts', async () => {
    return alertingService.getActiveAlerts();
  });

  ipcMain.handle('alerting:getAlertingMetrics', async () => {
    return alertingService.getAlertingMetrics();
  });

  ipcMain.handle('alerting:acknowledgeAlert', async (_, alertId: string, user: string) => {
    alertingService.acknowledgeAlert(alertId, user);
  });

  ipcMain.handle('alerting:resolveAlert', async (_, alertId: string) => {
    alertingService.resolveAlert(alertId);
  });

  // Real-time monitoring handlers
  ipcMain.handle('monitoring:getCurrentMetrics', async () => {
    try {
      const metrics = realTimeMonitor.getCurrentMetrics();
      await auditService.logDataAccess('monitoring_metrics', 'getCurrentMetrics', {
        metricsCount: metrics.length,
      });
      return metrics;
    } catch (error) {
      logger.error('Failed to get current metrics:', error);
      await auditService.logError(
        'monitoring',
        'getCurrentMetrics',
        error instanceof Error ? error : new Error('Unknown error'),
        AuditSeverity.MEDIUM
      );
      throw new Error('Failed to retrieve current metrics');
    }
  });

  ipcMain.handle('monitoring:getSystemHealthSummary', async () => {
    try {
      const summary = realTimeMonitor.getSystemHealthSummary();
      await auditService.logDataAccess('system_health', 'getSystemHealthSummary', {
        totalProviders: summary.totalProviders,
        healthyProviders: summary.healthyProviders,
      });
      return summary;
    } catch (error) {
      logger.error('Failed to get system health summary:', error);
      await auditService.logError(
        'monitoring',
        'getSystemHealthSummary',
        error instanceof Error ? error : new Error('Unknown error'),
        AuditSeverity.MEDIUM
      );
      throw new Error('Failed to retrieve system health summary');
    }
  });

  ipcMain.handle('monitoring:getProviderMetricsHistory', async (_, providerId: string) => {
    try {
      // Validate provider ID
      if (!providerId || typeof providerId !== 'string' || providerId.trim().length === 0) {
        throw new Error('Invalid provider ID provided');
      }

      const history = realTimeMonitor.getProviderMetricsHistory(providerId.trim());
      await auditService.logDataAccess('provider_metrics_history', 'getProviderMetricsHistory', {
        providerId: providerId.trim(),
        historyLength: history.length,
      });
      return history;
    } catch (error) {
      logger.error('Failed to get provider metrics history:', error);
      await auditService.logError(
        'monitoring',
        'getProviderMetricsHistory',
        error instanceof Error ? error : new Error(`Provider metrics history error: ${providerId}`),
        AuditSeverity.MEDIUM
      );
      throw new Error(`Failed to retrieve metrics history for provider: ${providerId}`);
    }
  });

  ipcMain.handle('monitoring:getActiveAlerts', async () => {
    try {
      const alerts = realTimeMonitor.getActiveAlerts();
      await auditService.logDataAccess('active_alerts', 'getActiveAlerts', {
        alertCount: alerts.length,
      });
      return alerts;
    } catch (error) {
      logger.error('Failed to get active alerts:', error);
      await auditService.logError(
        'monitoring',
        'getActiveAlerts',
        error instanceof Error ? error : new Error('Unknown error'),
        AuditSeverity.MEDIUM
      );
      throw new Error('Failed to retrieve active alerts');
    }
  });

  ipcMain.handle('monitoring:resolveAlert', async (_, alertId: string) => {
    try {
      // Validate alert ID
      if (!alertId || typeof alertId !== 'string' || alertId.trim().length === 0) {
        throw new Error('Invalid alert ID provided');
      }

      const resolved = realTimeMonitor.resolveAlert(alertId.trim());
      await auditService.logDataAccess('alert_resolution', 'resolveAlert', {
        alertId: alertId.trim(),
        resolved,
      });

      if (!resolved) {
        throw new Error(`Alert not found or already resolved: ${alertId}`);
      }

      return resolved;
    } catch (error) {
      logger.error('Failed to resolve alert:', error);
      await auditService.logError(
        'monitoring',
        'resolveAlert',
        error instanceof Error ? error : new Error(`Alert resolution error: ${alertId}`),
        AuditSeverity.MEDIUM
      );
      throw new Error(`Failed to resolve alert: ${alertId}`);
    }
  });
}

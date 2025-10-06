import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';
import { logger } from '../utils/logger';
import { DataAccess } from './dataAccess';
import { SecurityService } from './securityService';
import type { AppSettings } from '../types/app';

export interface ConfigurationSchema {
  version: string;
  properties: Record<string, SchemaProperty>;
}

export interface SchemaProperty {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  required?: boolean;
  default?: any;
  enum?: any[];
  properties?: Record<string, SchemaProperty>;
  items?: SchemaProperty;
  min?: number;
  max?: number;
  pattern?: string;
}

export interface ValidationError {
  path: string;
  message: string;
  value?: any;
}

export interface ConfigurationBackup {
  timestamp: string;
  version: string;
  settings: AppSettings;
  metadata: {
    reason: string;
    userAgent?: string;
  };
}

export class ConfigurationService {
  private static instance: ConfigurationService;
  private configPath: string;
  private backupPath: string;
  private schema: ConfigurationSchema;
  private currentSettings: AppSettings | null = null;
  private dataAccess: DataAccess;
  private securityService: SecurityService;

  constructor(dataAccess: DataAccess, securityService: SecurityService) {
    this.dataAccess = dataAccess;
    this.securityService = securityService;
    this.configPath = this.getConfigPath();
    this.backupPath = this.getBackupPath();
    this.schema = this.getDefaultSchema();
    this.ensureDirectories();
  }

  public static getInstance(
    dataAccess: DataAccess,
    securityService: SecurityService
  ): ConfigurationService {
    if (!ConfigurationService.instance) {
      ConfigurationService.instance = new ConfigurationService(dataAccess, securityService);
    }
    return ConfigurationService.instance;
  }

  private getConfigPath(): string {
    const userDataPath = app.getPath('userData');
    return path.join(userDataPath, 'config');
  }

  private getBackupPath(): string {
    return path.join(this.configPath, 'backups');
  }

  private ensureDirectories(): void {
    try {
      if (!fs.existsSync(this.configPath)) {
        fs.mkdirSync(this.configPath, { recursive: true });
      }
      if (!fs.existsSync(this.backupPath)) {
        fs.mkdirSync(this.backupPath, { recursive: true });
      }
    } catch (error) {
      logger.error('Failed to create configuration directories:', error);
    }
  }

  private getDefaultSchema(): ConfigurationSchema {
    return {
      version: '1.0.0',
      properties: {
        providers: {
          type: 'object',
          required: true,
          properties: {
            elevenlabs: {
              type: 'object',
              properties: {
                present: { type: 'boolean', default: false },
                defaultVoice: { type: 'string', default: '21m00Tcm4TlvDq8ikWAM' },
              },
            },
            huggingface: {
              type: 'object',
              properties: {
                present: { type: 'boolean', default: false },
                defaultModel: { type: 'string', default: 'microsoft/speecht5_tts' },
              },
            },
            groq: {
              type: 'object',
              properties: {
                present: { type: 'boolean', default: false },
              },
            },
          },
        },
        audio: {
          type: 'object',
          required: true,
          properties: {
            defaultVoice: { type: 'string', default: '21m00Tcm4TlvDq8ikWAM' },
            playbackRate: { type: 'number', default: 1.0, min: 0.5, max: 2.0 },
            volume: { type: 'number', default: 0.8, min: 0.0, max: 1.0 },
          },
        },
        ui: {
          type: 'object',
          required: true,
          properties: {
            theme: { type: 'string', enum: ['light', 'dark', 'system'], default: 'system' },
            language: { type: 'string', default: 'en' },
          },
        },
        privacy: {
          type: 'object',
          required: true,
          properties: {
            telemetry: { type: 'boolean', default: false },
            cacheAudio: { type: 'boolean', default: true },
            localModel: { type: 'boolean', default: false },
          },
        },
      },
    };
  }

  private getDefaultSettings(): AppSettings {
    return {
      providers: {
        elevenlabs: { present: false, defaultVoice: '21m00Tcm4TlvDq8ikWAM' },
        huggingface: { present: false, defaultModel: 'microsoft/speecht5_tts' },
        groq: { present: false },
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
  }

  public async loadSettings(): Promise<AppSettings> {
    try {
      // Load from database first
      const storedSettings = this.dataAccess.getSetting('app.settings');
      let settings: Partial<AppSettings> = {};

      if (storedSettings && storedSettings.type === 'json') {
        try {
          settings = JSON.parse(storedSettings.value) as Partial<AppSettings>;
        } catch (error) {
          logger.warn('Failed to parse stored settings, using defaults');
        }
      }

      // Load API key presence from security service
      const elevenLabsKey = await this.securityService.getApiKey('elevenlabs');
      const huggingFaceKey = await this.securityService.getApiKey('huggingface');
      const groqKey = await this.securityService.getApiKey('groq');

      const defaultSettings = this.getDefaultSettings();
      const mergedSettings: AppSettings = {
        ...defaultSettings,
        ...settings,
        providers: {
          ...defaultSettings.providers,
          ...settings.providers,
          elevenlabs: {
            ...defaultSettings.providers.elevenlabs,
            ...settings.providers?.elevenlabs,
            present: !!elevenLabsKey,
          },
          huggingface: {
            ...defaultSettings.providers.huggingface,
            ...settings.providers?.huggingface,
            present: !!huggingFaceKey,
          },
          groq: {
            ...defaultSettings.providers.groq,
            ...settings.providers?.groq,
            present: !!groqKey,
          },
        },
      };

      this.currentSettings = mergedSettings;
      return mergedSettings;
    } catch (error) {
      logger.error('Failed to load settings:', error);
      const defaultSettings = this.getDefaultSettings();
      this.currentSettings = defaultSettings;
      return defaultSettings;
    }
  }

  public async saveSettings(
    settings: Partial<AppSettings>,
    options: { validate?: boolean; backup?: boolean; reason?: string } = {}
  ): Promise<{ success: boolean; errors?: ValidationError[] }> {
    const { validate = true, backup = true, reason = 'User update' } = options;

    try {
      // Create backup if requested
      if (backup && this.currentSettings) {
        await this.createBackup(this.currentSettings, reason);
      }

      // Validate settings if requested
      if (validate) {
        const validationErrors = this.validateSettings(settings);
        if (validationErrors.length > 0) {
          return { success: false, errors: validationErrors };
        }
      }

      // Handle API keys separately (store in secure storage)
      if (settings.providers) {
        const providers = settings.providers;
        if (providers.elevenlabs?.apiKey) {
          await this.securityService.storeApiKey('elevenlabs', providers.elevenlabs.apiKey);
        }
        if (providers.huggingface?.apiKey) {
          await this.securityService.storeApiKey('huggingface', providers.huggingface.apiKey);
        }
        if (providers.groq?.apiKey) {
          await this.securityService.storeApiKey('groq', providers.groq.apiKey);
        }
      }

      // Remove API keys from settings before storing
      const sanitizedSettings = this.sanitizeSettings(settings);

      // Store in database
      this.dataAccess.setSetting('app.settings', JSON.stringify(sanitizedSettings), 'json');

      // Update current settings
      this.currentSettings = { ...this.currentSettings, ...sanitizedSettings } as AppSettings;

      logger.info('Settings saved successfully');
      return { success: true };
    } catch (error) {
      logger.error('Failed to save settings:', error);
      return { success: false, errors: [{ path: 'root', message: 'Failed to save settings' }] };
    }
  }

  public validateSettings(settings: Partial<AppSettings>): ValidationError[] {
    const errors: ValidationError[] = [];

    try {
      this.validateObject(settings, this.schema.properties, '', errors);
    } catch (error) {
      errors.push({ path: 'root', message: 'Validation failed' });
    }

    return errors;
  }

  private validateObject(
    obj: any,
    schema: Record<string, SchemaProperty>,
    path: string,
    errors: ValidationError[]
  ): void {
    for (const [key, property] of Object.entries(schema)) {
      const currentPath = path ? `${path}.${key}` : key;
      const value = obj?.[key];

      if (property.required && (value === undefined || value === null)) {
        errors.push({ path: currentPath, message: 'Required field is missing', value });
        continue;
      }

      if (value !== undefined && value !== null) {
        this.validateProperty(value, property, currentPath, errors);
      }
    }
  }

  private validateProperty(
    value: any,
    property: SchemaProperty,
    path: string,
    errors: ValidationError[]
  ): void {
    switch (property.type) {
      case 'string':
        if (typeof value !== 'string') {
          errors.push({ path, message: 'Expected string', value });
        } else if (property.pattern && !new RegExp(property.pattern).test(value)) {
          errors.push({ path, message: 'Pattern validation failed', value });
        } else if (property.enum && !property.enum.includes(value)) {
          errors.push({ path, message: `Must be one of: ${property.enum.join(', ')}`, value });
        }
        break;

      case 'number':
        if (typeof value !== 'number' || isNaN(value)) {
          errors.push({ path, message: 'Expected number', value });
        } else {
          if (property.min !== undefined && value < property.min) {
            errors.push({ path, message: `Must be >= ${property.min}`, value });
          }
          if (property.max !== undefined && value > property.max) {
            errors.push({ path, message: `Must be <= ${property.max}`, value });
          }
        }
        break;

      case 'boolean':
        if (typeof value !== 'boolean') {
          errors.push({ path, message: 'Expected boolean', value });
        }
        break;

      case 'object':
        if (typeof value !== 'object' || Array.isArray(value)) {
          errors.push({ path, message: 'Expected object', value });
        } else if (property.properties) {
          this.validateObject(value, property.properties, path, errors);
        }
        break;

      case 'array':
        if (!Array.isArray(value)) {
          errors.push({ path, message: 'Expected array', value });
        } else if (property.items) {
          value.forEach((item, index) => {
            this.validateProperty(item, property.items!, `${path}[${index}]`, errors);
          });
        }
        break;
    }
  }

  private sanitizeSettings(settings: Partial<AppSettings>): Partial<AppSettings> {
    const sanitized = JSON.parse(JSON.stringify(settings));

    // Remove API keys
    if (sanitized.providers) {
      if (sanitized.providers.elevenlabs) {
        delete sanitized.providers.elevenlabs.apiKey;
      }
      if (sanitized.providers.huggingface) {
        delete sanitized.providers.huggingface.apiKey;
      }
      if (sanitized.providers.groq) {
        delete sanitized.providers.groq.apiKey;
      }
    }

    return sanitized;
  }

  public async resetSettings(category?: string): Promise<AppSettings> {
    try {
      const defaultSettings = this.getDefaultSettings();

      if (category) {
        // Reset specific category
        const currentSettings = await this.loadSettings();
        const resetSettings = {
          ...currentSettings,
          [category]: defaultSettings[category as keyof AppSettings],
        };
        await this.saveSettings(resetSettings, { backup: true, reason: `Reset ${category}` });
        return resetSettings;
      } else {
        // Reset all settings
        await this.createBackup(this.currentSettings || defaultSettings, 'Full reset');
        this.dataAccess.setSetting('app.settings', JSON.stringify(defaultSettings), 'json');
        this.currentSettings = defaultSettings;
        return defaultSettings;
      }
    } catch (error) {
      logger.error('Failed to reset settings:', error);
      throw error;
    }
  }

  private async createBackup(settings: AppSettings, reason: string): Promise<void> {
    try {
      const backup: ConfigurationBackup = {
        timestamp: new Date().toISOString(),
        version: this.schema.version,
        settings,
        metadata: {
          reason,
          userAgent: process.platform,
        },
      };

      const backupFileName = `backup-${Date.now()}.json`;
      const backupFilePath = path.join(this.backupPath, backupFileName);

      await fs.promises.writeFile(backupFilePath, JSON.stringify(backup, null, 2));

      // Clean up old backups (keep last 10)
      await this.cleanupOldBackups();

      logger.info(`Configuration backup created: ${backupFileName}`);
    } catch (error) {
      logger.error('Failed to create backup:', error);
    }
  }

  private async cleanupOldBackups(): Promise<void> {
    try {
      const files = await fs.promises.readdir(this.backupPath);
      const backupFiles = files
        .filter((file) => file.startsWith('backup-') && file.endsWith('.json'))
        .map((file) => ({
          name: file,
          path: path.join(this.backupPath, file),
          timestamp: parseInt(file.replace('backup-', '').replace('.json', '')),
        }))
        .sort((a, b) => b.timestamp - a.timestamp);

      // Keep only the 10 most recent backups
      const filesToDelete = backupFiles.slice(10);
      for (const file of filesToDelete) {
        await fs.promises.unlink(file.path);
      }

      if (filesToDelete.length > 0) {
        logger.info(`Cleaned up ${filesToDelete.length} old backup files`);
      }
    } catch (error) {
      logger.error('Failed to cleanup old backups:', error);
    }
  }

  public async exportSettings(): Promise<string> {
    try {
      const settings = await this.loadSettings();
      const exportData = {
        version: this.schema.version,
        timestamp: new Date().toISOString(),
        settings: this.sanitizeSettings(settings),
      };

      return JSON.stringify(exportData, null, 2);
    } catch (error) {
      logger.error('Failed to export settings:', error);
      throw error;
    }
  }

  public async importSettings(
    data: string
  ): Promise<{ success: boolean; errors?: ValidationError[] }> {
    try {
      const importData = JSON.parse(data);
      if (!importData.settings) {
        return { success: false, errors: [{ path: 'root', message: 'Invalid import format' }] };
      }

      return await this.saveSettings(importData.settings, {
        validate: true,
        backup: true,
        reason: 'Settings import',
      });
    } catch (error) {
      logger.error('Failed to import settings:', error);
      return { success: false, errors: [{ path: 'root', message: 'Failed to parse import data' }] };
    }
  }

  public getCurrentSettings(): AppSettings | null {
    return this.currentSettings;
  }

  public getSchema(): ConfigurationSchema {
    return this.schema;
  }
}

import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';
import { logger } from '../utils/logger';

export type Environment = 'development' | 'staging' | 'production' | 'test';

export interface EnvironmentConfig {
  // Application
  nodeEnv: string;
  appEnv: Environment;
  isDevelopment: boolean;
  isProduction: boolean;
  isTest: boolean;
  isStaging: boolean;

  // Logging
  logLevel: string;
  logFileEnabled: boolean;
  logConsoleEnabled: boolean;

  // Database
  dbPath: string;
  dbBackupEnabled: boolean;
  dbBackupInterval: number;
  dbBackupRetentionDays: number;

  // Cache
  cacheEnabled: boolean;
  cacheTtl: number;
  cacheMaxSize: number;
  cacheCleanupInterval: number;

  // Performance
  performanceMonitoringEnabled: boolean;
  performanceMetricsInterval: number;
  performanceAlertsEnabled: boolean;

  // Security
  encryptionEnabled: boolean;
  auditLoggingEnabled: boolean;
  securityHeadersEnabled: boolean;

  // Audio
  audioCacheEnabled: boolean;
  audioCacheMaxSize: number;
  audioOutputFormat: string;
  audioSampleRate: number;

  // UI
  defaultTheme: string;
  defaultLanguage: string;
  uiAnimationsEnabled: boolean;

  // Privacy
  telemetryEnabled: boolean;
  usageAnalyticsEnabled: boolean;
  errorReportingEnabled: boolean;

  // Development
  devToolsEnabled: boolean;
  hotReloadEnabled: boolean;
  sourceMapsEnabled: boolean;

  // Testing
  testDbPath: string;
  testTimeout: number;
  testCoverageThreshold: number;

  // Production
  prodErrorReportingUrl: string;
  prodUpdateServerUrl: string;
  prodCrashReportingEnabled: boolean;
}

export class EnvironmentService {
  private config: EnvironmentConfig;
  private envFilePath: string;

  constructor() {
    this.envFilePath = this.getEnvFilePath();
    this.loadEnvironmentFile();
    this.config = this.buildConfig();
    this.validateConfig();
  }

  /**
   * Get the current environment configuration
   */
  getConfig(): EnvironmentConfig {
    return { ...this.config };
  }

  /**
   * Get a specific configuration value
   */
  get<K extends keyof EnvironmentConfig>(key: K): EnvironmentConfig[K] {
    return this.config[key];
  }

  /**
   * Check if running in development environment
   */
  isDevelopment(): boolean {
    return this.config.isDevelopment;
  }

  /**
   * Check if running in production environment
   */
  isProduction(): boolean {
    return this.config.isProduction;
  }

  /**
   * Check if running in test environment
   */
  isTest(): boolean {
    return this.config.isTest;
  }

  /**
   * Check if running in staging environment
   */
  isStaging(): boolean {
    return this.config.isStaging;
  }

  /**
   * Get the current environment name
   */
  getEnvironment(): Environment {
    return this.config.appEnv;
  }

  /**
   * Get environment-specific database path
   */
  getDatabasePath(): string {
    if (this.isTest()) {
      return this.config.testDbPath;
    }

    if (this.config.dbPath) {
      return this.config.dbPath;
    }

    const userDataPath = app.getPath('userData');
    const dbName = this.isProduction() ? 'cross-tts.db' : `cross-tts-${this.config.appEnv}.db`;
    return path.join(userDataPath, dbName);
  }

  /**
   * Get environment-specific log configuration
   */
  getLogConfig() {
    return {
      level: this.config.logLevel,
      fileEnabled: this.config.logFileEnabled,
      consoleEnabled: this.config.logConsoleEnabled,
      filePath: this.getLogFilePath(),
    };
  }

  /**
   * Get environment-specific cache configuration
   */
  getCacheConfig() {
    return {
      enabled: this.config.cacheEnabled,
      ttl: this.config.cacheTtl,
      maxSize: this.config.cacheMaxSize,
      cleanupInterval: this.config.cacheCleanupInterval,
    };
  }

  /**
   * Get environment-specific performance configuration
   */
  getPerformanceConfig() {
    return {
      monitoringEnabled: this.config.performanceMonitoringEnabled,
      metricsInterval: this.config.performanceMetricsInterval,
      alertsEnabled: this.config.performanceAlertsEnabled,
    };
  }

  /**
   * Get environment-specific security configuration
   */
  getSecurityConfig() {
    return {
      encryptionEnabled: this.config.encryptionEnabled,
      auditLoggingEnabled: this.config.auditLoggingEnabled,
      securityHeadersEnabled: this.config.securityHeadersEnabled,
    };
  }

  /**
   * Reload configuration from environment
   */
  reload(): void {
    this.loadEnvironmentFile();
    this.config = this.buildConfig();
    this.validateConfig();
    logger.info('Environment configuration reloaded');
  }

  /**
   * Get configuration summary for logging
   */
  getConfigSummary(): Record<string, unknown> {
    return {
      environment: this.config.appEnv,
      nodeEnv: this.config.nodeEnv,
      isDevelopment: this.config.isDevelopment,
      isProduction: this.config.isProduction,
      isTest: this.config.isTest,
      logLevel: this.config.logLevel,
      cacheEnabled: this.config.cacheEnabled,
      performanceMonitoringEnabled: this.config.performanceMonitoringEnabled,
      encryptionEnabled: this.config.encryptionEnabled,
      telemetryEnabled: this.config.telemetryEnabled,
    };
  }

  /**
   * Load environment file if it exists
   */
  private loadEnvironmentFile(): void {
    try {
      if (fs.existsSync(this.envFilePath)) {
        const envContent = fs.readFileSync(this.envFilePath, 'utf8');
        const envVars = this.parseEnvFile(envContent);

        // Set environment variables
        Object.entries(envVars).forEach(([key, value]) => {
          if (!process.env[key]) {
            process.env[key] = value;
          }
        });

        logger.debug(`Loaded environment file: ${this.envFilePath}`);
      }
    } catch (error) {
      logger.warn('Failed to load environment file:', error);
    }
  }

  /**
   * Parse environment file content
   */
  private parseEnvFile(content: string): Record<string, string> {
    const envVars: Record<string, string> = {};

    content.split('\n').forEach((line) => {
      line = line.trim();

      // Skip comments and empty lines
      if (!line || line.startsWith('#')) {
        return;
      }

      const equalIndex = line.indexOf('=');
      if (equalIndex === -1) {
        return;
      }

      const key = line.substring(0, equalIndex).trim();
      let value = line.substring(equalIndex + 1).trim();

      // Remove quotes if present
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      envVars[key] = value;
    });

    return envVars;
  }

  /**
   * Build configuration from environment variables
   */
  private buildConfig(): EnvironmentConfig {
    const nodeEnv = process.env.NODE_ENV || 'development';
    const appEnv = (process.env.APP_ENV || nodeEnv) as Environment;

    return {
      // Application
      nodeEnv,
      appEnv,
      isDevelopment: appEnv === 'development',
      isProduction: appEnv === 'production',
      isTest: appEnv === 'test' || nodeEnv === 'test',
      isStaging: appEnv === 'staging',

      // Logging
      logLevel: process.env.LOG_LEVEL || (appEnv === 'production' ? 'info' : 'debug'),
      logFileEnabled: this.parseBoolean(process.env.LOG_FILE_ENABLED, true),
      logConsoleEnabled: this.parseBoolean(process.env.LOG_CONSOLE_ENABLED, true),

      // Database
      dbPath: process.env.DB_PATH || '',
      dbBackupEnabled: this.parseBoolean(process.env.DB_BACKUP_ENABLED, true),
      dbBackupInterval: this.parseNumber(process.env.DB_BACKUP_INTERVAL, 24),
      dbBackupRetentionDays: this.parseNumber(process.env.DB_BACKUP_RETENTION_DAYS, 30),

      // Cache
      cacheEnabled: this.parseBoolean(process.env.CACHE_ENABLED, true),
      cacheTtl: this.parseNumber(process.env.CACHE_TTL, 86400000), // 24 hours
      cacheMaxSize: this.parseNumber(process.env.CACHE_MAX_SIZE, 104857600), // 100MB
      cacheCleanupInterval: this.parseNumber(process.env.CACHE_CLEANUP_INTERVAL, 3600000), // 1 hour

      // Performance
      performanceMonitoringEnabled: this.parseBoolean(
        process.env.PERFORMANCE_MONITORING_ENABLED,
        appEnv !== 'test'
      ),
      performanceMetricsInterval: this.parseNumber(process.env.PERFORMANCE_METRICS_INTERVAL, 60000),
      performanceAlertsEnabled: this.parseBoolean(
        process.env.PERFORMANCE_ALERTS_ENABLED,
        appEnv === 'production'
      ),

      // Security
      encryptionEnabled: this.parseBoolean(process.env.ENCRYPTION_ENABLED, appEnv === 'production'),
      auditLoggingEnabled: this.parseBoolean(process.env.AUDIT_LOGGING_ENABLED, true),
      securityHeadersEnabled: this.parseBoolean(
        process.env.SECURITY_HEADERS_ENABLED,
        appEnv === 'production'
      ),

      // Audio
      audioCacheEnabled: this.parseBoolean(process.env.AUDIO_CACHE_ENABLED, true),
      audioCacheMaxSize: this.parseNumber(process.env.AUDIO_CACHE_MAX_SIZE, 52428800), // 50MB
      audioOutputFormat: process.env.AUDIO_OUTPUT_FORMAT || 'mp3',
      audioSampleRate: this.parseNumber(process.env.AUDIO_SAMPLE_RATE, 22050),

      // UI
      defaultTheme: process.env.DEFAULT_THEME || 'system',
      defaultLanguage: process.env.DEFAULT_LANGUAGE || 'en',
      uiAnimationsEnabled: this.parseBoolean(process.env.UI_ANIMATIONS_ENABLED, true),

      // Privacy
      telemetryEnabled: this.parseBoolean(process.env.TELEMETRY_ENABLED, false),
      usageAnalyticsEnabled: this.parseBoolean(process.env.USAGE_ANALYTICS_ENABLED, false),
      errorReportingEnabled: this.parseBoolean(
        process.env.ERROR_REPORTING_ENABLED,
        appEnv === 'production'
      ),

      // Development
      devToolsEnabled: this.parseBoolean(process.env.DEV_TOOLS_ENABLED, appEnv === 'development'),
      hotReloadEnabled: this.parseBoolean(process.env.HOT_RELOAD_ENABLED, appEnv === 'development'),
      sourceMapsEnabled: this.parseBoolean(
        process.env.SOURCE_MAPS_ENABLED,
        appEnv !== 'production'
      ),

      // Testing
      testDbPath: process.env.TEST_DB_PATH || ':memory:',
      testTimeout: this.parseNumber(process.env.TEST_TIMEOUT, 30000),
      testCoverageThreshold: this.parseNumber(process.env.TEST_COVERAGE_THRESHOLD, 70),

      // Production
      prodErrorReportingUrl: process.env.PROD_ERROR_REPORTING_URL || '',
      prodUpdateServerUrl: process.env.PROD_UPDATE_SERVER_URL || '',
      prodCrashReportingEnabled: this.parseBoolean(
        process.env.PROD_CRASH_REPORTING_ENABLED,
        appEnv === 'production'
      ),
    };
  }

  /**
   * Validate configuration
   */
  private validateConfig(): void {
    const errors: string[] = [];

    // Validate log level
    const validLogLevels = ['error', 'warn', 'info', 'debug', 'trace'];
    if (!validLogLevels.includes(this.config.logLevel)) {
      errors.push(`Invalid log level: ${this.config.logLevel}`);
    }

    // Validate audio format
    const validAudioFormats = ['mp3', 'wav', 'ogg'];
    if (!validAudioFormats.includes(this.config.audioOutputFormat)) {
      errors.push(`Invalid audio format: ${this.config.audioOutputFormat}`);
    }

    // Validate theme
    const validThemes = ['light', 'dark', 'system'];
    if (!validThemes.includes(this.config.defaultTheme)) {
      errors.push(`Invalid theme: ${this.config.defaultTheme}`);
    }

    // Validate numeric values
    if (this.config.cacheTtl < 0) {
      errors.push('Cache TTL must be non-negative');
    }

    if (this.config.cacheMaxSize < 0) {
      errors.push('Cache max size must be non-negative');
    }

    if (this.config.audioSampleRate < 8000 || this.config.audioSampleRate > 48000) {
      errors.push('Audio sample rate must be between 8000 and 48000');
    }

    if (errors.length > 0) {
      logger.error('Environment configuration validation errors:', errors);
      throw new Error(`Environment configuration validation failed: ${errors.join(', ')}`);
    }
  }

  /**
   * Get environment file path
   */
  private getEnvFilePath(): string {
    return path.join(process.cwd(), '.env');
  }

  /**
   * Get log file path based on environment
   */
  private getLogFilePath(): string {
    const userDataPath = app.getPath('userData');
    const logDir = path.join(userDataPath, 'logs');

    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    const logFileName = this.isProduction() ? 'app.log' : `app-${this.config.appEnv}.log`;
    return path.join(logDir, logFileName);
  }

  /**
   * Parse boolean value from string
   */
  private parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
    if (value === undefined) {
      return defaultValue;
    }
    return value.toLowerCase() === 'true' || value === '1';
  }

  /**
   * Parse number from string
   */
  private parseNumber(value: string | undefined, defaultValue: number): number {
    if (value === undefined) {
      return defaultValue;
    }
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? defaultValue : parsed;
  }
}

export default EnvironmentService;

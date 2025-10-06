import { logger } from '../utils/logger';
import ValidationService, { ValidationError, ValidationResult } from './validationService';
import { ConfigurationService } from './configurationService';
import type { AppSettings } from '../types/app';

export interface IPCValidationError {
  channel: string;
  parameter: string;
  message: string;
  code: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export interface SecurityValidationResult {
  isValid: boolean;
  errors: IPCValidationError[];
  sanitizedData?: any;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
}

export interface ValidationContext {
  source: 'ipc' | 'api' | 'internal' | 'user';
  channel?: string;
  userId?: string;
  sessionId?: string;
  timestamp: number;
}

export class EnhancedValidationService {
  private static instance: EnhancedValidationService;
  private configService: ConfigurationService | null = null;
  private validationCache = new Map<string, { result: any; timestamp: number }>();

  private static readonly DANGEROUS_PATTERNS = [
    /<script[^>]*>.*?<\/script>/gi,
    /javascript:/gi,
    /data:text\/html/gi,
    /vbscript:/gi,
    /onload\s*=/gi,
    /onerror\s*=/gi,
    /onclick\s*=/gi,
    /eval\s*\(/gi,
    /Function\s*\(/gi,
    /setTimeout\s*\(/gi,
    /setInterval\s*\(/gi,
  ];

  private static readonly ALLOWED_IPC_CHANNELS = [
    'tts:synthesize',
    'tts:stream',
    'tts:stop',
    'tts:getHistory',
    'tts:deleteRequest',
    'settings:get',
    'settings:set',
    'settings:validateApiKey',
    'settings:storeApiKey',
    'settings:getApiKey',
    'providers:getCapabilities',
    'providers:getVoices',
    'app:getVersion',
    'app:quit',
    'window:minimize',
    'window:maximize',
    'window:close',
  ];

  private static readonly RATE_LIMITS = {
    'tts:synthesize': { windowMs: 60000, maxRequests: 50 },
    'tts:stream': { windowMs: 60000, maxRequests: 30 },
    'settings:validateApiKey': { windowMs: 60000, maxRequests: 10 },
    'providers:getVoices': { windowMs: 60000, maxRequests: 20 },
    default: { windowMs: 60000, maxRequests: 100 },
  };

  constructor(configService?: ConfigurationService) {
    this.configService = configService || null;
  }

  public static getInstance(configService?: ConfigurationService): EnhancedValidationService {
    if (!EnhancedValidationService.instance) {
      EnhancedValidationService.instance = new EnhancedValidationService(configService);
    }
    return EnhancedValidationService.instance;
  }

  /**
   * Validates IPC communication for security and correctness
   */
  public validateIPCCall(
    channel: string,
    args: any[],
    context: ValidationContext
  ): SecurityValidationResult {
    const errors: IPCValidationError[] = [];
    let riskLevel: 'low' | 'medium' | 'high' | 'critical' = 'low';

    // Validate channel is allowed
    if (!EnhancedValidationService.ALLOWED_IPC_CHANNELS.includes(channel)) {
      errors.push({
        channel,
        parameter: 'channel',
        message: `Unauthorized IPC channel: ${channel}`,
        code: 'UNAUTHORIZED_CHANNEL',
        severity: 'critical',
      });
      riskLevel = 'critical';
    }

    // Rate limiting validation
    const rateLimitKey = `${context.source}_${channel}_${context.userId || 'anonymous'}`;
    const rateLimit =
      EnhancedValidationService.RATE_LIMITS[
        channel as keyof typeof EnhancedValidationService.RATE_LIMITS
      ] || EnhancedValidationService.RATE_LIMITS.default;

    const rateLimitResult = ValidationService.validateRateLimit(
      rateLimitKey,
      rateLimit.windowMs,
      rateLimit.maxRequests
    );

    if (!rateLimitResult.isValid) {
      errors.push({
        channel,
        parameter: 'rate_limit',
        message: `Rate limit exceeded for channel ${channel}`,
        code: 'RATE_LIMIT_EXCEEDED',
        severity: 'high',
      });
      riskLevel = 'high';
    }

    // Validate arguments based on channel
    const sanitizedArgs = this.validateAndSanitizeIPCArgs(channel, args, errors);

    if (errors.some((e) => e.severity === 'critical')) {
      riskLevel = 'critical';
    } else if (errors.some((e) => e.severity === 'high')) {
      riskLevel = 'high';
    } else if (errors.some((e) => e.severity === 'medium')) {
      riskLevel = 'medium';
    }

    // Log security events
    if (errors.length > 0) {
      logger.warn('IPC validation failed', {
        channel,
        errors: errors.length,
        riskLevel,
        context,
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      sanitizedData: sanitizedArgs,
      riskLevel,
    };
  }

  /**
   * Validates and sanitizes IPC arguments based on channel type
   */
  private validateAndSanitizeIPCArgs(
    channel: string,
    args: any[],
    errors: IPCValidationError[]
  ): any[] {
    const sanitized = [...args];

    switch (channel) {
      case 'tts:synthesize':
      case 'tts:stream':
        if (args.length > 0) {
          const textValidation = ValidationService.validateText(args[0]);
          if (!textValidation.isValid) {
            textValidation.errors.forEach((err) => {
              errors.push({
                channel,
                parameter: 'text',
                message: err.message,
                code: err.code,
                severity: 'medium',
              });
            });
          } else {
            sanitized[0] = textValidation.data;
          }
        }
        break;

      case 'settings:set':
        if (args.length > 0) {
          const settingsValidation = this.validateSettingsObject(args[0]);
          if (!settingsValidation.isValid) {
            settingsValidation.errors.forEach((err) => {
              errors.push({
                channel,
                parameter: 'settings',
                message: err.message,
                code: err.code || 'INVALID_SETTINGS',
                severity: 'medium',
              });
            });
          } else {
            sanitized[0] = settingsValidation.sanitizedData;
          }
        }
        break;

      case 'settings:validateApiKey':
      case 'settings:storeApiKey':
        if (args.length >= 2) {
          // Validate provider
          const providerValidation = ValidationService.validateProviders([args[0]]);
          if (!providerValidation.isValid) {
            errors.push({
              channel,
              parameter: 'provider',
              message: 'Invalid provider',
              code: 'INVALID_PROVIDER',
              severity: 'medium',
            });
          }

          // Validate API key format
          if (typeof args[1] !== 'string' || args[1].length < 10 || args[1].length > 200) {
            errors.push({
              channel,
              parameter: 'apiKey',
              message: 'Invalid API key format',
              code: 'INVALID_API_KEY_FORMAT',
              severity: 'high',
            });
          }

          // Check for dangerous patterns in API key
          if (this.containsDangerousPatterns(args[1])) {
            errors.push({
              channel,
              parameter: 'apiKey',
              message: 'API key contains potentially malicious content',
              code: 'MALICIOUS_API_KEY',
              severity: 'critical',
            });
          }
        }
        break;

      case 'tts:deleteRequest':
        if (args.length > 0) {
          if (typeof args[0] !== 'string' || !/^[a-zA-Z0-9-_]{1,50}$/.test(args[0])) {
            errors.push({
              channel,
              parameter: 'id',
              message: 'Invalid request ID format',
              code: 'INVALID_ID_FORMAT',
              severity: 'medium',
            });
          }
        }
        break;
    }

    return sanitized;
  }

  /**
   * Validates settings object with enhanced security checks
   */
  public validateSettingsObject(settings: any): {
    isValid: boolean;
    errors: IPCValidationError[];
    sanitizedData?: Partial<AppSettings>;
  } {
    const errors: IPCValidationError[] = [];

    if (!settings || typeof settings !== 'object') {
      errors.push({
        channel: 'settings',
        parameter: 'root',
        message: 'Settings must be an object',
        code: 'INVALID_TYPE',
        severity: 'medium',
      });
      return { isValid: false, errors };
    }

    // Use configuration service validation if available
    if (this.configService) {
      const configErrors = this.configService.validateSettings(settings);
      configErrors.forEach((err) => {
        errors.push({
          channel: 'settings',
          parameter: err.path,
          message: err.message,
          code: 'CONFIG_VALIDATION_ERROR',
          severity: 'medium',
        });
      });
    }

    // Additional security validation
    const sanitized = this.sanitizeSettingsObject(settings, errors);

    return {
      isValid: errors.length === 0,
      errors,
      sanitizedData: sanitized,
    };
  }

  /**
   * Sanitizes settings object to remove dangerous content
   */
  private sanitizeSettingsObject(
    settings: any,
    errors: IPCValidationError[]
  ): Partial<AppSettings> {
    const sanitized: any = {};

    for (const [key, value] of Object.entries(settings)) {
      if (typeof value === 'string') {
        if (this.containsDangerousPatterns(value)) {
          errors.push({
            channel: 'settings',
            parameter: key,
            message: `Setting ${key} contains potentially malicious content`,
            code: 'MALICIOUS_CONTENT',
            severity: 'high',
          });
          continue;
        }
        sanitized[key] = this.sanitizeString(value);
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitizeSettingsObject(value, errors);
      } else if (typeof value === 'number' || typeof value === 'boolean') {
        sanitized[key] = value;
      }
    }

    return sanitized;
  }

  /**
   * Checks if text contains dangerous patterns
   */
  private containsDangerousPatterns(text: string): boolean {
    return EnhancedValidationService.DANGEROUS_PATTERNS.some((pattern) => pattern.test(text));
  }

  /**
   * Sanitizes string input
   */
  private sanitizeString(input: string): string {
    return input
      .replace(/[<>]/g, '') // Remove angle brackets
      .replace(/javascript:/gi, '') // Remove javascript: protocol
      .replace(/data:text\/html/gi, '') // Remove data URLs
      .trim();
  }

  /**
   * Validates file paths for security
   */
  public validateFilePath(filePath: string): ValidationResult<string> {
    const errors: ValidationError[] = [];

    if (typeof filePath !== 'string') {
      errors.push({
        field: 'filePath',
        message: 'File path must be a string',
        code: 'INVALID_TYPE',
      });
      return { isValid: false, errors };
    }

    // Check for path traversal attempts
    if (filePath.includes('..') || filePath.includes('~')) {
      errors.push({
        field: 'filePath',
        message: 'Path traversal detected',
        code: 'PATH_TRAVERSAL',
      });
    }

    // Check for absolute paths outside allowed directories
    if (
      filePath.startsWith('/') &&
      !filePath.startsWith('/tmp/') &&
      !filePath.startsWith('/var/tmp/')
    ) {
      errors.push({
        field: 'filePath',
        message: 'Absolute paths not allowed',
        code: 'ABSOLUTE_PATH_FORBIDDEN',
      });
    }

    // Check for dangerous file extensions
    const dangerousExtensions = ['.exe', '.bat', '.cmd', '.scr', '.pif', '.com'];
    if (dangerousExtensions.some((ext) => filePath.toLowerCase().endsWith(ext))) {
      errors.push({
        field: 'filePath',
        message: 'Dangerous file extension detected',
        code: 'DANGEROUS_EXTENSION',
      });
    }

    if (errors.length === 0) {
      return { isValid: true, data: filePath, errors };
    }
    return { isValid: false, errors };
  }

  /**
   * Validates JSON data with size limits
   */
  public validateJSONData(data: any, maxSize: number = 1024 * 1024): ValidationResult<any> {
    const errors: ValidationError[] = [];

    try {
      const jsonString = JSON.stringify(data);

      if (jsonString.length > maxSize) {
        errors.push({
          field: 'data',
          message: `JSON data exceeds maximum size of ${maxSize} bytes`,
          code: 'DATA_TOO_LARGE',
        });
      }

      // Check for circular references
      JSON.stringify(data);
    } catch (error) {
      errors.push({
        field: 'data',
        message: 'Invalid JSON data or circular reference detected',
        code: 'INVALID_JSON',
      });
    }

    return {
      isValid: errors.length === 0,
      data: errors.length === 0 ? data : undefined,
      errors,
    };
  }

  /**
   * Clears validation cache
   */
  public clearCache(): void {
    this.validationCache.clear();
  }

  /**
   * Validates bulk operations with rate limiting
   */
  public validateBulkOperation(
    operations: any[],
    maxOperations: number = 100
  ): ValidationResult<any[]> {
    const errors: ValidationError[] = [];

    if (!Array.isArray(operations)) {
      errors.push({
        field: 'operations',
        message: 'Operations must be an array',
        code: 'INVALID_TYPE',
      });
      return { isValid: false, errors };
    }

    if (operations.length > maxOperations) {
      errors.push({
        field: 'operations',
        message: `Too many operations. Maximum allowed: ${maxOperations}`,
        code: 'TOO_MANY_OPERATIONS',
      });
    }

    if (errors.length === 0) {
      return { isValid: true, data: operations, errors };
    }
    return { isValid: false, errors };
  }
}

export default EnhancedValidationService;

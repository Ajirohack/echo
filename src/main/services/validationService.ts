import { logger } from '../utils/logger';

export interface ValidationError {
  field: string;
  message: string;
  code: string;
}

export interface ValidationResult<T> {
  isValid: boolean;
  data?: T;
  errors: ValidationError[];
}

export class ValidationService {
  private static readonly MAX_TEXT_LENGTH = 5000;
  private static readonly MIN_TEXT_LENGTH = 1;
  private static readonly MAX_VOICE_ID_LENGTH = 100;
  private static readonly MAX_LANGUAGE_CODE_LENGTH = 10;
  private static readonly MAX_PROVIDER_NAME_LENGTH = 50;
  private static readonly MAX_ARRAY_LENGTH = 20;

  private static readonly ALLOWED_LANGUAGES = [
    'en',
    'es',
    'fr',
    'de',
    'it',
    'pt',
    'zh',
    'ja',
    'ko',
    'ru',
    'ar',
    'hi',
    'nl',
    'sv',
    'da',
    'no',
  ];

  private static readonly ALLOWED_PROVIDERS = ['elevenlabs', 'huggingface', 'groq'];

  private static rateLimitStore = new Map<string, { count: number; resetTime: number }>();

  static validateText(text: unknown): ValidationResult<string> {
    const errors: ValidationError[] = [];

    if (typeof text !== 'string') {
      errors.push({
        field: 'text',
        message: 'Text must be a string',
        code: 'INVALID_TYPE',
      });
      return { isValid: false, errors };
    }

    if (text.length < this.MIN_TEXT_LENGTH) {
      errors.push({
        field: 'text',
        message: `Text must be at least ${this.MIN_TEXT_LENGTH} character(s)`,
        code: 'TEXT_TOO_SHORT',
      });
    }

    if (text.length > this.MAX_TEXT_LENGTH) {
      errors.push({
        field: 'text',
        message: `Text must not exceed ${this.MAX_TEXT_LENGTH} characters`,
        code: 'TEXT_TOO_LONG',
      });
    }

    // Basic sanitization: trim whitespace
    const sanitized = text.trim();

    // Check for potentially malicious patterns
    if (sanitized.includes('<script') || sanitized.includes('javascript:')) {
      errors.push({
        field: 'text',
        message: 'Text contains potentially malicious content',
        code: 'MALICIOUS_CONTENT',
      });
    }

    if (errors.length === 0) {
      return { isValid: true, data: sanitized, errors };
    }
    return { isValid: false, errors };
  }

  static validateVoiceId(voiceId: unknown): ValidationResult<string | undefined> {
    const errors: ValidationError[] = [];

    if (voiceId === undefined || voiceId === null) {
      return { isValid: true, data: undefined, errors: [] };
    }

    if (typeof voiceId !== 'string') {
      errors.push({
        field: 'voiceId',
        message: 'Voice ID must be a string',
        code: 'INVALID_TYPE',
      });
      return { isValid: false, errors };
    }

    if (voiceId.length > this.MAX_VOICE_ID_LENGTH) {
      errors.push({
        field: 'voiceId',
        message: `Voice ID must not exceed ${this.MAX_VOICE_ID_LENGTH} characters`,
        code: 'VOICE_ID_TOO_LONG',
      });
    }

    // Sanitize voice ID: allow alphanumeric, hyphens, underscores
    const sanitized = voiceId.replace(/[^a-zA-Z0-9\-_]/g, '');

    if (sanitized !== voiceId) {
      errors.push({
        field: 'voiceId',
        message: 'Voice ID contains invalid characters',
        code: 'INVALID_CHARACTERS',
      });
    }

    if (errors.length === 0) {
      return { isValid: true, data: sanitized, errors };
    }
    return { isValid: false, errors };
  }

  static validateLanguage(language: unknown): ValidationResult<string> {
    const errors: ValidationError[] = [];

    if (language === undefined || language === null) {
      return { isValid: true, data: 'en', errors: [] }; // Default to English
    }

    if (typeof language !== 'string') {
      errors.push({
        field: 'language',
        message: 'Language must be a string',
        code: 'INVALID_TYPE',
      });
      return { isValid: false, errors };
    }

    if (language.length > this.MAX_LANGUAGE_CODE_LENGTH) {
      errors.push({
        field: 'language',
        message: `Language code must not exceed ${this.MAX_LANGUAGE_CODE_LENGTH} characters`,
        code: 'LANGUAGE_TOO_LONG',
      });
    }

    const sanitized = language.toLowerCase().trim();

    if (!this.ALLOWED_LANGUAGES.includes(sanitized)) {
      errors.push({
        field: 'language',
        message: `Unsupported language: ${sanitized}. Allowed: ${this.ALLOWED_LANGUAGES.join(', ')}`,
        code: 'UNSUPPORTED_LANGUAGE',
      });
    }

    if (errors.length === 0) {
      return { isValid: true, data: sanitized, errors };
    }
    return { isValid: false, errors };
  }

  static validateProviders(providers: unknown): ValidationResult<string[] | undefined> {
    const errors: ValidationError[] = [];

    if (providers === undefined || providers === null) {
      return { isValid: true, data: undefined, errors: [] };
    }

    if (!Array.isArray(providers)) {
      errors.push({
        field: 'providers',
        message: 'Providers must be an array',
        code: 'INVALID_TYPE',
      });
      return { isValid: false, errors };
    }

    if (providers.length > this.MAX_ARRAY_LENGTH) {
      errors.push({
        field: 'providers',
        message: `Providers array must not exceed ${this.MAX_ARRAY_LENGTH} items`,
        code: 'ARRAY_TOO_LONG',
      });
    }

    const sanitized: string[] = [];
    for (let i = 0; i < providers.length; i++) {
      const provider = providers[i];
      if (typeof provider !== 'string') {
        errors.push({
          field: `providers[${i}]`,
          message: 'Each provider must be a string',
          code: 'INVALID_TYPE',
        });
        continue;
      }

      if (provider.length > this.MAX_PROVIDER_NAME_LENGTH) {
        errors.push({
          field: `providers[${i}]`,
          message: `Provider name must not exceed ${this.MAX_PROVIDER_NAME_LENGTH} characters`,
          code: 'PROVIDER_NAME_TOO_LONG',
        });
        continue;
      }

      const sanitizedProvider = provider.toLowerCase().trim();
      if (!this.ALLOWED_PROVIDERS.includes(sanitizedProvider)) {
        errors.push({
          field: `providers[${i}]`,
          message: `Unsupported provider: ${sanitizedProvider}. Allowed: ${this.ALLOWED_PROVIDERS.join(', ')}`,
          code: 'UNSUPPORTED_PROVIDER',
        });
        continue;
      }

      sanitized.push(sanitizedProvider);
    }

    return {
      isValid: errors.length === 0,
      data: errors.length === 0 ? sanitized : undefined,
      errors,
    };
  }

  static validateTTSRequest(payload: unknown): ValidationResult<{
    text: string;
    voiceId?: string;
    language: string;
    preferred?: string[];
  }> {
    const errors: ValidationError[] = [];

    if (!payload || typeof payload !== 'object') {
      errors.push({
        field: 'payload',
        message: 'Payload must be an object',
        code: 'INVALID_TYPE',
      });
      return { isValid: false, errors };
    }

    const req = payload as Record<string, unknown>;

    // Validate text
    const textValidation = this.validateText(req.text);
    errors.push(...textValidation.errors);

    // Validate voice ID
    const voiceValidation = this.validateVoiceId(req.voiceId);
    errors.push(...voiceValidation.errors);

    // Validate language
    const languageValidation = this.validateLanguage(req.language);
    errors.push(...languageValidation.errors);

    // Validate providers
    const providersValidation = this.validateProviders(req.preferred);
    errors.push(...providersValidation.errors);

    if (errors.length > 0) {
      logger.warn('TTS request validation failed:', { errors, payload });
      return { isValid: false, errors };
    }

    const result = {
      text: textValidation.data!,
      language: languageValidation.data!,
    } as {
      text: string;
      voiceId?: string;
      language: string;
      preferred?: string[];
    };

    if (voiceValidation.data) {
      result.voiceId = voiceValidation.data;
    }

    if (providersValidation.data) {
      result.preferred = providersValidation.data;
    }

    return {
      isValid: true,
      data: result,
      errors: [],
    };
  }

  static validateRateLimit(
    identifier: string,
    windowMs: number = 60000,
    maxRequests: number = 100
  ): { isValid: boolean; resetTime?: number } {
    const now = Date.now();
    const key = `rate_limit_${identifier}`;

    const record = this.rateLimitStore.get(key) || { count: 0, resetTime: now + windowMs };

    if (now > record.resetTime) {
      // Reset the window
      record.count = 1;
      record.resetTime = now + windowMs;
    } else {
      record.count++;
    }

    this.rateLimitStore.set(key, record);

    return {
      isValid: record.count <= maxRequests,
      resetTime: record.resetTime,
    };
  }
}

export default ValidationService;

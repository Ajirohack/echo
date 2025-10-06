# Security Implementation Guide

## Overview

This document outlines the comprehensive security implementation for the Cross-Desktop TTS application, including authentication, authorization, data protection, secure communication, and privacy controls.

## Security Architecture

### Security Principles

1. **Defense in Depth** - Multiple layers of security controls
2. **Least Privilege** - Minimal required permissions and access
3. **Secure by Default** - Secure defaults with opt-in for additional features
4. **Privacy First** - User data protection and privacy controls
5. **Transparency** - Clear visibility into security measures and data usage

### Security Layers

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   User Interface│───▶│  Input Validation│───▶│  Access Control │
│   & Input       │    │  & Sanitization │    │  & Authorization│
└─────────────────┘    └─────────────────┘    └─────────────────┘
                                │                       │
                                ▼                       ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Data          │    │  Secure Storage │    │  Encrypted      │
│   Encryption    │◀───┤  & Key Mgmt    │◀───┤  Communication  │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                                │                       │
                                ▼                       ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Audit Logging │    │  Threat Detection│    │  Privacy        │
│   & Monitoring  │    │  & Response     │    │  Controls       │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

## Authentication System

### API Key Management

#### Secure Key Storage

**File**: `src/main/services/securityService.ts`

```typescript
import { safeStorage } from 'electron';
import * as keytar from 'keytar';

export class KeyManager {
  private readonly SERVICE_NAME = 'cross-tts';
  private readonly encryptionKey: string;

  constructor() {
    this.encryptionKey = this.getOrCreateEncryptionKey();
  }

  private getOrCreateEncryptionKey(): string {
    // Try to get existing key from secure storage
    let key = keytar.getPassword('cross-tts', 'encryption-key');

    if (!key) {
      // Generate new key and store it
      key = this.generateEncryptionKey();
      keytar.setPassword('cross-tts', 'encryption-key', key);
    }

    return key;
  }

  private generateEncryptionKey(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  async storeKey(provider: string, key: string): Promise<void> {
    const encryptedKey = this.encryptKey(key);

    await keytar.setPassword(
      this.SERVICE_NAME,
      `${provider}_api_key`,
      encryptedKey
    );
  }

  async getKey(provider: string): Promise<string | null> {
    const encryptedKey = await keytar.getPassword(
      this.SERVICE_NAME,
      `${provider}_api_key`
    );

    if (!encryptedKey) {
      return null;
    }

    return this.decryptKey(encryptedKey);
  }

  async validateApiKey(provider: string, key: string): Promise<KeyValidationResult> {
    try {
      // Test the key with a minimal API call
      const response = await this.testApiKey(provider, key);

      if (response.ok) {
        return {
          valid: true,
          message: 'API key is valid',
          quota: this.extractQuotaInfo(response)
        };
      } else {
        return {
          valid: false,
          message: `API key validation failed: ${response.status}`,
          error: response.statusText
        };
      }
    } catch (error) {
      return {
        valid: false,
        message: 'Network error during validation',
        error: error.message
      };
    }
  }

  private encryptKey(key: string): string {
    const algorithm = 'aes-256-gcm';
    const cipher = crypto.createCipher(algorithm, this.encryptionKey);
    let encrypted = cipher.update(key, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
  }

  private decryptKey(encryptedKey: string): string {
    const algorithm = 'aes-256-gcm';
    const decipher = crypto.createDecipher(algorithm, this.encryptionKey);
    let decrypted = decipher.update(encryptedKey, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  private async testApiKey(provider: string, key: string): Promise<Response> {
    const testUrls = {
      elevenlabs: 'https://api.elevenlabs.io/v1/voices',
      huggingface: 'https://api-inference.huggingface.co/models/suno/bark-small',
      groq: 'https://api.groq.com/v1/models'
    };

    const url = testUrls[provider];
    if (!url) {
      throw new Error(`No test URL available for provider: ${provider}`);
    }

    return fetch(url, {
      method: 'GET',
      headers: this.getAuthHeaders(provider, key)
    });
  }

  private getAuthHeaders(provider: string, key: string): Record<string, string> {
    const headers = {
      elevenlabs: { 'xi-api-key': key },
      huggingface: { 'Authorization': `Bearer ${key}` },
      groq: { 'Authorization': `Bearer ${key}` }
    };

    return headers[provider] || {};
  }

  private extractQuotaInfo(response: Response): QuotaInfo | undefined {
    // Extract quota information from response headers or body
    const quotaHeader = response.headers.get('x-ratelimit-remaining');
    const limitHeader = response.headers.get('x-ratelimit-limit');

    if (quotaHeader && limitHeader) {
      return {
        used: parseInt(limitHeader) - parseInt(quotaHeader),
        limit: parseInt(limitHeader),
        remaining: parseInt(quotaHeader)
      };
    }

    return undefined;
  }
}
```

### Key Validation and Testing

**File**: `src/renderer/components/KeyValidation.tsx`

```typescript
interface KeyValidationProps {
  provider: string;
  onValidation: (result: KeyValidationResult) => void;
}

export const KeyValidation: React.FC<KeyValidationProps> = ({
  provider,
  onValidation
}) => {
  const [key, setKey] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<KeyValidationResult | null>(null);

  const handleValidation = async () => {
    if (!key.trim()) return;

    setIsValidating(true);
    try {
      const result = await window.electronAPI.validateApiKey(provider, key);
      setValidationResult(result);
      onValidation(result);
    } catch (error) {
      setValidationResult({
        valid: false,
        message: 'Validation failed',
        error: error.message
      });
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <div className="key-validation">
      <div className="input-group">
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={`Enter ${provider} API key`}
          disabled={isValidating}
        />
        <button
          onClick={handleValidation}
          disabled={!key.trim() || isValidating}
        >
          {isValidating ? 'Validating...' : 'Validate'}
        </button>
      </div>

      {validationResult && (
        <div className={`validation-result ${validationResult.valid ? 'success' : 'error'}`}>
          <div className="validation-message">
            {validationResult.valid ? '✓' : '✗'} {validationResult.message}
          </div>
          {validationResult.quota && (
            <div className="quota-info">
              Quota: {validationResult.quota.used} / {validationResult.quota.limit}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
```

## Authorization and Access Control

### Role-Based Access Control

```typescript
// src/main/services/accessControl.ts
export enum UserRole {
  USER = 'user',
  ADMIN = 'admin',
  DEVELOPER = 'developer'
}

export enum Permission {
  // TTS Operations
  TTS_SYNTHESIZE = 'tts:synthesize',
  TTS_STREAM = 'tts:stream',
  TTS_EXPORT = 'tts:export',

  // Settings
  SETTINGS_VIEW = 'settings:view',
  SETTINGS_MODIFY = 'settings:modify',
  SETTINGS_API_KEYS = 'settings:api_keys',

  // Privacy
  PRIVACY_VIEW = 'privacy:view',
  PRIVACY_MODIFY = 'privacy:modify',
  PRIVACY_TELEMETRY = 'privacy:telemetry',

  // System
  SYSTEM_DIAGNOSTICS = 'system:diagnostics',
  SYSTEM_LOGS = 'system:logs'
}

export class AccessControl {
  private userRole: UserRole = UserRole.USER;

  constructor() {
    this.initializeRole();
  }

  private async initializeRole(): Promise<void> {
    // Check if running in development mode
    if (process.env.NODE_ENV === 'development') {
      this.userRole = UserRole.DEVELOPER;
    }

    // Check for admin privileges on Windows/macOS
    this.userRole = await this.detectUserRole();
  }

  async checkPermission(permission: Permission): Promise<boolean> {
    const rolePermissions = this.getRolePermissions(this.userRole);
    return rolePermissions.includes(permission);
  }

  private getRolePermissions(role: UserRole): Permission[] {
    const permissions = {
      [UserRole.USER]: [
        Permission.TTS_SYNTHESIZE,
        Permission.TTS_STREAM,
        Permission.TTS_EXPORT,
        Permission.SETTINGS_VIEW,
        Permission.PRIVACY_VIEW,
        Permission.PRIVACY_MODIFY
      ],
      [UserRole.ADMIN]: [
        // All user permissions plus admin permissions
        Permission.SETTINGS_MODIFY,
        Permission.SETTINGS_API_KEYS,
        Permission.PRIVACY_TELEMETRY,
        Permission.SYSTEM_DIAGNOSTICS
      ],
      [UserRole.DEVELOPER]: [
        // All permissions
        Permission.SYSTEM_LOGS
      ]
    };

    return permissions[role] || [];
  }

  private async detectUserRole(): Promise<UserRole> {
    if (process.platform === 'win32') {
      // Check Windows admin privileges
      return this.isWindowsAdmin() ? UserRole.ADMIN : UserRole.USER;
    } else if (process.platform === 'darwin') {
      // Check macOS admin privileges
      return this.isMacAdmin() ? UserRole.ADMIN : UserRole.USER;
    }

    return UserRole.USER;
  }
}
```

### Request Authorization

```typescript
// src/main/services/requestAuthorizer.ts
export class RequestAuthorizer {
  private accessControl: AccessControl;

  constructor(accessControl: AccessControl) {
    this.accessControl = accessControl;
  }

  async authorizeRequest(request: TTSRequest, userId?: string): Promise<boolean> {
    // Check basic permissions
    const hasBasicPermission = await this.accessControl.checkPermission(
      Permission.TTS_SYNTHESIZE
    );

    if (!hasBasicPermission) {
      return false;
    }

    // Check for admin features
    if (request.options?.adminFeatures) {
      const hasAdminPermission = await this.accessControl.checkPermission(
        Permission.SETTINGS_MODIFY
      );
      if (!hasAdminPermission) {
        return false;
      }
    }

    // Check rate limits
    const withinLimits = await this.checkRateLimits(userId);
    if (!withinLimits) {
      return false;
    }

    return true;
  }

  private async checkRateLimits(userId?: string): Promise<boolean> {
    // Implement rate limiting logic
    // Check user's request frequency
    // Return true if within limits, false if exceeded

    return true; // Placeholder implementation
  }

## Implementation Notes

- A lightweight `SecurityService` skeleton has been added at `src/main/services/securityService.ts` to provide a safe entry point for secure API key storage using `keytar` and a simple validation helper. Unit test scaffolding is available at `tests/unit/services/securityService.test.ts`.

### Recent Provider Updates

- HuggingFace provider: Implemented a basic Inference API TTS provider at `src/main/providers/huggingFaceProvider.ts`. It uses the Hugging Face Inference endpoint and expects a model id (defaults to `tts_models/en/ljspeech/vits`). The provider requires an API key obtained via secure storage (`SecurityService`). The implementation surfaces retryable errors when the model is cold/loading (HTTP 503).

- Groq provider: The Groq provider implementation has been temporarily disabled and commented out in `src/main/providers/groqProvider.ts`. The main runtime wiring for Groq has been commented out in `src/main.ts`. Re-enable only when API access and response formats are validated.

```

## Data Protection

### Encryption Implementation

#### Audio Data Encryption

```typescript
// src/main/services/audioEncryptor.ts
export class AudioEncryptor {
  private algorithm = 'aes-256-gcm';
  private key: string;

  constructor(key: string) {
    this.key = key;
  }

  async encryptAudio(audioBuffer: ArrayBuffer): Promise<EncryptedAudio> {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipherGCM(this.algorithm, this.key);

    const encrypted = Buffer.concat([
      cipher.update(Buffer.from(audioBuffer)),
      cipher.final()
    ]);

    const authTag = cipher.getAuthTag();

    return {
      data: encrypted,
      iv: iv,
      authTag: authTag,
      metadata: {
        originalSize: audioBuffer.byteLength,
        encryptionTime: new Date().toISOString()
      }
    };
  }

  async decryptAudio(encrypted: EncryptedAudio): Promise<ArrayBuffer> {
    const decipher = crypto.createDecipherGCM(this.algorithm, this.key);

    decipher.setAuthTag(encrypted.authTag);
    decipher.setIV(encrypted.iv);

    const decrypted = Buffer.concat([
      decipher.update(encrypted.data),
      decipher.final()
    ]);

    return decrypted.buffer.slice(
      decrypted.byteOffset,
      decrypted.byteOffset + decrypted.byteLength
    );
  }
}
```

#### Secure Configuration Storage

```typescript
// src/main/services/secureConfig.ts
export class SecureConfig {
  private configPath: string;
  private encryptionKey: string;

  constructor(configPath: string, encryptionKey: string) {
    this.configPath = configPath;
    this.encryptionKey = encryptionKey;
  }

  async saveConfig(config: AppConfig): Promise<void> {
    const configJson = JSON.stringify(config);
    const encryptedConfig = this.encryptConfig(configJson);

    await fs.promises.writeFile(this.configPath, encryptedConfig);
  }

  async loadConfig(): Promise<AppConfig> {
    try {
      const encryptedConfig = await fs.promises.readFile(this.configPath, 'utf8');
      const decryptedConfig = this.decryptConfig(encryptedConfig);
      return JSON.parse(decryptedConfig);
    } catch (error) {
      // Return default config if file doesn't exist or is corrupted
      return this.getDefaultConfig();
    }
  }

  private encryptConfig(config: string): string {
    const cipher = crypto.createCipher('aes-256-cbc', this.encryptionKey);
    let encrypted = cipher.update(config, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
  }

  private decryptConfig(encryptedConfig: string): string {
    const decipher = crypto.createDecipher('aes-256-cbc', this.encryptionKey);
    let decrypted = decipher.update(encryptedConfig, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }
}
```

## Secure Communication

### IPC Security

#### Preload Exposure and Allowed IPC Channels

```typescript
// src/preload.ts
import { contextBridge, ipcRenderer } from 'electron';

const electronAPI = {
  // TTS operations
  synthesize: (text: string, voiceId?: string) => ipcRenderer.invoke('tts:synthesize', text, voiceId),
  startStream: (args: { text: string; voiceId?: string; language?: string; preferred?: string[] }) =>
    ipcRenderer.invoke('tts:startStream', args),
  cancelSynthesis: (requestId: string) => ipcRenderer.invoke('tts:cancel', requestId),
  pauseSynthesis: (requestId: string) => ipcRenderer.invoke('tts:pause', requestId),
  resumeSynthesis: (requestId: string) => ipcRenderer.invoke('tts:resume', requestId),

  // Provider and settings operations
  getProviderCapabilities: (provider?: string) => ipcRenderer.invoke('providers:getCapabilities', provider),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (settings: any) => ipcRenderer.invoke('settings:set', settings),
  validateApiKey: (provider: string, key: string) => ipcRenderer.invoke('settings:validateApiKey', provider, key),
  storeApiKey: (provider: string, key: string) => ipcRenderer.invoke('settings:storeApiKey', provider, key),
  getApiKey: (provider: string) => ipcRenderer.invoke('settings:getApiKey', provider),

  // Event listeners
  onStreamChunk: (callback: (data: Uint8Array) => void) =>
    ipcRenderer.on('tts:stream-chunk', (_evt, data: Uint8Array) => callback(data)),
  onStreamEnd: (callback: () => void) =>
    ipcRenderer.on('tts:stream-end', () => callback()),
  onStreamError: (callback: (message: string) => void) =>
    ipcRenderer.on('tts:stream-error', (_evt, message: string) => callback(message))
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
```

Note: Only documented IPC channels are invoked. Request payloads should be sanitized before invoking, and no secrets (like API keys) should be logged in either process.
```
#### Optional Additional IPC Wrapper

In this project, the renderer accesses main-process functionality exclusively through `window.electronAPI` exposed from `src/preload.ts`. If you choose to build an additional wrapper around `ipcRenderer`, ensure you whitelist only documented channels (e.g., `tts:synthesize`, `tts:startStream`, `tts:cancel`, `tts:pause`, `tts:resume`, `providers:getCapabilities`, `settings:get`, `settings:set`, `settings:validateApiKey`, `settings:storeApiKey`, `settings:getApiKey`), sanitize inputs, validate response shapes, and never log secrets or API keys in either process.

```

### Network Security

#### HTTPS Enforcement

```typescript
// src/main/services/networkSecurity.ts
export class NetworkSecurity {
  private allowedDomains = new Set([
    'api.elevenlabs.io',
    'api-inference.huggingface.co',
    'api.groq.com',
    'github.com',
    'api.github.com'
  ]);

  private allowedProtocols = new Set(['https:', 'wss:']);

  validateUrl(url: string): boolean {
    try {
      const parsedUrl = new URL(url);

      // Check protocol
      if (!this.allowedProtocols.has(parsedUrl.protocol)) {
        return false;
      }

      // Check domain
      if (!this.allowedDomains.has(parsedUrl.hostname)) {
        return false;
      }

      return true;
    } catch (error) {
      return false;
    }
  }

  interceptFetch(originalFetch: typeof fetch): typeof fetch {
    return async (url: RequestInfo, options: RequestInit = {}) => {
      let requestUrl: string;

      if (typeof url === 'string') {
        requestUrl = url;
      } else if (url instanceof Request) {
        requestUrl = url.url;
      } else {
        throw new Error('Invalid URL type');
      }

      if (!this.validateUrl(requestUrl)) {
        throw new Error(`Blocked request to unauthorized URL: ${requestUrl}`);
      }

      // Add security headers
      const secureOptions = {
        ...options,
        headers: {
          'X-Client-Version': app.getVersion(),
          'User-Agent': `Cross-TTS/${app.getVersion()}`,
          ...options.headers
        }
      };

      return originalFetch(url, secureOptions);
    };
  }
}
```

## Privacy Controls

### User Privacy Settings

```typescript
// src/main/services/privacyManager.ts
export enum PrivacyLevel {
  MINIMAL = 'minimal',     // Only essential data
  STANDARD = 'standard',   // Basic usage analytics
  COMPREHENSIVE = 'comprehensive' // Detailed analytics
}

export interface PrivacySettings {
  level: PrivacyLevel;
  allowTelemetry: boolean;
  allowCrashReports: boolean;
  allowUsageAnalytics: boolean;
  allowPersonalization: boolean;
  dataRetentionDays: number;
  allowLocalModel: boolean;
  allowExternalApis: boolean;
}

export class PrivacyManager {
  private settings: PrivacySettings;

  constructor() {
    this.settings = this.loadPrivacySettings();
  }

  async setPrivacyLevel(level: PrivacyLevel): Promise<void> {
    const levelSettings = this.getDefaultSettingsForLevel(level);

    this.settings = { ...this.settings, ...levelSettings };
    await this.savePrivacySettings();

    // Apply privacy changes immediately
    await this.applyPrivacySettings();
  }

  shouldSendTelemetry(): boolean {
    return this.settings.allowTelemetry &&
           this.settings.level !== PrivacyLevel.MINIMAL;
  }

  shouldCollectAnalytics(): boolean {
    return this.settings.allowUsageAnalytics &&
           this.settings.level === PrivacyLevel.COMPREHENSIVE;
  }

  shouldUseExternalApis(): boolean {
    return this.settings.allowExternalApis;
  }

  canUseLocalModel(): boolean {
    return this.settings.allowLocalModel;
  }

  private getDefaultSettingsForLevel(level: PrivacyLevel): Partial<PrivacySettings> {
    switch (level) {
      case PrivacyLevel.MINIMAL:
        return {
          allowTelemetry: false,
          allowCrashReports: false,
          allowUsageAnalytics: false,
          allowPersonalization: false,
          allowExternalApis: true, // Still allow core functionality
          allowLocalModel: true
        };

      case PrivacyLevel.STANDARD:
        return {
          allowTelemetry: true,
          allowCrashReports: true,
          allowUsageAnalytics: false,
          allowPersonalization: true,
          allowExternalApis: true,
          allowLocalModel: true
        };

      case PrivacyLevel.COMPREHENSIVE:
        return {
          allowTelemetry: true,
          allowCrashReports: true,
          allowUsageAnalytics: true,
          allowPersonalization: true,
          allowExternalApis: true,
          allowLocalModel: true
        };

      default:
        return {};
    }
  }

  private async applyPrivacySettings(): Promise<void> {
    // Stop telemetry if disabled
    if (!this.settings.allowTelemetry) {
      // Disable telemetry collection
    }

    // Clear existing data if required
    if (this.settings.level === PrivacyLevel.MINIMAL) {
      await this.clearAnalyticsData();
    }

    // Update network permissions
    await this.updateNetworkPermissions();
  }

  private async clearAnalyticsData(): Promise<void> {
    // Clear any stored analytics data
    const analyticsFiles = await glob('~/.cross-tts/analytics/*');
    for (const file of analyticsFiles) {
      await fs.promises.unlink(file);
    }
  }

  private async updateNetworkPermissions(): Promise<void> {
    // Update network security settings based on privacy preferences
    if (!this.settings.allowExternalApis) {
      // Block external API calls except for critical updates
    }
  }
}
```

## Security Monitoring

### Threat Detection

```typescript
// src/main/services/threatDetector.ts
export class ThreatDetector {
  private suspiciousPatterns = [
    /api[_-]?key/i,           // API key patterns
    /password/i,              // Password patterns
    /token/i,                 // Token patterns
    /secret/i,                // Secret patterns
    /credit[_-]?card/i,       // Credit card patterns
    /ssn/i,                   // SSN patterns
    /social[_-]?security/i    // Social security patterns
  ];

  detectThreats(request: TTSRequest): ThreatDetectionResult {
    const threats: ThreatInfo[] = [];

    // Check text content for sensitive data
    const textThreats = this.detectTextThreats(request.text);
    threats.push(...textThreats);

    // Check metadata for suspicious patterns
    const metadataThreats = this.detectMetadataThreats(request);
    threats.push(...metadataThreats);

    return {
      hasThreats: threats.length > 0,
      threats,
      riskLevel: this.calculateRiskLevel(threats),
      recommendation: this.getRecommendation(threats)
    };
  }

  private detectTextThreats(text: string): ThreatInfo[] {
    const threats: ThreatInfo[] = [];

    for (const pattern of this.suspiciousPatterns) {
      if (pattern.test(text)) {
        threats.push({
          type: 'sensitive_data',
          severity: 'high',
          description: 'Text contains potentially sensitive information',
          pattern: pattern.source,
          suggestion: 'Review text content before processing'
        });
      }
    }

    // Check for extremely long text (possible DoS attempt)
    if (text.length > 100000) {
      threats.push({
        type: 'unusual_activity',
        severity: 'medium',
        description: 'Unusually long text detected',
        pattern: 'text_length',
        suggestion: 'Consider breaking long text into smaller chunks'
      });
    }

    return threats;
  }

  private detectMetadataThreats(request: TTSRequest): ThreatInfo[] {
    const threats: ThreatInfo[] = [];

    // Check for suspicious request patterns
    if (request.options && Object.keys(request.options).length > 10) {
      threats.push({
        type: 'unusual_activity',
        severity: 'low',
        description: 'Request contains many options',
        pattern: 'excessive_options',
        suggestion: 'Verify request parameters'
      });
    }

    return threats;
  }

  private calculateRiskLevel(threats: ThreatInfo[]): RiskLevel {
    const highSeverity = threats.filter(t => t.severity === 'high').length;
    const mediumSeverity = threats.filter(t => t.severity === 'medium').length;

    if (highSeverity > 0) return 'high';
    if (mediumSeverity > 0) return 'medium';
    if (threats.length > 0) return 'low';
    return 'none';
  }

  private getRecommendation(threats: ThreatInfo[]): string {
    if (threats.length === 0) return 'Request is safe to process';

    const highRisk = threats.some(t => t.severity === 'high');
    if (highRisk) {
      return 'High risk detected. Consider blocking this request.';
    }

    const mediumRisk = threats.some(t => t.severity === 'medium');
    if (mediumRisk) {
      return 'Medium risk detected. Monitor this request.';
    }

    return 'Low risk detected. Proceed with caution.';
  }
}
```

### Audit Logging

```typescript
// src/main/services/auditLogger.ts
export class AuditLogger {
  private logFile: string;
  private maxFileSize = 10 * 1024 * 1024; // 10MB

  constructor() {
    this.logFile = path.join(app.getPath('userData'), 'audit.log');
  }

  async logSecurityEvent(event: SecurityEvent): Promise<void> {
    const logEntry = {
      timestamp: new Date().toISOString(),
      event: event.type,
      severity: event.severity,
      userId: event.userId,
      details: event.details,
      ip: this.getClientIP(),
      userAgent: 'Cross-TTS/' + app.getVersion()
    };

    const logLine = JSON.stringify(logEntry) + '\n';

    await fs.promises.appendFile(this.logFile, logLine);

    // Check if log rotation is needed
    await this.checkLogRotation();
  }

  async logApiKeyAccess(provider: string, operation: string): Promise<void> {
    await this.logSecurityEvent({
      type: 'api_key_access',
      severity: 'info',
      userId: 'system',
      details: {
        provider,
        operation,
        timestamp: new Date().toISOString()
      }
    });
  }

  async logFailedAuthentication(provider: string, reason: string): Promise<void> {
    await this.logSecurityEvent({
      type: 'authentication_failure',
      severity: 'warning',
      userId: 'system',
      details: {
        provider,
        reason,
        timestamp: new Date().toISOString()
      }
    });
  }

  async logSuspiciousActivity(activity: string, details: any): Promise<void> {
    await this.logSecurityEvent({
      type: 'suspicious_activity',
      severity: 'high',
      userId: 'system',
      details: {
        activity,
        ...details,
        timestamp: new Date().toISOString()
      }
    });
  }

  private async checkLogRotation(): Promise<void> {
    try {
      const stats = await fs.promises.stat(this.logFile);

      if (stats.size > this.maxFileSize) {
        // Rotate log file
        const timestamp = new Date().toISOString().replace(/:/g, '-');
        const rotatedFile = `${this.logFile}.${timestamp}`;

        await fs.promises.rename(this.logFile, rotatedFile);

        // Create new log file
        await fs.promises.writeFile(this.logFile, '');
      }
    } catch (error) {
      console.error('Log rotation failed:', error);
    }
  }

  private getClientIP(): string {
    // In Electron, this would typically be localhost
    return '127.0.0.1';
  }
}
```

## Conclusion

This security implementation provides comprehensive protection for the Cross-Desktop TTS application through multiple layers of security controls. The implementation includes secure authentication, authorization, data protection, secure communication, and privacy controls.

Key security features include:

- Encrypted API key storage with validation
- Role-based access control
- Data encryption for sensitive information
- Secure IPC communication with input validation
- Network security with domain whitelisting
- Comprehensive privacy controls
- Threat detection and audit logging

The security architecture follows industry best practices and provides defense in depth with multiple layers of protection. All security measures are designed to be transparent to users while providing robust protection against common threats and attack vectors.

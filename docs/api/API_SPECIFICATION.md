# API Specification

## Overview

This document defines the complete API specification for the Cross-Desktop TTS application, including IPC interfaces, provider APIs, and internal service interfaces.

## Shared Type Definitions

The application uses centralized type definitions located in `src/main/types/ipc.ts` to ensure type safety across process boundaries.

### Core IPC Types

**StartStreamPayload**
```typescript
interface StartStreamPayload {
  text: string;
  voiceId?: string;
  language?: string;
  preferred?: string[];
}
```

**TTSStartStreamResponse**
```typescript
interface TTSStartStreamResponse {
  started: boolean;
  requestId?: string;
  provider?: string;
  estimatedDuration?: number;
}
```

**ApiKeyValidation**
```typescript
interface ApiKeyValidation {
  valid: boolean;
  message: string;
  quota?: {
    used: number;
    limit: number;
    remaining: number;
  };
}
```

**ProviderCapabilities**
```typescript
interface ProviderCapabilities {
  name: string;
  voices: VoiceMeta[];
  languages: string[];
  formats: string[];
  supportsStreaming: boolean;
  health: ProviderHealth;
}
```

## IPC API Specification

### Main Process to Renderer Communication

#### TTS Stream Events

Note: Current implementation streams raw audio bytes without structured metadata. Event payloads:
- `tts:stream-chunk`: Uint8Array (audio chunk)
- `tts:stream-end`: void
- `tts:stream-error`: string (error message)

#### TTS Control Events

**Event**: `tts:playback-start`
```typescript
interface PlaybackStartEvent {
  id: string;           // Request ID
  provider: string;     // Provider used
  voice: string;        // Voice ID used
  estimatedDuration: number; // Estimated audio duration
}
```

**Event**: `tts:playback-end`
```typescript
interface PlaybackEndEvent {
  id: string;           // Request ID
  actualDuration: number; // Actual audio duration
  success: boolean;     // Playback success status
}
```

### Renderer to Main Process API

#### TTS Request Methods

**Method**: `tts:synthesize`
```typescript
// Signature
invoke('tts:synthesize', text: string, voiceId?: string): Promise<ArrayBuffer>
```
Returns: Raw audio data as ArrayBuffer.

**Method**: `tts:startStream`
```typescript
// Signature
invoke('tts:startStream', payload: StartStreamPayload): Promise<TTSStartStreamResponse>
```
Events: `tts:stream-chunk` (Uint8Array), `tts:stream-end` (void), `tts:stream-error` (string message).

Note: Uses shared types from `src/main/types/ipc.ts` for type safety.

**Method**: `tts:getVoices`
```typescript
// Signature
invoke('tts:getVoices'): Promise<VoiceMeta[]>
```
Returns: Array of available voices from all providers.

**Method**: `tts:getRequests`
```typescript
// Signature
invoke('tts:getRequests'): Promise<TTSRequest[]>
```
Returns: Array of TTS request history.

**Method**: `tts:deleteRequest`
```typescript
// Signature
invoke('tts:deleteRequest', id: string): Promise<void>
```

**Method**: `tts:cancel`
```typescript
// Signature
invoke('tts:cancel'): Promise<void>
```
Note: Cancels the current streaming session.

**Method**: `tts:pause`
```typescript
// Signature
invoke('tts:pause'): Promise<void>
```
Note: Pauses the current streaming session.

**Method**: `tts:resume`
```typescript
// Signature
invoke('tts:resume'): Promise<void>
```
Note: Resumes the current streaming session.

#### Provider Management Methods

**Method**: `providers:getCapabilities`
```typescript
interface GetCapabilitiesRequest {
  provider?: string;         // Specific provider (optional)
}

interface GetCapabilitiesResponse {
  providers: ProviderCapabilities[]; // Uses shared type from src/main/types/ipc.ts
  timestamp: number;         // Capability fetch timestamp
}
```

Note: `ProviderCapabilities` interface is defined in the shared types section above.

**Method**: `settings:validateApiKey`
```typescript
// Signature
invoke('settings:validateApiKey', provider: string, key: string): Promise<ApiKeyValidation>
```

Note: `ApiKeyValidation` interface is defined in the shared types section above.

#### Settings Management Methods

**Method**: `settings:storeApiKey`
```typescript
// Signature
invoke('settings:storeApiKey', provider: string, key: string): Promise<{ success: boolean }>
```

**Method**: `settings:getApiKey`
```typescript
// Signature
invoke('settings:getApiKey', provider: string): Promise<{ present: boolean }>
```

**Method**: `settings:get`
```typescript
interface GetSettingsRequest {
  category?: string;         // Settings category (optional)
}

interface GetSettingsResponse {
  settings: AppSettings;     // Current settings
  version: string;           // Settings schema version
}
```

**Method**: `settings:set`
```typescript
interface SetSettingsRequest {
  settings: Partial<AppSettings>;
  validate?: boolean;        // Validate settings before saving
}

interface SetSettingsResponse {
  success: boolean;          // Save success
  errors?: ValidationError[]; // Validation errors
  settings: AppSettings;     // Updated settings
}
```

**Method**: `settings:reset`
```typescript
interface ResetSettingsRequest {
  category?: string;         // Category to reset (optional)
}

interface ResetSettingsResponse {
  success: boolean;          // Reset success
  settings: AppSettings;     // Reset settings
}
```

#### Window Management Methods

**Method**: `window:minimize`
```typescript
// Signature
invoke('window:minimize'): Promise<void>
```

**Method**: `window:maximize`
```typescript
// Signature
invoke('window:maximize'): Promise<void>
```

**Method**: `window:close`
```typescript
// Signature
invoke('window:close'): Promise<void>
```

#### Application Management Methods

**Method**: `app:getVersion`
```typescript
// Signature
invoke('app:getVersion'): Promise<string>
```

**Method**: `app:reload`
```typescript
// Signature
invoke('app:reload'): Promise<void>
```

**Method**: `devtools:open`
```typescript
// Signature
invoke('devtools:open'): Promise<void>
```

### Type Safety Benefits

The shared type system provides several advantages:

- **Compile-time validation**: TypeScript compiler catches type mismatches before runtime
- **Consistent interfaces**: All IPC communication uses the same type definitions
- **Refactoring safety**: Changes to interfaces are automatically validated across the codebase
- **Developer experience**: IntelliSense and auto-completion for all IPC methods
- **Documentation**: Types serve as living documentation of the API contracts

## Provider API Specifications

### ElevenLabs Provider API

#### Voice Listing
```
GET /v1/voices
Authorization: xi-api-key <API_KEY>
```

**Response**:
```typescript
interface ElevenLabsVoicesResponse {
  voices: Array<{
    voice_id: string;
    name: string;
    category: string;
    labels: Record<string, string>;
    language: string;
    is_cloned: boolean;
    preview_url: string;
  }>;
}
```

#### Text-to-Speech (Streaming)
```
POST /v1/text-to-speech/{voice_id}?optimize_streaming=true
Authorization: xi-api-key <API_KEY>
Content-Type: application/json

{
  "text": "Hello world",
  "model_id": "eleven_monolingual_v1",
  "voice_settings": {
    "stability": 0.5,
    "similarity_boost": 0.8,
    "style": 0.5,
    "use_speaker_boost": true
  }
}
```

#### Text-to-Speech (Standard)
```
POST /v1/text-to-speech/{voice_id}
Authorization: xi-api-key <API_KEY>
Content-Type: application/json

{
  "text": "Hello world",
  "model_id": "eleven_monolingual_v1",
  "voice_settings": {
    "stability": 0.5,
    "similarity_boost": 0.8
  }
}
```

### Hugging Face Provider API

#### Model Inference
```
POST https://api-inference.huggingface.co/models/{model_id}
Authorization: Bearer <API_TOKEN>
Content-Type: application/json

{
  "inputs": "Hello world",
  "options": {
    "wait_for_model": true
  }
}
```

**Supported Models**:
- `microsoft/speecht5_tts` - Requires speaker embeddings
- `facebook/fastspeech2-en-ljspeech` - English-only
- `suno/bark-small` - General purpose TTS
- Custom models with appropriate preprocessing

### Groq Provider API

#### Speech Synthesis
```
POST /v1/speech
Authorization: Bearer <API_KEY>
Content-Type: application/json

{
  "text": "Hello world",
  "voice": "default",
  "model": "groq-tts-7b",
  "language": "en",
  "speed": 1.0,
  "stream": true
}
```

## Internal Service APIs

### TTSEngine Service

#### Provider Selection
```typescript
interface ProviderSelectionRequest {
  text: string;
  language?: string;
  voiceId?: string;
  preferences?: UserPreferences;
}

interface ProviderSelectionResponse {
  selectedProvider: IProvider;
  alternatives: IProvider[];
  reasoning: string;
  estimatedLatency: number;
}
```

#### Request Processing
```typescript
interface TTSRequest {
  id: string;                // Unique request ID
  text: string;              // Text to synthesize
  voice: VoiceSelection;     // Voice selection criteria
  options: TTSOptions;       // Processing options
  priority: RequestPriority; // Request priority
}

interface TTSResponse {
  requestId: string;         // Original request ID
  provider: string;          // Provider used
  audioBuffer: ArrayBuffer;  // Audio data
  mimeType: string;          // Audio format
  duration: number;          // Audio duration
  metadata: AudioMetadata;   // Additional metadata
}
```

### Key Manager Service

#### Key Storage
```typescript
interface KeyStorageRequest {
  provider: string;          // Provider name
  key: string;               // API key value
  label?: string;            // Optional key label
  encrypted: boolean;        // Whether key should be encrypted
}

interface KeyRetrievalRequest {
  provider: string;          // Provider name
  decrypt?: boolean;         // Whether to decrypt before returning
}

interface KeyValidationRequest {
  provider: string;          // Provider name
  key: string;               // Key to validate
  testEndpoint?: string;     // Optional test endpoint
}
```

### Cache Manager Service

#### Cache Operations
```typescript
interface CacheStoreRequest {
  key: string;               // Cache key
  value: any;                // Value to store
  ttl?: number;              // Time to live (seconds)
  category?: string;         // Cache category
}

interface CacheRetrieveRequest {
  key: string;               // Cache key
  category?: string;         // Cache category
}

interface CacheEvictionRequest {
  category?: string;         // Category to evict
  pattern?: string;          // Key pattern to match
  olderThan?: number;        // Evict items older than timestamp
}
```

## Error Response Format

### Structured Error Response
```typescript
interface ErrorResponse {
  error: {
    type: TtsErrorType;        // Error classification
    code: string;              // Error code
    message: string;           // Human-readable message
    details?: Record<string, any>; // Additional error details
    retryable: boolean;        // Whether error can be retried
    suggestedAction?: string;  // Suggested user action
  };
  requestId?: string;          // Associated request ID
  timestamp: string;           // Error timestamp
}
```

### Error Types Enumeration
```typescript
enum TtsErrorType {
  INVALID_KEY = 'invalid_key',
  RATE_LIMITED = 'rate_limited',
  NETWORK_ERROR = 'network_error',
  PROVIDER_ERROR = 'provider_error',
  NOT_SUPPORTED = 'not_supported',
  QUOTA_EXCEEDED = 'quota_exceeded',
  AUTHENTICATION_ERROR = 'authentication_error',
  VALIDATION_ERROR = 'validation_error',
  TIMEOUT_ERROR = 'timeout_error',
  LOCAL_MODEL_ERROR = 'local_model_error'
}
```

## Type Definitions

### Core Types
```typescript
interface VoiceMeta {
  id: string;                // Unique voice identifier
  name: string;              // Display name
  language: string;          // Language code (ISO 639-1)
  gender?: 'male' | 'female' | 'neutral';
  age?: 'child' | 'adult' | 'senior';
  accent?: string;           // Accent description
  style?: string;            // Voice style characteristics
  previewUrl?: string;       // Voice preview audio URL
  provider: string;          // Provider name
  isCloned?: boolean;        // Whether voice is AI-cloned
  quality?: number;          // Voice quality score (0-100)
}

interface ProviderHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  lastCheck: Date;
  responseTime?: number;     // Average response time (ms)
  errorRate?: number;        // Error rate (0-1)
  activeRequests: number;    // Current active requests
  circuitBreaker?: boolean;  // Whether circuit breaker is active
  backoffUntil?: Date;       // When to retry failed provider
}
```

### Request/Response Types
```typescript
interface TTSRequest {
  id: string;                // Unique request ID
  text: string;              // Text to synthesize
  voice: VoiceSelection;     // Voice selection criteria
  options: TTSOptions;       // Processing options
  priority: RequestPriority; // Request priority
  userId?: string;           // User identifier
  metadata?: RequestMetadata; // Additional request metadata
}

interface TTSResponse {
  requestId: string;         // Original request ID
  provider: string;          // Provider used
  audioBuffer: ArrayBuffer;  // Audio data
  mimeType: string;          // Audio format
  duration: number;          // Audio duration in seconds
  metadata: AudioMetadata;   // Audio processing metadata
  billingInfo?: BillingInfo; // Usage and cost information
}
```

## Conclusion

This API specification provides a comprehensive definition of all interfaces and communication protocols used in the Cross-Desktop TTS application. The structured approach ensures consistent error handling, type safety, and clear separation of concerns across all components.

All APIs follow RESTful principles where applicable and use structured error responses for consistent error handling. The streaming-first approach for audio data ensures optimal performance and user experience.

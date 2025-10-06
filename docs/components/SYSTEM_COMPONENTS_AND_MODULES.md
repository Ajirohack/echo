# System Components, Modules, Schemas, and Tech Stack (Cross-Desktop TTS)

This comprehensive reference consolidates all system components and modules, database schemas (local + backend), project folder structures, and technology stacks with implementation strategies for the API-first hybrid architecture.

## 1) System Components & Modules

### API Gateway (Backend)
- Responsibilities: Reverse proxy, routing, CORS, auth middleware, rate limiting
- Tech: Express + http-proxy-middleware, helmet, morgan
- Interfaces: /v1/* routes to downstream services

### Auth Service (Backend)
- Responsibilities: Register/login, token issuance, refresh, password reset, user profile
- Endpoints: /v1/auth/*
- Dependencies: PostgreSQL (users), email service

### Call Service (Backend)
- Responsibilities: Call lifecycle, sessions, transcripts, analytics
- Endpoints: /v1/calls/*; WebSocket for events
- Dependencies: PostgreSQL (calls), Redis (sessions)

### Translation Service (Backend)
- Responsibilities: Text translation, language detection, streaming
- Endpoints: /v1/translate/*; WebSocket events
- Dependencies: Providers (Google, DeepL, Azure), Redis cache

### TTS Service (Backend)
- Responsibilities: Speech generation (streaming + batch), voice profiles, provider selection
- Endpoints: /v1/tts/*
- Dependencies: Providers (ElevenLabs, HuggingFace, etc.), Redis, SQLite (optional cache)

### STT Service (Backend)
- Responsibilities: Speech recognition, diarization, streaming ingest
- Endpoints: /v1/stt/*
- Dependencies: Deepgram, Whisper, Google STT, Redis

### Integration Service (Backend)
- Responsibilities: Telegram, WhatsApp, WebRTC signaling, webhooks
- Endpoints: /v1/integrations/*
- Dependencies: platform SDKs/APIs

### Electron Main Process (Local Agent)
- Responsibilities: Optional local gateway for offline subset; IPC bridge; local storage/caching; key management
- Interfaces: Local HTTP/WS endpoints mirroring subset of backend API; IPC for renderer
- Dependencies: keytar (keys), better-sqlite3 (local DB), file system cache

### Renderer UI (Electron/Vite/React)
- Responsibilities: Consume API-first endpoints; provide UI for synthesis, settings, playback
- Dependencies: React, Web Audio API, generated clients (OpenAPI)

### Testing Infrastructure (91 Total Tests)
- Responsibilities: Comprehensive quality assurance, automated testing, CI/CD integration
- Components: Unit tests (13 suites), E2E tests (78 tests), accessibility testing, multi-browser support
- Dependencies: Jest, Playwright, @axe-core/playwright, GitHub Actions, Codecov

## 2) Database Schemas

### Backend (PostgreSQL)

#### Users
- id (serial PK), email (unique), password_hash, name, preferred_language, subscription_tier, created_at, updated_at, last_login, is_active

#### Voice Profiles
- id (serial PK), user_id (FK users), profile_name, provider, voice_id, language, gender, age_range, tone, speed, pitch, stability, clarity, is_default, created_at, updated_at

#### Calls
- id (serial PK), user_id (FK users), call_type, call_mode, platform, source_language, target_language, voice_profile_id (FK voice_profiles), duration_seconds, status, started_at, ended_at, metadata (JSONB)

#### Translations
- id (serial PK), call_id (FK calls), sequence_number, original_text, translated_text, source_language, target_language, translation_provider, confidence_score, processing_time_ms, created_at

#### Integrations
- id (serial PK), user_id (FK users), platform, integration_type, api_credentials (JSONB), webhook_url, is_active, last_sync, created_at, updated_at, UNIQUE(user_id, platform)

#### Analytics
- id (serial PK), user_id (FK users), event_type, event_data (JSONB), session_id, call_id (FK calls), timestamp, created_at

### Local (SQLite + Files)
- Requests (history and metadata)
- Audio Files (file metadata)
- Settings (key/value)
- Providers (capabilities, health)
- Analytics (optional local telemetry)
- Cache (TTL-managed cached items)

## 3) Project Folder Structures

```
backend/
  gateway/
  auth/
  calls/
  translation/
  tts/
  stt/
  integrations/
  common/
    logger/
    config/
    middleware/
    errors/
  scripts/
  docker/

clients/
  web/
  mobile/
  desktop/

docs/
  api/
  architecture/
  deployment/
  testing/
  design/
  components/
  database/

tests/
  unit/
  e2e/
  mocks/
  fixtures/
  performance/
```

## 4) Technology Stacks & Implementation Strategies

### Backend
- Node.js + Express for services; Socket.IO for streaming; PostgreSQL + Prisma; Redis for caching/sessions
- Strategy: API-first; define OpenAPI specs; implement controllers/services; centralized error handling; structured logging; JWT auth; rate limiting; CI/CD pipelines

### Provider Adapters (TTS/STT/Translation)
- Capability discovery, health monitoring, selection strategy (score-based: voice match, streaming, health, latency)
- Streaming-first: use synthesizeStream where available; fallback to chunked buffers

### Security
- Helmet, CORS, input validation (Zod/JSON Schema), auth middleware, RBAC
- Secrets via environment; keys never committed; audit logging for sensitive operations

### Observability
- HTTP logs (morgan); application logs (pino); metrics (Prometheus); tracing (OpenTelemetry)

### Frontend Integration
- Consume REST/WebSocket endpoints; generate TypeScript clients from OpenAPI; implement UI per Unified Design document

### Testing & Quality Assurance
- **Unit Testing**: Jest with comprehensive mock providers; 13 test suites covering core functionality
- **E2E Testing**: Playwright with 78 tests across three files; multi-browser support (Chrome, Firefox, Safari)
- **Accessibility Testing**: @axe-core integration with WCAG compliance validation
- **CI/CD Integration**: GitHub Actions with automated test execution and coverage reporting
- **Coverage Reporting**: Multi-format reports (Cobertura, LCOV, HTML) with Codecov integration
- **Performance Testing**: TTS engine benchmarking and optimization validation
- **Mock Infrastructure**: Realistic provider simulation and test fixtures

## 5) Implementation Notes
- Electron main process should not embed provider keys directly in renderer; keys stored via keytar and used server-side
- Local mode: provide limited feature parity with offline models; sync analytics when online
- Contract tests between clients and services to ensure API compatibility
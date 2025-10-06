# API-First Hybrid Implementation Plan (Cross-Desktop TTS)

This refactor adopts an API-first hybrid approach for Cross-Desktop TTS: backend-only services exposing secure, versioned APIs, while the Electron renderer (and other clients) consume these APIs. The local Electron main process can host a minimal gateway for offline/local features, but the core contract remains API-first.

## Guiding Principles
- Design and publish OpenAPI specs first; implementations follow the spec
- Stateless services with clear boundaries, horizontal scalability
- Separation of concerns (Auth, Calls/Sessions, Translation, TTS, STT, Integrations)
- Streaming-first for real-time features (WebSocket, HTTP chunked streams)
- Observability by default (structured logs, metrics, tracing)
- Security by default (authN/Z, rate limits, input validation)

## Service Topology (Backend-Only)
- API Gateway: Routing, rate-limiting, auth middleware, CORS
- Auth Service: Registration, login, token issuance/refresh
- Call Service: Call lifecycle, sessions, analytics events
- Translation Service: Multi-provider translation (batch + streaming)
- TTS Service: Multi-provider synthesis (batch + streaming)
- STT Service: Speech recognition (real-time + file-based)
- Integration Service: Telegram/WhatsApp/WebRTC adapters, webhooks

Optional: Local Agent embedded in Electron main process exposing a subset of APIs for offline mode and bridging IPC to HTTP/WS for a consistent client contract.

## API Strategy
- REST for CRUD/control-plane operations
- WebSocket for bi-directional streaming (audio/text events)
- HTTP streaming for TTS/STT where applicable
- Versioning: /v1 prefix, additive changes only
- OpenAPI YAML published per service; Postman collections auto-generated

## Environments
- dev, staging, prod via environment configs
- Dockerized services; docker-compose for local; orchestrated in staging/prod

## Build Phases

### Phase 1: Foundations
- Define OpenAPI specifications per service
- Establish common libs: auth middleware, error schema, logger, config
- CI to lint/test/build; publish OpenAPI artifacts

### Phase 2: Core Services
- Auth Service (JWT, refresh, password policy)
- Call Service (sessions, events, analytics ingestion)
- Translation Service (providers + streaming pipeline)
- TTS Service (provider selection, streaming)
- STT Service (chunked audio ingest, transcription)

### Phase 3: Integrations
- Telegram/WhatsApp adapters via Integration Service
- WebRTC signaling (no UI)
- Webhooks subscription endpoints and health checks

### Phase 4: Observability & Ops
- Structured logging; request/correlation IDs
- Metrics: latency, error rate, throughput
- Tracing: inter-service spans
- Rate limiting; input validation via JSON schema

### Phase 5: Hardening & Scale
- Caching (Redis) for hot paths (languages, voices, contexts)
- Provider health monitors & failover
- Backpressure & load-shedding on streaming endpoints

## Data Contracts (High-Level)
- Authentication: User, Token, Session
- Calls: Call, CallEvent, Transcript, AnalyticsEvent
- Translation: TranslationRequest, TranslationResult
- TTS: TTSRequest, TTSResult, VoiceProfile
- STT: STTRequest, STTResult
- Integrations: Integration, WebhookEvent

## Security
- JWT Access + Refresh tokens (short-lived access)
- RBAC (user/admin/service)
- Secrets via environment/vault; never in code
- Input validation at gateway and service boundaries
- Audit logging for sensitive operations

## Frontend Integration
- Renderer and other clients consume REST/WS APIs
- Unified API endpoint catalog across clients
- Optional generated SDKs (TypeScript) from OpenAPI specs

## Deliverables
- OpenAPI YAMLs per service
- API reference docs
- Postman collections
- Streaming event schemas
- Example client snippets (curl/TS)

## Migration Notes for Current Electron App
- Replace direct IPC-only pathways with thin client that calls API Gateway where available; maintain IPC for local-only capabilities
- Abstract provider adapters behind TTS/STT service; Electron main no longer hosts provider logic in production mode
- Keep local SQLite/cache for offline and performance; sync with backend analytics as opt-in
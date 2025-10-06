# Requirements Coverage — Cross‑TTS

Validation of current feature coverage against system requirements. Marked Implemented / Partial / Missing with next steps.

## TTS
- Synthesize (non‑streaming): Implemented (`tts:synthesize` → engine.synthesize)
- Streaming: Implemented (`tts:startStream` → engine.speakStream + events)
- Voices: Implemented (`tts:getVoices`)
- Controls: Implemented (`tts:cancel`, `tts:pause`, `tts:resume`)

Gaps / Actions
- Alias `pauseStream`/`resumeStream` in preload for UI parity, or update UI to use existing names

## Settings & Security
- CRUD + key storage: Implemented (`settings:*` + `SecurityService`)
- Default voice: Implemented (`DataAccess`)

Gaps / Actions
- Stronger renderer typing for settings and validation feedback

## Providers & Health
- Capabilities: Implemented (`providers:getCapabilities`)
- Health broadcasts and listeners: Implemented (`health:update`, `health:systemUpdate`)
- Real‑time monitor: Implemented (`provider:*` events)

Gaps / Actions
- Standardize `ProviderHealth` type across services and preload

## Metrics & Alerting
- Metrics IPC: Implemented
- Alerting engine: Implemented

Gaps / Actions
- `metrics:clear` is stubbed; implement clearing in metrics store
- Dynamic provider IDs for metrics, sourced from configured providers

## DevTools & App Ops
- DevTools open, reload, version: Implemented
- Window controls: Channels available; ensure UI wiring

## TypeScript Health
- Address `totalChunks` type mismatch and unknown `voice` property in streaming hooks
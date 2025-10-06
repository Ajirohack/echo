# Streaming UI Design — Unique, Interactive, Production‑Ready

This design delivers a world‑class, multipurpose, live streaming interface that integrates all backend capabilities: TTS streaming, provider health, real‑time metrics, alerting, and devtools.

## Design Principles

- Seamless real‑time feedback with zero cognitive overhead
- Adaptive controls that match stream state (idle/starting/streaming/paused/completed/error)
- Multi‑provider awareness with quick failover and capability hints
- Visual clarity with performance overlays, not clutter
- Accessibility: keyboard‑first, screen reader friendly, high contrast option

## Layout Overview

Top Bar: Status + Provider switcher + Alerts badge

Left Panel: Composer
- Text input
- Voice/model selector (searchable, grouped by provider)
- Language and prosody controls (rate/pitch)

Center Panel: Stream Canvas
- Waveform canvas (realtime)
- Buffer gauge ring (0–100%), with heatmap segments
- Latency sparkline (first‑chunk latency and rolling average)
- Chunk counter and throughput (bps)

Right Panel: Health & Metrics
- Provider health tiles (status, health score, response time)
- Live metrics cards (success rate, error rate, CPU/memory)
- Active alerts with severity color coding + acknowledge/resolve actions

Bottom Bar: Controls
- Start, Pause/Resume, Stop, Reset
- DevTools dock toggle

## Unique Interactions

- Quick‑Switch Provider: One‑tap switch during stream with visual countdown; uses `preferred` provider list
- Adaptive Buffer Heatmap: Buffer ring segments light based on `bufferLevel` and error rate; tooltips report chunk metadata
- Alert‑Aware Controls: Pause disabled on `circuit_breaker` alert; resolve prompt opens and logs action
- DevTools Metrics Dock: Inline metrics graph pinned to bottom; toggles via `openDevTools`

## Event Flow (ASCII sequence)

Start Stream

```
User → UI: click Start
UI → electronAPI.startStream({ text, voiceId?, language?, preferred? })
Main → Broadcast: 'tts:stream-started' (optional)
Main → ForEach chunk: 'tts:stream-chunk' Uint8Array
Main → End: 'tts:stream-end'
Main → Error: 'tts:stream-error' message
```

Pause/Resume

```
UI → electronAPI.pauseSynthesis(sessionId)
Main: currentStreamSession.paused = true
UI → electronAPI.resumeSynthesis(sessionId)
Main: currentStreamSession.paused = false
```

Cancel

```
UI → electronAPI.cancelSynthesis(sessionId)
Main: currentStreamSession.cancelled = true
```

Metrics Updates

```
Service → Broadcast: 'metrics:update' { type: 'real_time_update', data: RealTimeMetrics }
UI: updates tiles and dock
```

Health & Alerts

```
Monitor → Broadcast: 'health:update' | 'health:systemUpdate'
Monitor → Broadcast: 'provider:metrics-update' | 'provider:alert-resolved'
UI: updates tiles and alerts panel; supports acknowledge/resolve
```

## Wireframes (ASCII)

Top Bar

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ● Echo Beta        Provider: [ ElevenLabs ▼ ]   Alerts: [3]   DevTools ⌥ │
└────────────────────────────────────────────────────────────────────────────┘
```

Main Grid

```
┌───────────────┬──────────────────────────────────────────┬─────────────────┐
│ Composer      │              Stream Canvas               │ Health & Metrics│
│               │   ╭──────────── Waveform Canvas ───────╮ │ ┌────────────┐ │
│ [Text Area]   │   │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░   │ │ │ Provider   │ │
│ Voice ▸       │   ╰────────────────────────────────────╯ │ │ Health Tile │ │
│ Language ▸    │   [Buffer Ring ▓▓▓▓ 70%] [Latency 120ms] │ └────────────┘ │
│ Rate/Pitch ▸  │   Chunks: 128  Throughput: 256kbps       │ [Alerts List] │
└───────────────┴──────────────────────────────────────────┴─────────────────┘
```

Bottom Bar

```
┌────────────────────────────────────────────────────────────────────────────┐
│  Start  │  Pause  │  Resume  │  Stop  │  Reset  │  DevTools Dock          │
└────────────────────────────────────────────────────────────────────────────┘
```

## Error States

- Inline error banner in Stream Canvas on `tts:stream-error`
- Alert overlays for `timeout`, `circuit_breaker`, `error_rate` spikes

## Accessibility

- Keyboard shortcuts: Start (Enter), Pause (Space), Resume (R), Stop (Esc)
- ARIA roles for controls and live regions for stream updates
- High contrast theme toggle in settings
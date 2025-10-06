# Wireframes — Components, Events, Interactions

Detailed ASCII wireframes and flow charts for every UI component and key interaction.

## StreamingShell (Layout)
```
┌──────────────────────────────────────────────────────────┐
│ TopBar                                                  │
├─────────────┬─────────────────────────────┬──────────────┤
│ Composer    │ Stream Canvas               │ MetricsPanel │
├─────────────┴─────────────────────────────┴──────────────┤
│ BottomBar                                             │
└──────────────────────────────────────────────────────────┘
```

## ComposerPanel
```
┌───────────────────────────────────────────────┐
│ Text Input (multiline)                        │
│ Voice Selector  Language  Rate  Pitch         │
│ Preferred Providers [ + add ]                 │
└───────────────────────────────────────────────┘
```
Events: `startStream(payload)`, updates local state, disables start when empty.

## StreamControls (BottomBar)
```
┌ Start │ Pause │ Resume │ Stop │ Reset │ DevTools Dock ┐
```
Events: `pauseSynthesis(id)`, `resumeSynthesis(id)`, `cancelSynthesis(id)`, `openDevTools()`.

## WaveformCanvas
```
╭───────────────────────── Canvas ─────────────────────────╮
│ Real‑time waveform, tick marks per chunk                 │
╰──────────────────────────────────────────────────────────╯
```
Events: `onStreamChunk(chunk)` → draw; throttled reflow.

## BufferGauge
```
[Circular Gauge] 70%  (heatmap segments reflect error rate)
```
Events: updates with buffer level; tooltips show chunk metadata.

## LatencySparkline
```
ms
180 |    *      *   *
120 |  *   *  *   *
 60 | * * * * * * *
     ───────────────── time →
```
Events: updates from metrics `first_chunk_latency`, rolling average.

## MetricsPanel
```
┌────────────┬────────────┬────────────┬────────────┐
│ Success %  │ Error %    │ CPU        │ Memory     │
└────────────┴────────────┴────────────┴────────────┘
```
Events: listens `metrics:update` and `provider:metrics-update`.

## AlertsPanel
```
┌ Alert ▸ circuit_breaker  HIGH  [Acknowledge] [Resolve] ┐
│ Details: provider X error rate exceeded threshold       │
└─────────────────────────────────────────────────────────┘
```
Events: `alerting:*` actions; updates on `provider:alert-resolved`.

## ProviderSwitcher (TopBar)
```
Provider: [ ElevenLabs ▼ ]  Healthy: 3/4
```
Events: updates preferred providers; integrates with failover hints.

## Event Flow Diagrams

Start Stream
```
User → UI: Start
UI → electronAPI.startStream(payload)
Main → emits chunks → UI draws waveform, updates buffer & metrics
Main → end → UI marks completed
Main → error → UI shows banner + alert
```

Pause/Resume
```
UI → pauseSynthesis(id) → Main pauses
UI → resumeSynthesis(id) → Main resumes
```

Cancel
```
UI → cancelSynthesis(id) → Main cancels → UI resets buffers
```

Health & Metrics
```
Monitor → health:update/systemUpdate → UI tiles update
Metrics → metrics:update → UI cards & sparkline update
```

Accessibility & Keyboard Map
```
Enter: Start  Space: Pause  R: Resume  Esc: Stop
```
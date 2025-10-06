# Implementation Blueprint — Components, Logic, Styling, Wiring

This blueprint specifies the developer‑ready plan to implement the streaming UI and wire it to the backend IPC channels.

## Components

- `StreamingShell`: layout and global state providers
- `ComposerPanel`: text input, voice/model selector, language and prosody controls
- `StreamControls`: start/pause/resume/stop/reset + session display
- `WaveformCanvas`: render live audio waveform from `Uint8Array` chunks
- `BufferGauge`: circular progress indicating buffer health and level
- `LatencySparkline`: rolling latency graph from first‑chunk and moving average
- `MetricsPanel`: tiles for provider metrics, system metrics
- `AlertsPanel`: active alerts list with acknowledge/resolve
- `ProviderSwitcher`: current provider tile + dropdown of healthy providers
- `DevToolsDock`: inline metrics graph and devtools toggle

## State Management

- Use a lightweight store (e.g., Zustand or React Context) with slices:
  - `session`: `{ id, text, status, progress, bufferLevel, totalChunks? }`
  - `audio`: `{ chunks: Uint8Array[], playing, paused }`
  - `metrics`: `RealTimeMetrics`
  - `alerts`: `PerformanceAlert[]`
  - `health`: `Record<string, ProviderHealth>`

## Event Wiring

- On mount:
  - Subscribe to: `onStreamChunk`, `onStreamEnd`, `onStreamError`
  - Subscribe to: `onSystemHealthUpdate`, `onHealthUpdate`
  - Subscribe to metrics: listen on `'metrics:update'` via generic `on(event, cb)`

- Start:
  - `electronAPI.startStream({ text, voiceId, language, preferred })`

- Pause/Resume/Cancel:
  - `electronAPI.pauseSynthesis(sessionId)` / `electronAPI.resumeSynthesis(sessionId)` / `electronAPI.cancelSynthesis(sessionId)`

- Alerts:
  - `providerAlertingService.getActiveAlerts()`; resolve: `providerAlertingService.resolveAlert(alertId)`

## Audio Handling

- Use `AudioContext` + `MediaSource` or `WebAudio` buffers
- Append `Uint8Array` chunks to a `SourceBuffer` queue
- Backpressure: throttle UI updates, maintain buffer target range (e.g., 2–4 seconds)

## Styling System

- Design tokens: spacing, colors (severity palette), typography
- CSS Modules or TailwindCSS (project‑aligned). If no framework, use CSS Modules for isolation.
- Motion: requestAnimationFrame for canvas, hardware‑accelerated transforms

## Performance & Resilience

- Debounce metrics updates to 1s intervals
- Avoid blocking main thread on large buffers; use Web Workers if needed
- Handle provider failover by updating `preferred` list and reflecting in UI

## Accessibility & Internationalization

- ARIA attributes on controls and live regions
- Keyboard navigation and shortcuts
- Language selector propagated to TTS payload

## Pseudocode

```tsx
// StreamControls
const start = async () => {
  await electronAPI.startStream({ text, voiceId: selectedVoice.id, language: lang, preferred });
  setSession({ id: nanoid(), status: 'streaming', text });
};

electronAPI.onStreamChunk((chunk) => {
  audioQueue.enqueue(chunk);
  bufferGauge.update(audioQueue.bufferLevel());
  waveform.draw(chunk);
  session.processedChunks += 1;
});

electronAPI.onStreamEnd(() => {
  setSession((s) => ({ ...s, status: 'completed' }));
});

electronAPI.onStreamError((msg) => {
  alerts.push({ type: 'error_rate', severity: 'high', title: 'Stream Error', message: msg });
  setSession((s) => ({ ...s, status: 'error', errorMessage: msg }));
});
```

## Integration Notes

- Align `StreamingTTSInterfaceRefactored.tsx` with `ElectronAPI` names (use `pauseSynthesis`/`resumeSynthesis`)
- Consider adding `removeStreamListeners()` helper in preload to unregister all `tts:*` listeners cleanly
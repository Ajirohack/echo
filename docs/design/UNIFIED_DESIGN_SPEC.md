# Unified Design Specification

*Last Updated: January 2025*

> **Note**: This document has been superseded by the comprehensive [Design System](./DESIGN_SYSTEM.md). Please refer to that document for the complete design specifications.

## Quick Reference

For detailed design specifications, see [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md).

### Brand
- **Name**: Cross-Desktop TTS
- **Tagline**: "Professional text-to-speech for every platform"
- **Tone**: Sophisticated, accessible, reliable

### Primary Colors
- **Light**: Deep teal (#1C6E6C), warm brown (#8A6D5A), antique gold (#B38E5D)
- **Dark**: Dark teal (#0F3D3C), antique gold (#B38E5D), warm brown (#8A6D5A)

## 2) Typography
- Headings: Playfair Display (600/700)
- Body: Inter (400/500)
- Mono: IBM Plex Mono (400/500)
- Sizes: H1 36-40, H2 28-32, H3 22-24, Body 14-16, Small 12-13

## 3) Iconography
- Simple line icons, thin strokes, rounded caps
- Define stroke color based on theme tokens (ink on light, paper on dark)

## 4) Components
- App Bar: Left-aligned monogram, title, balanced spacing; actions on right (settings, help)
- Sidebar: Logo at top, nav items with subtle hover; active item with left edge accent
- Buttons: Ghost default, Filled primary (Vintage Teal), Outline secondary; slightly rounded corners
- Cards/Panels: Soft borders (1px), subtle background tint; header with small caps
- Inputs: Underline style on focus; hint text in muted umber; clear error states
- Tables: Compact, zebra rows, focus ring on row selection
- Toasts/Alerts: Slide/fade, layered with shadow token

## 5) Layout
- Max content width 1280; 16px base grid; responsive breakpoints: 480/768/1024/1280
- Sidebar 260px; main content scroll; footer minimal

## 6) Animation Guidelines
- Durations: 120-240ms; curves: ease-out for enter, ease-in for exit; subtle parallax for hero/logo
- Micro-interactions: hover lift (2px translateY), focus ring animate, progress shimmer
- Reduce motion: respect prefers-reduced-motion

## 7) Styling Standards
- Tokenized CSS variables: colors, spacing, radius, shadows, typography
- Light and dark themes with prefers-color-scheme and manual override
- Z-index scale: header 100, overlay 900, modal 1000, toast 1100

## 8) Font Specifications
- Load from Google Fonts: Playfair Display, Inter, IBM Plex Mono
- Fallbacks: Georgia, system-ui, ui-monospace

## 9) Visual Assets
- Logos: primary, inverted, monomark, wordmark; SVG, PNG, ICO; backgroundless; size variants (16, 24, 32, 64, 128, 256, 512)
- Favicon: SVG primary, colored; fallback ICO (32/48)
- Backgrounds: optional subtle paper texture (2-4% opacity overlay)

## 10) API Endpoint Documentation for Frontend Integration
- Auth: POST /v1/auth/login, POST /v1/auth/register, POST /v1/auth/refresh
- TTS: POST /v1/tts/synthesize (stream/batch), GET /v1/tts/voices, WS /v1/tts/stream
- STT: POST /v1/stt/transcribe, WS /v1/stt/stream
- Translation: POST /v1/translate, WS /v1/translate/stream
- Calls: POST /v1/calls, GET /v1/calls/:id, WS /v1/calls/:id/events
- Integrations: CRUD /v1/integrations

### Payload Contracts (examples)
- TTS synthesize: { text, voice_id|profile_id, format: pcm|mp3|wav, stream?: boolean }
- TTS stream events: { type: chunk|end|error, chunk?: base64, message? }

## 11) Theming Tokens
```
:root{
  --color-bg: #F6F0E8;
  --color-ink: #2C2C2C;
  --color-primary: #1C6E6C;
  --color-secondary: #8A6D5A;
  --color-accent: #B38E5D;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-6: 24px; --space-8: 32px;
  --radius-1: 6px; --radius-2: 10px;
  --shadow-1: 0 1px 2px rgba(0,0,0,.04), 0 2px 6px rgba(0,0,0,.06);
  --font-headings: "Playfair Display", Georgia, serif;
  --font-body: Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
}
@media (prefers-color-scheme: dark){
  :root{
    --color-bg: #121212;
    --color-ink: #D5C7B2;
    --color-primary: #0F3D3C;
    --color-secondary: #B38E5D;
    --color-accent: #8A6D5A;
  }
}
```

## 12) Pages & UI States
- Dashboard: recent requests, quick synthesize
- Synthesize: text input, voice selector, stream/batch toggle, playback controls, download
- Voices: list, filters, preview, create profile
- History: requests table, search, re-synthesize
- Settings: API keys, theme, audio options, cache management
- Errors/Empty/Loading states defined with illustrations and copy tone

## 13) Accessibility
- WCAG AA contrast; focus outlines; keyboard navigation; ARIA roles; screen reader labels; color-blind safe palettes

## 14) Asset Naming Conventions
- logos: logo-primary.svg, logo-inverted.svg, logo-monomark.svg, logo-wordmark.svg
- favicons: favicon.svg, favicon.ico
- flows: flow-first-time.svg, flow-existing-user.svg, flow-features.svg
# Frontend Design and Implementation Guide

*Last Updated: January 2025*

> **Note**: For complete design specifications, see [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md). This guide focuses on implementation details.

This guide provides implementation details for building consistent UI/UX for Electron/React clients, aligned with the Cross-Desktop TTS design system.

## 1) Scope and Objectives

### Target Platforms
- **Primary**: Electron desktop app (Windows, macOS, Linux)
- **Secondary**: Web client (browser-based interface)
- **Future**: Mobile companion app (React Native)

### Design Goals
- Consistent visual identity across platforms
- Accessible and inclusive user experience
- Performance-optimized interface
- Maintainable and scalable codebase

## 2) Implementation Guidelines

### 2.1 Design System Reference
All visual design specifications are defined in [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md). This includes:
- Color system and theming
- Typography specifications
- Spacing and layout guidelines
- Component specifications

### 2.1 Color Palette (Light/Dark)
- Light (default)
  - Vintage Ink: #2E2A24
  - Faded Cream: #F5EBDD (page bg)
  - Dusty Teal: #2F6F6D (primary)
  - Aged Rose: #B06C6C (secondary/accent)
  - Brass Gold: #C2A35D (focus/outline)
- Dark
  - Deep Espresso: #1E1B16 (page bg)
  - Old Paper: #EADFCF (on‑dark text)
  - Oxidized Teal: #245452 (primary on dark)
  - Maroon Faded: #8E5555 (secondary/accent)
  - Antique Gold: #9D874B (focus/outline)

### 2.2 CSS Variables
```css
/* Base variables */
:root {
  --bg: #F5EBDD;        /* Faded Cream */
  --surface: #FFFFFF;
  --ink: #2E2A24;       /* Vintage Ink */
  --muted: #6D665C;
  --primary: #2F6F6D;   /* Dusty Teal */
  --secondary: #B06C6C; /* Aged Rose */
  --accent: #C2A35D;    /* Brass Gold */
  --border: #E1D4C2;
  --radius-sm: 6px; --radius-md: 8px; --radius-lg: 12px;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px;
  --space-5: 24px; --space-6: 32px; --shadow-1: 0 1px 2px rgba(0,0,0,.06);
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #1E1B16;        /* Deep Espresso */
    --surface: #222018;
    --ink: #EADFCF;       /* Old Paper */
    --muted: #CDBFA8;
    --primary: #245452;   /* Oxidized Teal */
    --secondary: #8E5555; /* Maroon Faded */
    --accent: #9D874B;    /* Antique Gold */
    --border: #3A352C;
  }
}
/* Optional app toggle: [data-theme="dark"] overrides */
:root[data-theme="dark"] { /* same values as dark media query */ }
```

### 2.3 Typography
- Headline: "Cormorant Garamond" or "Playfair Display" (600/700)
- Body: "Inter" (400/500/600)
- Code/Mono: "IBM Plex Mono"
- Base sizes: body 16–18px; H1 40–48px; H2 28–32px; H3 22–24px

Load fonts via CSS @import or local bundling as preferred. Ensure WCAG AA contrast for text.

### 2.4 Iconography and Logos
- Use provided assets only:
  - Logo primary (dark on light): `logo-primary.svg`
  - Logo inverted (light on dark): `logo-inverted.svg`
  - Monomark icon only: `logo-monomark.svg`
  - Wordmark: `logo-wordmark.svg`
  - Favicon: `favicon.svg`, ICO fallback in `ico/echo-logo.ico` or `docs/assets/favicon.ico`

Auto-switch artwork based on color scheme using `<picture>` with `media` or CSS `content` swaps (see Section 5).

---

## 3) App Shell and Layout

### 3.1 Structure
- AppBar (top): brand left, global actions right
- Sidebar (left, optional): primary navigation
- Content area: scrollable container with 1200px max width
- Footer (optional): build/version, legal

### 3.2 Wireframes (ASCII)

Dashboard
```
┌───────────────────────────────────────────────────────────────────────┐
│ LOGO            | Search                 | Profile • Settings • Help  │
├───────────────┬───────────────────────────────────────────────────────┤
│  Home          │  [Stats Cards]   [Recent Activity]   [Quick Actions] │
│  Synthesize    │  --------------------------------------------------- │
│  Voices        │  [Active Calls/Tasks]   [Notifications/Errors]      │
│  History       │                                                       │
│  Analytics     │                                                       │
│  Settings      │                                                       │
└───────────────┴───────────────────────────────────────────────────────┘
```

Synthesize Flow
```
┌───────────────────────────────────────────────────────────────────────┐
│ LOGO            | New Synthesis                                       │
├───────────────┬───────────────────────────────────────────────────────┤
│  Voices        │  Text Input (markdown/SSML supported)                │
│  History       │  [Language] [Voice] [Speed] [Pitch] [Provider]       │
│  Settings      │  [Stream ▷] [Generate ▶] [Save Profile]              │
│                │  Player ▷◼︎  [Download] [Re‑synthesize]               │
└───────────────┴───────────────────────────────────────────────────────┘
```

Settings
```
┌───────────────────────────────────────────────────────────────────────┐
│ LOGO            | Settings                                            │
├───────────────┬───────────────────────────────────────────────────────┤
│  General       │  Theme (System/Light/Dark)                           │
│  Providers     │  API Keys (secure), Model selection                  │
│  Audio         │  Output quality, format                              │
│  Advanced      │  Caching, telemetry, dev flags                       │
└───────────────┴───────────────────────────────────────────────────────┘
```

### 3.3 Spacing and Grids
- Max container width: 1200px
- Grid: 12 columns with 16px gutters; spacing scale defined in CSS variables

---

## 4) Components and Styles

### 4.1 Buttons
```css
.button { border-radius: var(--radius-sm); padding: 10px 14px; border: 1px solid var(--border);
  background: var(--primary); color: #fff; box-shadow: var(--shadow-1); transition: .18s ease; }
.button:hover { filter: brightness(.94); }
.button:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
.button.ghost { background: transparent; color: var(--primary); }
```

### 4.2 Cards
```css
.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md);
  padding: var(--space-5); box-shadow: var(--shadow-1); }
```

### 4.3 Inputs
```css
.input { background: transparent; border: 0; border-bottom: 1px solid var(--border);
  padding: 10px 0; color: var(--ink); }
.input:focus { border-color: var(--accent); box-shadow: 0 2px 0 var(--accent); outline: none; }
```

### 4.4 Tables
- Zebra striping on surface; header uppercase with +4 letter‑spacing

### 4.5 Toasts/Feedback
- Use primary for success accents; secondary for warnings; ensure visible focus and keyboard dismiss

---

## 5) Theming, Dark Mode, and Asset Switching

### 5.1 Automatic (system) switching
```html
<picture>
  <source srcset="/assets/logo-inverted.svg" media="(prefers-color-scheme: dark)" />
  <img src="/assets/logo-primary.svg" alt="echo logo" height="32" />
</picture>
```

### 5.2 App toggle (overrides system)
```js
// Apply attribute on <html> to force theme
function setTheme(theme) { // 'light' | 'dark' | 'system'
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}
```
- CSS reads `data-theme=dark` to override variables (Section 2.2)
- Use the same `<picture>` block; when forcing dark, also add a class on the `<img>` if you prefer swapping via CSS

### 5.3 Favicon in `<head>`
```html
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg" />
<link rel="alternate icon" href="/assets/favicon.ico" sizes="any" />
<!-- Optional Apple touch icon (export 180x180 from icon) -->
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />
```

---

## 6) Pages and Interactions
- Login/Signup (optional in desktop if using local-only): minimal form, strong focus styles
- Dashboard: quick cards (recent synthesis, usage/time saved, active tasks)
- Synthesize: supports streaming preview; show buffering state and retry w/ backoff
- Voices: manage and preview profiles; persist defaults
- History: list, filter by provider/voice/date; re‑synthesize
- Settings: providers, audio, theme; store API keys securely (Electron: keytar)

### 6.1 Motion & Micro‑interactions
- Easing: `cubic-bezier(0.22,1,0.36,1)`
- Durations: 120–240ms (UI), 400–600ms (modals)
- Hover lift: translateY(-2px) + subtle shadow; reduced motion respects `prefers-reduced-motion`

### 6.2 Accessibility
- All interactive elements keyboard reachable
- Visible focus (Antique Gold)
- Text contrast ≥ AA
- Live regions for async states (aria‑busy, aria‑live)

---

## 7) Network: Endpoint Connectivity
Use the API‑first contracts; base path `/v1`.

Common endpoints
- Auth: `POST /v1/auth/login`, `POST /v1/auth/refresh`
- Calls: `POST /v1/calls`, `GET /v1/calls/:id`, `POST /v1/calls/:id/end`
- Translation: `POST /v1/translate` and `WS /v1/translate/stream`
- TTS: `POST /v1/tts`, `GET /v1/tts/voices`, `WS /v1/tts/stream`
- STT: `POST /v1/stt`, `WS /v1/stt/stream`

### 7.1 Fetch example (TypeScript)
```ts
async function synthesize(req: {
  text: string; voiceId: string; language?: string; speed?: number;
}) {
  const res = await fetch(`${API_BASE}/v1/tts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(req)
  });
  if (!res.ok) throw new Error(`TTS failed ${res.status}`);
  return await res.arrayBuffer(); // audio data
}
```

### 7.2 WebSocket streaming (example)
```ts
const ws = new WebSocket(`${WS_BASE}/v1/tts/stream?token=${token}`);
ws.onmessage = (ev) => {
  // handle audio/text chunks
};
```

---

## 8) Electron‑specific Notes
- Keep secrets out of renderer; store API keys via main process (e.g., `keytar`) exposed through `preload.ts` (contextBridge)
- Preferences: persist theme (system/light/dark) and recent selections to app config JSON
- File downloads: use `dialog`/`fs` from main process; renderer requests via IPC

---

## 9) Asset Integration (where to place in app)
- Copy these into your renderer `public/assets/` (or equivalent) so paths match code above:
  - `logo-primary.svg`, `logo-inverted.svg`, `logo-monomark.svg`, `logo-wordmark.svg`, `favicon.svg`, `favicon.ico`
- For Windows packaging: use the generated ICO at `docs/design/ico/echo-logo.ico`
- For raster needs (badges, meta): use `/docs/design/png/icon/*` and `/docs/design/png/combined/*`

---

## 10) Implementation Checklist
1) Add CSS variables and theming (Section 2.2)
2) Place assets in `public/assets/` and update `<head>` (Section 5.3)
3) Replace header/sidebar logo with `<picture>` switcher (Section 5.1)
4) Implement theme toggle and persist preference (Section 5.2, 8)
5) Wire API calls and streaming (Section 7)
6) Add accessibility, motion, and responsive checks
7) Verify dark/light on key pages and all icons/illustrations

---

## 11) Wireframe Snapshots (for quick reference)

Dashboard (compact)
```
[Cards: Usage][Recent Synth][Queue]
[Table: History]
```

Synthesize (compact)
```
[Text Area]
[Voice ▼][Speed][Pitch][Provider ▼] [Stream][Generate]
[Player][Download][Save Profile]
```

Settings (compact)
```
[Theme] [API Keys] [Audio] [Advanced]
```

---

## 12) Diagrams
- See `flows/frontend-classic-flowchart.svg` for a classic navigation/feature flow overview.

---

## 13) Notes for Collaboration
- Keep a shared token palette and spacing scale as the single source of truth
- Prefer semantic component names and variants (Button/ghost, Card/outlined)
- Document any deviations directly in this file and update the flowchart as features evolve

End of Guide.
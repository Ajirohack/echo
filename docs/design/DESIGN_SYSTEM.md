# Cross-Desktop TTS Design System

*Last Updated: January 2025*

## Overview

This document defines the complete design system for the Cross-Desktop TTS application, including brand identity, visual design language, UI/UX specifications, and implementation guidelines for consistent user experience across all platforms.

## Brand Identity

### Brand Essence
- **Sophisticated**: Professional-grade text-to-speech technology
- **Accessible**: Intuitive interface for all users
- **Reliable**: Consistent performance and quality
- **Modern**: Contemporary design with timeless appeal

### Visual Identity
- **Primary Logo**: `logo-primary.svg` (dark on light backgrounds)
- **Inverted Logo**: `logo-inverted.svg` (light on dark backgrounds)
- **Monomark**: `logo-monomark.svg` (icon-only usage)
- **Wordmark**: `logo-wordmark.svg` (text-only usage)
- **Favicon**: `favicon.svg` with ICO fallback

## Color System

### Light Theme
```css
:root {
  /* Background Colors */
  --color-bg: #F6F0E8;           /* Warm Paper */
  --color-surface: #FFFFFF;      /* Pure White */
  --color-surface-elevated: #FEFEFE;
  
  /* Text Colors */
  --color-ink: #2C2C2C;          /* Dark Charcoal */
  --color-text-secondary: #5A5A5A;
  --color-text-muted: #8A8A8A;
  
  /* Brand Colors */
  --color-primary: #1C6E6C;      /* Deep Teal */
  --color-secondary: #8A6D5A;    /* Warm Brown */
  --color-accent: #B38E5D;       /* Antique Gold */
  
  /* Semantic Colors */
  --color-success: #22C55E;
  --color-warning: #F59E0B;
  --color-error: #EF4444;
  --color-info: #3B82F6;
  
  /* Border & Divider */
  --color-border: #E5E5E5;
  --color-divider: #F0F0F0;
}
```

### Dark Theme
```css
@media (prefers-color-scheme: dark) {
  :root {
    /* Background Colors */
    --color-bg: #121212;          /* Deep Black */
    --color-surface: #1E1E1E;     /* Dark Surface */
    --color-surface-elevated: #2A2A2A;
    
    /* Text Colors */
    --color-ink: #D5C7B2;         /* Warm Light */
    --color-text-secondary: #B0B0B0;
    --color-text-muted: #808080;
    
    /* Brand Colors */
    --color-primary: #0F3D3C;     /* Dark Teal */
    --color-secondary: #B38E5D;   /* Antique Gold */
    --color-accent: #8A6D5A;      /* Warm Brown */
    
    /* Border & Divider */
    --color-border: #3A3A3A;
    --color-divider: #2A2A2A;
  }
}
```

## Typography

### Font Stack
```css
:root {
  --font-headings: "Playfair Display", "Cormorant Garamond", Georgia, serif;
  --font-body: Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, monospace;
}
```

### Type Scale
- **H1**: 40-48px, font-weight: 600-700
- **H2**: 28-32px, font-weight: 600
- **H3**: 22-24px, font-weight: 600
- **H4**: 18-20px, font-weight: 500
- **Body**: 16-18px, font-weight: 400
- **Small**: 14px, font-weight: 400
- **Caption**: 12px, font-weight: 400

## Spacing System

```css
:root {
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;
  --space-16: 64px;
}
```

## Border Radius & Shadows

```css
:root {
  --radius-1: 6px;
  --radius-2: 10px;
  --radius-3: 16px;
  --radius-full: 9999px;
  
  --shadow-1: 0 1px 2px rgba(0,0,0,.04), 0 2px 6px rgba(0,0,0,.06);
  --shadow-2: 0 4px 8px rgba(0,0,0,.08), 0 6px 20px rgba(0,0,0,.12);
  --shadow-3: 0 8px 16px rgba(0,0,0,.12), 0 12px 32px rgba(0,0,0,.18);
}
```

## Application Layout

### Main Window Structure
```
┌─────────────────────────────────────────────────┐
│  ┌─────────────────────────────────────────┐    │
│  │             Title Bar                   │    │
│  │  Cross-Desktop TTS  [─] [□] [×]         │    │
│  └─────────────────────────────────────────┘    │
│  ┌─────────┬─────────────────────────────────┐   │
│  │         │                                 │   │
│  │ Sidebar │         Main Content            │   │
│  │  60px   │                                 │   │
│  │         │                                 │   │
│  └─────────┴─────────────────────────────────┘   │
│  ┌─────────────────────────────────────────┐    │
│  │             Status Bar                  │    │
│  │  Provider Status | Progress | Settings  │    │
│  └─────────────────────────────────────────┘    │
└─────────────────────────────────────────────────┘
```

### Sidebar Navigation
- **Collapsed Width**: 60px
- **Expanded Width**: 240px
- **Items**: Home, Voices, History, Settings

## Component Specifications

### Buttons
- **Primary**: Background: `--color-primary`, Text: white
- **Secondary**: Background: transparent, Border: `--color-border`
- **Accent**: Background: `--color-accent`, Text: white
- **Padding**: `--space-3` `--space-6`
- **Border Radius**: `--radius-1`

### Input Fields
- **Background**: `--color-surface`
- **Border**: 1px solid `--color-border`
- **Focus Border**: `--color-primary`
- **Padding**: `--space-3` `--space-4`
- **Border Radius**: `--radius-1`

### Cards
- **Background**: `--color-surface`
- **Border**: 1px solid `--color-border`
- **Shadow**: `--shadow-1`
- **Padding**: `--space-6`
- **Border Radius**: `--radius-2`

## Page Layouts

### Dashboard
- Recent requests grid
- Quick synthesize panel
- Provider status indicators

### Synthesize
- Text input area (expandable)
- Voice selector dropdown
- Stream/batch toggle
- Playback controls
- Download options

### Voices
- Voice list with filters
- Preview functionality
- Custom profile creation

### History
- Requests table with search
- Re-synthesize actions
- Export options

### Settings
- API key management
- Theme selection
- Audio preferences
- Cache management

## Accessibility Guidelines

### WCAG AA Compliance
- **Color Contrast**: Minimum 4.5:1 for normal text, 3:1 for large text
- **Focus Indicators**: Visible focus states for all interactive elements
- **Keyboard Navigation**: Full keyboard accessibility
- **Screen Reader Support**: Proper ARIA labels and semantic HTML

### Implementation
- Use semantic HTML elements
- Provide alt text for images
- Ensure proper heading hierarchy
- Include skip navigation links

## Animation & Transitions

### Timing Functions
```css
:root {
  --ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
  --ease-out: cubic-bezier(0, 0, 0.2, 1);
  --ease-in: cubic-bezier(0.4, 0, 1, 1);
}
```

### Duration
- **Fast**: 150ms (hover states, focus)
- **Medium**: 250ms (component transitions)
- **Slow**: 350ms (page transitions)

## Implementation Guidelines

### CSS Architecture
- Use CSS custom properties for theming
- Implement mobile-first responsive design
- Follow BEM naming convention for classes
- Use CSS Grid and Flexbox for layouts

### Component Development
- Build reusable React components
- Implement proper TypeScript interfaces
- Follow accessibility best practices
- Include comprehensive prop documentation

### Asset Management
- Use SVG for icons and logos
- Optimize images for different screen densities
- Implement proper fallbacks for older browsers
- Use web fonts with appropriate fallbacks

## Quality Assurance

### Design Review Checklist
- [ ] Consistent spacing and typography
- [ ] Proper color contrast ratios
- [ ] Responsive behavior across screen sizes
- [ ] Accessibility compliance
- [ ] Brand consistency
- [ ] Performance optimization

### Testing Requirements
- Cross-platform compatibility testing
- Accessibility testing with screen readers
- Performance testing for animations
- User testing for usability validation

---

*This design system should be referenced for all UI/UX decisions and updated as the application evolves.*
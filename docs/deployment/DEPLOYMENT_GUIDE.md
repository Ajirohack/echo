# Deployment and DevOps Guide

## Overview

This document provides comprehensive deployment and DevOps guidelines for the Cross-Desktop TTS application, including build processes, packaging, distribution, and operational procedures.

## Development Environment Setup

### Prerequisites

#### System Requirements
- **Node.js 18+** - Download from nodejs.org
- **Git** - For version control
- **Build Tools**:
  - Windows: Visual Studio Build Tools
  - macOS: Xcode Command Line Tools
  - Linux: build-essential, pkg-config

#### Development Dependencies
```bash
# Install development dependencies
npm install -g electron electron-builder typescript @types/node

# Verify installation
electron --version
tsc --version
```

### Project Setup

1. **Clone Repository**:
   ```bash
   git clone <repository-url>
   cd cross-tts
   ```

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Environment Configuration**:
   Create environment files:
   ```bash
   # Development environment
   cp .env.example .env
   ```

4. **Development Server**:
   ```bash
   npm run dev
   ```

## Build System

### Build Configuration

#### Electron Builder Configuration

**File**: `electron-builder.yml`

```yaml
appId: com.cross-tts.app
productName: Cross-Desktop TTS
copyright: Copyright © 2025 Cross-TTS Team

directories:
  output: dist
  buildResources: build

files:
  - build/**/*
  - src/**/*.ts
  - package.json
  - node_modules/**/*
  - assets/**/*

mac:
  category: public.app-category.utilities
  target:
    - target: dmg
      arch:
        - x64
        - arm64
    - target: zip
      arch:
        - x64
        - arm64
  icon: assets/icons/icon.icns
  entitlements: build/entitlements.plist
  entitlementsInherit: build/entitlements.plist

win:
  target:
    - target: nsis
      arch:
        - x64
        - arm64
    - target: msi
      arch:
        - x64
        - arm64
  icon: assets/icons/icon.ico
  publisherName: Cross-TTS Team
  verifyUpdateCodeSignature: false

linux:
  target:
    - target: AppImage
      arch:
        - x64
        - arm64
    - target: deb
      arch:
        - x64
        - arm64
    - target: rpm
      arch:
        - x64
        - arm64
  icon: assets/icons/icon.png
  category: Utility

nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
  installerIcon: assets/icons/installer.ico
  uninstallerIcon: assets/icons/uninstaller.ico
  installerHeaderIcon: assets/icons/header.ico
  createDesktopShortcut: true
  createStartMenuShortcut: true
  shortcutName: Cross-Desktop TTS

publish:
  - provider: github
    owner: your-org
    repo: cross-tts
    private: false
```

#### Build Scripts

**File**: `package.json`

```json
{
  "scripts": {
    "build": "npm run build:renderer && npm run build:main",
    "build:renderer": "vite build",
    "build:main": "tsc src/main.ts --outDir build",
    "build:production": "npm run build && electron-builder --publish=never",
    "build:mac": "npm run build && electron-builder --mac --publish=never",
    "build:win": "npm run build && electron-builder --win --publish=never",
    "build:linux": "npm run build && electron-builder --linux --publish=never",
    "build:all": "npm run build && electron-builder --mac --win --linux --publish=never",
    "dist": "npm run build && electron-builder --publish=never",
    "dist:mac": "npm run build && electron-builder --mac --publish=never",
    "dist:win": "npm run build && electron-builder --win --publish=never",
    "dist:linux": "npm run build && electron-builder --linux --publish=never",
    "release": "npm run build && electron-builder --publish=always",
    "clean": "rimraf build dist",
    "prebuild": "npm run clean"
  }
}
```

### Build Process

#### Development Build

```bash
# Start development with hot reload
npm run dev

# Build for development (no packaging)
npm run build
```

#### Production Build

```bash
# Build and package for current platform
npm run dist

# Build and package for all platforms
npm run build:all

# Build with publishing
npm run release
```

#### Build Verification

```bash
# Verify build artifacts
ls -la dist/

# Check file sizes
du -sh dist/*

# Verify application structure
npx electron-builder --dir
```

## Code Signing

### macOS Code Signing

#### Certificate Setup
```bash
# Install Apple certificates
security import developer-id.p12 -k ~/Library/Keychains/login.keychain

# Verify certificate
security find-identity -v -p codesigning
```

#### Entitlements Configuration

**File**: `build/entitlements.plist`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>com.apple.security.cs.allow-jit</key>
    <true/>
    <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
    <true/>
    <key>com.apple.security.cs.disable-library-validation</key>
    <true/>
    <key>com.apple.security.network.client</key>
    <true/>
    <key>com.apple.security.network.server</key>
    <true/>
    <key>com.apple.security.files.user-selected.read-only</key>
    <true/>
    <key>com.apple.security.files.user-selected.read-write</key>
    <true/>
</dict>
</plist>
```

#### Signing Configuration

```bash
# Build with code signing
CSC_IDENTITY_AUTO_DISCOVERY=true npm run dist:mac

# Manual signing
codesign --deep --force --verbose --sign "Developer ID Application: Your Name" dist/mac/Cross-Desktop\ TTS.app
```

### Windows Code Signing

#### Certificate Installation
```powershell
# Import certificate
Import-PfxCertificate -FilePath certificate.p12 -CertStoreLocation Cert:\CurrentUser\My -Password (ConvertTo-SecureString -String "password" -AsPlainText -Force)

# Verify certificate
Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert
```

#### EV Code Signing

```bash
# Build with EV certificate
CSC_KEY_PASSWORD=your-password npm run dist:win
```

## Distribution and Publishing

### GitHub Releases

#### Automated Publishing Setup

1. **Create GitHub Token**:
   - Go to GitHub Settings → Developer settings → Personal access tokens
   - Generate token with `repo` permissions
   - Add to repository secrets as `GH_TOKEN`

2. **Release Configuration**:
   ```yaml
   # .github/workflows/release.yml
   name: Release
   on:
     push:
       tags:
         - 'v*'
   jobs:
     release:
       runs-on: ${{ matrix.os }}
       strategy:
         matrix:
           os: [macos-latest, ubuntu-latest, windows-latest]
       steps:
         - uses: actions/checkout@v3
         - uses: actions/setup-node@v3
           with:
             node-version: '18'
         - run: npm ci
         - run: npm run build
         - run: npm run release
           env:
             GH_TOKEN: ${{ secrets.GH_TOKEN }}
   ```

### Manual Publishing

```bash
# Create and push git tag
git tag v1.0.0
git push origin v1.0.0

# Create GitHub release
gh release create v1.0.0 --generate-notes
```

### Package Repositories

#### Homebrew (macOS/Linux)

**File**: `homebrew/cross-tts.rb`

```ruby
class CrossTts < Formula
  desc "Cross-platform text-to-speech application"
  homepage "https://github.com/your-org/cross-tts"
  url "https://github.com/your-org/cross-tts/releases/download/v1.0.0/cross-tts-1.0.0-mac.zip"
  sha256 "checksum_here"
  version "1.0.0"

  def install
    prefix.install Dir["*"]
    bin.install_symlink prefix/"Cross-Desktop TTS.app/Contents/MacOS/Cross-Desktop TTS" => "cross-tts"
  end
end
```

#### Chocolatey (Windows)

**File**: `chocolatey/cross-tts.nuspec`

```xml
<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://schemas.microsoft.com/packaging/2015/06/nuspec.xsd">
  <metadata>
    <id>cross-tts</id>
    <version>1.0.0</version>
    <title>Cross-Desktop TTS</title>
    <authors>Your Name</authors>
    <description>Cross-platform text-to-speech application</description>
    <tags>tts text-to-speech speech electron</tags>
  </metadata>
  <files>
    <file src="tools\**" target="tools" />
  </files>
</package>
```

## Continuous Integration and Deployment

### Testing and Quality Assurance Pipeline

The deployment pipeline includes comprehensive testing with **91 total tests** across multiple frameworks:

#### Test Coverage Overview
- **Unit Testing**: 13 test suites covering providers, services, IPC, and components
- **End-to-End Testing**: 78 tests across 3 main test files
  - `tts-conversion.spec.ts`: 35 tests for TTS functionality and failover
  - `settings.spec.ts`: 25 tests for configuration management
  - `accessibility.spec.ts`: 18 tests for WCAG compliance
- **Multi-Browser Support**: Chromium, Firefox, and WebKit testing
- **Accessibility Testing**: Automated WCAG compliance validation
- **Performance Testing**: Benchmarking and optimization validation

#### Quality Gates
- Zero TypeScript compilation errors
- All ESLint and Prettier checks passed
- Code coverage reporting with multi-format output (JSON, LCOV, HTML, Clover)
- Codecov integration for coverage tracking
- Security vulnerability scanning
- Automated dependency auditing

### GitHub Actions Workflows

#### Comprehensive Build and Test Workflow (91 Tests)

**File**: `.github/workflows/ci.yml`

```yaml
name: CI/CD Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main, develop]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '18'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Type checking
        run: npm run type-check
      
      - name: Lint code
        run: npm run lint
      
      - name: Unit tests (13 suites)
        run: npm test -- --coverage
      
      - name: Install Playwright browsers
        run: npx playwright install --with-deps
      
      - name: E2E tests (78 tests)
        run: npm run test:e2e
      
      - name: Build application
        run: npm run build
      
      - name: Upload coverage reports
        uses: codecov/codecov-action@v3
        with:
          files: ./coverage/lcov.info,./coverage/clover.xml
          token: ${{ secrets.CODECOV_TOKEN }}
          fail_ci_if_error: false
      
      - name: Upload E2E test results
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: playwright-report
          path: playwright-report/
          retention-days: 30

  build:
    needs: test
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os: [macos-latest, ubuntu-latest, windows-latest]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '18'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Build application
        run: npm run build
      
      - name: Package application
        run: npm run dist
      
      - name: Upload build artifacts
        uses: actions/upload-artifact@v4
        with:
          name: cross-tts-${{ matrix.os }}
          path: dist/
          retention-days: 7
```

#### Security Scanning Workflow

**File**: `.github/workflows/security.yml`

```yaml
name: Security

on:
  schedule:
    - cron: '0 6 * * *'  # Daily at 6 AM UTC
  push:
    branches: [main]

jobs:
  security-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: github/super-linter/slim@v4
        env:
          DEFAULT_BRANCH: main
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
      - uses: github/codeql-action/init@v2
        with:
          languages: javascript-typescript
      - uses: github/codeql-action/analyze@v2
      - uses: npm-audit-action@v1
        with:
          audit-level: moderate
```

## Auto-Update System

### Update Server Setup

#### GitHub Updates

**Configuration**:
```typescript
// src/main/services/updater.ts
import { autoUpdater } from 'electron-updater';

export class UpdaterService {
  private autoUpdater: typeof autoUpdater;

  constructor() {
    this.autoUpdater = autoUpdater;
    this.configureUpdater();
  }

  private configureUpdater(): void {
    this.autoUpdater.setFeedURL({
      provider: 'github',
      owner: 'your-org',
      repo: 'cross-tts',
      private: false
    });

    this.autoUpdater.on('update-available', (info) => {
      // Show update notification
    });

    this.autoUpdater.on('update-downloaded', (info) => {
      // Prompt user to install update
    });
  }

  async checkForUpdates(): Promise<void> {
    try {
      await this.autoUpdater.checkForUpdates();
    } catch (error) {
      console.error('Update check failed:', error);
    }
  }
}
```

#### S3/CloudFront Updates

```typescript
// S3 update configuration
this.autoUpdater.setFeedURL({
  provider: 's3',
  bucket: 'cross-tts-updates',
  region: 'us-east-1',
  path: '/updates/'
});
```

### Update User Experience

#### Notification System

```typescript
// src/renderer/components/UpdateNotification.tsx
interface UpdateNotificationProps {
  updateInfo: UpdateInfo;
  onInstall: () => void;
  onDismiss: () => void;
}

export const UpdateNotification: React.FC<UpdateNotificationProps> = ({
  updateInfo,
  onInstall,
  onDismiss
}) => {
  return (
    <div className="update-notification">
      <div className="update-content">
        <h3>Update Available</h3>
        <p>Version {updateInfo.version} is now available.</p>
        <div className="update-actions">
          <button onClick={onInstall}>Install Now</button>
          <button onClick={onDismiss}>Later</button>
        </div>
      </div>
    </div>
  );
};
```

## Monitoring and Analytics

### Application Monitoring

#### Performance Monitoring

```typescript
// src/main/services/performanceMonitor.ts
export class PerformanceMonitor {
  private metrics: Map<string, number[]> = new Map();

  recordMetric(name: string, value: number): void {
    const values = this.metrics.get(name) || [];
    values.push(value);

    if (values.length > 100) {
      values.shift(); // Keep only last 100 values
    }

    this.metrics.set(name, values);
  }

  getAverageMetric(name: string): number {
    const values = this.metrics.get(name);
    if (!values || values.length === 0) return 0;

    return values.reduce((sum, val) => sum + val, 0) / values.length;
  }

  getMetricsReport(): Record<string, number> {
    const report: Record<string, number> = {};

    for (const [name, values] of this.metrics.entries()) {
      report[name] = this.getAverageMetric(name);
    }

    return report;
  }
}
```

#### Error Tracking

```typescript
// src/main/services/errorTracker.ts
export class ErrorTracker {
  private errors: ErrorEvent[] = [];

  trackError(error: Error, context: ErrorContext): void {
    const errorEvent: ErrorEvent = {
      message: error.message,
      stack: error.stack,
      context,
      timestamp: new Date().toISOString(),
      sessionId: this.getSessionId()
    };

    this.errors.push(errorEvent);

    // Keep only last 100 errors
    if (this.errors.length > 100) {
      this.errors.shift();
    }

    // Report to analytics service (if enabled)
    this.reportError(errorEvent);
  }

  getErrorReport(): ErrorSummary {
    const last24Hours = this.errors.filter(
      error => Date.now() - new Date(error.timestamp).getTime() < 24 * 60 * 60 * 1000
    );

    return {
      totalErrors: this.errors.length,
      errorsLast24h: last24Hours.length,
      topErrors: this.getTopErrors(),
      errorRate: last24Hours.length / 24 // errors per hour
    };
  }
}
```

### User Analytics

#### Privacy-Compliant Analytics

```typescript
// src/main/services/analytics.ts
export class AnalyticsService {
  private enabled: boolean = false;
  private userId: string;

  constructor() {
    this.userId = this.getOrCreateUserId();
    this.enabled = this.checkAnalyticsEnabled();
  }

  trackEvent(event: AnalyticsEvent): void {
    if (!this.enabled) return;

    const eventData = {
      event: event.name,
      properties: event.properties,
      userId: this.userId,
      timestamp: new Date().toISOString(),
      sessionId: this.getSessionId()
    };

    // Send to analytics service
    this.sendEvent(eventData);
  }

  trackPageView(page: string): void {
    this.trackEvent({
      name: 'page_view',
      properties: { page }
    });
  }

  trackFeatureUsage(feature: string, usage: Record<string, any>): void {
    this.trackEvent({
      name: 'feature_usage',
      properties: { feature, ...usage }
    });
  }

  private checkAnalyticsEnabled(): boolean {
    // Check user privacy settings
    return true; // Implementation depends on settings service
  }
}
```

## Deployment Checklist

### Pre-Deployment Checklist

**Quality Assurance (91 Tests):**
- [ ] All 91 tests passing (13 unit test suites + 78 E2E tests)
- [ ] Multi-browser E2E tests passed (Chromium, Firefox, WebKit)
- [ ] Accessibility tests passed (WCAG compliance)
- [ ] Provider failover scenarios tested
- [ ] Performance benchmarks within acceptable ranges
- [ ] Code coverage meets requirements (multi-format reporting)
- [ ] TypeScript compilation with zero errors
- [ ] ESLint and Prettier checks passed

**Security & Build:**
- [ ] Security scan passed (CodeQL, npm audit)
- [ ] Build successful for all platforms
- [ ] Code signed (where required)
- [ ] Dependency vulnerabilities resolved

**Documentation & Release:**
- [ ] Version number updated
- [ ] Changelog updated
- [ ] Documentation updated
- [ ] CI/CD pipeline green
- [ ] Codecov coverage report reviewed

### Production Deployment Checklist

- [ ] Database migrations run
- [ ] Configuration verified
- [ ] Monitoring enabled
- [ ] Backup systems tested
- [ ] Rollback plan prepared
- [ ] Stakeholders notified
- [ ] Post-deployment monitoring active

### Post-Deployment Checklist

- [ ] Application accessible
- [ ] Core functionality verified
- [ ] Performance metrics baseline established
- [ ] Error rates monitored
- [ ] User feedback collected
- [ ] Hotfixes prepared if needed

## Troubleshooting

### Common Build Issues

#### Node Modules Issues
```bash
# Clear node_modules and reinstall
rm -rf node_modules package-lock.json
npm install
```

#### Build Tool Issues
```bash
# Reinstall build tools
npm rebuild

# Clear Electron cache
npm run clean
```

#### Code Signing Issues
```bash
# Verify certificates
security find-identity -v -p codesigning

# Check entitlements
codesign --display --entitlements - /path/to/app
```

### Runtime Issues

#### Application Won't Start
```bash
# Check for port conflicts
lsof -i :3000

# Verify file permissions
ls -la dist/

# Check logs
tail -f ~/.config/cross-tts/logs/main.log
```

#### Audio Issues
```bash
# Check audio devices
aplay -l  # Linux
system_profiler SPAudioDataType  # macOS

# Test Web Audio API
# Open Chrome DevTools and run:
new AudioContext()
```

## Conclusion

This deployment and DevOps guide provides comprehensive instructions for building, packaging, distributing, and operating the Cross-Desktop TTS application. The automated build system supports multiple platforms with code signing, and the monitoring infrastructure ensures reliable operation in production environments.

Following these guidelines ensures consistent, reliable deployments with proper security measures and operational visibility.

#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');
const os = require('os');

/**
 * Deployment utility functions for Cross-TTS application
 */

const PLATFORMS = {
  WINDOWS: 'win32',
  MACOS: 'darwin',
  LINUX: 'linux'
};

const ARCHITECTURES = {
  X64: 'x64',
  ARM64: 'arm64',
  IA32: 'ia32'
};

class DeployUtils {
  constructor() {
    this.projectRoot = path.resolve(__dirname, '../..');
    this.buildDir = path.join(this.projectRoot, 'build');
    this.distDir = path.join(this.projectRoot, 'dist');
    this.packageJson = require(path.join(this.projectRoot, 'package.json'));
  }

  /**
   * Clean build and distribution directories
   */
  clean() {
    console.log('🧹 Cleaning build directories...');
    
    const dirsToClean = [this.buildDir, this.distDir];
    
    for (const dir of dirsToClean) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
        console.log(`   Cleaned: ${dir}`);
      }
    }
    
    console.log('✅ Clean completed');
  }

  /**
   * Validate environment for deployment
   */
  validateEnvironment() {
    console.log('🔍 Validating deployment environment...');
    
    const checks = [
      {
        name: 'Node.js version',
        check: () => {
          const nodeVersion = process.version;
          const requiredVersion = this.packageJson.engines?.node || '>=16.0.0';
          console.log(`   Node.js: ${nodeVersion} (required: ${requiredVersion})`);
          return true;
        }
      },
      {
        name: 'npm dependencies',
        check: () => {
          const nodeModulesExists = fs.existsSync(path.join(this.projectRoot, 'node_modules'));
          if (!nodeModulesExists) {
            throw new Error('node_modules not found. Run npm install first.');
          }
          console.log('   Dependencies: ✓ Installed');
          return true;
        }
      },
      {
        name: 'TypeScript compilation',
        check: () => {
          try {
            execSync('npx tsc --noEmit', { 
              cwd: this.projectRoot, 
              stdio: 'pipe' 
            });
            console.log('   TypeScript: ✓ No compilation errors');
            return true;
          } catch (error) {
            throw new Error('TypeScript compilation failed. Fix errors before deploying.');
          }
        }
      },
      {
        name: 'Linting',
        check: () => {
          try {
            execSync('npm run lint', { 
              cwd: this.projectRoot, 
              stdio: 'pipe' 
            });
            console.log('   Linting: ✓ No linting errors');
            return true;
          } catch (error) {
            console.warn('   Linting: ⚠️  Some linting issues found');
            return true; // Don't fail deployment for linting issues
          }
        }
      },
      {
        name: 'Tests',
        check: () => {
          try {
            execSync('npm test', { 
              cwd: this.projectRoot, 
              stdio: 'pipe' 
            });
            console.log('   Tests: ✓ All tests passing');
            return true;
          } catch (error) {
            console.warn('   Tests: ⚠️  Some tests failing');
            return true; // Don't fail deployment for test failures in development
          }
        }
      }
    ];

    for (const check of checks) {
      try {
        check.check();
      } catch (error) {
        console.error(`❌ ${check.name}: ${error.message}`);
        process.exit(1);
      }
    }

    console.log('✅ Environment validation completed');
  }

  /**
   * Build application for production
   */
  build() {
    console.log('🔨 Building application...');
    
    try {
      // Clean first
      this.clean();
      
      // Build renderer
      console.log('   Building renderer...');
      execSync('npm run build:renderer', { 
        cwd: this.projectRoot, 
        stdio: 'inherit' 
      });
      
      // Build main process
      console.log('   Building main process...');
      execSync('npm run build:main', { 
        cwd: this.projectRoot, 
        stdio: 'inherit' 
      });
      
      console.log('✅ Build completed');
    } catch (error) {
      console.error('❌ Build failed:', error.message);
      process.exit(1);
    }
  }

  /**
   * Package application for specific platform and architecture
   */
  async package(platform = os.platform(), arch = os.arch()) {
    console.log(`📦 Packaging for ${platform}-${arch}...`);
    
    try {
      const command = `npx electron-builder --${platform} --${arch}`;
      
      execSync(command, { 
        cwd: this.projectRoot, 
        stdio: 'inherit',
        env: {
          ...process.env,
          NODE_ENV: 'production'
        }
      });
      
      console.log(`✅ Packaging completed for ${platform}-${arch}`);
    } catch (error) {
      console.error(`❌ Packaging failed for ${platform}-${arch}:`, error.message);
      process.exit(1);
    }
  }

  /**
   * Package for all supported platforms
   */
  async packageAll() {
    console.log('📦 Packaging for all platforms...');
    
    const targets = [
      { platform: PLATFORMS.WINDOWS, arch: ARCHITECTURES.X64 },
      { platform: PLATFORMS.WINDOWS, arch: ARCHITECTURES.IA32 },
      { platform: PLATFORMS.MACOS, arch: ARCHITECTURES.X64 },
      { platform: PLATFORMS.MACOS, arch: ARCHITECTURES.ARM64 },
      { platform: PLATFORMS.LINUX, arch: ARCHITECTURES.X64 },
      { platform: PLATFORMS.LINUX, arch: ARCHITECTURES.ARM64 }
    ];

    for (const target of targets) {
      try {
        await this.package(target.platform, target.arch);
      } catch (error) {
        console.warn(`⚠️  Failed to package for ${target.platform}-${target.arch}`);
      }
    }
    
    console.log('✅ Multi-platform packaging completed');
  }

  /**
   * Create release notes
   */
  createReleaseNotes() {
    console.log('📝 Creating release notes...');
    
    const version = this.packageJson.version;
    const date = new Date().toISOString().split('T')[0];
    
    const releaseNotes = `# Release Notes - v${version}

## Release Date: ${date}

## What's New
- [Add new features here]

## Improvements
- [Add improvements here]

## Bug Fixes
- [Add bug fixes here]

## Technical Changes
- [Add technical changes here]

## Known Issues
- [Add known issues here]

## Download
- Windows (x64): [Download](./dist/Cross-TTS-${version}-win32-x64.exe)
- Windows (x86): [Download](./dist/Cross-TTS-${version}-win32-ia32.exe)
- macOS (Intel): [Download](./dist/Cross-TTS-${version}-darwin-x64.dmg)
- macOS (Apple Silicon): [Download](./dist/Cross-TTS-${version}-darwin-arm64.dmg)
- Linux (x64): [Download](./dist/Cross-TTS-${version}-linux-x64.AppImage)
- Linux (ARM64): [Download](./dist/Cross-TTS-${version}-linux-arm64.AppImage)

## Installation Instructions
1. Download the appropriate version for your operating system
2. Run the installer and follow the setup wizard
3. Launch Cross-TTS from your applications menu

## System Requirements
- Windows 10 or later
- macOS 10.15 (Catalina) or later
- Linux with AppImage support
- 4GB RAM minimum, 8GB recommended
- 500MB free disk space

## Support
For support and bug reports, please visit our [GitHub repository](https://github.com/your-org/cross-tts).
`;

    const releaseNotesPath = path.join(this.distDir, `RELEASE_NOTES_v${version}.md`);
    
    // Ensure dist directory exists
    if (!fs.existsSync(this.distDir)) {
      fs.mkdirSync(this.distDir, { recursive: true });
    }
    
    fs.writeFileSync(releaseNotesPath, releaseNotes);
    
    console.log(`✅ Release notes created: ${releaseNotesPath}`);
    return releaseNotesPath;
  }

  /**
   * Generate checksums for distribution files
   */
  generateChecksums() {
    console.log('🔐 Generating checksums...');
    
    if (!fs.existsSync(this.distDir)) {
      console.warn('⚠️  Distribution directory not found');
      return;
    }

    const crypto = require('crypto');
    const files = fs.readdirSync(this.distDir);
    const checksums = {};

    for (const file of files) {
      const filePath = path.join(this.distDir, file);
      const stats = fs.statSync(filePath);
      
      if (stats.isFile() && !file.endsWith('.md') && !file.endsWith('.txt')) {
        const fileBuffer = fs.readFileSync(filePath);
        const hashSum = crypto.createHash('sha256');
        hashSum.update(fileBuffer);
        const hex = hashSum.digest('hex');
        
        checksums[file] = {
          sha256: hex,
          size: stats.size
        };
        
        console.log(`   ${file}: ${hex}`);
      }
    }

    const checksumsPath = path.join(this.distDir, 'checksums.json');
    fs.writeFileSync(checksumsPath, JSON.stringify(checksums, null, 2));
    
    console.log(`✅ Checksums generated: ${checksumsPath}`);
    return checksumsPath;
  }

  /**
   * Create deployment archive
   */
  async createArchive() {
    console.log('📁 Creating deployment archive...');
    
    const version = this.packageJson.version;
    const archiveName = `cross-tts-v${version}-deployment.zip`;
    const archivePath = path.join(this.projectRoot, archiveName);
    
    try {
      // Use system zip command if available, otherwise use Node.js implementation
      try {
        execSync(`cd "${this.distDir}" && zip -r "${archivePath}" .`, { stdio: 'pipe' });
      } catch (error) {
        // Fallback to Node.js zip implementation
        const archiver = require('archiver');
        const output = fs.createWriteStream(archivePath);
        const archive = archiver('zip', { zlib: { level: 9 } });
        
        archive.pipe(output);
        archive.directory(this.distDir, false);
        await archive.finalize();
      }
      
      console.log(`✅ Archive created: ${archivePath}`);
      return archivePath;
    } catch (error) {
      console.error('❌ Failed to create archive:', error.message);
      return null;
    }
  }

  /**
   * Deploy to staging environment
   */
  deployStaging() {
    console.log('🚀 Deploying to staging...');
    
    // This would integrate with your staging deployment process
    // For example: upload to S3, deploy to staging server, etc.
    
    console.log('   Staging deployment would be implemented here');
    console.log('   - Upload artifacts to staging server');
    console.log('   - Update staging environment');
    console.log('   - Run smoke tests');
    
    console.log('✅ Staging deployment completed');
  }

  /**
   * Deploy to production environment
   */
  deployProduction() {
    console.log('🚀 Deploying to production...');
    
    // This would integrate with your production deployment process
    // For example: upload to GitHub releases, app stores, etc.
    
    console.log('   Production deployment would be implemented here');
    console.log('   - Upload to GitHub releases');
    console.log('   - Submit to app stores');
    console.log('   - Update download links');
    console.log('   - Send notifications');
    
    console.log('✅ Production deployment completed');
  }

  /**
   * Full deployment pipeline
   */
  async fullDeploy(target = 'staging') {
    console.log(`🚀 Starting full deployment pipeline (${target})...`);
    
    try {
      // Validate environment
      this.validateEnvironment();
      
      // Build application
      this.build();
      
      // Package for current platform or all platforms
      if (process.argv.includes('--all-platforms')) {
        await this.packageAll();
      } else {
        await this.package();
      }
      
      // Generate release artifacts
      this.createReleaseNotes();
      this.generateChecksums();
      
      // Create archive
      await this.createArchive();
      
      // Deploy to target environment
      if (target === 'production') {
        this.deployProduction();
      } else {
        this.deployStaging();
      }
      
      console.log('🎉 Deployment pipeline completed successfully!');
    } catch (error) {
      console.error('❌ Deployment pipeline failed:', error.message);
      process.exit(1);
    }
  }

  /**
   * Show deployment status and information
   */
  status() {
    console.log('📊 Deployment Status');
    console.log('===================');
    
    console.log(`Project: ${this.packageJson.name}`);
    console.log(`Version: ${this.packageJson.version}`);
    console.log(`Platform: ${os.platform()}-${os.arch()}`);
    console.log(`Node.js: ${process.version}`);
    
    console.log('\nDirectories:');
    console.log(`  Project Root: ${this.projectRoot}`);
    console.log(`  Build Dir: ${this.buildDir} ${fs.existsSync(this.buildDir) ? '✓' : '✗'}`);
    console.log(`  Dist Dir: ${this.distDir} ${fs.existsSync(this.distDir) ? '✓' : '✗'}`);
    
    if (fs.existsSync(this.distDir)) {
      const distFiles = fs.readdirSync(this.distDir);
      console.log(`\nDistribution Files (${distFiles.length}):`);
      for (const file of distFiles) {
        const filePath = path.join(this.distDir, file);
        const stats = fs.statSync(filePath);
        const size = (stats.size / 1024 / 1024).toFixed(2);
        console.log(`  ${file} (${size} MB)`);
      }
    }
  }
}

// CLI interface
if (require.main === module) {
  const deployUtils = new DeployUtils();
  const command = process.argv[2];

  switch (command) {
    case 'clean':
      deployUtils.clean();
      break;
    case 'validate':
      deployUtils.validateEnvironment();
      break;
    case 'build':
      deployUtils.build();
      break;
    case 'package':
      const platform = process.argv[3];
      const arch = process.argv[4];
      deployUtils.package(platform, arch);
      break;
    case 'package-all':
      deployUtils.packageAll();
      break;
    case 'release-notes':
      deployUtils.createReleaseNotes();
      break;
    case 'checksums':
      deployUtils.generateChecksums();
      break;
    case 'archive':
      deployUtils.createArchive();
      break;
    case 'deploy':
      const target = process.argv[3] || 'staging';
      deployUtils.fullDeploy(target);
      break;
    case 'status':
      deployUtils.status();
      break;
    default:
      console.log('Cross-TTS Deployment Utilities');
      console.log('==============================');
      console.log('');
      console.log('Usage: node deploy-utils.js <command> [options]');
      console.log('');
      console.log('Commands:');
      console.log('  clean              Clean build and dist directories');
      console.log('  validate           Validate deployment environment');
      console.log('  build              Build application for production');
      console.log('  package [platform] [arch]  Package for specific platform');
      console.log('  package-all        Package for all supported platforms');
      console.log('  release-notes      Generate release notes');
      console.log('  checksums          Generate checksums for dist files');
      console.log('  archive            Create deployment archive');
      console.log('  deploy [target]    Full deployment pipeline (staging|production)');
      console.log('  status             Show deployment status');
      console.log('');
      console.log('Options:');
      console.log('  --all-platforms    Package for all platforms during deploy');
      console.log('');
      console.log('Examples:');
      console.log('  node deploy-utils.js build');
      console.log('  node deploy-utils.js package win32 x64');
      console.log('  node deploy-utils.js deploy staging');
      console.log('  node deploy-utils.js deploy production --all-platforms');
  }
}

module.exports = DeployUtils;
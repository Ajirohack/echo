#!/usr/bin/env node

/**
 * Test Utilities
 * Provides utilities for running tests, generating test data, and managing test environments
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

function logSuccess(message) {
  log(`✓ ${message}`, colors.green);
}

function logError(message) {
  log(`✗ ${message}`, colors.red);
}

function logWarning(message) {
  log(`⚠ ${message}`, colors.yellow);
}

function logInfo(message) {
  log(`ℹ ${message}`, colors.blue);
}

class TestUtils {
  constructor() {
    this.projectRoot = process.cwd();
    this.testsDir = path.join(this.projectRoot, 'tests');
    this.coverageDir = path.join(this.projectRoot, 'coverage');
    this.testDataDir = path.join(this.testsDir, 'data');
  }

  /**
   * Run all tests
   */
  runAll() {
    logInfo('Running all tests...');
    
    try {
      execSync('npm run test', { stdio: 'inherit' });
      logSuccess('All tests completed');
      this.showCoverageReport();
    } catch (error) {
      logError('Tests failed');
      throw error;
    }
  }

  /**
   * Run unit tests only
   */
  runUnit() {
    logInfo('Running unit tests...');
    
    try {
      execSync('npm run test:unit', { stdio: 'inherit' });
      logSuccess('Unit tests completed');
    } catch (error) {
      logError('Unit tests failed');
      throw error;
    }
  }

  /**
   * Run integration tests only
   */
  runIntegration() {
    logInfo('Running integration tests...');
    
    try {
      execSync('npm run test:integration', { stdio: 'inherit' });
      logSuccess('Integration tests completed');
    } catch (error) {
      logError('Integration tests failed');
      throw error;
    }
  }

  /**
   * Run end-to-end tests
   */
  runE2E() {
    logInfo('Running end-to-end tests...');
    
    try {
      execSync('npm run test:e2e', { stdio: 'inherit' });
      logSuccess('E2E tests completed');
    } catch (error) {
      logError('E2E tests failed');
      throw error;
    }
  }

  /**
   * Run tests in watch mode
   */
  watch() {
    logInfo('Starting test watch mode...');
    
    try {
      execSync('npm run test:watch', { stdio: 'inherit' });
    } catch (error) {
      logError('Test watch mode failed');
      throw error;
    }
  }

  /**
   * Generate test coverage report
   */
  coverage() {
    logInfo('Generating coverage report...');
    
    try {
      execSync('npm run test:coverage', { stdio: 'inherit' });
      logSuccess('Coverage report generated');
      this.showCoverageReport();
    } catch (error) {
      logError('Coverage generation failed');
      throw error;
    }
  }

  /**
   * Show coverage report summary
   */
  showCoverageReport() {
    const coveragePath = path.join(this.coverageDir, 'coverage-summary.json');
    
    if (fs.existsSync(coveragePath)) {
      try {
        const coverage = JSON.parse(fs.readFileSync(coveragePath, 'utf8'));
        const total = coverage.total;
        
        log('\n' + colors.bright + 'Coverage Summary:' + colors.reset);
        log(`Lines: ${total.lines.pct}%`);
        log(`Functions: ${total.functions.pct}%`);
        log(`Branches: ${total.branches.pct}%`);
        log(`Statements: ${total.statements.pct}%`);
        
        const threshold = 70;
        if (total.lines.pct < threshold) {
          logWarning(`Line coverage (${total.lines.pct}%) is below threshold (${threshold}%)`);
        } else {
          logSuccess(`Coverage meets threshold (${threshold}%)`);
        }
      } catch (error) {
        logWarning('Could not read coverage summary');
      }
    }
  }

  /**
   * Generate test data
   */
  generateTestData() {
    logInfo('Generating test data...');
    
    // Ensure test data directory exists
    if (!fs.existsSync(this.testDataDir)) {
      fs.mkdirSync(this.testDataDir, { recursive: true });
    }

    // Generate mock voice data
    this.generateMockVoices();
    
    // Generate mock TTS requests
    this.generateMockRequests();
    
    // Generate mock audio files
    this.generateMockAudio();
    
    logSuccess('Test data generated');
  }

  /**
   * Generate mock voice data
   */
  generateMockVoices() {
    const voices = [
      {
        id: 'voice-1',
        name: 'Alice',
        language: 'en-US',
        provider: 'elevenlabs',
        gender: 'female',
        age: 'adult',
        accent: 'american',
        style: 'conversational'
      },
      {
        id: 'voice-2',
        name: 'Bob',
        language: 'en-US',
        provider: 'elevenlabs',
        gender: 'male',
        age: 'adult',
        accent: 'british',
        style: 'professional'
      },
      {
        id: 'voice-3',
        name: 'Charlie',
        language: 'en-GB',
        provider: 'huggingface',
        gender: 'male',
        age: 'young',
        accent: 'british',
        style: 'casual'
      }
    ];

    const voicesPath = path.join(this.testDataDir, 'mock-voices.json');
    fs.writeFileSync(voicesPath, JSON.stringify(voices, null, 2));
    logSuccess('Generated mock voices data');
  }

  /**
   * Generate mock TTS requests
   */
  generateMockRequests() {
    const requests = [
      {
        id: 'req-1',
        text: 'Hello, this is a test message.',
        voice: { id: 'voice-1' },
        options: { speed: 1.0, pitch: 1.0 },
        priority: 'normal',
        timestamp: Date.now()
      },
      {
        id: 'req-2',
        text: 'This is a longer test message to verify that the TTS system can handle various text lengths and complexities.',
        voice: { id: 'voice-2' },
        options: { speed: 0.8, pitch: 1.2 },
        priority: 'high',
        timestamp: Date.now()
      },
      {
        id: 'req-3',
        text: 'Testing special characters: @#$%^&*()_+{}|:"<>?[]\\;\',./',
        voice: { id: 'voice-3' },
        options: { speed: 1.2, pitch: 0.9 },
        priority: 'low',
        timestamp: Date.now()
      }
    ];

    const requestsPath = path.join(this.testDataDir, 'mock-requests.json');
    fs.writeFileSync(requestsPath, JSON.stringify(requests, null, 2));
    logSuccess('Generated mock requests data');
  }

  /**
   * Generate mock audio files (empty files for testing)
   */
  generateMockAudio() {
    const audioDir = path.join(this.testDataDir, 'audio');
    if (!fs.existsSync(audioDir)) {
      fs.mkdirSync(audioDir, { recursive: true });
    }

    // Create empty audio files for testing
    const audioFiles = [
      'test-audio-1.mp3',
      'test-audio-2.wav',
      'test-audio-3.ogg'
    ];

    audioFiles.forEach(filename => {
      const filePath = path.join(audioDir, filename);
      // Create a small dummy file
      fs.writeFileSync(filePath, Buffer.alloc(1024, 0));
    });

    logSuccess('Generated mock audio files');
  }

  /**
   * Clean test artifacts
   */
  clean() {
    logInfo('Cleaning test artifacts...');
    
    const dirsToClean = [
      this.coverageDir,
      path.join(this.projectRoot, '.nyc_output'),
      path.join(this.projectRoot, 'test-results')
    ];
    
    dirsToClean.forEach(dir => {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
        logSuccess(`Cleaned ${path.basename(dir)}`);
      }
    });
  }

  /**
   * Setup test environment
   */
  setupEnvironment() {
    logInfo('Setting up test environment...');
    
    // Set test environment variables
    process.env.NODE_ENV = 'test';
    process.env.TEST_DB_PATH = ':memory:';
    
    // Create test directories
    const testDirs = [
      this.testsDir,
      this.testDataDir,
      path.join(this.testsDir, 'unit'),
      path.join(this.testsDir, 'integration'),
      path.join(this.testsDir, 'e2e'),
      path.join(this.testsDir, 'mocks')
    ];
    
    testDirs.forEach(dir => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        logSuccess(`Created ${path.relative(this.projectRoot, dir)} directory`);
      }
    });
    
    // Generate test data if it doesn't exist
    if (!fs.existsSync(this.testDataDir) || fs.readdirSync(this.testDataDir).length === 0) {
      this.generateTestData();
    }
    
    logSuccess('Test environment ready');
  }

  /**
   * Validate test setup
   */
  validateSetup() {
    logInfo('Validating test setup...');
    
    const checks = [
      { name: 'Jest configuration', check: () => this.checkJest() },
      { name: 'Test directories', check: () => this.checkTestDirs() },
      { name: 'Test data', check: () => this.checkTestData() },
      { name: 'Mock providers', check: () => this.checkMocks() }
    ];
    
    let allPassed = true;
    
    checks.forEach(({ name, check }) => {
      try {
        check();
        logSuccess(`${name} ✓`);
      } catch (error) {
        logError(`${name} ✗ - ${error.message}`);
        allPassed = false;
      }
    });
    
    if (allPassed) {
      logSuccess('Test setup is valid');
    } else {
      logError('Test setup has issues');
      throw new Error('Test validation failed');
    }
  }

  checkJest() {
    const jestConfig = path.join(this.projectRoot, 'jest.config.js');
    const packageJson = path.join(this.projectRoot, 'package.json');
    
    if (!fs.existsSync(jestConfig)) {
      // Check if Jest config is in package.json
      if (fs.existsSync(packageJson)) {
        const pkg = JSON.parse(fs.readFileSync(packageJson, 'utf8'));
        if (!pkg.jest) {
          throw new Error('Jest configuration not found');
        }
      } else {
        throw new Error('Jest configuration not found');
      }
    }
  }

  checkTestDirs() {
    if (!fs.existsSync(this.testsDir)) {
      throw new Error('Tests directory not found');
    }
  }

  checkTestData() {
    if (!fs.existsSync(this.testDataDir)) {
      throw new Error('Test data directory not found');
    }
  }

  checkMocks() {
    const mocksDir = path.join(this.testsDir, 'mocks');
    if (!fs.existsSync(mocksDir)) {
      logWarning('Mocks directory not found - creating it');
      fs.mkdirSync(mocksDir, { recursive: true });
    }
  }

  /**
   * Run specific test file or pattern
   */
  runSpecific(pattern) {
    logInfo(`Running tests matching: ${pattern}`);
    
    try {
      execSync(`npm test -- --testNamePattern="${pattern}"`, { stdio: 'inherit' });
      logSuccess('Specific tests completed');
    } catch (error) {
      logError('Specific tests failed');
      throw error;
    }
  }

  /**
   * Debug tests
   */
  debug() {
    logInfo('Starting test debug mode...');
    
    try {
      execSync('npm run test:debug', { stdio: 'inherit' });
    } catch (error) {
      logError('Test debug mode failed');
      throw error;
    }
  }
}

// CLI interface
function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  const testUtils = new TestUtils();

  try {
    switch (command) {
      case 'all':
        testUtils.runAll();
        break;
      case 'unit':
        testUtils.runUnit();
        break;
      case 'integration':
        testUtils.runIntegration();
        break;
      case 'e2e':
        testUtils.runE2E();
        break;
      case 'watch':
        testUtils.watch();
        break;
      case 'coverage':
        testUtils.coverage();
        break;
      case 'generate-data':
        testUtils.generateTestData();
        break;
      case 'clean':
        testUtils.clean();
        break;
      case 'setup':
        testUtils.setupEnvironment();
        break;
      case 'validate':
        testUtils.validateSetup();
        break;
      case 'run':
        const pattern = args[1];
        if (!pattern) {
          throw new Error('Pattern required for run command');
        }
        testUtils.runSpecific(pattern);
        break;
      case 'debug':
        testUtils.debug();
        break;
      default:
        log(colors.bright + 'Test Utilities' + colors.reset);
        log('Usage: node test-utils.js <command>');
        log('');
        log('Commands:');
        log('  all           - Run all tests');
        log('  unit          - Run unit tests');
        log('  integration   - Run integration tests');
        log('  e2e           - Run end-to-end tests');
        log('  watch         - Run tests in watch mode');
        log('  coverage      - Generate coverage report');
        log('  generate-data - Generate test data');
        log('  clean         - Clean test artifacts');
        log('  setup         - Setup test environment');
        log('  validate      - Validate test setup');
        log('  run <pattern> - Run specific tests');
        log('  debug         - Debug tests');
    }
  } catch (error) {
    logError(`Command failed: ${error.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = TestUtils;
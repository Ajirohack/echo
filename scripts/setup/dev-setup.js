#!/usr/bin/env node

/**
 * Development Setup Script
 * Helps developers set up their development environment quickly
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
  magenta: '\x1b[35m',
  cyan: '\x1b[36m'
};

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

function logStep(step, message) {
  log(`[${step}] ${message}`, colors.cyan);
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

function checkNodeVersion() {
  logStep('1/8', 'Checking Node.js version...');
  
  const nodeVersion = process.version;
  const majorVersion = parseInt(nodeVersion.slice(1).split('.')[0]);
  
  if (majorVersion < 18) {
    logError(`Node.js ${nodeVersion} detected. This project requires Node.js 18 or higher.`);
    process.exit(1);
  }
  
  logSuccess(`Node.js ${nodeVersion} is compatible`);
}

function checkDependencies() {
  logStep('2/8', 'Installing dependencies...');
  
  try {
    execSync('npm ci', { stdio: 'inherit' });
    logSuccess('Dependencies installed successfully');
  } catch (error) {
    logError('Failed to install dependencies');
    process.exit(1);
  }
}

function createEnvFile() {
  logStep('3/8', 'Setting up environment configuration...');
  
  const envPath = path.join(process.cwd(), '.env');
  const envExamplePath = path.join(process.cwd(), '.env.example');
  
  if (!fs.existsSync(envPath)) {
    if (fs.existsSync(envExamplePath)) {
      fs.copyFileSync(envExamplePath, envPath);
      logSuccess('Created .env file from .env.example');
      logWarning('Please update .env file with your API keys and configuration');
    } else {
      logWarning('.env.example not found, skipping .env creation');
    }
  } else {
    logSuccess('.env file already exists');
  }
}

function createDirectories() {
  logStep('4/8', 'Creating necessary directories...');
  
  const directories = [
    'logs',
    'temp',
    'cache',
    'backups',
    'coverage'
  ];
  
  directories.forEach(dir => {
    const dirPath = path.join(process.cwd(), dir);
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
      logSuccess(`Created ${dir} directory`);
    }
  });
}

function setupGitHooks() {
  logStep('5/8', 'Setting up Git hooks...');
  
  try {
    // Check if husky is available
    execSync('npx husky --version', { stdio: 'pipe' });
    execSync('npx husky install', { stdio: 'inherit' });
    logSuccess('Git hooks configured with Husky');
  } catch (error) {
    logWarning('Husky not available, skipping Git hooks setup');
  }
}

function checkElectronDependencies() {
  logStep('6/8', 'Checking Electron dependencies...');
  
  try {
    execSync('npx electron --version', { stdio: 'pipe' });
    logSuccess('Electron is available');
  } catch (error) {
    logError('Electron not found in dependencies');
    process.exit(1);
  }
}

function runInitialTests() {
  logStep('7/8', 'Running initial tests...');
  
  try {
    execSync('npm run lint', { stdio: 'inherit' });
    logSuccess('Linting passed');
  } catch (error) {
    logWarning('Linting failed - you may need to fix some issues');
  }
  
  try {
    execSync('npm run type-check', { stdio: 'inherit' });
    logSuccess('Type checking passed');
  } catch (error) {
    logWarning('Type checking failed - you may need to fix some issues');
  }
}

function displayNextSteps() {
  logStep('8/8', 'Setup complete!');
  
  log('\n' + colors.bright + 'Next steps:' + colors.reset);
  log('1. Update your .env file with API keys');
  log('2. Run ' + colors.cyan + 'npm run dev' + colors.reset + ' to start development');
  log('3. Run ' + colors.cyan + 'npm test' + colors.reset + ' to run tests');
  log('4. Check out the documentation in the docs/ folder');
  
  log('\n' + colors.bright + 'Useful commands:' + colors.reset);
  log('• ' + colors.cyan + 'npm run dev' + colors.reset + ' - Start development server');
  log('• ' + colors.cyan + 'npm run build' + colors.reset + ' - Build the application');
  log('• ' + colors.cyan + 'npm run test' + colors.reset + ' - Run all tests');
  log('• ' + colors.cyan + 'npm run lint' + colors.reset + ' - Run linter');
  log('• ' + colors.cyan + 'npm run type-check' + colors.reset + ' - Check TypeScript types');
}

function main() {
  log(colors.bright + '🚀 Cross-Desktop TTS Development Setup' + colors.reset);
  log('This script will help you set up your development environment.\n');
  
  try {
    checkNodeVersion();
    checkDependencies();
    createEnvFile();
    createDirectories();
    setupGitHooks();
    checkElectronDependencies();
    runInitialTests();
    displayNextSteps();
    
    log('\n' + colors.green + colors.bright + '✓ Development environment setup complete!' + colors.reset);
  } catch (error) {
    logError(`Setup failed: ${error.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
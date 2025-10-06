# Development Tools and Environment Configuration

This document provides comprehensive information about the development tools, services, and environment configuration utilities implemented in the Cross-TTS application.

## Overview

The Cross-TTS application includes a robust set of development tools and services designed to enhance the development experience, provide comprehensive monitoring, and ensure reliable operation. These tools include environment configuration management, caching services, debugging utilities, performance monitoring, and development-specific features.

## Core Services

### 1. Environment Service (`environmentService.ts`)

The Environment Service provides centralized management of environment variables and configuration settings.

#### Features:
- **Environment Detection**: Automatically detects development, production, and test environments
- **Configuration Loading**: Loads and validates environment-specific configurations
- **Type Safety**: Provides typed access to environment variables
- **Default Values**: Supports default values for missing environment variables
- **Validation**: Validates required environment variables on startup

#### Usage:
```typescript
import { EnvironmentService } from './services/environmentService';

const envService = new EnvironmentService();
const isDev = envService.isDevelopment();
const dbPath = envService.get('DATABASE_PATH', './default.db');
```

#### Environment Variables:
- `NODE_ENV`: Application environment (development/production/test)
- `DATABASE_PATH`: Path to the SQLite database file
- `LOG_LEVEL`: Logging level (debug/info/warn/error)
- `CACHE_TTL`: Default cache time-to-live in milliseconds
- `MAX_CONCURRENT_REQUESTS`: Maximum concurrent TTS requests

### 2. Cache Service (`cacheService.ts`)

A high-performance in-memory caching service with TTL support and automatic cleanup.

#### Features:
- **TTL Support**: Automatic expiration of cached entries
- **Memory Management**: Configurable memory limits and automatic cleanup
- **Statistics**: Comprehensive cache statistics and metrics
- **Type Safety**: Generic type support for cached values
- **Batch Operations**: Support for bulk cache operations

#### Usage:
```typescript
import { CacheService } from './services/cacheService';

const cache = new CacheService();
await cache.set('key', { data: 'value' }, 300000); // 5 minutes TTL
const value = await cache.get('key');
const stats = cache.getStats();
```

#### Configuration:
- `maxSize`: Maximum number of entries (default: 1000)
- `defaultTTL`: Default TTL in milliseconds (default: 300000)
- `cleanupInterval`: Cleanup interval in milliseconds (default: 60000)

### 3. Debug Service (`debugService.ts`)

Comprehensive debugging and logging service with multiple output targets and filtering capabilities.

#### Features:
- **Multiple Log Levels**: Debug, info, warn, error, and trace levels
- **Contextual Logging**: Support for structured logging with context
- **Performance Tracking**: Built-in performance measurement utilities
- **Memory Monitoring**: Memory usage tracking and reporting
- **File Logging**: Optional file-based logging with rotation
- **Filtering**: Configurable log filtering by level and category

#### Usage:
```typescript
import { DebugService } from './services/debugService';

const debug = DebugService.getInstance();
debug.info('Application started', { version: '1.0.0' });
debug.error('Database connection failed', error);

// Performance tracking
const timer = debug.startTimer('database-query');
// ... perform operation
timer.end();
```

### 4. Development Tools Service (`devToolsService.ts`)

Development-specific utilities including hot reload, performance monitoring, and debugging tools.

#### Features:
- **Hot Reload**: Automatic application reload on file changes
- **Performance Monitoring**: Real-time performance metrics collection
- **Memory Profiling**: Memory usage analysis and leak detection
- **Network Logging**: HTTP request/response logging and analysis
- **DevTools Integration**: Automatic Chrome DevTools opening in development
- **Source Map Support**: Enhanced debugging with source map support

#### Usage:
```typescript
import { DevToolsService } from './services/devToolsService';

const devTools = new DevToolsService();
devTools.registerWindow(mainWindow);
devTools.updateConfig({ hotReload: true, performanceMonitoring: true });
```

#### Configuration:
```typescript
interface DevToolsConfig {
  enabled: boolean;
  hotReload: boolean;
  performanceMonitoring: boolean;
  memoryProfiling: boolean;
  networkLogging: boolean;
  autoOpenDevTools: boolean;
  sourceMapSupport: boolean;
}
```

### 5. Performance Monitoring Service (`performanceMonitoringService.ts`)

Advanced performance monitoring with system metrics, application performance tracking, and alerting.

#### Features:
- **System Metrics**: CPU, memory, and disk usage monitoring
- **Application Metrics**: Request latency, throughput, and error rates
- **Custom Metrics**: Support for application-specific metrics
- **Alerting**: Configurable performance alerts and thresholds
- **Historical Data**: Performance data retention and analysis
- **Export Capabilities**: Metrics export in various formats

#### Usage:
```typescript
import { PerformanceMonitoringService } from './services/performanceMonitoringService';

const perfMonitor = new PerformanceMonitoringService();
perfMonitor.recordMetric('tts_request_duration', 1250);
perfMonitor.recordCounter('tts_requests_total');
const metrics = perfMonitor.getMetrics();
```

## Utility Functions

### 1. Configuration Utilities (`configUtils.ts`)

Helper functions for configuration management and validation.

#### Features:
- **Configuration Validation**: Schema-based configuration validation
- **Environment Merging**: Merge configurations from multiple sources
- **Type Conversion**: Automatic type conversion for environment variables
- **Default Handling**: Intelligent default value management

### 2. Development Utilities (`devUtils.ts`)

Development-specific utility functions and helpers.

#### Features:
- **File Watching**: Efficient file system watching utilities
- **Process Management**: Development process lifecycle management
- **Debugging Helpers**: Enhanced debugging and inspection utilities
- **Test Utilities**: Testing-specific helper functions

### 3. Performance Utilities (`performanceUtils.ts`)

Performance measurement and optimization utilities.

#### Features:
- **Timing Utilities**: High-precision timing measurements
- **Memory Profiling**: Memory usage analysis tools
- **Benchmarking**: Performance benchmarking utilities
- **Optimization Helpers**: Performance optimization recommendations

## Integration Testing Framework

### Test Structure

The integration testing framework provides comprehensive testing for all services and their interactions.

#### Test Categories:
1. **Environment Service Tests**: Configuration loading and validation
2. **Cache Service Tests**: Caching operations, TTL, and statistics
3. **Debug Service Tests**: Logging functionality and performance tracking
4. **DevTools Service Tests**: Development tool configuration and monitoring
5. **Cross-Service Integration Tests**: Service interaction and dependency testing

#### Running Tests:
```bash
# Run all integration tests
npm run test:integration

# Run specific test suite
npm run test:integration -- --testNamePattern="Cache Service"

# Run tests with coverage
npm run test:integration -- --coverage
```

### Test Configuration

Integration tests use a dedicated test configuration that:
- Isolates test environments
- Provides mock implementations for external dependencies
- Ensures deterministic test execution
- Supports parallel test execution

## Configuration Files

### Environment Configuration (`.env`)

```env
# Application Environment
NODE_ENV=development

# Database Configuration
DATABASE_PATH=./data/cross-tts.db

# Logging Configuration
LOG_LEVEL=debug
LOG_FILE_PATH=./logs/application.log

# Cache Configuration
CACHE_TTL=300000
CACHE_MAX_SIZE=1000

# Performance Configuration
MAX_CONCURRENT_REQUESTS=10
PERFORMANCE_MONITORING_ENABLED=true

# Development Tools
HOT_RELOAD_ENABLED=true
AUTO_OPEN_DEVTOOLS=true
SOURCE_MAP_SUPPORT=true
```

### TypeScript Configuration

The project uses strict TypeScript configuration with:
- Strict type checking enabled
- Exact optional property types
- No implicit any types
- Comprehensive error reporting

## Development Workflow

### 1. Environment Setup

1. Install dependencies: `npm install`
2. Copy environment template: `cp .env.example .env`
3. Configure environment variables
4. Run development server: `npm run dev`

### 2. Development Mode Features

When running in development mode, the following features are automatically enabled:
- Hot reload for automatic application restart
- Enhanced debugging with source maps
- Performance monitoring and metrics collection
- Automatic DevTools opening
- Comprehensive logging

### 3. Testing

```bash
# Run unit tests
npm run test

# Run integration tests
npm run test:integration

# Run all tests with coverage
npm run test:all -- --coverage

# Run tests in watch mode
npm run test:watch
```

### 4. Building

```bash
# Development build
npm run build:dev

# Production build
npm run build

# Build with analysis
npm run build:analyze
```

## Performance Considerations

### Memory Management

- Cache service implements automatic cleanup and memory limits
- Performance monitoring tracks memory usage patterns
- Development tools provide memory profiling capabilities

### CPU Usage

- Efficient file watching with debouncing
- Optimized cache operations with minimal overhead
- Performance monitoring with configurable sampling rates

### Disk I/O

- Asynchronous file operations throughout
- Efficient log file rotation and management
- Optimized database operations with connection pooling

## Troubleshooting

### Common Issues

1. **High Memory Usage**: Check cache configuration and cleanup intervals
2. **Slow Performance**: Enable performance monitoring to identify bottlenecks
3. **File Watching Issues**: Verify file system permissions and watch limits
4. **Database Errors**: Check database path and permissions

### Debug Mode

Enable comprehensive debugging by setting:
```env
LOG_LEVEL=debug
DEBUG_ENABLED=true
PERFORMANCE_MONITORING_ENABLED=true
```

### Performance Analysis

Use the built-in performance monitoring to identify issues:
```typescript
const perfMonitor = PerformanceMonitoringService.getInstance();
const metrics = perfMonitor.getDetailedMetrics();
console.log('Performance Report:', metrics);
```

## Contributing

When contributing to the development tools and services:

1. Follow the established patterns and interfaces
2. Add comprehensive tests for new functionality
3. Update documentation for any new features
4. Ensure TypeScript strict mode compatibility
5. Add performance considerations for new services

## Security Considerations

- Environment variables are validated and sanitized
- File operations are restricted to safe directories
- Debug information excludes sensitive data
- Performance monitoring data is anonymized

## Future Enhancements

Planned improvements include:
- Distributed caching support
- Advanced performance analytics
- Integration with external monitoring services
- Enhanced debugging tools with visual interfaces
- Automated performance optimization recommendations
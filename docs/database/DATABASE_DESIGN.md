# Database Design and Implementation

## Overview

This document outlines the database design and implementation for the Cross-Desktop TTS application. Since this is a desktop application, the database design focuses on local data storage, caching, and offline capabilities using SQLite as the primary data store.

## Database Architecture

### Storage Strategy

The application uses a hybrid storage approach:

1. **SQLite Database** - For structured data and metadata
2. **File System** - For audio files and cache
3. **Keychain** - For sensitive data (API keys, user credentials)
4. **In-Memory Cache** - For frequently accessed data

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   SQLite DB     │    │  File System    │    │   Keychain      │
│                 │    │                 │    │                 │
│  • Requests     │    │  • Audio Files  │    │  • API Keys     │
│  • History      │    │  • Cache        │    │  • User Tokens   │
│  • Settings     │    │  • Logs         │    │  • Certificates │
│  • Analytics    │    └─────────────────┘    └─────────────────┘
│  • Metadata     │
└─────────────────┘
        │
        ▼
┌─────────────────┐
│ In-Memory Cache │
│                 │
│  • Sessions     │
│  • Providers    │
│  • Voices       │
└─────────────────┘
```

## Database Schema

### Core Tables

#### 1. Requests Table

**Purpose**: Store TTS request history and metadata

```sql
CREATE TABLE requests (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  voice_id TEXT,
  provider TEXT NOT NULL,
  language TEXT DEFAULT 'en',
  status TEXT NOT NULL, -- 'pending', 'processing', 'completed', 'failed', 'cancelled'
  priority TEXT DEFAULT 'normal', -- 'low', 'normal', 'high'
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  started_at DATETIME,
  completed_at DATETIME,
  duration_ms INTEGER,
  audio_file_path TEXT,
  audio_duration_ms INTEGER,
  audio_size_bytes INTEGER,
  error_message TEXT,
  metadata TEXT, -- JSON metadata
  user_id TEXT,
  session_id TEXT
);

-- Indexes for performance
CREATE INDEX idx_requests_status ON requests(status);
CREATE INDEX idx_requests_created_at ON requests(created_at);
CREATE INDEX idx_requests_provider ON requests(provider);
CREATE INDEX idx_requests_user_id ON requests(user_id);
```

#### 2. Audio Files Table

**Purpose**: Track audio file metadata and storage

```sql
CREATE TABLE audio_files (
  id TEXT PRIMARY KEY,
  request_id TEXT REFERENCES requests(id),
  file_path TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  duration_ms INTEGER,
  mime_type TEXT NOT NULL,
  checksum TEXT, -- SHA-256 hash for integrity
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  accessed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  access_count INTEGER DEFAULT 0,
  is_cached BOOLEAN DEFAULT FALSE,
  expiry_date DATETIME,
  metadata TEXT -- JSON metadata
);

-- Indexes
CREATE INDEX idx_audio_files_request_id ON audio_files(request_id);
CREATE INDEX idx_audio_files_created_at ON audio_files(created_at);
CREATE INDEX idx_audio_files_accessed_at ON audio_files(accessed_at);
CREATE INDEX idx_audio_files_is_cached ON audio_files(is_cached);
```

#### 3. Settings Table

**Purpose**: Store application settings and user preferences

```sql
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  type TEXT NOT NULL, -- 'string', 'number', 'boolean', 'json', 'encrypted'
  category TEXT, -- 'ui', 'audio', 'providers', 'privacy', 'system'
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT -- User ID or 'system'
);

-- Indexes
CREATE INDEX idx_settings_category ON settings(category);
CREATE INDEX idx_settings_updated_at ON settings(updated_at);
```

#### 4. Providers Table

**Purpose**: Store provider configuration and capabilities

```sql
CREATE TABLE providers (
  name TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  base_url TEXT,
  api_version TEXT,
  capabilities TEXT, -- JSON capabilities object
  health_status TEXT DEFAULT 'unknown', -- 'healthy', 'degraded', 'unhealthy'
  last_health_check DATETIME,
  response_time_ms INTEGER,
  error_rate REAL DEFAULT 0.0,
  is_enabled BOOLEAN DEFAULT TRUE,
  priority INTEGER DEFAULT 100,
  config TEXT, -- JSON configuration
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_providers_health_status ON providers(health_status);
CREATE INDEX idx_providers_is_enabled ON providers(is_enabled);
CREATE INDEX idx_providers_priority ON providers(priority);
```

#### 5. Analytics Table

**Purpose**: Store usage analytics and performance metrics

```sql
CREATE TABLE analytics (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL, -- 'request', 'error', 'performance', 'usage'
  event_name TEXT NOT NULL,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  session_id TEXT,
  user_id TEXT,
  data TEXT, -- JSON event data
  metadata TEXT -- Additional metadata
);

-- Indexes
CREATE INDEX idx_analytics_event_type ON analytics(event_type);
CREATE INDEX idx_analytics_timestamp ON analytics(timestamp);
CREATE INDEX idx_analytics_session_id ON analytics(session_id);
CREATE INDEX idx_analytics_user_id ON analytics(user_id);
```

#### 6. Cache Table

**Purpose**: Store cached data with TTL

```sql
CREATE TABLE cache (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  type TEXT NOT NULL, -- 'voice_metadata', 'capabilities', 'audio'
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  access_count INTEGER DEFAULT 0,
  last_accessed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  size_bytes INTEGER,
  checksum TEXT
);

-- Indexes
CREATE INDEX idx_cache_type ON cache(type);
CREATE INDEX idx_cache_expires_at ON cache(expires_at);
CREATE INDEX idx_cache_last_accessed_at ON cache(last_accessed_at);
```

## Database Implementation

### Database Service

**File**: `src/main/services/databaseService.ts`

```typescript
import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';

export class DatabaseService {
  private db: Database.Database;
  private dbPath: string;
  private isInitialized = false;

  constructor() {
    this.dbPath = this.getDatabasePath();
    this.db = new Database(this.dbPath);
    this.initialize();
  }

  private getDatabasePath(): string {
    const userDataPath = app.getPath('userData');
    const dbDir = path.join(userDataPath, 'database');

    // Ensure directory exists
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    return path.join(dbDir, 'cross-tts.db');
  }

  private initialize(): void {
    if (this.isInitialized) return;

    // Enable foreign keys
    this.db.pragma('foreign_keys = ON');

    // Enable WAL mode for better concurrency
    this.db.pragma('journal_mode = WAL');

    // Set synchronous mode to NORMAL for better performance
    this.db.pragma('synchronous = NORMAL');

    // Run migrations
    this.runMigrations();

    this.isInitialized = true;
  }

  private runMigrations(): void {
    // Create migrations table if it doesn't exist
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Get current migration version
    const currentVersion = this.db
      .prepare('SELECT MAX(version) as version FROM migrations')
      .get()?.version || 0;

    // Run pending migrations
    const migrations = this.getMigrations();
    for (const migration of migrations) {
      if (migration.version > currentVersion) {
        this.db.exec(migration.sql);
        this.db.prepare('INSERT INTO migrations (version, name) VALUES (?, ?)')
          .run(migration.version, migration.name);
      }
    }
  }

  private getMigrations(): Array<{ version: number; name: string; sql: string }> {
    return [
      {
        version: 1,
        name: 'create_initial_tables',
        sql: `
          CREATE TABLE requests (
            id TEXT PRIMARY KEY,
            text TEXT NOT NULL,
            voice_id TEXT,
            provider TEXT NOT NULL,
            language TEXT DEFAULT 'en',
            status TEXT NOT NULL,
            priority TEXT DEFAULT 'normal',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            started_at DATETIME,
            completed_at DATETIME,
            duration_ms INTEGER,
            audio_file_path TEXT,
            audio_duration_ms INTEGER,
            audio_size_bytes INTEGER,
            error_message TEXT,
            metadata TEXT,
            user_id TEXT,
            session_id TEXT
          );

          CREATE TABLE audio_files (
            id TEXT PRIMARY KEY,
            request_id TEXT REFERENCES requests(id),
            file_path TEXT NOT NULL,
            file_size_bytes INTEGER NOT NULL,
            duration_ms INTEGER,
            mime_type TEXT NOT NULL,
            checksum TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            accessed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            access_count INTEGER DEFAULT 0,
            is_cached BOOLEAN DEFAULT FALSE,
            expiry_date DATETIME,
            metadata TEXT
          );

          CREATE TABLE settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            type TEXT NOT NULL,
            category TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_by TEXT
          );

          CREATE TABLE providers (
            name TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            base_url TEXT,
            api_version TEXT,
            capabilities TEXT,
            health_status TEXT DEFAULT 'unknown',
            last_health_check DATETIME,
            response_time_ms INTEGER,
            error_rate REAL DEFAULT 0.0,
            is_enabled BOOLEAN DEFAULT TRUE,
            priority INTEGER DEFAULT 100,
            config TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE analytics (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            event_name TEXT NOT NULL,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            session_id TEXT,
            user_id TEXT,
            data TEXT,
            metadata TEXT
          );

          CREATE TABLE cache (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            type TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            expires_at DATETIME NOT NULL,
            access_count INTEGER DEFAULT 0,
            last_accessed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            size_bytes INTEGER,
            checksum TEXT
          );

          -- Create indexes
          CREATE INDEX idx_requests_status ON requests(status);
          CREATE INDEX idx_requests_created_at ON requests(created_at);
          CREATE INDEX idx_requests_provider ON requests(provider);
          CREATE INDEX idx_requests_user_id ON requests(user_id);

          CREATE INDEX idx_audio_files_request_id ON audio_files(request_id);
          CREATE INDEX idx_audio_files_created_at ON audio_files(created_at);
          CREATE INDEX idx_audio_files_accessed_at ON audio_files(accessed_at);
          CREATE INDEX idx_audio_files_is_cached ON audio_files(is_cached);

          CREATE INDEX idx_settings_category ON settings(category);
          CREATE INDEX idx_settings_updated_at ON settings(updated_at);

          CREATE INDEX idx_providers_health_status ON providers(health_status);
          CREATE INDEX idx_providers_is_enabled ON providers(is_enabled);
          CREATE INDEX idx_providers_priority ON providers(priority);

          CREATE INDEX idx_analytics_event_type ON analytics(event_type);
          CREATE INDEX idx_analytics_timestamp ON analytics(timestamp);
          CREATE INDEX idx_analytics_session_id ON analytics(session_id);
          CREATE INDEX idx_analytics_user_id ON analytics(user_id);

          CREATE INDEX idx_cache_type ON cache(type);
          CREATE INDEX idx_cache_expires_at ON cache(expires_at);
          CREATE INDEX idx_cache_last_accessed_at ON cache(last_accessed_at);
        `
      }
    ];
  }

  // Database operation methods
  prepare(sql: string) {
    return this.db.prepare(sql);
  }

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  close(): void {
    this.db.close();
  }

  // Utility methods
  vacuum(): void {
    this.db.exec('VACUUM');
  }

  getStats(): DatabaseStats {
    const stats = this.db.pragma('stats');
    return {
      size: this.getDatabaseSize(),
      pageCount: stats.page_count,
      freelistCount: stats.freelist_count,
      lastCheckpoint: this.db.prepare('PRAGMA wal_checkpoint').get()
    };
  }

  private getDatabaseSize(): number {
    try {
      return fs.statSync(this.dbPath).size;
    } catch {
      return 0;
    }
  }
}
```

### Data Access Layer

**File**: `src/main/services/dataAccess.ts`

```typescript
export class DataAccess {
  private db: DatabaseService;
  private logger: Logger;

  constructor(db: DatabaseService, logger: Logger) {
    this.db = db;
    this.logger = logger;
  }

  // Request operations
  async createRequest(request: Omit<Request, 'id' | 'createdAt'>): Promise<string> {
    const id = this.generateId();
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      INSERT INTO requests (id, text, voice_id, provider, language, status, priority, metadata, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      request.text,
      request.voiceId,
      request.provider,
      request.language,
      request.status,
      request.priority,
      JSON.stringify(request.metadata || {}),
      now
    );

    return id;
  }

  async updateRequest(id: string, updates: Partial<Request>): Promise<void> {
    const updateFields = Object.keys(updates);
    const setClause = updateFields.map(field => `${field} = ?`).join(', ');
    const values = updateFields.map(field => {
      const value = updates[field];
      return field === 'metadata' ? JSON.stringify(value) : value;
    });

    const stmt = this.db.prepare(`
      UPDATE requests SET ${setClause}, completed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    stmt.run(...values, id);
  }

  async getRequest(id: string): Promise<Request | null> {
    const stmt = this.db.prepare('SELECT * FROM requests WHERE id = ?');
    const row = stmt.get(id);

    return row ? this.mapRequestRow(row) : null;
  }

  async getRequests(limit = 50, offset = 0, filters?: RequestFilters): Promise<Request[]> {
    let query = 'SELECT * FROM requests WHERE 1=1';
    const params: any[] = [];

    if (filters?.status) {
      query += ' AND status = ?';
      params.push(filters.status);
    }

    if (filters?.provider) {
      query += ' AND provider = ?';
      params.push(filters.provider);
    }

    if (filters?.userId) {
      query += ' AND user_id = ?';
      params.push(filters.userId);
    }

    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params);

    return rows.map(row => this.mapRequestRow(row));
  }

  // Audio file operations
  async saveAudioFile(audioFile: Omit<AudioFile, 'id' | 'createdAt'>): Promise<string> {
    const id = this.generateId();

    const stmt = this.db.prepare(`
      INSERT INTO audio_files (id, request_id, file_path, file_size_bytes, duration_ms, mime_type, checksum, is_cached, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      audioFile.requestId,
      audioFile.filePath,
      audioFile.fileSizeBytes,
      audioFile.durationMs,
      audioFile.mimeType,
      audioFile.checksum,
      audioFile.isCached || false,
      JSON.stringify(audioFile.metadata || {})
    );

    return id;
  }

  async getAudioFile(id: string): Promise<AudioFile | null> {
    const stmt = this.db.prepare('SELECT * FROM audio_files WHERE id = ?');
    const row = stmt.get(id);

    return row ? this.mapAudioFileRow(row) : null;
  }

  // Settings operations
  async getSetting(key: string): Promise<Setting | null> {
    const stmt = this.db.prepare('SELECT * FROM settings WHERE key = ?');
    const row = stmt.get(key);

    return row ? this.mapSettingRow(row) : null;
  }

  async setSetting(key: string, value: any, type: SettingType = 'string'): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO settings (key, value, type, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    `);

    const serializedValue = type === 'json' ? JSON.stringify(value) : String(value);
    stmt.run(key, serializedValue, type);
  }

  // Cache operations
  async setCache(key: string, value: any, type: CacheType, ttlMinutes = 60): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();

    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO cache (key, value, type, expires_at, size_bytes)
      VALUES (?, ?, ?, ?, ?)
    `);

    const serializedValue = JSON.stringify(value);
    stmt.run(key, serializedValue, type, expiresAt, Buffer.byteLength(serializedValue, 'utf8'));
  }

  async getCache(key: string): Promise<any | null> {
    const stmt = this.db.prepare('SELECT * FROM cache WHERE key = ? AND expires_at > CURRENT_TIMESTAMP');
    const row = stmt.get(key);

    if (!row) return null;

    // Update access time and count
    this.db.prepare('UPDATE cache SET access_count = access_count + 1, last_accessed_at = CURRENT_TIMESTAMP WHERE key = ?')
      .run(key);

    return JSON.parse(row.value);
  }

  async cleanupExpiredCache(): Promise<number> {
    const stmt = this.db.prepare('DELETE FROM cache WHERE expires_at <= CURRENT_TIMESTAMP');
    const result = stmt.run();
    return result.changes;
  }

  // Analytics operations
  async logEvent(event: AnalyticsEvent): Promise<void> {
    const id = this.generateId();

    const stmt = this.db.prepare(`
      INSERT INTO analytics (id, event_type, event_name, session_id, user_id, data, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      event.type,
      event.name,
      event.sessionId,
      event.userId,
      JSON.stringify(event.data || {}),
      JSON.stringify(event.metadata || {})
    );
  }

  async getAnalyticsSummary(timeframe: TimeFrame = '24h'): Promise<AnalyticsSummary> {
    const hours = timeframe === '24h' ? 24 : timeframe === '7d' ? 168 : 720; // 30 days
    const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

    const stmt = this.db.prepare(`
      SELECT
        event_type,
        event_name,
        COUNT(*) as count,
        AVG(CASE WHEN event_type = 'performance' THEN CAST(data->>'$.duration' AS INTEGER) END) as avg_duration
      FROM analytics
      WHERE timestamp >= ?
      GROUP BY event_type, event_name
    `);

    const rows = stmt.all(since);
    return this.processAnalyticsRows(rows);
  }

  // Utility methods
  private generateId(): string {
    return crypto.randomUUID();
  }

  private mapRequestRow(row: any): Request {
    return {
      id: row.id,
      text: row.text,
      voiceId: row.voice_id,
      provider: row.provider,
      language: row.language,
      status: row.status,
      priority: row.priority,
      createdAt: row.created_at,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      durationMs: row.duration_ms,
      audioFilePath: row.audio_file_path,
      audioDurationMs: row.audio_duration_ms,
      audioSizeBytes: row.audio_size_bytes,
      errorMessage: row.error_message,
      metadata: JSON.parse(row.metadata || '{}'),
      userId: row.user_id,
      sessionId: row.session_id
    };
  }

  private mapAudioFileRow(row: any): AudioFile {
    return {
      id: row.id,
      requestId: row.request_id,
      filePath: row.file_path,
      fileSizeBytes: row.file_size_bytes,
      durationMs: row.duration_ms,
      mimeType: row.mime_type,
      checksum: row.checksum,
      createdAt: row.created_at,
      accessedAt: row.accessed_at,
      accessCount: row.access_count,
      isCached: row.is_cached,
      expiryDate: row.expiry_date,
      metadata: JSON.parse(row.metadata || '{}')
    };
  }

  private mapSettingRow(row: any): Setting {
    return {
      key: row.key,
      value: this.deserializeSettingValue(row.value, row.type),
      type: row.type,
      category: row.category,
      updatedAt: row.updated_at,
      updatedBy: row.updated_by
    };
  }

  private deserializeSettingValue(value: string, type: SettingType): any {
    switch (type) {
      case 'boolean':
        return value === 'true';
      case 'number':
        return Number(value);
      case 'json':
        return JSON.parse(value);
      default:
        return value;
    }
  }

  private processAnalyticsRows(rows: any[]): AnalyticsSummary {
    const summary: AnalyticsSummary = {
      totalEvents: 0,
      eventsByType: {},
      eventsByName: {},
      performanceMetrics: {}
    };

    for (const row of rows) {
      summary.totalEvents += row.count;

      if (!summary.eventsByType[row.event_type]) {
        summary.eventsByType[row.event_type] = 0;
      }
      summary.eventsByType[row.event_type] += row.count;

      if (!summary.eventsByName[row.event_name]) {
        summary.eventsByName[row.event_name] = 0;
      }
      summary.eventsByName[row.event_name] += row.count;

      if (row.event_type === 'performance' && row.avg_duration) {
        summary.performanceMetrics[row.event_name] = row.avg_duration;
      }
    }

    return summary;
  }
}
```

## Data Migration System

### Migration Framework

**File**: `src/main/services/migrationService.ts`

```typescript
export class MigrationService {
  private db: DatabaseService;
  private migrations: Map<number, Migration> = new Map();

  constructor(db: DatabaseService) {
    this.db = db;
    this.registerMigrations();
  }

  private registerMigrations(): void {
    // Register all migrations
    this.migrations.set(1, new CreateTablesMigration());
    this.migrations.set(2, new AddIndexesMigration());
    this.migrations.set(3, new AddNewColumnsMigration());
    // Add more migrations as needed
  }

  async migrate(): Promise<void> {
    const currentVersion = await this.getCurrentVersion();

    for (const [version, migration] of this.migrations) {
      if (version > currentVersion) {
        await this.runMigration(migration, version);
      }
    }
  }

  private async getCurrentVersion(): Promise<number> {
    try {
      const stmt = this.db.prepare('SELECT MAX(version) as version FROM migrations');
      return stmt.get()?.version || 0;
    } catch (error) {
      // If migrations table doesn't exist, assume version 0
      return 0;
    }
  }

  private async runMigration(migration: Migration, version: number): Promise<void> {
    await this.db.transaction(async () => {
      // Run migration
      await migration.up(this.db);

      // Record migration
      const stmt = this.db.prepare('INSERT INTO migrations (version, name) VALUES (?, ?)');
      stmt.run(version, migration.name);
    });
  }
}

interface Migration {
  name: string;
  up(db: DatabaseService): Promise<void>;
}

class CreateTablesMigration implements Migration {
  name = 'create_initial_tables';

  async up(db: DatabaseService): Promise<void> {
    // Migration SQL from earlier schema
    db.prepare(`
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        -- ... other columns
      )
    `).run();
  }
}
```

## Performance Optimization

### Query Optimization

```typescript
// src/main/services/queryOptimizer.ts
export class QueryOptimizer {
  private db: DatabaseService;
  private queryCache: Map<string, any> = new Map();

  constructor(db: DatabaseService) {
    this.db = db;
  }

  optimizeQuery(sql: string, params?: any[]): any {
    const cacheKey = `${sql}:${JSON.stringify(params || [])}`;

    // Check cache first
    if (this.queryCache.has(cacheKey)) {
      return this.queryCache.get(cacheKey);
    }

    // Analyze query
    const analysis = this.analyzeQuery(sql);

    // Apply optimizations
    const optimizedSql = this.applyOptimizations(sql, analysis);

    // Execute query
    const stmt = this.db.prepare(optimizedSql);
    const result = params ? stmt.all(...params) : stmt.all();

    // Cache result
    this.queryCache.set(cacheKey, result);

    return result;
  }

  private analyzeQuery(sql: string): QueryAnalysis {
    // Analyze query structure, joins, where clauses, etc.
    return {
      hasJoins: sql.includes('JOIN'),
      hasWhere: sql.includes('WHERE'),
      hasOrderBy: sql.includes('ORDER BY'),
      hasGroupBy: sql.includes('GROUP BY'),
      complexity: this.calculateComplexity(sql)
    };
  }

  private applyOptimizations(sql: string, analysis: QueryAnalysis): string {
    let optimized = sql;

    // Add appropriate indexes if missing
    if (analysis.hasWhere && !this.hasIndexForQuery(sql)) {
      this.suggestIndex(sql);
    }

    // Optimize JOIN order if complex query
    if (analysis.complexity > 5) {
      optimized = this.optimizeJoinOrder(sql);
    }

    return optimized;
  }
}
```

## Backup and Recovery

### Database Backup

```typescript
// src/main/services/backupService.ts
export class BackupService {
  private db: DatabaseService;
  private backupDir: string;

  constructor(db: DatabaseService) {
    this.db = db;
    this.backupDir = path.join(app.getPath('userData'), 'backups');
  }

  async createBackup(reason = 'manual'): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `cross-tts-backup-${timestamp}.db`;
    const filepath = path.join(this.backupDir, filename);

    // Ensure backup directory exists
    await fs.promises.mkdir(this.backupDir, { recursive: true });

    // Create backup using SQLite backup API
    await this.db.transaction(() => {
      this.db.prepare('VACUUM INTO ?').run(filepath);
    });

    // Log backup creation
    console.log(`Database backup created: ${filepath}`);

    return filepath;
  }

  async restoreFromBackup(backupPath: string): Promise<void> {
    const dbPath = this.db.getDatabasePath();

    // Verify backup exists and is valid
    if (!fs.existsSync(backupPath)) {
      throw new Error('Backup file does not exist');
    }

    // Create backup of current database
    const currentBackup = await this.createBackup('pre-restore');

    try {
      // Copy backup to database location
      await fs.promises.copyFile(backupPath, dbPath);

      // Reinitialize database connection
      this.db.close();
      this.db = new DatabaseService();

      console.log(`Database restored from: ${backupPath}`);
    } catch (error) {
      // Restore from current backup if restore failed
      await fs.promises.copyFile(currentBackup, dbPath);
      throw error;
    }
  }
}
```

## Conclusion

This database design and implementation provides a robust foundation for the Cross-Desktop TTS application with proper data modeling, efficient querying, and reliable backup/recovery mechanisms. The SQLite-based approach is well-suited for a desktop application requiring local data storage with good performance characteristics.

The modular design allows for easy maintenance and extension, while the comprehensive migration system ensures smooth schema evolution. Performance optimizations and proper indexing ensure the database can handle the application's data access patterns efficiently.

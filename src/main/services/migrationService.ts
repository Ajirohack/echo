import { DatabaseService } from './databaseService';
import { logger } from '../utils/logger';

export interface Migration {
  version: number;
  name: string;
  description: string;
  up: (db: DatabaseService) => void;
  down?: (db: DatabaseService) => void;
}

export class MigrationService {
  private db: DatabaseService;
  private migrations: Migration[] = [];

  constructor(db: DatabaseService) {
    this.db = db;
    this.registerMigrations();
  }

  private registerMigrations(): void {
    // Migration 1: Initial schema
    this.migrations.push({
      version: 1,
      name: 'create_initial_tables',
      description: 'Create initial database tables for requests and settings',
      up: (db: DatabaseService) => {
        db.prepare(
          `
          CREATE TABLE IF NOT EXISTS requests (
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
          )
        `
        ).run();

        db.prepare(
          `
          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            type TEXT NOT NULL,
            category TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_by TEXT
          )
        `
        ).run();
      },
    });

    // Migration 2: Add audio files table
    this.migrations.push({
      version: 2,
      name: 'create_audio_files_table',
      description: 'Create audio files table for managing cached audio',
      up: (db: DatabaseService) => {
        db.prepare(
          `
          CREATE TABLE IF NOT EXISTS audio_files (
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
          )
        `
        ).run();

        // Create indexes for performance
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_audio_files_request_id ON audio_files(request_id)'
        ).run();
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_audio_files_created_at ON audio_files(created_at)'
        ).run();
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_audio_files_expiry_date ON audio_files(expiry_date)'
        ).run();
      },
    });

    // Migration 3: Add providers table
    this.migrations.push({
      version: 3,
      name: 'create_providers_table',
      description: 'Create providers table for managing TTS provider configurations',
      up: (db: DatabaseService) => {
        db.prepare(
          `
          CREATE TABLE IF NOT EXISTS providers (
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
          )
        `
        ).run();

        // Create indexes
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_providers_health_status ON providers(health_status)'
        ).run();
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_providers_is_enabled ON providers(is_enabled)'
        ).run();
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_providers_priority ON providers(priority)'
        ).run();
      },
    });

    // Migration 4: Add analytics table
    this.migrations.push({
      version: 4,
      name: 'create_analytics_table',
      description: 'Create analytics table for tracking usage and performance metrics',
      up: (db: DatabaseService) => {
        db.prepare(
          `
          CREATE TABLE IF NOT EXISTS analytics (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            event_name TEXT NOT NULL,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            session_id TEXT,
            user_id TEXT,
            provider TEXT,
            voice_id TEXT,
            language TEXT,
            duration_ms INTEGER,
            success BOOLEAN,
            error_message TEXT,
            metadata TEXT
          )
        `
        ).run();

        // Create indexes for analytics queries
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON analytics(event_type)'
        ).run();
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_analytics_timestamp ON analytics(timestamp)'
        ).run();
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_analytics_provider ON analytics(provider)'
        ).run();
        db.prepare('CREATE INDEX IF NOT EXISTS idx_analytics_success ON analytics(success)').run();
      },
    });

    // Migration 5: Add cache table
    this.migrations.push({
      version: 5,
      name: 'create_cache_table',
      description: 'Create cache table for managing temporary data with TTL',
      up: (db: DatabaseService) => {
        db.prepare(
          `
          CREATE TABLE IF NOT EXISTS cache (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            type TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            expires_at DATETIME NOT NULL,
            access_count INTEGER DEFAULT 0,
            last_accessed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            size_bytes INTEGER,
            checksum TEXT
          )
        `
        ).run();

        // Create indexes for cache management
        db.prepare('CREATE INDEX IF NOT EXISTS idx_cache_type ON cache(type)').run();
        db.prepare('CREATE INDEX IF NOT EXISTS idx_cache_expires_at ON cache(expires_at)').run();
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_cache_last_accessed_at ON cache(last_accessed_at)'
        ).run();
      },
    });

    // Migration 6: Add request indexes for performance
    this.migrations.push({
      version: 6,
      name: 'add_request_indexes',
      description: 'Add performance indexes to requests table',
      up: (db: DatabaseService) => {
        db.prepare('CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status)').run();
        db.prepare('CREATE INDEX IF NOT EXISTS idx_requests_provider ON requests(provider)').run();
        db.prepare(
          'CREATE INDEX IF NOT EXISTS idx_requests_created_at ON requests(created_at)'
        ).run();
        db.prepare('CREATE INDEX IF NOT EXISTS idx_requests_voice_id ON requests(voice_id)').run();
        db.prepare('CREATE INDEX IF NOT EXISTS idx_requests_language ON requests(language)').run();
      },
    });
  }

  async migrate(): Promise<void> {
    try {
      // Create migrations table if it doesn't exist
      this.createMigrationsTable();

      const currentVersion = this.getCurrentVersion();
      const pendingMigrations = this.migrations.filter((m) => m.version > currentVersion);

      if (pendingMigrations.length === 0) {
        logger.info('Database is up to date');
        return;
      }

      logger.info(`Running ${pendingMigrations.length} pending migrations`);

      for (const migration of pendingMigrations) {
        await this.runMigration(migration);
      }

      logger.info('All migrations completed successfully');
    } catch (error) {
      logger.error('Migration failed:', error);
      throw error;
    }
  }

  private createMigrationsTable(): void {
    this.db
      .prepare(
        `
      CREATE TABLE IF NOT EXISTS migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        applied_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        checksum TEXT
      )
    `
      )
      .run();
  }

  private getCurrentVersion(): number {
    try {
      const result = this.db.prepare('SELECT MAX(version) as version FROM migrations').get() as {
        version: number | null;
      };
      return result?.version || 0;
    } catch (error) {
      // If migrations table doesn't exist, assume version 0
      return 0;
    }
  }

  private async runMigration(migration: Migration): Promise<void> {
    const startTime = Date.now();

    try {
      logger.info(`Running migration ${migration.version}: ${migration.name}`);

      // Run migration in a transaction
      this.db.transaction(() => {
        // Run the migration
        migration.up(this.db);

        // Record the migration
        this.db
          .prepare(
            `
          INSERT INTO migrations (version, name, description, applied_at)
          VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        `
          )
          .run(migration.version, migration.name, migration.description);
      });

      const duration = Date.now() - startTime;
      logger.info(`Migration ${migration.version} completed in ${duration}ms`);
    } catch (error) {
      logger.error(`Migration ${migration.version} failed:`, error);
      throw new Error(`Migration ${migration.version} (${migration.name}) failed: ${error}`);
    }
  }

  async rollback(targetVersion: number): Promise<void> {
    const currentVersion = this.getCurrentVersion();

    if (targetVersion >= currentVersion) {
      logger.info('No rollback needed');
      return;
    }

    const migrationsToRollback = this.migrations
      .filter((m) => m.version > targetVersion && m.version <= currentVersion)
      .sort((a, b) => b.version - a.version); // Rollback in reverse order

    logger.info(
      `Rolling back ${migrationsToRollback.length} migrations to version ${targetVersion}`
    );

    for (const migration of migrationsToRollback) {
      if (migration.down) {
        try {
          logger.info(`Rolling back migration ${migration.version}: ${migration.name}`);

          this.db.transaction(() => {
            migration.down!(this.db);
            this.db.prepare('DELETE FROM migrations WHERE version = ?').run(migration.version);
          });

          logger.info(`Migration ${migration.version} rolled back successfully`);
        } catch (error) {
          logger.error(`Rollback of migration ${migration.version} failed:`, error);
          throw error;
        }
      } else {
        logger.warn(`Migration ${migration.version} has no rollback method`);
      }
    }
  }

  getMigrationStatus(): Array<{
    version: number;
    name: string;
    applied: boolean;
    appliedAt?: string;
  }> {
    const appliedMigrations = this.db
      .prepare('SELECT version, name, applied_at FROM migrations ORDER BY version')
      .all() as Array<{
      version: number;
      name: string;
      applied_at: string | null;
    }>;

    const appliedVersions = new Set(appliedMigrations.map((m) => m.version));

    return this.migrations.map((migration) => {
      const appliedMigration = appliedMigrations.find((m) => m.version === migration.version);
      const result: { version: number; name: string; applied: boolean; appliedAt?: string } = {
        version: migration.version,
        name: migration.name,
        applied: appliedVersions.has(migration.version),
      };
      if (appliedMigration?.applied_at) {
        result.appliedAt = appliedMigration.applied_at;
      }
      return result;
    });
  }

  async validateSchema(): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    try {
      // Check if all required tables exist
      const requiredTables = [
        'requests',
        'settings',
        'audio_files',
        'providers',
        'analytics',
        'cache',
        'migrations',
      ];

      for (const table of requiredTables) {
        const result = this.db
          .prepare(
            `
          SELECT name FROM sqlite_master WHERE type='table' AND name=?
        `
          )
          .get(table);

        if (!result) {
          errors.push(`Missing required table: ${table}`);
        }
      }

      // Check if all migrations have been applied
      const currentVersion = this.getCurrentVersion();
      const maxMigrationVersion = Math.max(...this.migrations.map((m) => m.version));

      if (currentVersion < maxMigrationVersion) {
        errors.push(
          `Database version ${currentVersion} is behind latest migration ${maxMigrationVersion}`
        );
      }

      return {
        valid: errors.length === 0,
        errors,
      };
    } catch (error) {
      errors.push(`Schema validation failed: ${error}`);
      return { valid: false, errors };
    }
  }
}

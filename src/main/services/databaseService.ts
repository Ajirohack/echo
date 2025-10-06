// Switch to CommonJS require to avoid default export interop issues with better-sqlite3 in Electron
// eslint-disable-next-line @typescript-eslint/no-var-requires
const BetterSqlite3: new (path: string) => Database = require('better-sqlite3');
import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';
import { logger } from '../utils/logger';

// Minimal type surface for better-sqlite3 used in this service
interface Statement {
  run: (...args: unknown[]) => unknown;
  get: (...args: unknown[]) => unknown;
  all: (...args: unknown[]) => unknown[];
}

interface Database {
  pragma: (value: string) => void;
  exec: (sql: string) => void;
  prepare: (sql: string) => Statement;
  transaction: <T>(fn: () => T) => () => T;
  close: () => void;
}

export class DatabaseService {
  private db: Database;
  private dbPath: string;

  constructor() {
    this.dbPath = this.getDatabasePath();
    // better-sqlite3 should be invoked with `new` on the CommonJS export
    this.db = new BetterSqlite3(this.dbPath);
    this.initializeDatabase();
  }

  private getDatabasePath(): string {
    const userDataPath = app.getPath('userData');
    const dbDir = path.join(userDataPath, 'database');

    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    return path.join(dbDir, 'cross-tts.db');
  }

  private initializeDatabase(): void {
    // Enable foreign keys and WAL mode
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');

    // Run migrations instead of creating tables directly
    this.runMigrations();
  }

  private async runMigrations(): Promise<void> {
    try {
      const { MigrationService } = await import('./migrationService');
      const migrationService = new MigrationService(this);
      await migrationService.migrate();
    } catch (error) {
      logger.error('Failed to run migrations:', error);
      // Fallback to basic table creation for development
      this.createBasicTables();
    }
  }

  private createBasicTables(): void {
    const tables = [
      `CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        voice_id TEXT,
        provider TEXT NOT NULL,
        language TEXT DEFAULT 'en',
        status TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,

      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        type TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
    ];

    tables.forEach((table) => this.db.exec(table));
  }

  prepare(sql: string) {
    return this.db.prepare(sql);
  }

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  close(): void {
    this.db.close();
  }
}

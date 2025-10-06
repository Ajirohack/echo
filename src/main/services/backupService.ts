import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { app } from 'electron';
import { logger } from '../utils/logger';
import { DatabaseService } from './databaseService';

export interface BackupMetadata {
  id: string;
  timestamp: string;
  version: string;
  reason: string;
  size: number;
  checksum: string;
  tables: string[];
  recordCounts: Record<string, number>;
  integrity: boolean;
}

export interface BackupOptions {
  reason?: string;
  compress?: boolean;
  verify?: boolean;
  includeAudioFiles?: boolean;
}

export interface RestoreOptions {
  verifyIntegrity?: boolean;
  createBackupBeforeRestore?: boolean;
  restoreAudioFiles?: boolean;
}

export interface BackupSchedule {
  enabled: boolean;
  interval: 'hourly' | 'daily' | 'weekly';
  maxBackups: number;
  autoCleanup: boolean;
}

export class BackupService {
  private static instance: BackupService;
  private databaseService: DatabaseService;
  private backupDir: string;
  private audioBackupDir: string;
  private schedule: BackupSchedule;
  private scheduledBackupTimer: NodeJS.Timeout | null = null;

  constructor(databaseService: DatabaseService) {
    this.databaseService = databaseService;
    this.backupDir = path.join(app.getPath('userData'), 'backups', 'database');
    this.audioBackupDir = path.join(app.getPath('userData'), 'backups', 'audio');
    this.schedule = {
      enabled: true,
      interval: 'daily',
      maxBackups: 30,
      autoCleanup: true,
    };
    this.initializeBackupDirectories();
    this.startScheduledBackups();
  }

  public static getInstance(databaseService?: DatabaseService): BackupService {
    if (!BackupService.instance && databaseService) {
      BackupService.instance = new BackupService(databaseService);
    }
    return BackupService.instance;
  }

  private async initializeBackupDirectories(): Promise<void> {
    try {
      await fs.promises.mkdir(this.backupDir, { recursive: true });
      await fs.promises.mkdir(this.audioBackupDir, { recursive: true });
      logger.info('Backup directories initialized');
    } catch (error) {
      logger.error('Failed to initialize backup directories:', error);
      throw error;
    }
  }

  public async createBackup(options: BackupOptions = {}): Promise<BackupMetadata> {
    const {
      reason = 'Manual backup',
      compress = true,
      verify = true,
      includeAudioFiles = false,
    } = options;

    const backupId = this.generateBackupId();
    const timestamp = new Date().toISOString();

    try {
      logger.info(`Starting database backup: ${backupId}`);

      // Create backup filename
      const backupFileName = `backup-${backupId}.db`;
      const backupFilePath = path.join(this.backupDir, backupFileName);

      // Perform database backup using SQLite VACUUM INTO
      await this.performDatabaseBackup(backupFilePath);

      // Get backup metadata
      const metadata = await this.generateBackupMetadata(
        backupId,
        timestamp,
        reason,
        backupFilePath
      );

      // Verify backup integrity if requested
      if (verify) {
        metadata.integrity = await this.verifyBackupIntegrity(backupFilePath);
        if (!metadata.integrity) {
          throw new Error('Backup integrity verification failed');
        }
      }

      // Backup audio files if requested
      if (includeAudioFiles) {
        await this.backupAudioFiles(backupId);
      }

      // Compress backup if requested
      if (compress) {
        await this.compressBackup(backupFilePath);
      }

      // Save backup metadata
      await this.saveBackupMetadata(metadata);

      // Cleanup old backups if auto-cleanup is enabled
      if (this.schedule.autoCleanup) {
        await this.cleanupOldBackups();
      }

      logger.info(`Database backup completed successfully: ${backupId}`);
      return metadata;
    } catch (error) {
      logger.error(`Database backup failed: ${backupId}`, error);
      throw error;
    }
  }

  private async performDatabaseBackup(backupFilePath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        // Use SQLite VACUUM INTO for atomic backup
        const stmt = this.databaseService.prepare('VACUUM INTO ?');
        stmt.run(backupFilePath);
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  }

  private async generateBackupMetadata(
    id: string,
    timestamp: string,
    reason: string,
    filePath: string
  ): Promise<BackupMetadata> {
    const stats = await fs.promises.stat(filePath);
    const checksum = await this.calculateFileChecksum(filePath);
    const tables = await this.getDatabaseTables();
    const recordCounts = await this.getTableRecordCounts(tables);

    return {
      id,
      timestamp,
      version: app.getVersion(),
      reason,
      size: stats.size,
      checksum,
      tables,
      recordCounts,
      integrity: false, // Will be set during verification
    };
  }

  private async getDatabaseTables(): Promise<string[]> {
    const stmt = this.databaseService.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    );
    const rows = stmt.all() as Array<{ name: string }>;
    return rows.map((row) => row.name);
  }

  private async getTableRecordCounts(tables: string[]): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};

    for (const table of tables) {
      try {
        // Validate table name to prevent SQL injection
        if (!this.isValidTableName(table)) {
          logger.warn(`Invalid table name detected: ${table}`);
          counts[table] = -1;
          continue;
        }

        // Use parameterized query with validated table name
        const stmt = this.databaseService.prepare(`SELECT COUNT(*) as count FROM "${table}"`);
        const result = stmt.get() as { count: number };
        counts[table] = result.count;
      } catch (error) {
        logger.warn(`Failed to get record count for table ${table}:`, error);
        counts[table] = -1;
      }
    }

    return counts;
  }

  /**
   * Validates table name to prevent SQL injection
   * Only allows alphanumeric characters, underscores, and hyphens
   */
  private isValidTableName(tableName: string): boolean {
    // Check for null, undefined, or empty string
    if (!tableName || typeof tableName !== 'string') {
      return false;
    }

    // Check length (reasonable limit)
    if (tableName.length > 64) {
      return false;
    }

    // Only allow alphanumeric characters, underscores, and hyphens
    // Must start with a letter or underscore
    const validTableNameRegex = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
    return validTableNameRegex.test(tableName);
  }

  private async calculateFileChecksum(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);

      stream.on('data', (data) => hash.update(data));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });
  }

  private async verifyBackupIntegrity(backupFilePath: string): Promise<boolean> {
    try {
      // Open backup database and run integrity check
      const BetterSqlite3 = require('better-sqlite3');
      const backupDb = new BetterSqlite3(backupFilePath, { readonly: true });

      try {
        const result = backupDb.pragma('integrity_check');
        const isValid = Array.isArray(result) && result.length === 1 && result[0] === 'ok';
        return isValid;
      } finally {
        backupDb.close();
      }
    } catch (error) {
      logger.error('Backup integrity verification failed:', error);
      return false;
    }
  }

  private async backupAudioFiles(backupId: string): Promise<void> {
    try {
      // Get audio file paths from database
      const stmt = this.databaseService.prepare('SELECT file_path FROM audio_files');
      const audioFiles = stmt.all() as Array<{ file_path: string }>;

      if (audioFiles.length === 0) {
        return;
      }

      const audioBackupPath = path.join(this.audioBackupDir, backupId);
      await fs.promises.mkdir(audioBackupPath, { recursive: true });

      // Copy audio files to backup directory
      for (const { file_path } of audioFiles) {
        if (fs.existsSync(file_path)) {
          const fileName = path.basename(file_path);
          const destPath = path.join(audioBackupPath, fileName);
          await fs.promises.copyFile(file_path, destPath);
        }
      }

      logger.info(`Backed up ${audioFiles.length} audio files for backup ${backupId}`);
    } catch (error) {
      logger.error('Failed to backup audio files:', error);
      throw error;
    }
  }

  private async compressBackup(backupFilePath: string): Promise<void> {
    // Note: Compression implementation would require additional dependencies
    // For now, we'll log that compression was requested
    logger.info(`Compression requested for backup: ${path.basename(backupFilePath)}`);
    // TODO: Implement compression using zlib or similar
  }

  private async saveBackupMetadata(metadata: BackupMetadata): Promise<void> {
    const metadataPath = path.join(this.backupDir, `${metadata.id}.metadata.json`);
    await fs.promises.writeFile(metadataPath, JSON.stringify(metadata, null, 2));
  }

  public async restoreFromBackup(backupId: string, options: RestoreOptions = {}): Promise<void> {
    const {
      verifyIntegrity = true,
      createBackupBeforeRestore = true,
      restoreAudioFiles = false,
    } = options;

    try {
      logger.info(`Starting database restore from backup: ${backupId}`);

      // Load backup metadata to verify backup exists
      await this.loadBackupMetadata(backupId);
      const backupFilePath = path.join(this.backupDir, `backup-${backupId}.db`);

      // Verify backup exists
      if (!fs.existsSync(backupFilePath)) {
        throw new Error(`Backup file not found: ${backupFilePath}`);
      }

      // Verify backup integrity if requested
      if (verifyIntegrity) {
        const isValid = await this.verifyBackupIntegrity(backupFilePath);
        if (!isValid) {
          throw new Error('Backup integrity verification failed');
        }
      }

      // Create backup of current database before restore
      if (createBackupBeforeRestore) {
        await this.createBackup({
          reason: `Pre-restore backup before restoring ${backupId}`,
          verify: false,
        });
      }

      // Close current database connection
      this.databaseService.close();

      // Get current database path
      const currentDbPath = this.getDatabasePath();

      // Replace current database with backup
      await fs.promises.copyFile(backupFilePath, currentDbPath);

      // Reinitialize database service
      this.databaseService = new DatabaseService();

      // Restore audio files if requested
      if (restoreAudioFiles) {
        await this.restoreAudioFiles(backupId);
      }

      logger.info(`Database restore completed successfully from backup: ${backupId}`);
    } catch (error) {
      logger.error(`Database restore failed from backup: ${backupId}`, error);
      throw error;
    }
  }

  private async loadBackupMetadata(backupId: string): Promise<BackupMetadata> {
    const metadataPath = path.join(this.backupDir, `${backupId}.metadata.json`);
    const metadataContent = await fs.promises.readFile(metadataPath, 'utf-8');
    return JSON.parse(metadataContent);
  }

  private async restoreAudioFiles(backupId: string): Promise<void> {
    const audioBackupPath = path.join(this.audioBackupDir, backupId);

    if (!fs.existsSync(audioBackupPath)) {
      logger.warn(`Audio backup directory not found: ${audioBackupPath}`);
      return;
    }

    try {
      const audioFiles = await fs.promises.readdir(audioBackupPath);
      const audioDir = path.join(app.getPath('userData'), 'audio');

      await fs.promises.mkdir(audioDir, { recursive: true });

      for (const fileName of audioFiles) {
        const sourcePath = path.join(audioBackupPath, fileName);
        const destPath = path.join(audioDir, fileName);
        await fs.promises.copyFile(sourcePath, destPath);
      }

      logger.info(`Restored ${audioFiles.length} audio files from backup ${backupId}`);
    } catch (error) {
      logger.error('Failed to restore audio files:', error);
      throw error;
    }
  }

  public async listBackups(): Promise<BackupMetadata[]> {
    try {
      const files = await fs.promises.readdir(this.backupDir);
      const metadataFiles = files.filter((file) => file.endsWith('.metadata.json'));

      const backups: BackupMetadata[] = [];

      for (const metadataFile of metadataFiles) {
        try {
          const metadataPath = path.join(this.backupDir, metadataFile);
          const metadataContent = await fs.promises.readFile(metadataPath, 'utf-8');
          const metadata = JSON.parse(metadataContent);
          backups.push(metadata);
        } catch (error) {
          logger.warn(`Failed to load backup metadata: ${metadataFile}`, error);
        }
      }

      // Sort by timestamp (newest first)
      return backups.sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
    } catch (error) {
      logger.error('Failed to list backups:', error);
      return [];
    }
  }

  public async deleteBackup(backupId: string): Promise<void> {
    try {
      const backupFilePath = path.join(this.backupDir, `backup-${backupId}.db`);
      const metadataPath = path.join(this.backupDir, `${backupId}.metadata.json`);
      const audioBackupPath = path.join(this.audioBackupDir, backupId);

      // Delete backup file
      if (fs.existsSync(backupFilePath)) {
        await fs.promises.unlink(backupFilePath);
      }

      // Delete metadata file
      if (fs.existsSync(metadataPath)) {
        await fs.promises.unlink(metadataPath);
      }

      // Delete audio backup directory
      if (fs.existsSync(audioBackupPath)) {
        await fs.promises.rmdir(audioBackupPath, { recursive: true });
      }

      logger.info(`Backup deleted: ${backupId}`);
    } catch (error) {
      logger.error(`Failed to delete backup: ${backupId}`, error);
      throw error;
    }
  }

  private async cleanupOldBackups(): Promise<void> {
    try {
      const backups = await this.listBackups();

      if (backups.length <= this.schedule.maxBackups) {
        return;
      }

      const backupsToDelete = backups.slice(this.schedule.maxBackups);

      for (const backup of backupsToDelete) {
        await this.deleteBackup(backup.id);
      }

      logger.info(`Cleaned up ${backupsToDelete.length} old backups`);
    } catch (error) {
      logger.error('Failed to cleanup old backups:', error);
    }
  }

  public updateSchedule(schedule: Partial<BackupSchedule>): void {
    this.schedule = { ...this.schedule, ...schedule };
    this.restartScheduledBackups();
  }

  private startScheduledBackups(): void {
    if (!this.schedule.enabled) {
      return;
    }

    const intervals = {
      hourly: 60 * 60 * 1000,
      daily: 24 * 60 * 60 * 1000,
      weekly: 7 * 24 * 60 * 60 * 1000,
    };

    const interval = intervals[this.schedule.interval];

    this.scheduledBackupTimer = setInterval(async () => {
      try {
        await this.createBackup({
          reason: `Scheduled ${this.schedule.interval} backup`,
          verify: true,
        });
      } catch (error) {
        logger.error('Scheduled backup failed:', error);
      }
    }, interval);

    logger.info(`Scheduled backups started: ${this.schedule.interval}`);
  }

  private restartScheduledBackups(): void {
    this.stopScheduledBackups();
    this.startScheduledBackups();
  }

  private stopScheduledBackups(): void {
    if (this.scheduledBackupTimer) {
      clearInterval(this.scheduledBackupTimer);
      this.scheduledBackupTimer = null;
    }
  }

  private generateBackupId(): string {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const random = Math.random().toString(36).substring(2, 8);
    return `${timestamp}-${random}`;
  }

  private getDatabasePath(): string {
    const userDataPath = app.getPath('userData');
    return path.join(userDataPath, 'database', 'cross-tts.db');
  }

  public async getBackupStats(): Promise<{
    totalBackups: number;
    totalSize: number;
    oldestBackup: string | null;
    newestBackup: string | null;
  }> {
    const backups = await this.listBackups();

    const totalSize = backups.reduce((sum, backup) => sum + backup.size, 0);
    const oldestBackup = backups.length > 0 ? backups[backups.length - 1].timestamp : null;
    const newestBackup = backups.length > 0 ? backups[0].timestamp : null;

    return {
      totalBackups: backups.length,
      totalSize,
      oldestBackup,
      newestBackup,
    };
  }

  public destroy(): void {
    this.stopScheduledBackups();
  }
}

export default BackupService;

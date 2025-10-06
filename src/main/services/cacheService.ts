import { DatabaseService } from './databaseService';
import { logger } from '../utils/logger';

export interface CacheEntry {
  key: string;
  value: string;
  type: string;
  createdAt: Date;
  expiresAt: Date;
  accessCount: number;
  lastAccessedAt: Date;
  sizeBytes: number;
  checksum: string;
}

export interface CacheOptions {
  ttl?: number; // Time to live in milliseconds
  type?: string;
  maxSize?: number; // Maximum size in bytes
}

export interface CacheStats {
  totalEntries: number;
  totalSize: number;
  hitRate: number;
  missRate: number;
  expiredEntries: number;
  averageAccessCount: number;
}

export interface EvictionPolicy {
  maxEntries?: number;
  maxSizeBytes?: number;
  maxAge?: number; // in milliseconds
  strategy: 'lru' | 'lfu' | 'fifo' | 'ttl';
}

export class CacheService {
  private db: DatabaseService;
  private defaultTTL: number = 24 * 60 * 60 * 1000; // 24 hours
  private cleanupInterval: NodeJS.Timeout | null = null;
  private stats = {
    hits: 0,
    misses: 0,
    evictions: 0,
  };

  constructor(databaseService: DatabaseService) {
    this.db = databaseService;
    this.startCleanupScheduler();
  }

  /**
   * Store a value in cache with optional TTL
   */
  async set(key: string, value: any, options: CacheOptions = {}): Promise<void> {
    try {
      const serializedValue = JSON.stringify(value);
      const sizeBytes = Buffer.byteLength(serializedValue, 'utf8');
      const ttl = options.ttl || this.defaultTTL;
      const type = options.type || 'general';
      const expiresAt = new Date(Date.now() + ttl);
      const checksum = this.generateChecksum(serializedValue);

      // Check if we need to evict entries before adding new one
      await this.enforceEvictionPolicy();

      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO cache (
          key, value, type, created_at, expires_at, 
          access_count, last_accessed_at, size_bytes, checksum
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      stmt.run(
        key,
        serializedValue,
        type,
        new Date().toISOString(),
        expiresAt.toISOString(),
        0,
        new Date().toISOString(),
        sizeBytes,
        checksum
      );

      logger.debug(`Cache entry set: ${key} (${sizeBytes} bytes, TTL: ${ttl}ms)`);
    } catch (error) {
      logger.error('Failed to set cache entry:', error);
      throw error;
    }
  }

  /**
   * Retrieve a value from cache
   */
  async get<T = any>(key: string): Promise<T | null> {
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM cache 
        WHERE key = ? AND expires_at > datetime('now')
      `);

      const row = stmt.get(key) as any;

      if (!row) {
        this.stats.misses++;
        return null;
      }

      // Update access statistics
      const updateStmt = this.db.prepare(`
        UPDATE cache 
        SET access_count = access_count + 1, 
            last_accessed_at = datetime('now')
        WHERE key = ?
      `);
      updateStmt.run(key);

      this.stats.hits++;

      // Verify checksum
      const expectedChecksum = this.generateChecksum(row.value);
      if (row.checksum !== expectedChecksum) {
        logger.warn(`Cache checksum mismatch for key: ${key}`);
        await this.delete(key);
        return null;
      }

      return JSON.parse(row.value);
    } catch (error) {
      logger.error('Failed to get cache entry:', error);
      this.stats.misses++;
      return null;
    }
  }

  /**
   * Check if a key exists in cache and is not expired
   */
  async has(key: string): Promise<boolean> {
    try {
      const stmt = this.db.prepare(`
        SELECT 1 FROM cache 
        WHERE key = ? AND expires_at > datetime('now')
      `);
      return !!stmt.get(key);
    } catch (error) {
      logger.error('Failed to check cache existence:', error);
      return false;
    }
  }

  /**
   * Delete a specific cache entry
   */
  async delete(key: string): Promise<boolean> {
    try {
      const stmt = this.db.prepare('DELETE FROM cache WHERE key = ?');
      const result = stmt.run(key) as any;
      return result.changes > 0;
    } catch (error) {
      logger.error('Failed to delete cache entry:', error);
      return false;
    }
  }

  /**
   * Clear all cache entries or entries of a specific type
   */
  async clear(type?: string): Promise<number> {
    try {
      let stmt;
      if (type) {
        stmt = this.db.prepare('DELETE FROM cache WHERE type = ?');
        const result = stmt.run(type) as any;
        return result.changes;
      } else {
        stmt = this.db.prepare('DELETE FROM cache');
        const result = stmt.run() as any;
        return result.changes;
      }
    } catch (error) {
      logger.error('Failed to clear cache:', error);
      return 0;
    }
  }

  /**
   * Clean up expired cache entries
   */
  async cleanupExpired(): Promise<number> {
    try {
      const stmt = this.db.prepare(`
        DELETE FROM cache WHERE expires_at <= datetime('now')
      `);
      const result = stmt.run() as any;
      const deletedCount = result.changes;

      if (deletedCount > 0) {
        logger.info(`Cleaned up ${deletedCount} expired cache entries`);
      }

      return deletedCount;
    } catch (error) {
      logger.error('Failed to cleanup expired cache entries:', error);
      return 0;
    }
  }

  /**
   * Get cache statistics
   */
  async getStats(): Promise<CacheStats> {
    try {
      const totalStmt = this.db.prepare(`
        SELECT 
          COUNT(*) as totalEntries,
          SUM(size_bytes) as totalSize,
          AVG(access_count) as averageAccessCount
        FROM cache 
        WHERE expires_at > datetime('now')
      `);

      const expiredStmt = this.db.prepare(`
        SELECT COUNT(*) as expiredEntries
        FROM cache 
        WHERE expires_at <= datetime('now')
      `);

      const totalResult = totalStmt.get() as any;
      const expiredResult = expiredStmt.get() as any;

      const totalRequests = this.stats.hits + this.stats.misses;
      const hitRate = totalRequests > 0 ? this.stats.hits / totalRequests : 0;
      const missRate = totalRequests > 0 ? this.stats.misses / totalRequests : 0;

      return {
        totalEntries: totalResult.totalEntries || 0,
        totalSize: totalResult.totalSize || 0,
        hitRate: hitRate,
        missRate: missRate,
        expiredEntries: expiredResult.expiredEntries || 0,
        averageAccessCount: totalResult.averageAccessCount || 0,
      };
    } catch (error) {
      logger.error('Failed to get cache stats:', error);
      return {
        totalEntries: 0,
        totalSize: 0,
        hitRate: 0,
        missRate: 0,
        expiredEntries: 0,
        averageAccessCount: 0,
      };
    }
  }

  /**
   * Get all cache entries of a specific type
   */
  async getByType(type: string): Promise<CacheEntry[]> {
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM cache 
        WHERE type = ? AND expires_at > datetime('now')
        ORDER BY last_accessed_at DESC
      `);

      const rows = stmt.all(type) as any[];
      return rows.map((row) => ({
        key: row.key,
        value: row.value,
        type: row.type,
        createdAt: new Date(row.created_at),
        expiresAt: new Date(row.expires_at),
        accessCount: row.access_count,
        lastAccessedAt: new Date(row.last_accessed_at),
        sizeBytes: row.size_bytes,
        checksum: row.checksum,
      }));
    } catch (error) {
      logger.error('Failed to get cache entries by type:', error);
      return [];
    }
  }

  /**
   * Enforce eviction policy to maintain cache size limits
   */
  private async enforceEvictionPolicy(): Promise<void> {
    const policy: EvictionPolicy = {
      maxEntries: 10000,
      maxSizeBytes: 100 * 1024 * 1024, // 100MB
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      strategy: 'lru',
    };

    try {
      // Check total entries
      const countStmt = this.db.prepare(`
        SELECT COUNT(*) as count FROM cache 
        WHERE expires_at > datetime('now')
      `);
      const countResult = countStmt.get() as any;

      if (countResult.count > policy.maxEntries!) {
        await this.evictByStrategy(policy.strategy, countResult.count - policy.maxEntries!);
      }

      // Check total size
      const sizeStmt = this.db.prepare(`
        SELECT SUM(size_bytes) as totalSize FROM cache 
        WHERE expires_at > datetime('now')
      `);
      const sizeResult = sizeStmt.get() as any;

      if (sizeResult.totalSize > policy.maxSizeBytes!) {
        await this.evictBySize(policy.maxSizeBytes!);
      }

      // Clean up very old entries
      const oldEntriesStmt = this.db.prepare(`
        DELETE FROM cache 
        WHERE created_at < datetime('now', '-${policy.maxAge! / 1000} seconds')
      `);
      oldEntriesStmt.run();
    } catch (error) {
      logger.error('Failed to enforce eviction policy:', error);
    }
  }

  /**
   * Evict entries based on strategy
   */
  private async evictByStrategy(strategy: string, count: number): Promise<void> {
    let orderBy = '';

    switch (strategy) {
      case 'lru':
        orderBy = 'last_accessed_at ASC';
        break;
      case 'lfu':
        orderBy = 'access_count ASC';
        break;
      case 'fifo':
        orderBy = 'created_at ASC';
        break;
      case 'ttl':
        orderBy = 'expires_at ASC';
        break;
      default:
        orderBy = 'last_accessed_at ASC';
    }

    const stmt = this.db.prepare(`
      DELETE FROM cache 
      WHERE key IN (
        SELECT key FROM cache 
        WHERE expires_at > datetime('now')
        ORDER BY ${orderBy}
        LIMIT ?
      )
    `);

    stmt.run(count);
    this.stats.evictions += count;
  }

  /**
   * Evict entries to maintain size limit
   */
  private async evictBySize(maxSize: number): Promise<void> {
    const stmt = this.db.prepare(`
      WITH running_total AS (
        SELECT key, size_bytes,
               SUM(size_bytes) OVER (ORDER BY last_accessed_at ASC) as cumulative_size
        FROM cache 
        WHERE expires_at > datetime('now')
      )
      DELETE FROM cache 
      WHERE key IN (
        SELECT key FROM running_total 
        WHERE cumulative_size > ?
      )
    `);

    stmt.run(maxSize);
  }

  /**
   * Generate checksum for cache integrity
   */
  private generateChecksum(data: string): string {
    const crypto = require('crypto');
    return crypto.createHash('md5').update(data).digest('hex');
  }

  /**
   * Start automatic cleanup scheduler
   */
  private startCleanupScheduler(): void {
    // Run cleanup every hour
    this.cleanupInterval = setInterval(
      async () => {
        await this.cleanupExpired();
        await this.enforceEvictionPolicy();
      },
      60 * 60 * 1000
    );
  }

  /**
   * Stop cleanup scheduler
   */
  public stopCleanupScheduler(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /**
   * Warm up cache with frequently accessed data
   */
  async warmup(entries: Array<{ key: string; value: any; options?: CacheOptions }>): Promise<void> {
    logger.info(`Warming up cache with ${entries.length} entries`);

    for (const entry of entries) {
      await this.set(entry.key, entry.value, entry.options);
    }
  }

  /**
   * Get cache memory usage information
   */
  async getMemoryUsage(): Promise<{
    used: number;
    available: number;
    percentage: number;
  }> {
    const stats = await this.getStats();
    const maxSize = 100 * 1024 * 1024; // 100MB limit

    return {
      used: stats.totalSize,
      available: maxSize - stats.totalSize,
      percentage: (stats.totalSize / maxSize) * 100,
    };
  }
}

export default CacheService;

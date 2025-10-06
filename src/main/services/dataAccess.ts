import { DatabaseService } from './databaseService';

export interface TTSRequest {
  id: string;
  text: string;
  voiceId?: string;
  provider: string;
  language: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: string;
}

export class DataAccess {
  constructor(private db: DatabaseService) {}

  createRequest(request: Omit<TTSRequest, 'id' | 'createdAt'>): string {
    const id = this.generateId();
    const stmt = this.db.prepare(`
      INSERT INTO requests (id, text, voice_id, provider, language, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    stmt.run(id, request.text, request.voiceId, request.provider, request.language, request.status);
    return id;
  }

  getRequest(id: string): TTSRequest | null {
    const stmt = this.db.prepare('SELECT * FROM requests WHERE id = ?');
    return stmt.get(id) as TTSRequest | null;
  }

  getAllRequests(): TTSRequest[] {
    const stmt = this.db.prepare('SELECT * FROM requests ORDER BY created_at DESC');
    return stmt.all() as TTSRequest[];
  }

  updateRequest(id: string, updates: Partial<TTSRequest>): void {
    const fields = Object.keys(updates).filter(
      (key) => updates[key as keyof TTSRequest] !== undefined
    );
    const setClause = fields.map((field) => `${field} = ?`).join(', ');
    const values = fields.map((field) => updates[field as keyof TTSRequest]);

    const stmt = this.db.prepare(`UPDATE requests SET ${setClause} WHERE id = ?`);
    stmt.run(...values, id);
  }

  deleteRequest(id: string): void {
    const stmt = this.db.prepare('DELETE FROM requests WHERE id = ?');
    stmt.run(id);
  }

  // Settings helpers
  getSetting(key: string): { key: string; value: string; type: string } | null {
    const stmt = this.db.prepare('SELECT key, value, type FROM settings WHERE key = ?');
    const row = stmt.get(key) as { key: string; value: string; type: string } | undefined;
    return row || null;
  }

  setSetting(key: string, value: string, type: string = 'json'): void {
    const upsert = this.db.prepare(
      'INSERT INTO settings (key, value, type) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, type = excluded.type, updated_at = CURRENT_TIMESTAMP'
    );
    upsert.run(key, value, type);
  }

  private generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }
}

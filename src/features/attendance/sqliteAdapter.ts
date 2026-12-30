import type { SQLiteDatabase } from 'expo-sqlite';

let sqliteDbPromise: Promise<SQLiteDatabase> | null = null;

export async function getOfflineSqliteDb(): Promise<SQLiteDatabase | null> {
  if (!sqliteDbPromise) {
    sqliteDbPromise = (async () => {
      const SQLite = await import('expo-sqlite');
      const db = await SQLite.openDatabaseAsync('vidyagrid_offline.db');
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS attendance_drafts (
          id TEXT PRIMARY KEY NOT NULL,
          idempotency_key TEXT UNIQUE NOT NULL,
          session_id TEXT NOT NULL,
          class_id TEXT NOT NULL,
          section_id TEXT NOT NULL,
          section_label TEXT NOT NULL,
          attendance_date TEXT NOT NULL,
          entries_json TEXT NOT NULL,
          sync_state TEXT NOT NULL,
          last_error TEXT,
          conflicts_json TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return sqliteDbPromise;
}

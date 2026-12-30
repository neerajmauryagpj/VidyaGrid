import { attendanceService } from '@/services/api';
import { createIdempotencyKey } from '@/utils/format';
import type { AttendanceStatus } from '@/types/database';
import { getOfflineSqliteDb } from './sqliteAdapter';

export type SyncState = 'local' | 'pending' | 'synced' | 'conflict' | 'failed';

export interface AttendanceDraftEntry {
  enrollment_id: string;
  student_name: string;
  status: AttendanceStatus;
  remarks?: string;
  base_version?: number;
}

export interface AttendanceDraft {
  id: string;
  idempotency_key: string;
  session_id: string;
  class_id: string;
  section_id: string | null;
  section_label: string;
  attendance_date: string;
  entries: AttendanceDraftEntry[];
  sync_state: SyncState;
  last_error: string | null;
  conflicts_json: string | null;
  created_at: string;
  updated_at: string;
}

// In-memory fallback for web / tests where SQLite native module isn't available
const memoryDrafts = new Map<string, AttendanceDraft>();

async function getDb() {
  return getOfflineSqliteDb();
}

export const offlineAttendanceQueue = {
  async saveDraft(input: {
    session_id: string;
    class_id: string;
    section_id?: string | null;
    section_label: string;
    attendance_date: string;
    entries: AttendanceDraftEntry[];
  }): Promise<AttendanceDraft> {
    const now = new Date().toISOString();
    const normalizedSection = input.section_id || null;
    const id = `${normalizedSection ?? `class-${input.class_id}`}:${input.attendance_date}`;
    const draft: AttendanceDraft = {
      id,
      idempotency_key: createIdempotencyKey('att'),
      session_id: input.session_id,
      class_id: input.class_id,
      section_id: normalizedSection,
      section_label: input.section_label,
      attendance_date: input.attendance_date,
      entries: input.entries,
      sync_state: 'pending',
      last_error: null,
      conflicts_json: null,
      created_at: now,
      updated_at: now,
    };

    const db = await getDb();
    if (!db) {
      memoryDrafts.set(id, draft);
      return draft;
    }

    await db.runAsync(
      `INSERT INTO attendance_drafts
        (id, idempotency_key, session_id, class_id, section_id, section_label, attendance_date, entries_json, sync_state, last_error, conflicts_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         idempotency_key = excluded.idempotency_key,
         entries_json = excluded.entries_json,
         sync_state = 'pending',
         last_error = NULL,
         conflicts_json = NULL,
         updated_at = excluded.updated_at`,
      [
        draft.id,
        draft.idempotency_key,
        draft.session_id,
        draft.class_id,
        draft.section_id ?? '',
        draft.section_label,
        draft.attendance_date,
        JSON.stringify(draft.entries),
        draft.sync_state,
        null,
        null,
        draft.created_at,
        draft.updated_at,
      ]
    );
    return draft;
  },

  async listDrafts(): Promise<AttendanceDraft[]> {
    const db = await getDb();
    if (!db) {
      return Array.from(memoryDrafts.values()).sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at)
      );
    }
    const rows = await db.getAllAsync<{
      id: string;
      idempotency_key: string;
      session_id: string;
      class_id: string;
      section_id: string;
      section_label: string;
      attendance_date: string;
      entries_json: string;
      sync_state: SyncState;
      last_error: string | null;
      conflicts_json: string | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM attendance_drafts ORDER BY updated_at DESC');

    return rows.map((r) => ({
      id: r.id,
      idempotency_key: r.idempotency_key,
      session_id: r.session_id,
      class_id: r.class_id,
      section_id: r.section_id || null,
      section_label: r.section_label,
      attendance_date: r.attendance_date,
      entries: JSON.parse(r.entries_json) as AttendanceDraftEntry[],
      sync_state: r.sync_state,
      last_error: r.last_error,
      conflicts_json: r.conflicts_json,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async updateState(
    id: string,
    state: SyncState,
    lastError: string | null = null,
    conflictsJson: string | null = null
  ): Promise<void> {
    const now = new Date().toISOString();
    const db = await getDb();
    if (!db) {
      const existing = memoryDrafts.get(id);
      if (existing) {
        memoryDrafts.set(id, {
          ...existing,
          sync_state: state,
          last_error: lastError,
          conflicts_json: conflictsJson,
          updated_at: now,
        });
      }
      return;
    }
    await db.runAsync(
      'UPDATE attendance_drafts SET sync_state = ?, last_error = ?, conflicts_json = ?, updated_at = ? WHERE id = ?',
      [state, lastError, conflictsJson, now, id]
    );
  },

  async syncPending(): Promise<{ synced: number; conflicts: number; failed: number }> {
    const drafts = await this.listDrafts();
    const pending = drafts.filter((d) => d.sync_state === 'pending' || d.sync_state === 'failed');
    let synced = 0;
    let conflicts = 0;
    let failed = 0;

    for (const draft of pending) {
      try {
        const res = await attendanceService.markAttendance({
          session_id: draft.session_id,
          class_id: draft.class_id,
          section_id: draft.section_id || null,
          attendance_date: draft.attendance_date,
          entries: draft.entries.map((e) => ({
            enrollment_id: e.enrollment_id,
            status: e.status,
            remarks: e.remarks,
            base_version: e.base_version,
          })),
          idempotency_key: draft.idempotency_key,
        });

        if (res.status === 'partial_conflict' && res.conflicts.length > 0) {
          await this.updateState(draft.id, 'conflict', 'Server has newer edits', JSON.stringify(res.conflicts));
          conflicts += 1;
        } else {
          await this.updateState(draft.id, 'synced', null, null);
          synced += 1;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed';
        await this.updateState(draft.id, 'failed', msg, null);
        failed += 1;
      }
    }
    return { synced, conflicts, failed };
  },
};

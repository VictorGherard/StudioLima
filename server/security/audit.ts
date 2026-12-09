import crypto from 'node:crypto';
import type { DbPool } from '../db/database.js';

export interface AuditEntryInput {
  actorUserId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  unit?: string;
  summary: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export async function recordAuditLog(pool: DbPool, entry: AuditEntryInput): Promise<void> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await pool.query(
    `INSERT INTO audit_logs (
      id, actor_user_id, actor_name, actor_role, action,
      entity_type, entity_id, unit, summary, details_json, ip_address, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      id,
      entry.actorUserId ?? null,
      entry.actorName,
      entry.actorRole,
      entry.action,
      entry.entityType,
      entry.entityId ?? '',
      entry.unit ?? '',
      entry.summary,
      JSON.stringify(entry.details ?? {}),
      entry.ipAddress ?? '',
      createdAt
    ]
  );
}
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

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

export function recordAuditLog(db: DatabaseSync, entry: AuditEntryInput): void {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO audit_logs (
      id, actor_user_id, actor_name, actor_role, action,
      entity_type, entity_id, unit, summary, details_json, ip_address, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
  );
}

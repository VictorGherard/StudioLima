import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { ALL_UNITS, type AppConfig, type UnitCode } from '../config.js';
import {
  authenticateMiddleware,
  buildUnitInClause,
  getClientIp,
  requireRole,
  resolveQueryUnits,
} from '../security/auth.js';
import { recordAuditLog } from '../security/audit.js';

export function createDashboardRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(db, config), requireRole('DONO'));

  router.get('/', (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : 'ALL';
      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);
      const today = new Date().toISOString().slice(0, 10);

      const clientStats = db
        .prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active_count FROM clients WHERE unit IN ${inSql}`)
        .get(...unitParams) as { total: number; active_count: number | null };

      const apptToday = db
        .prepare(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN status = 'PRESENTE' THEN 1 ELSE 0 END) AS present_count
           FROM appointments WHERE unit IN ${inSql} AND date = ?`
        )
        .get(...unitParams, today) as { total: number; present_count: number | null };

      const apptAll = db
        .prepare(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN status = 'PRESENTE' THEN 1 ELSE 0 END) AS present_count,
                  SUM(CASE WHEN status = 'FALTA' THEN 1 ELSE 0 END) AS absent_count,
                  SUM(CASE WHEN status = 'CANCELADO' THEN 1 ELSE 0 END) AS cancelled_count
           FROM appointments WHERE unit IN ${inSql}`
        )
        .get(...unitParams) as {
        total: number;
        present_count: number | null;
        absent_count: number | null;
        cancelled_count: number | null;
      };

      const paymentRows = db
        .prepare(`SELECT unit, amount_cents, status FROM payments WHERE unit IN ${inSql}`)
        .all(...unitParams) as Array<{ unit: UnitCode; amount_cents: number; status: string }>;

      let paidCents = 0;
      let pendingCents = 0;
      for (const p of paymentRows) {
        if (p.status === 'PAGO') paidCents += p.amount_cents;
        if (p.status === 'PENDENTE') pendingCents += p.amount_cents;
      }

      const unitBreakdown = ALL_UNITS.map((u) => {
        const cCount = (
          db.prepare('SELECT COUNT(*) AS cnt FROM clients WHERE unit = ? AND active = 1').get(u) as {
            cnt: number;
          }
        ).cnt;
        const aCount = (
          db.prepare('SELECT COUNT(*) AS cnt FROM appointments WHERE unit = ?').get(u) as {
            cnt: number;
          }
        ).cnt;
        const pSum = (
          db
            .prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payments WHERE unit = ? AND status = 'PAGO'")
            .get(u) as { total: number }
        ).total;
        return { unit: u, activeClients: cCount, appointments: aCount, paidCents: pSum };
      });

      const recentLogs = db
        .prepare(
          `SELECT id, actor_name, actor_role, action, entity_type, unit, summary, created_at
           FROM audit_logs ORDER BY created_at DESC LIMIT 8`
        )
        .all();

      res.json({
        summary: {
          activeClients: clientStats.active_count ?? 0,
          totalClients: clientStats.total,
          appointmentsToday: apptToday.total,
          presentToday: apptToday.present_count ?? 0,
          totalAppointments: apptAll.total,
          presentTotal: apptAll.present_count ?? 0,
          absentTotal: apptAll.absent_count ?? 0,
          cancelledTotal: apptAll.cancelled_count ?? 0,
          paidCents,
          pendingCents,
        },
        unitBreakdown,
        recentLogs,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createAuditRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(db, config), requireRole('DONO'));

  router.get('/', (req, res) => {
    const unit = typeof req.query.unit === 'string' ? req.query.unit : '';
    const action = typeof req.query.action === 'string' ? req.query.action : '';
    const actorUserId = typeof req.query.actorUserId === 'string' ? req.query.actorUserId : '';
    const limit = Math.min(250, Math.max(10, Number(req.query.limit ?? 100) || 100));

    let sql = `
      SELECT id, actor_user_id, actor_name, actor_role, action, entity_type, entity_id,
             unit, summary, details_json, ip_address, created_at
      FROM audit_logs
      WHERE 1=1
    `;
    const params: Array<string | number> = [];

    if (unit && unit !== 'ALL') {
      sql += ' AND unit LIKE ?';
      params.push(`%${unit}%`);
    }
    if (action) {
      sql += ' AND action = ?';
      params.push(action);
    }
    if (actorUserId) {
      sql += ' AND actor_user_id = ?';
      params.push(actorUserId);
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(limit);

    const logs = db.prepare(sql).all(...params);
    res.json({ logs });
  });

  return router;
}

const settingsUpdateSchema = z.object({
  clinic_name: z.string().trim().min(2).optional(),
  idle_timeout_minutes: z.coerce.number().int().min(1).max(240).optional(),
  lafaiete_address: z.string().trim().min(2).optional(),
  monsenhor_address: z.string().trim().min(2).optional(),
  clinic_phone: z.string().trim().min(5).optional(),
  lgpd_dpo_contact: z.string().trim().min(3).optional(),
  lgpd_retention_years: z.coerce.number().int().min(1).max(30).optional(),
});

export function createSettingsRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(db, config), requireRole('DONO'));

  router.get('/', (_req, res) => {
    const rows = db.prepare('SELECT key, value, updated_at FROM settings').all() as Array<{
      key: string;
      value: string;
      updated_at: string;
    }>;
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    res.json({ settings });
  });

  router.put('/', (req, res) => {
    const parsed = settingsUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Configurações inválidas.' });
      return;
    }

    const now = new Date().toISOString();
    const stmt = db.prepare(
      'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
    );

    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) {
        stmt.run(k, String(v), now);
      }
    }

    const actor = req.actor!;
    recordAuditLog(db, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'SETTINGS_UPDATE',
      entityType: 'SETTINGS',
      unit: 'ALL',
      summary: `${actor.name} atualizou as configurações do sistema.`,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });

    const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
      key: string;
      value: string;
    }>;
    res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
  });

  return router;
}

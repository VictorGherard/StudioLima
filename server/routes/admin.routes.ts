import { Router } from 'express';
import type { DbPool } from '../db/database.js';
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

export function createDashboardRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(pool, config), requireRole('DONO'));

  router.get('/', async (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : 'ALL';
      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);
      const today = new Date().toISOString().slice(0, 10);

      const clientStatsResult = await pool.query(
        `SELECT COUNT(*) AS total, SUM(CASE WHEN active = true THEN 1 ELSE 0 END) AS active_count FROM clients WHERE unit IN ${inSql}`,
        unitParams
      );
      const clientStats = clientStatsResult.rows[0] as { total: number; active_count: number | null };

      const apptTodayResult = await pool.query(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'PRESENTE' THEN 1 ELSE 0 END) AS present_count
         FROM appointments WHERE unit IN ${inSql} AND date = $${unitParams.length + 1}`,
        [...unitParams, today]
      );
      const apptToday = apptTodayResult.rows[0] as { total: number; present_count: number | null };

      const apptAllResult = await pool.query(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'PRESENTE' THEN 1 ELSE 0 END) AS present_count,
                SUM(CASE WHEN status = 'FALTA' THEN 1 ELSE 0 END) AS absent_count,
                SUM(CASE WHEN status = 'CANCELADO' THEN 1 ELSE 0 END) AS cancelled_count
         FROM appointments WHERE unit IN ${inSql}`,
        unitParams
      );
      const apptAll = apptAllResult.rows[0] as {
        total: number;
        present_count: number | null;
        absent_count: number | null;
        cancelled_count: number | null;
      };

      const paymentRowsResult = await pool.query(
        `SELECT unit, amount_cents, status FROM payments WHERE unit IN ${inSql}`,
        unitParams
      );
      const paymentRows = paymentRowsResult.rows as Array<{ unit: UnitCode; amount_cents: number; status: string }>;

      let paidCents = 0;
      let pendingCents = 0;
      for (const p of paymentRows) {
        if (p.status === 'PAGO') paidCents += p.amount_cents;
        if (p.status === 'PENDENTE') pendingCents += p.amount_cents;
      }

      const unitBreakdown = await Promise.all(
        ALL_UNITS.map(async (u) => {
          const cCountResult = await pool.query(
            'SELECT COUNT(*) AS cnt FROM clients WHERE unit = $1 AND active = true',
            [u]
          );
          const aCountResult = await pool.query(
            'SELECT COUNT(*) AS cnt FROM appointments WHERE unit = $1',
            [u]
          );
          const pSumResult = await pool.query(
            "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payments WHERE unit = $1 AND status = 'PAGO'",
            [u]
          );
          const cCount = cCountResult.rows[0] as { cnt: number };
          const aCount = aCountResult.rows[0] as { cnt: number };
          const pSum = pSumResult.rows[0] as { total: number };
          return { unit: u, activeClients: cCount.cnt, appointments: aCount.cnt, paidCents: pSum.total };
        })
      );

      const recentLogsResult = await pool.query(
        `SELECT id, actor_name, actor_role, action, entity_type, unit, summary, created_at
         FROM audit_logs ORDER BY created_at DESC LIMIT 8`
      );
      const recentLogs = recentLogsResult.rows;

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

export function createAuditRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(pool, config), requireRole('DONO'));

  router.get('/', async (req, res) => {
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
      params.push(`%${unit}%`);
      sql += ' AND unit LIKE $' + params.length;
    }
    if (action) {
      params.push(action);
      sql += ' AND action = $' + params.length;
    }
    if (actorUserId) {
      params.push(actorUserId);
      sql += ' AND actor_user_id = $' + params.length;
    }

    params.push(limit);
    sql += ' ORDER BY created_at DESC LIMIT $' + params.length;

    const logsResult = await pool.query(sql, params);
    const logs = logsResult.rows;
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

export function createSettingsRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(pool, config), requireRole('DONO'));

  router.get('/', async (_req, res) => {
    const rowsResult = await pool.query('SELECT key, value, updated_at FROM settings');
    const rows = rowsResult.rows as Array<{
      key: string;
      value: string;
      updated_at: string;
    }>;
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    res.json({ settings });
  });

  router.put('/', async (req, res) => {
    const parsed = settingsUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Configurações inválidas.' });
      return;
    }

    const now = new Date().toISOString();

    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) {
        await pool.query(
          'INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = $3',
          [k, String(v), now]
        );
      }
    }

    const actor = req.actor!;
    await recordAuditLog(pool, {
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

    const rowsResult = await pool.query('SELECT key, value FROM settings');
    const rows = rowsResult.rows as Array<{
      key: string;
      value: string;
    }>;
    res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
  });

  return router;
}
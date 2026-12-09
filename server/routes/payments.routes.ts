import crypto from 'node:crypto';
import { Router } from 'express';
import type { DbPool } from '../db/database.js';
import { z } from 'zod';
import { ALL_UNITS, type AppConfig, type UnitCode } from '../config.js';
import {
  assertUnitAccess,
  authenticateMiddleware,
  buildUnitInClause,
  getClientIp,
  HttpError,
  requireRole,
  resolveQueryUnits,
} from '../security/auth.js';
import { recordAuditLog } from '../security/audit.js';

const unitSchema = z.enum(['LAFAIETE', 'MONSENHOR']);
const methodSchema = z.enum([
  'PIX',
  'CARTAO_CREDITO',
  'CARTAO_DEBITO',
  'DINHEIRO',
  'TRANSFERENCIA',
]);
const paymentStatusSchema = z.enum(['PAGO', 'PENDENTE', 'ESTORNADO']);

const createPaymentSchema = z.object({
  unit: unitSchema,
  clientId: z.string().trim().min(1, 'Selecione o cliente.'),
  appointmentId: z.string().trim().optional().nullable(),
  description: z.string().trim().min(2, 'Informe a descrição do pagamento.'),
  amountCents: z.number().int().positive('Valor deve ser maior que zero.'),
  method: methodSchema,
  status: paymentStatusSchema.default('PAGO'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de vencimento inválida.'),
  paidAt: z.string().optional().default(''),
  referenceMonth: z.string().regex(/^\d{4}-\d{2}$/).or(z.literal('')).optional().default(''),
  isMonthlyFee: z.boolean().optional().default(false),
});

const generateMonthlySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Mês inválido (AAAA-MM).'),
  unit: z.enum(['LAFAIETE', 'MONSENHOR', 'ALL']).optional(),
});

const payMonthlySchema = z.object({
  clientId: z.string().trim().min(1, 'Cliente obrigatório.'),
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Mês inválido (AAAA-MM).'),
  amountCents: z.number().int().positive('Valor deve ser maior que zero.'),
  method: methodSchema,
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  planName: z.string().trim().max(120).optional(),
  billingDay: z.number().int().min(1).max(31).optional(),
  savePlanAsDefault: z.boolean().optional().default(false),
});

const updateClientPlanSchema = z.object({
  planName: z.string().trim().max(120),
  monthlyFeeCents: z.number().int().min(0),
  billingDay: z.number().int().min(1).max(31),
});

function buildDueDateForMonth(month: string, billingDay: number): string {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const mon = Number(mStr);
  const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const safeDay = Math.max(1, Math.min(daysInMonth, billingDay || 10));
  return `${month}-${String(safeDay).padStart(2, '0')}`;
}

function formatMonthLabelPt(month: string): string {
  const [y, m] = month.split('-');
  return `${m}/${y}`;
}

const updatePaymentSchema = z.object({
  unit: unitSchema.optional(),
  description: z.string().trim().min(2).optional(),
  amountCents: z.number().int().positive().optional(),
  method: methodSchema.optional(),
  status: paymentStatusSchema.optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paidAt: z.string().optional(),
});

function summarizePayments(
  rows: Array<{ unit: UnitCode; amount_cents: number; status: string }>
) {
  let paidCents = 0;
  let pendingCents = 0;
  let refundedCents = 0;
  for (const r of rows) {
    if (r.status === 'PAGO') paidCents += r.amount_cents;
    else if (r.status === 'PENDENTE') pendingCents += r.amount_cents;
    else if (r.status === 'ESTORNADO') refundedCents += r.amount_cents;
  }
  return {
    paidCents,
    pendingCents,
    refundedCents,
    totalCount: rows.length,
  };
}

export function createPaymentsRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();

  // Unit-scoped access for DONO and INSTRUTOR; financial reports & deletions remain DONO-only
  router.use(authenticateMiddleware(pool, config));

  router.get('/', async (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : 'ALL';
      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);

      const status = typeof req.query.status === 'string' ? req.query.status : '';
      const from = typeof req.query.from === 'string' ? req.query.from : '';
      const to = typeof req.query.to === 'string' ? req.query.to : '';

      let query = `
        SELECT p.id, p.unit, p.client_id, c.name AS client_name, p.appointment_id,
               p.description, p.amount_cents, p.method, p.status, p.due_date, p.paid_at,
               p.created_at, p.updated_at
        FROM payments p
        JOIN clients c ON c.id = p.client_id
        WHERE p.unit IN ${inSql}
      `;
      const params: string[] = [...unitParams];

      if (status) {
        params.push(status);
        query += ` AND p.status = $${params.length}`;
      }
      if (from) {
        params.push(from);
        query += ` AND p.due_date >= $${params.length}`;
      }
      if (to) {
        params.push(to);
        query += ` AND p.due_date <= $${params.length}`;
      }

      query += ' ORDER BY p.due_date DESC, p.created_at DESC';

      const rowsResult = await pool.query(query, params);
      const rows = rowsResult.rows as Array<{
        id: string;
        unit: UnitCode;
        client_id: string;
        client_name: string;
        appointment_id: string | null;
        description: string;
        amount_cents: number;
        method: string;
        status: string;
        due_date: string;
        paid_at: string | null;
        created_at: string;
        updated_at: string;
      }>;

      let report: {
        consolidated: ReturnType<typeof summarizePayments>;
        byUnit: Record<string, ReturnType<typeof summarizePayments>>;
      } | null = null;

      if (actor.role === 'DONO') {
        let reportSql = 'SELECT unit, amount_cents, status FROM payments WHERE 1=1';
        const reportParams: string[] = [];
        if (from) {
          reportParams.push(from);
          reportSql += ` AND due_date >= $${reportParams.length}`;
        }
        if (to) {
          reportParams.push(to);
          reportSql += ` AND due_date <= $${reportParams.length}`;
        }
        const allUnitRowsResult = await pool.query(reportSql, reportParams);
        const allUnitRows = allUnitRowsResult.rows as Array<{
          unit: UnitCode;
          amount_cents: number;
          status: string;
        }>;

        const byUnit = Object.fromEntries(
          ALL_UNITS.map((u) => [u, summarizePayments(allUnitRows.filter((r) => r.unit === u))])
        );

        report = {
          consolidated: summarizePayments(allUnitRows),
          byUnit,
        };
      }

      res.json({
        payments: rows.map((r) => ({
          id: r.id,
          unit: r.unit,
          clientId: r.client_id,
          clientName: r.client_name,
          appointmentId: r.appointment_id,
          description: r.description,
          amountCents: r.amount_cents,
          method: r.method,
          status: r.status,
          dueDate: r.due_date,
          paidAt: r.paid_at ?? '',
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        })),
        report,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const data = parsed.data;
      assertUnitAccess(actor, data.unit);

      if (actor.role !== 'DONO' && data.status === 'ESTORNADO') {
        throw new HttpError(403, 'Apenas o DONO pode registrar estorno.', 'FORBIDDEN_ROLE');
      }

      const clientResult = await pool.query(
        'SELECT id, unit, name FROM clients WHERE id = $1',
        [data.clientId]
      );
      const client = clientResult.rows[0] as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'CLIENT_NOT_FOUND');
      }
      assertUnitAccess(actor, client.unit);
      if (client.unit !== data.unit) {
        throw new HttpError(400, 'Cliente pertence a outra unidade.', 'UNIT_MISMATCH');
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const paidAt: string | null =
        data.status === 'PAGO' ? data.paidAt || now.slice(0, 10) : null;

      await pool.query(
        `INSERT INTO payments (
          id, unit, client_id, appointment_id, description, amount_cents, method, status,
          due_date, paid_at, reference_month, is_monthly_fee, created_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          id,
          data.unit,
          data.clientId,
          data.appointmentId ?? null,
          data.description,
          data.amountCents,
          data.method,
          data.status,
          data.dueDate,
          paidAt,
          data.referenceMonth,
          data.isMonthlyFee,
          actor.userId,
          now,
          now,
        ]
      );

      await recordAuditLog(pool, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'PAYMENT_CREATE',
        entityType: 'PAYMENT',
        entityId: id,
        unit: data.unit,
        summary: `Pagamento registrado (${data.status}): ${data.description} — R$ ${(data.amountCents / 100).toFixed(2)} (${client.name}, ${data.unit}).`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  // Monthly membership control (unit-scoped; financial totals only for DONO)
  router.get('/monthly', async (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : 'ALL';
      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);

      const rawMonth =
        typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : new Date().toISOString().slice(0, 7);
      const today = new Date().toISOString().slice(0, 10);

      const clientsResult = await pool.query(
        `SELECT id, unit, name, phone, plan_name, monthly_fee_cents, billing_day
         FROM clients
         WHERE unit IN ${inSql} AND active = true AND lgpd_anonymized = false
         ORDER BY billing_day ASC, name ASC`,
        unitParams
      );
      const clients = clientsResult.rows as Array<{
        id: string;
        unit: UnitCode;
        name: string;
        phone: string;
        plan_name: string;
        monthly_fee_cents: number;
        billing_day: number;
      }>;

      const monthPaymentsResult = await pool.query(
        `SELECT id, client_id, unit, description, amount_cents, method, status, due_date, paid_at
         FROM payments
         WHERE unit IN ${inSql} AND is_monthly_fee = true AND reference_month = $${unitParams.length + 1}
         ORDER BY updated_at DESC`,
        [...unitParams, rawMonth]
      );
      const monthPayments = monthPaymentsResult.rows as Array<{
        id: string;
        client_id: string;
        unit: UnitCode;
        description: string;
        amount_cents: number;
        method: string;
        status: string;
        due_date: string;
        paid_at: string | null;
      }>;

      const paymentByClient = new Map<string, (typeof monthPayments)[number]>();
      for (const p of monthPayments) {
        if (!paymentByClient.has(p.client_id)) {
          paymentByClient.set(p.client_id, p);
        }
      }

      let paidCount = 0;
      let pendingCount = 0;
      let overdueCount = 0;
      let unbilledCount = 0;
      let paidCents = 0;
      let pendingCents = 0;
      let expectedCents = 0;

      const items = clients.map((c) => {
        const pay = paymentByClient.get(c.id);
        const dueDate = pay?.due_date || buildDueDateForMonth(rawMonth, c.billing_day);
        const amountCents = pay ? pay.amount_cents : c.monthly_fee_cents;

        let computedStatus: 'PAGO' | 'PENDENTE' | 'ATRASADO' | 'SEM_LANCAMENTO';
        if (pay?.status === 'PAGO') {
          computedStatus = 'PAGO';
          paidCount += 1;
          paidCents += amountCents;
          expectedCents += amountCents;
        } else if (pay?.status === 'PENDENTE') {
          if (dueDate < today) {
            computedStatus = 'ATRASADO';
            overdueCount += 1;
          } else {
            computedStatus = 'PENDENTE';
            pendingCount += 1;
          }
          pendingCents += amountCents;
          expectedCents += amountCents;
        } else if (pay?.status === 'ESTORNADO') {
          computedStatus = 'PENDENTE';
          pendingCount += 1;
          pendingCents += amountCents;
          expectedCents += amountCents;
        } else {
          computedStatus = 'SEM_LANCAMENTO';
          unbilledCount += 1;
          expectedCents += c.monthly_fee_cents;
        }

        return {
          clientId: c.id,
          clientName: c.name,
          clientPhone: c.phone,
          unit: c.unit,
          planName: c.plan_name,
          monthlyFeeCents: c.monthly_fee_cents,
          billingDay: c.billing_day,
          paymentId: pay?.id ?? null,
          paymentStatus: pay?.status ?? null,
          computedStatus,
          amountCents,
          method: pay?.method ?? 'PIX',
          dueDate,
          paidAt: pay?.paid_at ?? '',
          description: pay?.description ?? '',
        };
      });

      res.json({
        month: rawMonth,
        items,
        counts: {
          total: items.length,
          paid: paidCount,
          pending: pendingCount,
          overdue: overdueCount,
          unbilled: unbilledCount,
        },
        totals:
          actor.role === 'DONO'
            ? { paidCents, pendingCents, expectedCents }
            : null,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/monthly/generate', async (req, res, next) => {
    try {
      const parsed = generateMonthlySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const { month, unit } = parsed.data;
      const units = resolveQueryUnits(actor, unit ?? 'ALL');
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);

      const clientsResult = await pool.query(
        `SELECT id, unit, name, plan_name, monthly_fee_cents, billing_day
         FROM clients
         WHERE unit IN ${inSql} AND active = true AND lgpd_anonymized = false AND monthly_fee_cents > 0`,
        unitParams
      );
      const clients = clientsResult.rows as Array<{
        id: string;
        unit: UnitCode;
        name: string;
        plan_name: string;
        monthly_fee_cents: number;
        billing_day: number;
      }>;

      const existingRowsResult = await pool.query(
        `SELECT client_id FROM payments
         WHERE unit IN ${inSql} AND is_monthly_fee = true AND reference_month = $${unitParams.length + 1}`,
        [...unitParams, month]
      );
      const existingRows = existingRowsResult.rows as Array<{ client_id: string }>;
      const existingSet = new Set(existingRows.map((r) => r.client_id));

      const toCreate = clients.filter((c) => !existingSet.has(c.id));
      const now = new Date().toISOString();
      const monthLabel = formatMonthLabelPt(month);

      await pool.query('BEGIN');
      try {
        for (const c of toCreate) {
          const desc = `Mensalidade ${monthLabel}${c.plan_name ? ` — ${c.plan_name}` : ''}`;
          const dueDate = buildDueDateForMonth(month, c.billing_day);
          await pool.query(
            `INSERT INTO payments (
              id, unit, client_id, appointment_id, description, amount_cents, method, status,
              due_date, paid_at, reference_month, is_monthly_fee, created_by, created_at, updated_at
            ) VALUES ($1, $2, $3, NULL, $4, $5, 'PIX', 'PENDENTE', $6, NULL, $7, true, $8, $9, $10)`,
            [
              crypto.randomUUID(),
              c.unit,
              c.id,
              desc,
              c.monthly_fee_cents,
              dueDate,
              month,
              actor.userId,
              now,
              now,
            ]
          );
        }
        await pool.query('COMMIT');
      } catch (err) {
        await pool.query('ROLLBACK');
        throw err;
      }

      if (toCreate.length > 0) {
        await recordAuditLog(pool, {
          actorUserId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          action: 'MONTHLY_FEES_GENERATED',
          entityType: 'PAYMENT',
          unit: units.join(','),
          summary: `${toCreate.length} mensalidade(s) gerada(s) para ${monthLabel}.`,
          ipAddress: getClientIp(req),
        });
      }

      res.status(201).json({ createdCount: toCreate.length, month });
    } catch (err) {
      next(err);
    }
  });

  router.post('/monthly/pay', async (req, res, next) => {
    try {
      const parsed = payMonthlySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const data = parsed.data;
      const clientResult = await pool.query(
        'SELECT id, unit, name, plan_name, billing_day FROM clients WHERE id = $1',
        [data.clientId]
      );
      const client = clientResult.rows[0] as
        | { id: string; unit: UnitCode; name: string; plan_name: string; billing_day: number }
        | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'CLIENT_NOT_FOUND');
      }
      assertUnitAccess(actor, client.unit);

      const now = new Date().toISOString();
      const paidAt = data.paidAt || now.slice(0, 10);
      const effectivePlan = data.planName ?? client.plan_name;
      const effectiveBillingDay = data.billingDay ?? client.billing_day;

      if (data.savePlanAsDefault) {
        await pool.query(
          `UPDATE clients SET plan_name = $1, monthly_fee_cents = $2, billing_day = $3, updated_at = $4
           WHERE id = $5 AND unit = $6`,
          [effectivePlan, data.amountCents, effectiveBillingDay, now, client.id, client.unit]
        );
      }

      const existingPaymentResult = await pool.query(
        `SELECT id FROM payments
         WHERE client_id = $1 AND unit = $2 AND is_monthly_fee = true AND reference_month = $3
         ORDER BY updated_at DESC LIMIT 1`,
        [client.id, client.unit, data.month]
      );
      const existingPayment = existingPaymentResult.rows[0] as { id: string } | undefined;

      const monthLabel = formatMonthLabelPt(data.month);
      const description = `Mensalidade ${monthLabel}${effectivePlan ? ` — ${effectivePlan}` : ''}`;

      let paymentId: string;
      if (existingPayment) {
        paymentId = existingPayment.id;
        await pool.query(
          `UPDATE payments
           SET description = $1, amount_cents = $2, method = $3, status = 'PAGO', paid_at = $4, updated_at = $5
           WHERE id = $6 AND unit = $7`,
          [description, data.amountCents, data.method, paidAt, now, paymentId, client.unit]
        );

        await recordAuditLog(pool, {
          actorUserId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          action: 'PAYMENT_UPDATE',
          entityType: 'PAYMENT',
          entityId: paymentId,
          unit: client.unit,
          summary: `Mensalidade ${monthLabel} baixada como PAGO: ${client.name} — R$ ${(data.amountCents / 100).toFixed(2)} (${data.method}).`,
          ipAddress: getClientIp(req),
        });
      } else {
        paymentId = crypto.randomUUID();
        const dueDate = buildDueDateForMonth(data.month, effectiveBillingDay);
        await pool.query(
          `INSERT INTO payments (
            id, unit, client_id, appointment_id, description, amount_cents, method, status,
            due_date, paid_at, reference_month, is_monthly_fee, created_by, created_at, updated_at
          ) VALUES ($1, $2, $3, NULL, $4, $5, $6, 'PAGO', $7, $8, $9, true, $10, $11, $12)`,
          [
            paymentId,
            client.unit,
            client.id,
            description,
            data.amountCents,
            data.method,
            dueDate,
            paidAt,
            data.month,
            actor.userId,
            now,
            now,
          ]
        );

        await recordAuditLog(pool, {
          actorUserId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          action: 'PAYMENT_CREATE',
          entityType: 'PAYMENT',
          entityId: paymentId,
          unit: client.unit,
          summary: `Mensalidade ${monthLabel} registrada (PAGO): ${client.name} — R$ ${(data.amountCents / 100).toFixed(2)} (${data.method}).`,
          ipAddress: getClientIp(req),
        });
      }

      res.json({ id: paymentId, ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/monthly/plan/:clientId', async (req, res, next) => {
    try {
      const parsed = updateClientPlanSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const clientResult = await pool.query(
        'SELECT id, unit, name FROM clients WHERE id = $1',
        [req.params.clientId]
      );
      const client = clientResult.rows[0] as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'CLIENT_NOT_FOUND');
      }
      assertUnitAccess(actor, client.unit);

      const now = new Date().toISOString();
      await pool.query(
        `UPDATE clients
         SET plan_name = $1, monthly_fee_cents = $2, billing_day = $3, updated_at = $4
         WHERE id = $5 AND unit = $6`,
        [
          parsed.data.planName,
          parsed.data.monthlyFeeCents,
          parsed.data.billingDay,
          now,
          client.id,
          client.unit,
        ]
      );

      await recordAuditLog(pool, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CLIENT_PLAN_UPDATE',
        entityType: 'CLIENT',
        entityId: client.id,
        unit: client.unit,
        summary: `Plano mensal atualizado para ${client.name}: ${parsed.data.planName || 'Padrão'} (R$ ${(parsed.data.monthlyFeeCents / 100).toFixed(2)}, dia ${parsed.data.billingDay}).`,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updatePaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const existingResult = await pool.query(
        `SELECT p.*, c.name AS client_name
         FROM payments p
         JOIN clients c ON c.id = p.client_id
         WHERE p.id = $1`,
        [req.params.id]
      );
      const existing = existingResult.rows[0] as
        | {
            id: string;
            unit: UnitCode;
            client_name: string;
            description: string;
            amount_cents: number;
            method: string;
            status: string;
            due_date: string;
            paid_at: string | null;
          }
        | undefined;

      if (!existing) {
        throw new HttpError(404, 'Pagamento não encontrado.', 'NOT_FOUND');
      }

      const actor = req.actor!;
      assertUnitAccess(actor, existing.unit);
      if (parsed.data.unit) {
        assertUnitAccess(actor, parsed.data.unit);
      }
      if (actor.role !== 'DONO' && parsed.data.status === 'ESTORNADO') {
        throw new HttpError(403, 'Apenas o DONO pode estornar pagamentos.', 'FORBIDDEN_ROLE');
      }

      const nextStatus = parsed.data.status ?? existing.status;
      const nextPaidAt: string | null =
        parsed.data.paidAt !== undefined
          ? parsed.data.paidAt || null
          : nextStatus === 'PAGO' && !existing.paid_at
            ? new Date().toISOString().slice(0, 10)
            : nextStatus !== 'PAGO'
              ? null
              : existing.paid_at;

      const now = new Date().toISOString();
      await pool.query(
        `UPDATE payments
         SET unit = $1, description = $2, amount_cents = $3, method = $4, status = $5, due_date = $6, paid_at = $7, updated_at = $8
         WHERE id = $9 AND unit = $10`,
        [
          parsed.data.unit ?? existing.unit,
          parsed.data.description ?? existing.description,
          parsed.data.amountCents ?? existing.amount_cents,
          parsed.data.method ?? existing.method,
          nextStatus,
          parsed.data.dueDate ?? existing.due_date,
          nextPaidAt,
          now,
          existing.id,
          existing.unit,
        ]
      );

      await recordAuditLog(pool, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'PAYMENT_UPDATE',
        entityType: 'PAYMENT',
        entityId: existing.id,
        unit: parsed.data.unit ?? existing.unit,
        summary: `Pagamento atualizado (${nextStatus}): ${parsed.data.description ?? existing.description} — ${existing.client_name}.`,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireRole('DONO'), async (req, res, next) => {
    try {
      const existingResult = await pool.query(
        `SELECT p.id, p.unit, p.description, p.amount_cents, c.name AS client_name
         FROM payments p
         JOIN clients c ON c.id = p.client_id
         WHERE p.id = $1`,
        [req.params.id]
      );
      const existing = existingResult.rows[0] as
        | {
            id: string;
            unit: UnitCode;
            description: string;
            amount_cents: number;
            client_name: string;
          }
        | undefined;

      if (!existing) {
        throw new HttpError(404, 'Pagamento não encontrado.', 'NOT_FOUND');
      }

      await pool.query('DELETE FROM payments WHERE id = $1', [existing.id]);

      const actor = req.actor!;
      await recordAuditLog(pool, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'PAYMENT_DELETE',
        entityType: 'PAYMENT',
        entityId: existing.id,
        unit: existing.unit,
        summary: `Pagamento excluído: ${existing.description} (R$ ${(existing.amount_cents / 100).toFixed(2)}, ${existing.client_name}).`,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
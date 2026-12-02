import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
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
});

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

export function createPaymentsRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();

  // Unit-scoped access for DONO and INSTRUTOR; financial reports & deletions remain DONO-only
  router.use(authenticateMiddleware(db, config));

  router.get('/', (req, res, next) => {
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
        query += ' AND p.status = ?';
        params.push(status);
      }
      if (from) {
        query += ' AND p.due_date >= ?';
        params.push(from);
      }
      if (to) {
        query += ' AND p.due_date <= ?';
        params.push(to);
      }

      query += ' ORDER BY p.due_date DESC, p.created_at DESC';

      const rows = db.prepare(query).all(...params) as Array<{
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
        paid_at: string;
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
          reportSql += ' AND due_date >= ?';
          reportParams.push(from);
        }
        if (to) {
          reportSql += ' AND due_date <= ?';
          reportParams.push(to);
        }
        const allUnitRows = db.prepare(reportSql).all(...reportParams) as Array<{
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
          paidAt: r.paid_at,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        })),
        report,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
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

      const client = db
        .prepare('SELECT id, unit, name FROM clients WHERE id = ?')
        .get(data.clientId) as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'CLIENT_NOT_FOUND');
      }
      assertUnitAccess(actor, client.unit);
      if (client.unit !== data.unit) {
        throw new HttpError(400, 'Cliente pertence a outra unidade.', 'UNIT_MISMATCH');
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const paidAt = data.status === 'PAGO' ? data.paidAt || now.slice(0, 10) : '';

      db.prepare(
        `INSERT INTO payments (
          id, unit, client_id, appointment_id, description, amount_cents, method, status,
          due_date, paid_at, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
        actor.userId,
        now,
        now
      );

      recordAuditLog(db, {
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

  router.patch('/:id', (req, res, next) => {
    try {
      const parsed = updatePaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const existing = db
        .prepare(
          `SELECT p.*, c.name AS client_name
           FROM payments p
           JOIN clients c ON c.id = p.client_id
           WHERE p.id = ?`
        )
        .get(req.params.id) as
        | {
            id: string;
            unit: UnitCode;
            client_name: string;
            description: string;
            amount_cents: number;
            method: string;
            status: string;
            due_date: string;
            paid_at: string;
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
      const nextPaidAt =
        parsed.data.paidAt !== undefined
          ? parsed.data.paidAt
          : nextStatus === 'PAGO' && !existing.paid_at
            ? new Date().toISOString().slice(0, 10)
            : nextStatus !== 'PAGO'
              ? ''
              : existing.paid_at;

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE payments
         SET unit = ?, description = ?, amount_cents = ?, method = ?, status = ?, due_date = ?, paid_at = ?, updated_at = ?
         WHERE id = ? AND unit = ?`
      ).run(
        parsed.data.unit ?? existing.unit,
        parsed.data.description ?? existing.description,
        parsed.data.amountCents ?? existing.amount_cents,
        parsed.data.method ?? existing.method,
        nextStatus,
        parsed.data.dueDate ?? existing.due_date,
        nextPaidAt,
        now,
        existing.id,
        existing.unit
      );

      recordAuditLog(db, {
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

  router.delete('/:id', requireRole('DONO'), (req, res, next) => {
    try {
      const existing = db
        .prepare(
          `SELECT p.id, p.unit, p.description, p.amount_cents, c.name AS client_name
           FROM payments p
           JOIN clients c ON c.id = p.client_id
           WHERE p.id = ?`
        )
        .get(req.params.id) as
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

      db.prepare('DELETE FROM payments WHERE id = ?').run(existing.id);

      const actor = req.actor!;
      recordAuditLog(db, {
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

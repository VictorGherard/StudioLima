import crypto from 'node:crypto';
import { Router } from 'express';
import type { DbPool } from '../db/database.js';
import { z } from 'zod';
import type { AppConfig, UnitCode } from '../config.js';
import {
  assertUnitAccess,
  authenticateMiddleware,
  buildUnitInClause,
  getClientIp,
  HttpError,
  parseUnitsJson,
  requireRole,
  resolveQueryUnits,
  type UserRole,
} from '../security/auth.js';
import { recordAuditLog } from '../security/audit.js';

const unitSchema = z.enum(['LAFAIETE', 'MONSENHOR']);
const statusSchema = z.enum([
  'AGENDADO',
  'CONFIRMADO',
  'PRESENTE',
  'FALTA',
  'REMARCADO',
  'CANCELADO',
]);

const recurrenceSchema = z.object({
  enabled: z.boolean().default(false),
  frequency: z.enum(['WEEKLY', 'BIWEEKLY']).default('WEEKLY'),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  weeksCount: z.number().int().min(1).max(52).optional(),
  untilDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data final inválida.').optional(),
});

const createAppointmentSchema = z.object({
  unit: unitSchema,
  clientId: z.string().trim().min(1, 'Selecione o cliente.'),
  instructorId: z.string().trim().optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida (AAAA-MM-DD).'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Horário inicial inválido (HH:MM).'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Horário final inválido (HH:MM).'),
  modality: z.string().trim().min(2, 'Informe a modalidade.'),
  status: statusSchema.optional().default('AGENDADO'),
  attendanceNote: z.string().trim().max(500).optional().default(''),
  recurrence: recurrenceSchema.optional(),
});

function parseIsoDateUtc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

function formatUtcIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Generates sorted YYYY-MM-DD dates for single or recurring appointments.
 */
function generateAppointmentDates(
  startDateIso: string,
  recurrence?: z.infer<typeof recurrenceSchema>
): string[] {
  if (!recurrence || !recurrence.enabled) {
    return [startDateIso];
  }

  const startDate = parseIsoDateUtc(startDateIso);
  const startWeekday = startDate.getUTCDay();
  const targetDays = new Set(
    recurrence.daysOfWeek && recurrence.daysOfWeek.length > 0
      ? recurrence.daysOfWeek
      : [startWeekday]
  );

  // Align to the Sunday of the start week so multi-weekday patterns (e.g. Mon+Wed) match cleanly
  const startWeekSunday = new Date(startDate);
  startWeekSunday.setUTCDate(startDate.getUTCDate() - startWeekday);

  const stepWeeks = recurrence.frequency === 'BIWEEKLY' ? 2 : 1;
  const maxWeeks = recurrence.untilDate ? 52 : (recurrence.weeksCount ?? 4);
  const untilIso = recurrence.untilDate ?? '';

  if (untilIso && untilIso < startDateIso) {
    throw new HttpError(
      400,
      'A data final da recorrência deve ser igual ou posterior à data inicial.',
      'INVALID_RECURRENCE_RANGE'
    );
  }

  const dates: string[] = [];
  for (let week = 0; week < maxWeeks; week += stepWeeks) {
    for (let dow = 0; dow < 7; dow++) {
      if (!targetDays.has(dow)) continue;
      const candidate = new Date(startWeekSunday);
      candidate.setUTCDate(startWeekSunday.getUTCDate() + week * 7 + dow);
      const iso = formatUtcIsoDate(candidate);
      if (iso < startDateIso) continue;
      if (untilIso && iso > untilIso) continue;
      dates.push(iso);
      if (dates.length >= 104) break;
    }
    if (dates.length >= 104) break;
  }

  if (dates.length === 0) {
    dates.push(startDateIso);
  }
  return dates;
}

const updateAppointmentSchema = z.object({
  unit: unitSchema.optional(),
  clientId: z.string().trim().optional(),
  instructorId: z.string().trim().optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.').optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Horário inicial inválido.').optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Horário final inválido.').optional(),
  modality: z.string().trim().min(2).optional(),
  status: statusSchema.optional(),
  attendanceNote: z.string().trim().max(500).optional(),
});

export function createAppointmentsRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(pool, config));

  // Unit-scoped list of active professionals for scheduling dropdowns (safe fields only)
  router.get('/instructors', async (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : undefined;
      const units = resolveQueryUnits(actor, requestedUnit);

      const rowsResult = await pool.query(
        `SELECT id, name, role, units_json, specialty
         FROM users
         WHERE active = true
         ORDER BY name ASC`
      );
      const rows = rowsResult.rows as Array<{
        id: string;
        name: string;
        role: UserRole;
        units_json: string;
        specialty: string;
      }>;

      const filtered = rows
        .map((row) => ({
          id: row.id,
          name: row.name,
          specialty: row.specialty,
          units: parseUnitsJson(row.units_json, row.role),
        }))
        .filter((u) => u.units.some((unit) => units.includes(unit)));

      res.json({ instructors: filtered });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : undefined;
      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);

      const from = typeof req.query.from === 'string' ? req.query.from : '';
      const to = typeof req.query.to === 'string' ? req.query.to : '';
      const instructorId = typeof req.query.instructorId === 'string' ? req.query.instructorId : '';
      const status = typeof req.query.status === 'string' ? req.query.status : '';

      let query = `
        SELECT a.id, a.unit, a.client_id, c.name AS client_name, c.phone AS client_phone,
               a.instructor_id, u.name AS instructor_name,
               a.date, a.start_time, a.end_time, a.modality, a.status, a.attendance_note,
               a.recurrence_group_id, a.created_at, a.updated_at
        FROM appointments a
        JOIN clients c ON c.id = a.client_id
        LEFT JOIN users u ON u.id = a.instructor_id
        WHERE a.unit IN ${inSql}
      `;
      const params: Array<string> = [...unitParams];

      if (from) {
        params.push(from);
        query += ` AND a.date >= $${params.length}`;
      }
      if (to) {
        params.push(to);
        query += ` AND a.date <= $${params.length}`;
      }
      if (instructorId) {
        params.push(instructorId);
        query += ` AND a.instructor_id = $${params.length}`;
      }
      if (status) {
        params.push(status);
        query += ` AND a.status = $${params.length}`;
      }

      query += ' ORDER BY a.date ASC, a.start_time ASC';

      const rowsResult = await pool.query(query, params);
      const rows = rowsResult.rows as Array<{
        id: string;
        unit: UnitCode;
        client_id: string;
        client_name: string;
        client_phone: string;
        instructor_id: string | null;
        instructor_name: string | null;
        date: string;
        start_time: string;
        end_time: string;
        modality: string;
        status: string;
        attendance_note: string;
        recurrence_group_id: string;
        created_at: string;
        updated_at: string;
      }>;

      res.json({
        appointments: rows.map((r) => ({
          id: r.id,
          unit: r.unit,
          clientId: r.client_id,
          clientName: r.client_name,
          clientPhone: r.client_phone,
          instructorId: r.instructor_id,
          instructorName: r.instructor_name ?? 'Não atribuído',
          date: r.date,
          startTime: r.start_time,
          endTime: r.end_time,
          modality: r.modality,
          status: r.status,
          attendanceNote: r.attendance_note,
          recurrenceGroupId: r.recurrence_group_id,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createAppointmentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const data = parsed.data;
      assertUnitAccess(actor, data.unit);

      if (data.endTime <= data.startTime) {
        throw new HttpError(400, 'O horário de término deve ser maior que o de início.', 'INVALID_TIME_RANGE');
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
        throw new HttpError(
          400,
          'O cliente selecionado pertence a outra unidade.',
          'UNIT_MISMATCH'
        );
      }

      let instructorId: string | null = data.instructorId || null;
      if (instructorId) {
        const instResult = await pool.query(
          'SELECT id, role, units_json, active FROM users WHERE id = $1',
          [instructorId]
        );
        const inst = instResult.rows[0] as
          | { id: string; role: UserRole; units_json: string; active: boolean }
          | undefined;
        if (!inst || !inst.active) {
          throw new HttpError(400, 'Instrutor inválido ou inativo.', 'INVALID_INSTRUCTOR');
        }
        const instUnits = parseUnitsJson(inst.units_json, inst.role);
        if (!instUnits.includes(data.unit)) {
          throw new HttpError(
            400,
            'Este instrutor não está vinculado à unidade selecionada.',
            'INSTRUCTOR_UNIT_MISMATCH'
          );
        }
      }

      const dates = generateAppointmentDates(data.date, data.recurrence);
      const isRecurring = Boolean(data.recurrence?.enabled && dates.length > 1);
      const recurrenceGroupId = isRecurring ? crypto.randomUUID() : '';
      const now = new Date().toISOString();
      const createdIds: string[] = [];

      await pool.query('BEGIN');
      try {
        for (const apptDate of dates) {
          const id = crypto.randomUUID();
          await pool.query(
            `INSERT INTO appointments (
              id, unit, client_id, instructor_id, date, start_time, end_time,
              modality, status, attendance_note, recurrence_group_id, created_by, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
            [
              id,
              data.unit,
              data.clientId,
              instructorId,
              apptDate,
              data.startTime,
              data.endTime,
              data.modality,
              data.status,
              data.attendanceNote,
              recurrenceGroupId,
              actor.userId,
              now,
              now,
            ]
          );
          createdIds.push(id);
        }
        await pool.query('COMMIT');
      } catch (insertErr) {
        await pool.query('ROLLBACK');
        throw insertErr;
      }

      await recordAuditLog(pool, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: isRecurring ? 'APPOINTMENT_RECURRING_CREATE' : 'APPOINTMENT_CREATE',
        entityType: 'APPOINTMENT',
        entityId: createdIds[0],
        unit: data.unit,
        summary: isRecurring
          ? `Agendamento recorrente criado (${createdIds.length} sessões) para ${client.name} às ${data.startTime} a partir de ${dates[0]} (${data.unit}).`
          : `Agendamento criado para ${client.name} em ${dates[0]} ${data.startTime} (${data.unit}).`,
        details: isRecurring
          ? { count: createdIds.length, recurrenceGroupId, firstDate: dates[0], lastDate: dates[dates.length - 1] }
          : undefined,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({
        id: createdIds[0],
        ids: createdIds,
        createdCount: createdIds.length,
        recurrenceGroupId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateAppointmentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const existingResult = await pool.query(
        `SELECT a.*, c.name AS client_name
         FROM appointments a
         JOIN clients c ON c.id = a.client_id
         WHERE a.id = $1`,
        [req.params.id]
      );
      const existing = existingResult.rows[0] as
        | {
            id: string;
            unit: UnitCode;
            client_id: string;
            client_name: string;
            instructor_id: string | null;
            date: string;
            start_time: string;
            end_time: string;
            modality: string;
            status: string;
            attendance_note: string;
          }
        | undefined;

      if (!existing) {
        throw new HttpError(404, 'Agendamento não encontrado.', 'NOT_FOUND');
      }

      assertUnitAccess(actor, existing.unit);
      const nextUnit = parsed.data.unit ?? existing.unit;
      assertUnitAccess(actor, nextUnit);

      const nextClientId = parsed.data.clientId ?? existing.client_id;
      const clientResult = await pool.query(
        'SELECT id, unit, name FROM clients WHERE id = $1',
        [nextClientId]
      );
      const client = clientResult.rows[0] as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'CLIENT_NOT_FOUND');
      }
      assertUnitAccess(actor, client.unit);
      if (client.unit !== nextUnit) {
        throw new HttpError(400, 'O cliente não pertence à unidade informada.', 'UNIT_MISMATCH');
      }

      const nextDate = parsed.data.date ?? existing.date;
      const nextStart = parsed.data.startTime ?? existing.start_time;
      const nextEnd = parsed.data.endTime ?? existing.end_time;
      if (nextEnd <= nextStart) {
        throw new HttpError(400, 'O horário de término deve ser maior que o de início.', 'INVALID_TIME_RANGE');
      }

      const nextInstructorId =
        parsed.data.instructorId !== undefined ? parsed.data.instructorId : existing.instructor_id;
      const nextModality = parsed.data.modality ?? existing.modality;
      const nextStatus = parsed.data.status ?? existing.status;
      const nextNote = parsed.data.attendanceNote ?? existing.attendance_note;
      const now = new Date().toISOString();

      await pool.query(
        `UPDATE appointments
         SET unit = $1, client_id = $2, instructor_id = $3, date = $4, start_time = $5, end_time = $6,
             modality = $7, status = $8, attendance_note = $9, updated_at = $10
         WHERE id = $11 AND unit = $12`,
        [
          nextUnit,
          nextClientId,
          nextInstructorId,
          nextDate,
          nextStart,
          nextEnd,
          nextModality,
          nextStatus,
          nextNote,
          now,
          existing.id,
          existing.unit,
        ]
      );

      let action = 'APPOINTMENT_UPDATE';
      if (nextStatus === 'CANCELADO' && existing.status !== 'CANCELADO') {
        action = 'APPOINTMENT_CANCEL';
      } else if (nextStatus === 'REMARCADO' || nextDate !== existing.date || nextStart !== existing.start_time) {
        action = 'APPOINTMENT_RESCHEDULE';
      } else if (
        (nextStatus === 'PRESENTE' || nextStatus === 'FALTA') &&
        nextStatus !== existing.status
      ) {
        action = 'APPOINTMENT_ATTENDANCE';
      }

      await recordAuditLog(pool, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action,
        entityType: 'APPOINTMENT',
        entityId: existing.id,
        unit: nextUnit,
        summary: `Agendamento de ${client.name} (${nextDate} ${nextStart}) atualizado para status ${nextStatus}.`,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Strictly DONO-only: permanently delete appointment
  router.delete('/:id', requireRole('DONO'), async (req, res, next) => {
    try {
      const actor = req.actor!;
      const existingResult = await pool.query(
        `SELECT a.id, a.unit, a.date, a.start_time, c.name AS client_name
         FROM appointments a
         JOIN clients c ON c.id = a.client_id
         WHERE a.id = $1`,
        [req.params.id]
      );
      const existing = existingResult.rows[0] as
        | { id: string; unit: UnitCode; date: string; start_time: string; client_name: string }
        | undefined;

      if (!existing) {
        throw new HttpError(404, 'Agendamento não encontrado.', 'NOT_FOUND');
      }

      await pool.query('DELETE FROM appointments WHERE id = $1', [existing.id]);

      await recordAuditLog(pool, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'APPOINTMENT_DELETE',
        entityType: 'APPOINTMENT',
        entityId: existing.id,
        unit: existing.unit,
        summary: `Agendamento excluído: ${existing.client_name} em ${existing.date} ${existing.start_time} (${existing.unit}).`,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
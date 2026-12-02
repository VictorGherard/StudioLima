import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { AppConfig, UnitCode } from '../config.js';
import {
  assertUnitAccess,
  authenticateMiddleware,
  buildUnitInClause,
  getClientIp,
  HttpError,
  requireRole,
  resolveQueryUnits,
} from '../security/auth.js';
import { decryptSensitive, encryptSensitive, maskCpf } from '../security/crypto.js';
import { recordAuditLog } from '../security/audit.js';

const unitSchema = z.enum(['LAFAIETE', 'MONSENHOR']);

const createClientSchema = z.object({
  unit: unitSchema,
  name: z.string().trim().min(2, 'Informe o nome do cliente.'),
  cpf: z.string().trim().optional().default(''),
  phone: z.string().trim().min(6, 'Informe o telefone do cliente.'),
  email: z.string().trim().email('E-mail inválido.').or(z.literal('')).optional().default(''),
  birthDate: z.string().trim().optional().default(''),
  healthNotes: z.string().trim().optional().default(''),
  lgpdConsent: z.boolean().default(true),
  active: z.boolean().optional().default(true),
});

const updateClientSchema = z.object({
  unit: unitSchema.optional(),
  name: z.string().trim().min(2, 'Informe o nome do cliente.').optional(),
  cpf: z.string().trim().optional(),
  phone: z.string().trim().min(6, 'Informe o telefone do cliente.').optional(),
  email: z.string().trim().email('E-mail inválido.').or(z.literal('')).optional(),
  birthDate: z.string().trim().optional(),
  healthNotes: z.string().trim().optional(),
  lgpdConsent: z.boolean().optional(),
  active: z.boolean().optional(),
});

const evolutionSchema = z.object({
  notes: z.string().trim().min(3, 'Descreva a anotação de evolução.'),
  appointmentId: z.string().trim().optional().nullable(),
});

function normalizeBirthDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  let year: number;
  let month: number;
  let day: number;

  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);

  if (brMatch) {
    day = Number(brMatch[1]);
    month = Number(brMatch[2]);
    year = Number(brMatch[3]);
  } else if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else {
    throw new HttpError(400, 'Data de nascimento inválida. Use DD/MM/AAAA.', 'INVALID_BIRTH_DATE');
  }

  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    year > new Date().getUTCFullYear() ||
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    throw new HttpError(400, 'Data de nascimento inválida. Use DD/MM/AAAA.', 'INVALID_BIRTH_DATE');
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function createClientsRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(db, config));

  router.get('/', (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : undefined;
      const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';

      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);

      let query = `
        SELECT id, unit, name, cpf_masked, phone, email, birth_date,
               health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
               active, created_by, created_at, updated_at
        FROM clients
        WHERE unit IN ${inSql}
      `;
      const params: Array<string | number> = [...unitParams];

      if (search) {
        query += ' AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like, like);
      }

      query += ' ORDER BY active DESC, name ASC';

      const rows = db.prepare(query).all(...params) as Array<{
        id: string;
        unit: UnitCode;
        name: string;
        cpf_masked: string;
        phone: string;
        email: string;
        birth_date: string;
        health_notes_encrypted: string;
        lgpd_consent: number;
        lgpd_consent_date: string;
        lgpd_anonymized: number;
        active: number;
        created_by: string | null;
        created_at: string;
        updated_at: string;
      }>;

      const attendanceRows = db
        .prepare(
          `SELECT client_id, status, COUNT(*) AS cnt,
                  MAX(CASE WHEN status = 'PRESENTE' THEN date END) AS last_present_date
           FROM appointments
           WHERE unit IN ${inSql}
           GROUP BY client_id, status`
        )
        .all(...unitParams) as Array<{
        client_id: string;
        status: string;
        cnt: number;
        last_present_date: string | null;
      }>;

      const statusByClient = new Map<string, Partial<Record<string, number>>>();
      const lastPresentByClient = new Map<string, string>();
      for (const r of attendanceRows) {
        const bucket = statusByClient.get(r.client_id) ?? {};
        bucket[r.status] = r.cnt;
        statusByClient.set(r.client_id, bucket);
        if (r.status === 'PRESENTE' && r.last_present_date) {
          lastPresentByClient.set(r.client_id, r.last_present_date);
        }
      }

      res.json({
        clients: rows.map((row) => ({
          id: row.id,
          unit: row.unit,
          name: row.name,
          cpfMasked: row.cpf_masked,
          phone: row.phone,
          email: row.email,
          birthDate: row.birth_date,
          hasHealthNotes: row.health_notes_encrypted.length > 0,
          lgpdConsent: row.lgpd_consent === 1,
          lgpdConsentDate: row.lgpd_consent_date,
          lgpdAnonymized: row.lgpd_anonymized === 1,
          active: row.active === 1,
          pending: row.active === 0 && !row.created_by,
          statusCounts: statusByClient.get(row.id) ?? {},
          lastPresentDate: lastPresentByClient.get(row.id) ?? '',
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const actor = req.actor!;
      const row = db
        .prepare(
          `SELECT id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
                  health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
                  active, created_at, updated_at
           FROM clients WHERE id = ?`
        )
        .get(req.params.id) as
        | {
            id: string;
            unit: UnitCode;
            name: string;
            cpf_encrypted: string;
            cpf_masked: string;
            phone: string;
            email: string;
            birth_date: string;
            health_notes_encrypted: string;
            lgpd_consent: number;
            lgpd_consent_date: string;
            lgpd_anonymized: number;
            active: number;
            created_at: string;
            updated_at: string;
          }
        | undefined;

      if (!row) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      assertUnitAccess(actor, row.unit);

      const evolutions = db
        .prepare(
          `SELECT id, client_id, unit, appointment_id, author_id, author_name, notes_encrypted, created_at
           FROM client_evolutions
           WHERE client_id = ? AND unit = ?
           ORDER BY created_at DESC`
        )
        .all(row.id, row.unit) as Array<{
        id: string;
        client_id: string;
        unit: UnitCode;
        appointment_id: string | null;
        author_id: string | null;
        author_name: string;
        notes_encrypted: string;
        created_at: string;
      }>;

      const appointments = db
        .prepare(
          `SELECT a.id, a.unit, a.date, a.start_time, a.end_time, a.modality, a.status,
                  a.attendance_note, u.name AS instructor_name
           FROM appointments a
           LEFT JOIN users u ON u.id = a.instructor_id
           WHERE a.client_id = ? AND a.unit = ?
           ORDER BY a.date DESC, a.start_time DESC`
        )
        .all(row.id, row.unit) as Array<{
        id: string;
        unit: UnitCode;
        date: string;
        start_time: string;
        end_time: string;
        modality: string;
        status: string;
        attendance_note: string;
        instructor_name: string | null;
      }>;

      const payments = db
        .prepare(
          `SELECT id, unit, description, amount_cents, method, status, due_date, paid_at
           FROM payments
           WHERE client_id = ? AND unit = ?
           ORDER BY due_date DESC`
        )
        .all(row.id, row.unit) as Array<{
        id: string;
        unit: UnitCode;
        description: string;
        amount_cents: number;
        method: string;
        status: string;
        due_date: string;
        paid_at: string;
      }>;

      if (req.query.revealHealth === '1') {
        recordAuditLog(db, {
          actorUserId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          action: 'HEALTH_DATA_VIEW',
          entityType: 'CLIENT',
          entityId: row.id,
          unit: row.unit,
          summary: `${actor.name} visualizou dados clínicos protegidos (LGPD) de ${row.name}.`,
          ipAddress: getClientIp(req),
        });
      }

      res.json({
        client: {
          id: row.id,
          unit: row.unit,
          name: row.name,
          cpf: decryptSensitive(row.cpf_encrypted, config.dataKey),
          cpfMasked: row.cpf_masked,
          phone: row.phone,
          email: row.email,
          birthDate: row.birth_date,
          healthNotes: decryptSensitive(row.health_notes_encrypted, config.dataKey),
          lgpdConsent: row.lgpd_consent === 1,
          lgpdConsentDate: row.lgpd_consent_date,
          lgpdAnonymized: row.lgpd_anonymized === 1,
          active: row.active === 1,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        },
        evolutions: evolutions.map((ev) => ({
          id: ev.id,
          clientId: ev.client_id,
          unit: ev.unit,
          appointmentId: ev.appointment_id,
          authorId: ev.author_id,
          authorName: ev.author_name,
          notes: decryptSensitive(ev.notes_encrypted, config.dataKey),
          createdAt: ev.created_at,
        })),
        appointments: appointments.map((a) => ({
          id: a.id,
          unit: a.unit,
          date: a.date,
          startTime: a.start_time,
          endTime: a.end_time,
          modality: a.modality,
          status: a.status,
          attendanceNote: a.attendance_note,
          instructorName: a.instructor_name ?? '',
        })),
        payments: payments.map((p) => ({
          id: p.id,
          unit: p.unit,
          description: p.description,
          amountCents: p.amount_cents,
          method: p.method,
          status: p.status,
          dueDate: p.due_date,
          paidAt: p.paid_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const parsed = createClientSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const data = parsed.data;
      assertUnitAccess(actor, data.unit);
      const normalizedBirthDate = normalizeBirthDate(data.birthDate);

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const cpfEncrypted = encryptSensitive(data.cpf, config.dataKey);
      const cpfMasked = maskCpf(data.cpf);
      const healthEncrypted = encryptSensitive(data.healthNotes, config.dataKey);
      const consentDate = data.lgpdConsent ? now.slice(0, 10) : '';

      db.prepare(
        `INSERT INTO clients (
          id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
          health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
          active, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
      ).run(
        id,
        data.unit,
        data.name,
        cpfEncrypted,
        cpfMasked,
        data.phone,
        data.email,
        normalizedBirthDate,
        healthEncrypted,
        data.lgpdConsent ? 1 : 0,
        consentDate,
        data.active ? 1 : 0,
        actor.userId,
        now,
        now
      );

      recordAuditLog(db, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CLIENT_CREATE',
        entityType: 'CLIENT',
        entityId: id,
        unit: data.unit,
        summary: `Cliente cadastrado: ${data.name} na unidade ${data.unit}.`,
        details: { lgpdConsent: data.lgpdConsent },
        ipAddress: getClientIp(req),
      });

      res.status(201).json({
        client: {
          id,
          unit: data.unit,
          name: data.name,
          cpfMasked,
          phone: data.phone,
          email: data.email,
          birthDate: normalizedBirthDate,
          hasHealthNotes: healthEncrypted.length > 0,
          lgpdConsent: data.lgpdConsent,
          lgpdConsentDate: consentDate,
          lgpdAnonymized: false,
          active: data.active,
          createdAt: now,
          updatedAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      const parsed = updateClientSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const existing = db
        .prepare(
          `SELECT id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
                  health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized, active
           FROM clients WHERE id = ?`
        )
        .get(req.params.id) as
        | {
            id: string;
            unit: UnitCode;
            name: string;
            cpf_encrypted: string;
            cpf_masked: string;
            phone: string;
            email: string;
            birth_date: string;
            health_notes_encrypted: string;
            lgpd_consent: number;
            lgpd_consent_date: string;
            lgpd_anonymized: number;
            active: number;
          }
        | undefined;

      if (!existing) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      assertUnitAccess(actor, existing.unit);
      const nextUnit = parsed.data.unit ?? existing.unit;
      assertUnitAccess(actor, nextUnit);

      const nextName = parsed.data.name ?? existing.name;
      const nextCpfEncrypted =
        parsed.data.cpf !== undefined
          ? encryptSensitive(parsed.data.cpf, config.dataKey)
          : existing.cpf_encrypted;
      const nextCpfMasked =
        parsed.data.cpf !== undefined ? maskCpf(parsed.data.cpf) : existing.cpf_masked;
      const nextPhone = parsed.data.phone ?? existing.phone;
      const nextEmail = parsed.data.email ?? existing.email;
      const nextBirthDate =
        parsed.data.birthDate !== undefined
          ? normalizeBirthDate(parsed.data.birthDate)
          : existing.birth_date;
      const nextHealthEncrypted =
        parsed.data.healthNotes !== undefined
          ? encryptSensitive(parsed.data.healthNotes, config.dataKey)
          : existing.health_notes_encrypted;
      const nextLgpdConsent =
        parsed.data.lgpdConsent !== undefined
          ? parsed.data.lgpdConsent
            ? 1
            : 0
          : existing.lgpd_consent;
      const nextConsentDate =
        nextLgpdConsent === 1 && !existing.lgpd_consent_date
          ? new Date().toISOString().slice(0, 10)
          : existing.lgpd_consent_date;
      const nextActive =
        parsed.data.active !== undefined ? (parsed.data.active ? 1 : 0) : existing.active;
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE clients
         SET unit = ?, name = ?, cpf_encrypted = ?, cpf_masked = ?, phone = ?, email = ?,
             birth_date = ?, health_notes_encrypted = ?, lgpd_consent = ?, lgpd_consent_date = ?,
             active = ?, updated_at = ?
         WHERE id = ? AND unit = ?`
      ).run(
        nextUnit,
        nextName,
        nextCpfEncrypted,
        nextCpfMasked,
        nextPhone,
        nextEmail,
        nextBirthDate,
        nextHealthEncrypted,
        nextLgpdConsent,
        nextConsentDate,
        nextActive,
        now,
        existing.id,
        existing.unit
      );

      recordAuditLog(db, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CLIENT_UPDATE',
        entityType: 'CLIENT',
        entityId: existing.id,
        unit: nextUnit,
        summary: `Cliente atualizado: ${nextName} (${nextUnit}).`,
        ipAddress: getClientIp(req),
      });

      res.json({
        client: {
          id: existing.id,
          unit: nextUnit,
          name: nextName,
          cpfMasked: nextCpfMasked,
          phone: nextPhone,
          email: nextEmail,
          birthDate: nextBirthDate,
          hasHealthNotes: nextHealthEncrypted.length > 0,
          lgpdConsent: nextLgpdConsent === 1,
          lgpdConsentDate: nextConsentDate,
          lgpdAnonymized: existing.lgpd_anonymized === 1,
          active: nextActive === 1,
          updatedAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/evolutions', (req, res, next) => {
    try {
      const parsed = evolutionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const client = db
        .prepare('SELECT id, unit, name FROM clients WHERE id = ?')
        .get(req.params.id) as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      assertUnitAccess(actor, client.unit);

      const appointmentId = parsed.data.appointmentId || null;
      if (appointmentId) {
        const appt = db
          .prepare('SELECT id, unit, client_id FROM appointments WHERE id = ?')
          .get(appointmentId) as { id: string; unit: UnitCode; client_id: string } | undefined;
        if (!appt || appt.unit !== client.unit || appt.client_id !== client.id) {
          throw new HttpError(400, 'Agendamento incompatível com este cliente/unidade.', 'INVALID_APPOINTMENT');
        }
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO client_evolutions (
          id, client_id, unit, appointment_id, author_id, author_name, notes_encrypted, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        client.id,
        client.unit,
        appointmentId,
        actor.userId,
        actor.name,
        encryptSensitive(parsed.data.notes, config.dataKey),
        now
      );

      recordAuditLog(db, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'EVOLUTION_CREATE',
        entityType: 'EVOLUTION',
        entityId: id,
        unit: client.unit,
        summary: `Evolução clínica registrada para ${client.name} (${client.unit}).`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({
        evolution: {
          id,
          clientId: client.id,
          unit: client.unit,
          appointmentId,
          authorId: actor.userId,
          authorName: actor.name,
          notes: parsed.data.notes,
          createdAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // DONO-only: LGPD Export
  router.get('/:id/lgpd-export', requireRole('DONO'), (req, res, next) => {
    try {
      const actor = req.actor!;
      const client = db
        .prepare('SELECT * FROM clients WHERE id = ?')
        .get(req.params.id) as Record<string, unknown> | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      const evolutions = db
        .prepare('SELECT id, author_name, notes_encrypted, created_at FROM client_evolutions WHERE client_id = ? ORDER BY created_at DESC')
        .all(req.params.id) as Array<{
        id: string;
        author_name: string;
        notes_encrypted: string;
        created_at: string;
      }>;

      recordAuditLog(db, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CLIENT_LGPD_EXPORT',
        entityType: 'CLIENT',
        entityId: String(client.id),
        unit: String(client.unit),
        summary: `Portabilidade/Exportação LGPD gerada para ${String(client.name)}.`,
        ipAddress: getClientIp(req),
      });

      res.json({
        exportedAt: new Date().toISOString(),
        titular: {
          id: client.id,
          unit: client.unit,
          name: client.name,
          cpf: decryptSensitive(String(client.cpf_encrypted ?? ''), config.dataKey),
          phone: client.phone,
          email: client.email,
          birthDate: client.birth_date,
          healthNotes: decryptSensitive(String(client.health_notes_encrypted ?? ''), config.dataKey),
          lgpdConsent: client.lgpd_consent === 1,
          lgpdConsentDate: client.lgpd_consent_date,
        },
        evolutions: evolutions.map((e) => ({
          id: e.id,
          authorName: e.author_name,
          notes: decryptSensitive(e.notes_encrypted, config.dataKey),
          createdAt: e.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // DONO-only: LGPD Anonymize
  router.post('/:id/lgpd-anonymize', requireRole('DONO'), (req, res, next) => {
    try {
      const actor = req.actor!;
      const client = db
        .prepare('SELECT id, unit, name FROM clients WHERE id = ?')
        .get(req.params.id) as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      const now = new Date().toISOString();
      const anonName = `Titular Anonimizado (${client.id.slice(0, 6)})`;

      db.prepare(
        `UPDATE clients
         SET name = ?, cpf_encrypted = '', cpf_masked = '***.***.***-**', phone = '(00) 00000-0000',
             email = '', birth_date = '', health_notes_encrypted = '', lgpd_consent = 0,
             lgpd_anonymized = 1, active = 0, updated_at = ?
         WHERE id = ?`
      ).run(anonName, now, client.id);

      db.prepare('DELETE FROM client_evolutions WHERE client_id = ?').run(client.id);

      recordAuditLog(db, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CLIENT_ANONYMIZE_LGPD',
        entityType: 'CLIENT',
        entityId: client.id,
        unit: client.unit,
        summary: `Dados pessoais e clínicos anonimizados conforme LGPD para cliente ${client.id.slice(0, 6)}.`,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Strictly DONO-only: delete client
  router.delete('/:id', requireRole('DONO'), (req, res, next) => {
    try {
      const actor = req.actor!;
      const client = db
        .prepare('SELECT id, unit, name FROM clients WHERE id = ?')
        .get(req.params.id) as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      db.prepare('DELETE FROM clients WHERE id = ?').run(client.id);

      recordAuditLog(db, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CLIENT_DELETE',
        entityType: 'CLIENT',
        entityId: client.id,
        unit: client.unit,
        summary: `Cliente excluído: ${client.name} (${client.unit}).`,
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

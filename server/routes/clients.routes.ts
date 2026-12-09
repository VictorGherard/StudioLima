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
  planName: z.string().trim().max(120).optional().default(''),
  monthlyFeeCents: z.number().int().min(0).optional().default(0),
  billingDay: z.number().int().min(1).max(31).optional().default(10),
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
  planName: z.string().trim().max(120).optional(),
  monthlyFeeCents: z.number().int().min(0).optional(),
  billingDay: z.number().int().min(1).max(31).optional(),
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

  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (slashMatch) {
    // Aceita DD/MM/YYYY (BR, com zeros) e MM/DD/YYYY (planilha US, ex.: 1/20/2003, 11/23/1969).
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const bothPadded = slashMatch[1].length === 2 && slashMatch[2].length === 2;
    if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (!bothPadded) {
      month = a;
      day = b;
    } else {
      day = a;
      month = b;
    }
    year = Number(slashMatch[3]);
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

function isoToBrDisplay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

function escapeCsvCell(val: string): string {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

function parseSemicolonCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ';') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }
  return rows;
}

function normalizeUnitValue(raw: string): UnitCode {
  const upper = raw.trim().toUpperCase();
  if (upper.includes('LAFAIETE') || upper.includes('CACHOEIRA')) return 'LAFAIETE';
  return 'MONSENHOR';
}

function resolveImportCpf(cpfRaw: string): { rawForEncrypt: string; masked: string; hasFull: boolean } {
  const trimmed = cpfRaw.trim();
  if (!trimmed || trimmed.includes('*')) {
    return { rawForEncrypt: '', masked: trimmed || '***.***.***-**', hasFull: false };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 11) {
    return { rawForEncrypt: trimmed, masked: maskCpf(digits), hasFull: true };
  }
  return { rawForEncrypt: trimmed, masked: '***.***.***-**', hasFull: false };
}

export function createClientsRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();
  router.use(authenticateMiddleware(pool, config));

  router.get('/', async (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : undefined;
      const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';

      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);

      let query = `
        SELECT id, unit, name, cpf_masked, phone, email, birth_date,
               plan_name, monthly_fee_cents, billing_day,
               health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
               active, created_by, created_at, updated_at
        FROM clients
        WHERE unit IN ${inSql}
      `;
      const params: Array<string | number> = [...unitParams];

      if (search) {
        const like = `%${search}%`;
        params.push(like);
        const likePh = `$${params.length}`;
        query += ` AND (name LIKE ${likePh} OR phone LIKE ${likePh} OR email LIKE ${likePh})`;
      }

      query += ' ORDER BY active DESC, name ASC';

      const rowsResult = await pool.query(query, params);
      const rows = rowsResult.rows as Array<{
        id: string;
        unit: UnitCode;
        name: string;
        cpf_masked: string;
        phone: string;
        email: string;
        birth_date: string;
        plan_name: string;
        monthly_fee_cents: number;
        billing_day: number;
        health_notes_encrypted: string;
        lgpd_consent: boolean;
        lgpd_consent_date: string;
        lgpd_anonymized: boolean;
        active: boolean;
        created_by: string | null;
        created_at: string;
        updated_at: string;
      }>;

      const attendanceResult = await pool.query(
        `SELECT client_id, status, COUNT(*) AS cnt,
                MAX(CASE WHEN status = 'PRESENTE' THEN date END) AS last_present_date
         FROM appointments
         WHERE unit IN ${inSql}
         GROUP BY client_id, status`,
        unitParams
      );
      const attendanceRows = attendanceResult.rows as Array<{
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
          planName: row.plan_name,
          monthlyFeeCents: row.monthly_fee_cents,
          billingDay: row.billing_day,
          hasHealthNotes: row.health_notes_encrypted.length > 0,
          lgpdConsent: row.lgpd_consent,
          lgpdConsentDate: row.lgpd_consent_date,
          lgpdAnonymized: row.lgpd_anonymized,
          active: row.active,
          pending: !row.active && !row.created_by,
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

  router.get('/birthdays', async (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : undefined;
      const daysAhead = Math.min(31, Math.max(0, Number(req.query.days ?? 14) || 14));

      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);

      const rowsResult = await pool.query(
        `SELECT id, unit, name, phone, birth_date
         FROM clients
         WHERE unit IN ${inSql} AND active = true AND lgpd_anonymized = false AND birth_date != ''`,
        unitParams
      );
      const rows = rowsResult.rows as Array<{
        id: string;
        unit: UnitCode;
        name: string;
        phone: string;
        birth_date: string;
      }>;

      const now = new Date();
      const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;

      const upcoming: Array<{
        id: string;
        unit: UnitCode;
        name: string;
        phone: string;
        birthDate: string;
        dayMonth: string;
        ageTurning: number;
        daysUntil: number;
        isToday: boolean;
      }> = [];

      const monthBirthdays: typeof upcoming = [];

      for (const r of rows) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(r.birth_date);
        if (!match) continue;
        const birthYear = Number(match[1]);
        const month = Number(match[2]);
        const day = Number(match[3]);

        const getCelebrationUtc = (yr: number) => {
          const maxDay = new Date(Date.UTC(yr, month, 0)).getUTCDate();
          return Date.UTC(yr, month - 1, Math.min(day, maxDay));
        };

        let nextCelebration = getCelebrationUtc(currentYear);
        let turningYear = currentYear;
        if (nextCelebration < todayUtc) {
          turningYear = currentYear + 1;
          nextCelebration = getCelebrationUtc(turningYear);
        }

        const daysUntil = Math.round((nextCelebration - todayUtc) / (24 * 60 * 60 * 1000));
        const item = {
          id: r.id,
          unit: r.unit,
          name: r.name,
          phone: r.phone,
          birthDate: r.birth_date,
          dayMonth: `${match[3]}/${match[2]}`,
          ageTurning: Math.max(0, turningYear - birthYear),
          daysUntil,
          isToday: daysUntil === 0,
        };

        if (daysUntil <= daysAhead) {
          upcoming.push(item);
        }
        if (month === currentMonth) {
          monthBirthdays.push({
            ...item,
            ageTurning: Math.max(0, currentYear - birthYear),
          });
        }
      }

      upcoming.sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name));
      monthBirthdays.sort(
        (a, b) => Number(a.birthDate.slice(8, 10)) - Number(b.birthDate.slice(8, 10))
      );

      res.json({
        upcoming,
        monthBirthdays,
        todayCount: upcoming.filter((u) => u.isToday).length,
        upcomingCount: upcoming.length,
      });
    } catch (err) {
      next(err);
    }
  });

  // DONO-only: Export all clients (JSON backup or CSV spreadsheet) for migration / backup
  router.get('/export', requireRole('DONO'), async (req, res, next) => {
    try {
      const actor = req.actor!;
      const requestedUnit = typeof req.query.unit === 'string' ? req.query.unit : 'ALL';
      const format = req.query.format === 'csv' ? 'csv' : 'json';
      const units = resolveQueryUnits(actor, requestedUnit);
      const { sql: inSql, params: unitParams } = buildUnitInClause(units);

      const rowsResult = await pool.query(
        `SELECT id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
                plan_name, monthly_fee_cents, billing_day,
                health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized, active
         FROM clients
         WHERE unit IN ${inSql} AND lgpd_anonymized = false
         ORDER BY unit ASC, name ASC`,
        unitParams
      );
      const rows = rowsResult.rows as Array<{
        id: string;
        unit: UnitCode;
        name: string;
        cpf_encrypted: string;
        cpf_masked: string;
        phone: string;
        email: string;
        birth_date: string;
        plan_name: string;
        monthly_fee_cents: number;
        billing_day: number;
        health_notes_encrypted: string;
        lgpd_consent: boolean;
        lgpd_consent_date: string;
        lgpd_anonymized: boolean;
        active: boolean;
      }>;

      const evoRowsResult = await pool.query(
        `SELECT client_id, author_name, notes_encrypted, created_at
         FROM client_evolutions
         WHERE unit IN ${inSql}
         ORDER BY created_at DESC`,
        unitParams
      );
      const evoRows = evoRowsResult.rows as Array<{
        client_id: string;
        author_name: string;
        notes_encrypted: string;
        created_at: string;
      }>;

      const evosByClient = new Map<
        string,
        Array<{ authorName: string; notes: string; createdAt: string }>
      >();
      for (const e of evoRows) {
        const list = evosByClient.get(e.client_id) ?? [];
        list.push({
          authorName: e.author_name,
          notes: decryptSensitive(e.notes_encrypted, config.dataKey),
          createdAt: e.created_at,
        });
        evosByClient.set(e.client_id, list);
      }

      const exportedClients = rows.map((r) => {
        const decryptedCpf = decryptSensitive(r.cpf_encrypted, config.dataKey);
        return {
          unit: r.unit,
          name: r.name,
          cpf: decryptedCpf || r.cpf_masked,
          phone: r.phone,
          email: r.email,
          birthDate: r.birth_date,
          planName: r.plan_name,
          monthlyFeeCents: r.monthly_fee_cents,
          billingDay: r.billing_day,
          healthNotes: decryptSensitive(r.health_notes_encrypted, config.dataKey),
          lgpdConsent: r.lgpd_consent,
          lgpdConsentDate: r.lgpd_consent_date,
          active: r.active,
          evolutions: evosByClient.get(r.id) ?? [],
        };
      });

      await recordAuditLog(pool, {
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CLIENT_BULK_EXPORT',
        entityType: 'CLIENT',
        unit: requestedUnit,
        summary: `${actor.name} exportou ${exportedClients.length} cliente(s) (${format.toUpperCase()}) para backup/migração.`,
        ipAddress: getClientIp(req),
      });

      if (format === 'csv') {
        const header = [
          'Nome',
          'Data de Nascimento',
          'CPF Completo',
          'Contato',
          'E-mail',
          'Unidade',
          'Plano Mensal',
          'Mensalidade (R$)',
          'Dia Vencimento',
          'Observacoes Clinicas',
          'Consentimento LGPD',
          'Status',
        ]
          .map(escapeCsvCell)
          .join(';');

        const lines = exportedClients.map((c) =>
          [
            c.name,
            isoToBrDisplay(c.birthDate),
            c.cpf,
            c.phone,
            c.email,
            c.unit === 'LAFAIETE' ? 'Lafaiete' : 'Monsenhor',
            c.planName,
            c.monthlyFeeCents > 0 ? (c.monthlyFeeCents / 100).toFixed(2) : '',
            String(c.billingDay),
            c.healthNotes,
            c.lgpdConsent ? 'Sim' : 'Não',
            c.active ? 'Ativo' : 'Inativo',
          ]
            .map(escapeCsvCell)
            .join(';')
        );

        const csvBody = `\uFEFF${[header, ...lines].join('\r\n')}`;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="clientes-studio-lima.csv"');
        res.send(csvBody);
        return;
      }

      res.json({
        version: 1,
        clinic: 'Studio Lima — Pilates & Fisioterapia',
        exportedAt: new Date().toISOString(),
        count: exportedClients.length,
        clients: exportedClients,
      });
    } catch (err) {
      next(err);
    }
  });

  // DONO-only: Import clients from exported JSON backup or CSV spreadsheet
  router.post('/import', requireRole('DONO'), async (req, res, next) => {
    try {
      const actor = req.actor!;
      const body = req.body as {
        format?: 'json' | 'csv';
        content?: string;
        mode?: 'skip' | 'update';
        clients?: Array<Record<string, unknown>>;
      };

      const mode = body.mode === 'update' ? 'update' : 'skip';

      interface NormalizedImportClient {
        unit: UnitCode;
        name: string;
        cpf: string;
        phone: string;
        email: string;
        birthDate: string;
        planName: string;
        monthlyFeeCents: number;
        billingDay: number;
        healthNotes: string;
        lgpdConsent: boolean;
        lgpdConsentDate: string;
        active: boolean;
        evolutions: Array<{ authorName: string; notes: string; createdAt: string }>;
      }

      const rawItems: NormalizedImportClient[] = [];

      if (Array.isArray(body.clients)) {
        for (const item of body.clients) {
          const name = String(item.name ?? '').trim();
          if (name.length < 2) continue;
          const unit = normalizeUnitValue(String(item.unit ?? 'MONSENHOR'));
          let birthDate = '';
          const rawBirth = String(item.birthDate ?? '').trim();
          if (rawBirth) {
            try {
              birthDate = normalizeBirthDate(rawBirth);
            } catch {
              birthDate = '';
            }
          }
          const evos = Array.isArray(item.evolutions)
            ? item.evolutions
                .filter((e: any) => e && String(e.notes ?? '').trim().length > 0)
                .map((e: any) => ({
                  authorName: String(e.authorName ?? actor.name),
                  notes: String(e.notes ?? ''),
                  createdAt: String(e.createdAt ?? new Date().toISOString()),
                }))
            : [];

          rawItems.push({
            unit,
            name,
            cpf: String(item.cpf ?? ''),
            phone: String(item.phone ?? 'Não informado').trim() || 'Não informado',
            email: String(item.email ?? '').trim(),
            birthDate,
            planName: String(item.planName ?? '').trim(),
            monthlyFeeCents: Math.max(0, Math.round(Number(item.monthlyFeeCents ?? 0) || 0)),
            billingDay: Math.min(31, Math.max(1, Number(item.billingDay ?? 10) || 10)),
            healthNotes: String(item.healthNotes ?? ''),
            lgpdConsent: item.lgpdConsent !== false,
            lgpdConsentDate: String(item.lgpdConsentDate ?? ''),
            active: item.active !== false,
            evolutions: evos,
          });
        }
      } else if (typeof body.content === 'string' && body.content.trim().length > 0) {
        const trimmed = body.content.trim();
        if (body.format === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
          let parsedJson: any;
          try {
            parsedJson = JSON.parse(trimmed);
          } catch {
            throw new HttpError(400, 'Arquivo JSON inválido.', 'INVALID_IMPORT_JSON');
          }
          const arr = Array.isArray(parsedJson) ? parsedJson : parsedJson?.clients;
          if (!Array.isArray(arr)) {
            throw new HttpError(400, 'JSON deve conter uma lista de clientes.', 'INVALID_IMPORT_JSON');
          }
          for (const item of arr) {
            const name = String(item.name ?? '').trim();
            if (name.length < 2) continue;
            let birthDate = '';
            const rawBirth = String(item.birthDate ?? '').trim();
            if (rawBirth) {
              try {
                birthDate = normalizeBirthDate(rawBirth);
              } catch {
                birthDate = '';
              }
            }
            const evos = Array.isArray(item.evolutions)
              ? item.evolutions
                  .filter((e: any) => e && String(e.notes ?? '').trim().length > 0)
                  .map((e: any) => ({
                    authorName: String(e.authorName ?? actor.name),
                    notes: String(e.notes ?? ''),
                    createdAt: String(e.createdAt ?? new Date().toISOString()),
                  }))
              : [];

            rawItems.push({
              unit: normalizeUnitValue(String(item.unit ?? 'MONSENHOR')),
              name,
              cpf: String(item.cpf ?? ''),
              phone: String(item.phone ?? 'Não informado').trim() || 'Não informado',
              email: String(item.email ?? '').trim(),
              birthDate,
              planName: String(item.planName ?? '').trim(),
              monthlyFeeCents: Math.max(0, Math.round(Number(item.monthlyFeeCents ?? 0) || 0)),
              billingDay: Math.min(31, Math.max(1, Number(item.billingDay ?? 10) || 10)),
              healthNotes: String(item.healthNotes ?? ''),
              lgpdConsent: item.lgpdConsent !== false,
              lgpdConsentDate: String(item.lgpdConsentDate ?? ''),
              active: item.active !== false,
              evolutions: evos,
            });
          }
        } else {
          // CSV import: supports both Studio Lima 12-col export and original 7-col spreadsheet
          const rows = parseSemicolonCsvRows(trimmed);
          if (rows.length < 2) {
            throw new HttpError(400, 'Arquivo CSV vazio ou sem registros.', 'INVALID_IMPORT_CSV');
          }
          const header = rows[0].map((h) => h.toLowerCase());
          const isExtendedCsv = header.some((h) => h.includes('plano')) || rows[0].length >= 10;

          for (const cols of rows.slice(1)) {
            const name = (cols[0] ?? '').trim();
            if (name.length < 2) continue;

            const rawBirth = (cols[1] ?? '').trim();
            let birthDate = '';
            if (rawBirth) {
              try {
                birthDate = normalizeBirthDate(rawBirth);
              } catch {
                birthDate = '';
              }
            }

            if (isExtendedCsv) {
              const feeNum = Number((cols[7] ?? '').replace(',', '.'));
              const monthlyFeeCents = Number.isFinite(feeNum) && feeNum > 0 ? Math.round(feeNum * 100) : 0;
              const billingDay = Math.min(31, Math.max(1, Number(cols[8] ?? 10) || 10));
              const lgpdVal = (cols[10] ?? 'Sim').toLowerCase();
              const statusVal = (cols[11] ?? 'Ativo').toLowerCase();
              rawItems.push({
                unit: normalizeUnitValue(cols[5] ?? 'MONSENHOR'),
                name,
                cpf: (cols[2] ?? '').trim(),
                phone: (cols[3] ?? '').trim() || 'Não informado',
                email: (cols[4] ?? '').trim(),
                birthDate,
                planName: (cols[6] ?? '').trim(),
                monthlyFeeCents,
                billingDay,
                healthNotes: (cols[9] ?? '').trim(),
                lgpdConsent: !lgpdVal.startsWith('n'),
                lgpdConsentDate: '',
                active: !statusVal.includes('inativo'),
                evolutions: [],
              });
            } else {
              const notesRaw = (cols[5] ?? '').replace(/\s*\n\s*/g, ' ').trim();
              const statusRaw = (cols[6] ?? '').toLowerCase();
              rawItems.push({
                unit: normalizeUnitValue(cols[4] ?? 'MONSENHOR'),
                name,
                cpf: (cols[2] ?? '').trim(),
                phone: (cols[3] ?? '').trim() || 'Não informado',
                email: '',
                birthDate,
                planName: '',
                monthlyFeeCents: 0,
                billingDay: 10,
                healthNotes:
                  notesRaw && notesRaw !== 'Sem agendamentos' ? `Histórico importado: ${notesRaw}` : '',
                lgpdConsent: true,
                lgpdConsentDate: '',
                active: !statusRaw.includes('inativo'),
                evolutions: [],
              });
            }
          }
        }
      } else {
        throw new HttpError(400, 'Envie um arquivo JSON ou CSV válido.', 'INVALID_IMPORT_PAYLOAD');
      }

      if (rawItems.length === 0) {
        throw new HttpError(400, 'Nenhum cliente válido encontrado no arquivo.', 'EMPTY_IMPORT');
      }

      // Deduplicate within file (preferring records with full CPF)
      const deduped = new Map<string, NormalizedImportClient>();
      let duplicatesInFile = 0;
      for (const item of rawItems) {
        const key = `${item.unit}:${item.name.toLowerCase().replace(/\s+/g, ' ')}`;
        const prev = deduped.get(key);
        if (!prev) {
          deduped.set(key, item);
        } else {
          duplicatesInFile++;
          if (!resolveImportCpf(prev.cpf).hasFull && resolveImportCpf(item.cpf).hasFull) {
            deduped.set(key, item);
          }
        }
      }

      const existingRowsResult = await pool.query(
        'SELECT id, unit, name FROM clients'
      );
      const existingRows = existingRowsResult.rows as Array<{ id: string; unit: UnitCode; name: string }>;
      const existingByKey = new Map(
        existingRows.map((r) => [`${r.unit}:${r.name.toLowerCase().replace(/\s+/g, ' ')}`, r.id])
      );

      const now = new Date().toISOString();
      
      let importedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      await pool.query('BEGIN');
      try {
        for (const [key, item] of deduped.entries()) {
          const cpfInfo = resolveImportCpf(item.cpf);
          const existingId = existingByKey.get(key);
          const consentDate = item.lgpdConsent ? item.lgpdConsentDate || now.slice(0, 10) : '';

          if (existingId) {
            if (mode === 'update') {
              await pool.query(
                `UPDATE clients
                 SET cpf_encrypted = $1, cpf_masked = $2, phone = $3, email = $4, birth_date = $5,
                     plan_name = $6, monthly_fee_cents = $7, billing_day = $8,
                     health_notes_encrypted = $9, lgpd_consent = $10, active = $11, updated_at = $12
                 WHERE id = $13`,
                [
                  encryptSensitive(cpfInfo.rawForEncrypt, config.dataKey),
                  cpfInfo.masked,
                  item.phone,
                  item.email,
                  item.birthDate,
                  item.planName,
                  item.monthlyFeeCents,
                  item.billingDay,
                  encryptSensitive(item.healthNotes, config.dataKey),
                  item.lgpdConsent,
                  item.active,
                  now,
                  existingId,
                ]
              );
              updatedCount++;
            } else {
              skippedCount++;
            }
            continue;
          }

          const clientId = crypto.randomUUID();
          await pool.query(
            `INSERT INTO clients (
              id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
              plan_name, monthly_fee_cents, billing_day,
              health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
              active, created_by, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
            [
              clientId,
              item.unit,
              item.name,
              encryptSensitive(cpfInfo.rawForEncrypt, config.dataKey),
              cpfInfo.masked,
              item.phone,
              item.email,
              item.birthDate,
              item.planName,
              item.monthlyFeeCents,
              item.billingDay,
              encryptSensitive(item.healthNotes, config.dataKey),
              item.lgpdConsent,
              consentDate,
              false,
              item.active,
              actor.userId,
              now,
              now,
            ]
          );

          for (const ev of item.evolutions) {
            await pool.query(
              `INSERT INTO client_evolutions (
                id, client_id, unit, appointment_id, author_id, author_name, notes_encrypted, created_at
              ) VALUES ($1, $2, $3, NULL, $4, $5, $6, $7)`,
              [
                crypto.randomUUID(),
                clientId,
                item.unit,
                actor.userId,
                ev.authorName,
                encryptSensitive(ev.notes, config.dataKey),
                ev.createdAt || now,
              ]
            );
          }

          importedCount++;
        }

        await recordAuditLog(pool, {
          actorUserId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          action: 'CLIENT_BULK_IMPORT',
          entityType: 'CLIENT',
          unit: 'ALL',
          summary: `${actor.name} importou ${importedCount} cliente(s) (${updatedCount} atualizado(s), ${skippedCount} ignorado(s)).`,
          ipAddress: getClientIp(req),
        });

        await pool.query('COMMIT');
      } catch (err) {
        await pool.query('ROLLBACK');
        throw err;
      }

      res.status(201).json({
        importedCount,
        updatedCount,
        skippedCount,
        duplicatesInFile,
        totalProcessed: deduped.size,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const actor = req.actor!;
      const rowResult = await pool.query(
        `SELECT id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
                plan_name, monthly_fee_cents, billing_day,
                health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
                active, created_at, updated_at
         FROM clients WHERE id = $1`,
        [req.params.id]
      );
      const row = rowResult.rows[0] as
        | {
            id: string;
            unit: UnitCode;
            name: string;
            cpf_encrypted: string;
            cpf_masked: string;
            phone: string;
            email: string;
            birth_date: string;
            plan_name: string;
            monthly_fee_cents: number;
            billing_day: number;
            health_notes_encrypted: string;
            lgpd_consent: boolean;
            lgpd_consent_date: string;
            lgpd_anonymized: boolean;
            active: boolean;
            created_at: string;
            updated_at: string;
          }
        | undefined;

      if (!row) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      assertUnitAccess(actor, row.unit);

      const evolutionsResult = await pool.query(
        `SELECT id, client_id, unit, appointment_id, author_id, author_name, notes_encrypted, created_at
         FROM client_evolutions
         WHERE client_id = $1 AND unit = $2
         ORDER BY created_at DESC`,
        [row.id, row.unit]
      );
      const evolutions = evolutionsResult.rows as Array<{
        id: string;
        client_id: string;
        unit: UnitCode;
        appointment_id: string | null;
        author_id: string | null;
        author_name: string;
        notes_encrypted: string;
        created_at: string;
      }>;

      const appointmentsResult = await pool.query(
        `SELECT a.id, a.unit, a.date, a.start_time, a.end_time, a.modality, a.status,
                a.attendance_note, u.name AS instructor_name
         FROM appointments a
         LEFT JOIN users u ON u.id = a.instructor_id
         WHERE a.client_id = $1 AND a.unit = $2
         ORDER BY a.date DESC, a.start_time DESC`,
        [row.id, row.unit]
      );
      const appointments = appointmentsResult.rows as Array<{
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

      const paymentsResult = await pool.query(
        `SELECT id, unit, description, amount_cents, method, status, due_date, paid_at
         FROM payments
         WHERE client_id = $1 AND unit = $2
         ORDER BY due_date DESC`,
        [row.id, row.unit]
      );
      const payments = paymentsResult.rows as Array<{
        id: string;
        unit: UnitCode;
        description: string;
        amount_cents: number;
        method: string;
        status: string;
        due_date: string;
        paid_at: string | null;
      }>;

      if (req.query.revealHealth === '1') {
        await recordAuditLog(pool, {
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
          planName: row.plan_name,
          monthlyFeeCents: row.monthly_fee_cents,
          billingDay: row.billing_day,
          healthNotes: decryptSensitive(row.health_notes_encrypted, config.dataKey),
          lgpdConsent: row.lgpd_consent,
          lgpdConsentDate: row.lgpd_consent_date,
          lgpdAnonymized: row.lgpd_anonymized,
          active: row.active,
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
          paidAt: p.paid_at ?? '',
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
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

      await pool.query(
        `INSERT INTO clients (
          id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
          plan_name, monthly_fee_cents, billing_day,
          health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
          active, created_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
        [
          id,
          data.unit,
          data.name,
          cpfEncrypted,
          cpfMasked,
          data.phone,
          data.email,
          normalizedBirthDate,
          data.planName,
          data.monthlyFeeCents,
          data.billingDay,
          healthEncrypted,
          data.lgpdConsent,
          consentDate,
          false,
          data.active,
          actor.userId,
          now,
          now,
        ]
      );

      await recordAuditLog(pool, {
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
          planName: data.planName,
          monthlyFeeCents: data.monthlyFeeCents,
          billingDay: data.billingDay,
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

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateClientSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const existingResult = await pool.query(
        `SELECT id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
                plan_name, monthly_fee_cents, billing_day,
                health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized, active
         FROM clients WHERE id = $1`,
        [req.params.id]
      );
      const existing = existingResult.rows[0] as
        | {
            id: string;
            unit: UnitCode;
            name: string;
            cpf_encrypted: string;
            cpf_masked: string;
            phone: string;
            email: string;
            birth_date: string;
            plan_name: string;
            monthly_fee_cents: number;
            billing_day: number;
            health_notes_encrypted: string;
            lgpd_consent: boolean;
            lgpd_consent_date: string;
            lgpd_anonymized: boolean;
            active: boolean;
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
      const nextPlanName = parsed.data.planName ?? existing.plan_name;
      const nextMonthlyFeeCents = parsed.data.monthlyFeeCents ?? existing.monthly_fee_cents;
      const nextBillingDay = parsed.data.billingDay ?? existing.billing_day;
      const nextHealthEncrypted =
        parsed.data.healthNotes !== undefined
          ? encryptSensitive(parsed.data.healthNotes, config.dataKey)
          : existing.health_notes_encrypted;
      const nextLgpdConsent =
        parsed.data.lgpdConsent !== undefined ? parsed.data.lgpdConsent : Boolean(existing.lgpd_consent);
      const nextConsentDate =
        nextLgpdConsent && !existing.lgpd_consent_date
          ? new Date().toISOString().slice(0, 10)
          : existing.lgpd_consent_date;
      const nextActive =
        parsed.data.active !== undefined ? parsed.data.active : Boolean(existing.active);
      const now = new Date().toISOString();

      await pool.query(
        `UPDATE clients
         SET unit = $1, name = $2, cpf_encrypted = $3, cpf_masked = $4, phone = $5, email = $6,
             birth_date = $7, plan_name = $8, monthly_fee_cents = $9, billing_day = $10,
             health_notes_encrypted = $11, lgpd_consent = $12, lgpd_consent_date = $13,
             active = $14, updated_at = $15
         WHERE id = $16 AND unit = $17`,
        [
          nextUnit,
          nextName,
          nextCpfEncrypted,
          nextCpfMasked,
          nextPhone,
          nextEmail,
          nextBirthDate,
          nextPlanName,
          nextMonthlyFeeCents,
          nextBillingDay,
          nextHealthEncrypted,
          nextLgpdConsent,
          nextConsentDate,
          nextActive,
          now,
          existing.id,
          existing.unit,
        ]
      );

      await recordAuditLog(pool, {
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
          planName: nextPlanName,
          monthlyFeeCents: nextMonthlyFeeCents,
          billingDay: nextBillingDay,
          hasHealthNotes: nextHealthEncrypted.length > 0,
          lgpdConsent: nextLgpdConsent,
          lgpdConsentDate: nextConsentDate,
          lgpdAnonymized: existing.lgpd_anonymized,
          active: nextActive,
          updatedAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/evolutions', async (req, res, next) => {
    try {
      const parsed = evolutionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }

      const actor = req.actor!;
      const clientResult = await pool.query(
        'SELECT id, unit, name FROM clients WHERE id = $1',
        [req.params.id]
      );
      const client = clientResult.rows[0] as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      assertUnitAccess(actor, client.unit);

      const appointmentId = parsed.data.appointmentId || null;
      if (appointmentId) {
        const apptResult = await pool.query(
          'SELECT id, unit, client_id FROM appointments WHERE id = $1',
          [appointmentId]
        );
        const appt = apptResult.rows[0] as { id: string; unit: UnitCode; client_id: string } | undefined;
        if (!appt || appt.unit !== client.unit || appt.client_id !== client.id) {
          throw new HttpError(400, 'Agendamento incompatível com este cliente/unidade.', 'INVALID_APPOINTMENT');
        }
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await pool.query(
        `INSERT INTO client_evolutions (
          id, client_id, unit, appointment_id, author_id, author_name, notes_encrypted, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          id,
          client.id,
          client.unit,
          appointmentId,
          actor.userId,
          actor.name,
          encryptSensitive(parsed.data.notes, config.dataKey),
          now,
        ]
      );

      await recordAuditLog(pool, {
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
  router.get('/:id/lgpd-export', requireRole('DONO'), async (req, res, next) => {
    try {
      const actor = req.actor!;
      const clientResult = await pool.query('SELECT * FROM clients WHERE id = $1', [req.params.id]);
      const client = clientResult.rows[0] as Record<string, unknown> | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      const evolutionsResult = await pool.query(
        'SELECT id, author_name, notes_encrypted, created_at FROM client_evolutions WHERE client_id = $1 ORDER BY created_at DESC',
        [req.params.id]
      );
      const evolutions = evolutionsResult.rows as Array<{
        id: string;
        author_name: string;
        notes_encrypted: string;
        created_at: string;
      }>;

      await recordAuditLog(pool, {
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
          lgpdConsent: Boolean(client.lgpd_consent),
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
  router.post('/:id/lgpd-anonymize', requireRole('DONO'), async (req, res, next) => {
    try {
      const actor = req.actor!;
      const clientResult = await pool.query(
        'SELECT id, unit, name FROM clients WHERE id = $1',
        [req.params.id]
      );
      const client = clientResult.rows[0] as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      const now = new Date().toISOString();
      const anonName = `Titular Anonimizado (${client.id.slice(0, 6)})`;

      await pool.query(
        `UPDATE clients
         SET name = $1, cpf_encrypted = '', cpf_masked = '***.***.***-**', phone = '(00) 00000-0000',
             email = '', birth_date = '', health_notes_encrypted = '', lgpd_consent = false,
             lgpd_anonymized = true, active = false, updated_at = $2
         WHERE id = $3`,
        [anonName, now, client.id]
      );

      await pool.query('DELETE FROM client_evolutions WHERE client_id = $1', [client.id]);

      await recordAuditLog(pool, {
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
  router.delete('/:id', requireRole('DONO'), async (req, res, next) => {
    try {
      const actor = req.actor!;
      const clientResult = await pool.query(
        'SELECT id, unit, name FROM clients WHERE id = $1',
        [req.params.id]
      );
      const client = clientResult.rows[0] as { id: string; unit: UnitCode; name: string } | undefined;

      if (!client) {
        throw new HttpError(404, 'Cliente não encontrado.', 'NOT_FOUND');
      }

      await pool.query('DELETE FROM clients WHERE id = $1', [client.id]);

      await recordAuditLog(pool, {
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
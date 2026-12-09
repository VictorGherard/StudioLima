import crypto from 'node:crypto';
import { Router } from 'express';
import type { DbPool } from '../db/database.js';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { getClientIp, HttpError } from '../security/auth.js';
import { encryptSensitive, maskCpf } from '../security/crypto.js';
import { recordAuditLog } from '../security/audit.js';
import { createRateLimiter } from '../security/rate-limit.js';
import { isValidCpf } from '../security/validation.js';

const registerSchema = z.object({
  unit: z.enum(['LAFAIETE', 'MONSENHOR']),
  name: z.string().trim().min(2, 'Informe seu nome completo.'),
  cpf: z.string().trim().optional().default(''),
  phone: z.string().trim().min(6, 'Informe um telefone válido.'),
  email: z.string().trim().email('E-mail inválido.').or(z.literal('')).optional().default(''),
  birthDate: z.string().trim().optional().default(''),
  healthNotes: z.string().trim().optional().default(''),
  lgpdConsent: z.boolean().refine((v) => v === true, 'É necessário aceitar o consentimento LGPD.'),
});

function normalizeBirthDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  let year: number;
  let month: number;
  let day: number;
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

export function createPublicRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();

  // Throttle public self-registration per IP to mitigate spam (10 tries / 10 min).
  const registerRateLimiter = createRateLimiter({
    limit: 10,
    windowMs: 10 * 60 * 1000,
    keyPrefix: 'public-register',
  });

  // Public self-registration (no authentication required)
  router.post('/register', registerRateLimiter, async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
        return;
      }
      const data = parsed.data;

      if (data.cpf && !isValidCpf(data.cpf)) {
        throw new HttpError(400, 'CPF inválido. Verifique os números digitados.', 'INVALID_CPF');
      }

      const normalizedBirthDate = normalizeBirthDate(data.birthDate);

      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await pool.query(
        `INSERT INTO clients (
          id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
          health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
          active, created_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10, false, false, NULL, $11, $12)`,
        [
          id,
          data.unit,
          data.name,
          encryptSensitive(data.cpf, config.dataKey),
          maskCpf(data.cpf),
          data.phone,
          data.email,
          normalizedBirthDate,
          encryptSensitive(data.healthNotes, config.dataKey),
          now.slice(0, 10),
          now,
          now,
        ]
      );

      await recordAuditLog(pool, {
        actorUserId: null,
        actorName: 'Auto-cadastro (Público)',
        actorRole: 'PACIENTE',
        action: 'CLIENT_SELF_REGISTER',
        entityType: 'CLIENT',
        entityId: id,
        unit: data.unit,
        summary: `Novo auto-cadastro de paciente (pendente de aprovação): ${data.name} (${data.unit}).`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({
        ok: true,
        message: 'Cadastro enviado! Aguarde a aprovação da equipe Studio Lima.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
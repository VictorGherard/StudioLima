import crypto from 'node:crypto';
import { Router } from 'express';
import type { DbPool } from '../db/database.js';
import { z } from 'zod';
import { ALL_UNITS, type AppConfig, type UnitCode } from '../config.js';
import {
  authenticateMiddleware,
  getClientIp,
  parseUnitsJson,
  requireRole,
  type UserRole,
} from '../security/auth.js';
import { generateResetCode, hashPassword, hashToken } from '../security/crypto.js';
import { recordAuditLog } from '../security/audit.js';

const unitSchema = z.enum(['LAFAIETE', 'MONSENHOR']);

const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome completo.'),
  email: z.string().trim().email('E-mail inválido.'),
  password: z.string().min(8, 'A senha deve ter no mínimo 8 caracteres.'),
  role: z.enum(['DONO', 'INSTRUTOR']),
  units: z.array(unitSchema).min(1, 'Selecione ao menos uma unidade.'),
  specialty: z.string().trim().max(120).optional().default(''),
  active: z.boolean().optional().default(true),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome completo.').optional(),
  email: z.string().trim().email('E-mail inválido.').optional(),
  role: z.enum(['DONO', 'INSTRUTOR']).optional(),
  units: z.array(unitSchema).min(1, 'Selecione ao menos uma unidade.').optional(),
  specialty: z.string().trim().max(120).optional(),
  active: z.boolean().optional(),
});

const setPasswordSchema = z.object({
  newPassword: z.string().min(8, 'A nova senha deve ter no mínimo 8 caracteres.'),
});

function serializeUserRow(row: {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  units_json: string;
  specialty: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    units: parseUnitsJson(row.units_json, row.role),
    specialty: row.specialty,
    active: row.active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createUsersRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();

  // Strictly DONO-only for the entire /api/users admin panel
  router.use(authenticateMiddleware(pool, config), requireRole('DONO'));

  router.get('/', async (_req, res) => {
    const usersResult = await pool.query(
      `SELECT id, name, email, role, units_json, specialty, active, created_at, updated_at
       FROM users
       ORDER BY role ASC, name ASC`
    );
    const rows = usersResult.rows as Array<{
      id: string;
      name: string;
      email: string;
      role: UserRole;
      units_json: string;
      specialty: string;
      active: boolean;
      created_at: string;
      updated_at: string;
    }>;

    const now = Date.now();
    const pendingResetsResult = await pool.query(
      `SELECT user_id, COUNT(*) AS cnt FROM password_reset_tokens
       WHERE used_at IS NULL AND expires_at >= $1
       GROUP BY user_id`,
      [now]
    );
    const pendingResets = pendingResetsResult.rows as Array<{ user_id: string; cnt: number }>;

    const pendingMap = new Map(pendingResets.map((r) => [r.user_id, r.cnt > 0]));

    res.json({
      users: rows.map((row) => ({
        ...serializeUserRow(row),
        hasPendingResetRequest: pendingMap.get(row.id) ?? false,
      })),
    });
  });

  router.post('/', async (req, res) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
      return;
    }

    const { name, email, password, role, units, specialty, active } = parsed.data;
    const existingResult = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existingResult.rows.length > 0) {
      res.status(409).json({ error: 'Já existe um usuário cadastrado com este e-mail.' });
      return;
    }

    const effectiveUnits: UnitCode[] = role === 'DONO' ? [...ALL_UNITS] : Array.from(new Set(units));
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await pool.query(
      `INSERT INTO users (
        id, name, email, password_hash, role, units_json, specialty, active, token_version, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9, $10)`,
      [
        id,
        name,
        email.toLowerCase(),
        hashPassword(password),
        role,
        JSON.stringify(effectiveUnits),
        specialty,
        active,
        now,
        now,
      ]
    );

    const actor = req.actor!;
    await recordAuditLog(pool, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'USER_CREATE',
      entityType: 'USER',
      entityId: id,
      unit: effectiveUnits.join(','),
      summary: `Usuário criado: ${name} (${role}) — unidades: ${effectiveUnits.join(', ')}.`,
      details: { email: email.toLowerCase(), role, units: effectiveUnits, active },
      ipAddress: getClientIp(req),
    });

    const createdResult = await pool.query(
      'SELECT id, name, email, role, units_json, specialty, active, created_at, updated_at FROM users WHERE id = $1',
      [id]
    );
    const created = createdResult.rows[0] as Parameters<typeof serializeUserRow>[0];

    res.status(201).json({ user: serializeUserRow(created) });
  });

  router.patch('/:id', async (req, res) => {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
      return;
    }

    const existingResult = await pool.query(
      'SELECT id, name, email, role, units_json, specialty, active, token_version FROM users WHERE id = $1',
      [req.params.id]
    );
    const existing = existingResult.rows[0] as
      | {
          id: string;
          name: string;
          email: string;
          role: UserRole;
          units_json: string;
          specialty: string;
          active: boolean;
          token_version: number;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const actor = req.actor!;
    const nextRole: UserRole = parsed.data.role ?? existing.role;
    const nextActive = parsed.data.active !== undefined ? parsed.data.active : existing.active;

    // Prevent owner from locking themselves out or leaving zero active owners
    if (existing.id === actor.userId && (!nextActive || nextRole !== 'DONO')) {
      res.status(400).json({
        error: 'Você não pode desativar sua própria conta ou remover seu próprio perfil de DONO.',
      });
      return;
    }

    if (existing.role === 'DONO' && (nextRole !== 'DONO' || !nextActive)) {
      const otherOwnersResult = await pool.query(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'DONO' AND active = true AND id != $1",
        [existing.id]
      );
      const otherOwners = otherOwnersResult.rows[0] as { cnt: number };
      if (otherOwners.cnt === 0) {
        res.status(400).json({ error: 'Deve existir ao menos um DONO ativo no sistema.' });
        return;
      }
    }

    const nextEmail = parsed.data.email ? parsed.data.email.toLowerCase() : existing.email;
    if (nextEmail !== existing.email) {
      const conflictResult = await pool.query(
        'SELECT id FROM users WHERE email = $1 AND id != $2',
        [nextEmail, existing.id]
      );
      if (conflictResult.rows.length > 0) {
        res.status(409).json({ error: 'E-mail já está em uso por outro usuário.' });
        return;
      }
    }

    const currentUnits = parseUnitsJson(existing.units_json, existing.role);
    const nextUnits: UnitCode[] =
      nextRole === 'DONO'
        ? [...ALL_UNITS]
        : Array.from(new Set(parsed.data.units ?? (currentUnits.length > 0 ? currentUnits : ['LAFAIETE'])));

    const nextName = parsed.data.name ?? existing.name;
    const nextSpecialty = parsed.data.specialty ?? existing.specialty;
    const shouldRevokeSessions = !nextActive || nextRole !== existing.role;
    const nextTokenVersion = shouldRevokeSessions ? existing.token_version + 1 : existing.token_version;
    const now = new Date().toISOString();

    await pool.query(
      `UPDATE users
       SET name = $1, email = $2, role = $3, units_json = $4, specialty = $5, active = $6, token_version = $7, updated_at = $8
       WHERE id = $9`,
      [
        nextName,
        nextEmail,
        nextRole,
        JSON.stringify(nextUnits),
        nextSpecialty,
        nextActive,
        nextTokenVersion,
        now,
        existing.id,
      ]
    );

    if (shouldRevokeSessions) {
      await pool.query('DELETE FROM sessions WHERE user_id = $1', [existing.id]);
    }

    const action = nextActive !== existing.active ? 'USER_STATUS_CHANGE' : 'USER_UPDATE';
    await recordAuditLog(pool, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action,
      entityType: 'USER',
      entityId: existing.id,
      unit: nextUnits.join(','),
      summary: `Usuário atualizado: ${nextName} (${nextRole}, ${nextActive ? 'Ativo' : 'Inativo'}).`,
      details: {
        role: nextRole,
        units: nextUnits,
        active: nextActive,
      },
      ipAddress: getClientIp(req),
    });

    const updatedResult = await pool.query(
      'SELECT id, name, email, role, units_json, specialty, active, created_at, updated_at FROM users WHERE id = $1',
      [existing.id]
    );
    const updated = updatedResult.rows[0] as Parameters<typeof serializeUserRow>[0];

    res.json({ user: serializeUserRow(updated) });
  });

  router.post('/:id/reset-code', async (req, res) => {
    const userResult = await pool.query(
      'SELECT id, name, email, role, active FROM users WHERE id = $1',
      [req.params.id]
    );
    const user = userResult.rows[0] as
      | { id: string; name: string; email: string; role: string; active: boolean }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const code = generateResetCode();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;

    await pool.query(
      `INSERT INTO password_reset_tokens (id, user_id, code_hash, requested_by, expires_at, created_at)
       VALUES ($1, $2, $3, 'DONO', $4, $5)`,
      [crypto.randomUUID(), user.id, hashToken(code), expiresAt, new Date(now).toISOString()]
    );

    const actor = req.actor!;
    await recordAuditLog(pool, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'PASSWORD_RESET_CODE_GENERATED',
      entityType: 'USER',
      entityId: user.id,
      summary: `${actor.name} gerou código de redefinição de senha para ${user.name}.`,
      ipAddress: getClientIp(req),
    });

    res.json({
      code,
      expiresAt,
      email: user.email,
    });
  });

  router.post('/:id/set-password', async (req, res) => {
    const parsed = setPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Senha inválida.' });
      return;
    }

    const userResult = await pool.query(
      'SELECT id, name, token_version FROM users WHERE id = $1',
      [req.params.id]
    );
    const user = userResult.rows[0] as { id: string; name: string; token_version: number } | undefined;

    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const now = new Date().toISOString();
    await pool.query(
      'UPDATE users SET password_hash = $1, token_version = $2, updated_at = $3 WHERE id = $4',
      [hashPassword(parsed.data.newPassword), user.token_version + 1, now, user.id]
    );
    await pool.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);

    const actor = req.actor!;
    await recordAuditLog(pool, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'USER_PASSWORD_RESET_BY_DONO',
      entityType: 'USER',
      entityId: user.id,
      summary: `${actor.name} redefiniu diretamente a senha de ${user.name}.`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.delete('/:id', async (req, res) => {
    const actor = req.actor!;
    if (req.params.id === actor.userId) {
      res.status(400).json({ error: 'Você não pode excluir sua própria conta.' });
      return;
    }

    const userResult = await pool.query(
      'SELECT id, name, email, role FROM users WHERE id = $1',
      [req.params.id]
    );
    const user = userResult.rows[0] as { id: string; name: string; email: string; role: UserRole } | undefined;

    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    if (user.role === 'DONO') {
      const otherOwnersResult = await pool.query(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'DONO' AND active = true AND id != $1",
        [user.id]
      );
      const otherOwners = otherOwnersResult.rows[0] as { cnt: number };
      if (otherOwners.cnt === 0) {
        res.status(400).json({ error: 'Não é possível excluir o único DONO ativo do sistema.' });
        return;
      }
    }

    await pool.query('DELETE FROM users WHERE id = $1', [user.id]);

    await recordAuditLog(pool, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'USER_DELETE',
      entityType: 'USER',
      entityId: user.id,
      summary: `Usuário excluído: ${user.name} (${user.email}).`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  return router;
}
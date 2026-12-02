import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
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
  active: number;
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
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createUsersRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();

  // Strictly DONO-only for the entire /api/users admin panel
  router.use(authenticateMiddleware(db, config), requireRole('DONO'));

  router.get('/', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT id, name, email, role, units_json, specialty, active, created_at, updated_at
         FROM users
         ORDER BY role ASC, name ASC`
      )
      .all() as Array<{
      id: string;
      name: string;
      email: string;
      role: UserRole;
      units_json: string;
      specialty: string;
      active: number;
      created_at: string;
      updated_at: string;
    }>;

    const now = Date.now();
    const pendingResets = db
      .prepare(
        `SELECT user_id, COUNT(*) AS cnt FROM password_reset_tokens
         WHERE used_at IS NULL AND expires_at >= ?
         GROUP BY user_id`
      )
      .all(now) as Array<{ user_id: string; cnt: number }>;

    const pendingMap = new Map(pendingResets.map((r) => [r.user_id, r.cnt > 0]));

    res.json({
      users: rows.map((row) => ({
        ...serializeUserRow(row),
        hasPendingResetRequest: pendingMap.get(row.id) ?? false,
      })),
    });
  });

  router.post('/', (req, res) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
      return;
    }

    const { name, email, password, role, units, specialty, active } = parsed.data;
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'Já existe um usuário cadastrado com este e-mail.' });
      return;
    }

    const effectiveUnits: UnitCode[] = role === 'DONO' ? [...ALL_UNITS] : Array.from(new Set(units));
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO users (
        id, name, email, password_hash, role, units_json, specialty, active, token_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(
      id,
      name,
      email.toLowerCase(),
      hashPassword(password),
      role,
      JSON.stringify(effectiveUnits),
      specialty,
      active ? 1 : 0,
      now,
      now
    );

    const actor = req.actor!;
    recordAuditLog(db, {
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

    const created = db
      .prepare(
        'SELECT id, name, email, role, units_json, specialty, active, created_at, updated_at FROM users WHERE id = ?'
      )
      .get(id) as Parameters<typeof serializeUserRow>[0];

    res.status(201).json({ user: serializeUserRow(created) });
  });

  router.patch('/:id', (req, res) => {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
      return;
    }

    const existing = db
      .prepare(
        'SELECT id, name, email, role, units_json, specialty, active, token_version FROM users WHERE id = ?'
      )
      .get(req.params.id) as
      | {
          id: string;
          name: string;
          email: string;
          role: UserRole;
          units_json: string;
          specialty: string;
          active: number;
          token_version: number;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const actor = req.actor!;
    const nextRole: UserRole = parsed.data.role ?? existing.role;
    const nextActive = parsed.data.active !== undefined ? (parsed.data.active ? 1 : 0) : existing.active;

    // Prevent owner from locking themselves out or leaving zero active owners
    if (existing.id === actor.userId && (nextActive === 0 || nextRole !== 'DONO')) {
      res.status(400).json({
        error: 'Você não pode desativar sua própria conta ou remover seu próprio perfil de DONO.',
      });
      return;
    }

    if (existing.role === 'DONO' && (nextRole !== 'DONO' || nextActive === 0)) {
      const otherOwners = db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'DONO' AND active = 1 AND id != ?")
        .get(existing.id) as { cnt: number };
      if (otherOwners.cnt === 0) {
        res.status(400).json({ error: 'Deve existir ao menos um DONO ativo no sistema.' });
        return;
      }
    }

    const nextEmail = parsed.data.email ? parsed.data.email.toLowerCase() : existing.email;
    if (nextEmail !== existing.email) {
      const conflict = db
        .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
        .get(nextEmail, existing.id);
      if (conflict) {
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
    const shouldRevokeSessions = nextActive === 0 || nextRole !== existing.role;
    const nextTokenVersion = shouldRevokeSessions ? existing.token_version + 1 : existing.token_version;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE users
       SET name = ?, email = ?, role = ?, units_json = ?, specialty = ?, active = ?, token_version = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextName,
      nextEmail,
      nextRole,
      JSON.stringify(nextUnits),
      nextSpecialty,
      nextActive,
      nextTokenVersion,
      now,
      existing.id
    );

    if (shouldRevokeSessions) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id);
    }

    const action = nextActive !== existing.active ? 'USER_STATUS_CHANGE' : 'USER_UPDATE';
    recordAuditLog(db, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action,
      entityType: 'USER',
      entityId: existing.id,
      unit: nextUnits.join(','),
      summary: `Usuário atualizado: ${nextName} (${nextRole}, ${nextActive === 1 ? 'Ativo' : 'Inativo'}).`,
      details: {
        role: nextRole,
        units: nextUnits,
        active: nextActive === 1,
      },
      ipAddress: getClientIp(req),
    });

    const updated = db
      .prepare(
        'SELECT id, name, email, role, units_json, specialty, active, created_at, updated_at FROM users WHERE id = ?'
      )
      .get(existing.id) as Parameters<typeof serializeUserRow>[0];

    res.json({ user: serializeUserRow(updated) });
  });

  router.post('/:id/reset-code', (req, res) => {
    const user = db
      .prepare('SELECT id, name, email, role, active FROM users WHERE id = ?')
      .get(req.params.id) as
      | { id: string; name: string; email: string; role: string; active: number }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const code = generateResetCode();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;

    db.prepare(
      `INSERT INTO password_reset_tokens (id, user_id, code_hash, requested_by, expires_at, created_at)
       VALUES (?, ?, ?, 'DONO', ?, ?)`
    ).run(crypto.randomUUID(), user.id, hashToken(code), expiresAt, new Date(now).toISOString());

    const actor = req.actor!;
    recordAuditLog(db, {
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

  router.post('/:id/set-password', (req, res) => {
    const parsed = setPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Senha inválida.' });
      return;
    }

    const user = db
      .prepare('SELECT id, name, token_version FROM users WHERE id = ?')
      .get(req.params.id) as { id: string; name: string; token_version: number } | undefined;

    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE users SET password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?'
    ).run(hashPassword(parsed.data.newPassword), user.token_version + 1, now, user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);

    const actor = req.actor!;
    recordAuditLog(db, {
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

  router.delete('/:id', (req, res) => {
    const actor = req.actor!;
    if (req.params.id === actor.userId) {
      res.status(400).json({ error: 'Você não pode excluir sua própria conta.' });
      return;
    }

    const user = db
      .prepare('SELECT id, name, email, role FROM users WHERE id = ?')
      .get(req.params.id) as { id: string; name: string; email: string; role: UserRole } | undefined;

    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    if (user.role === 'DONO') {
      const otherOwners = db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'DONO' AND active = 1 AND id != ?")
        .get(user.id) as { cnt: number };
      if (otherOwners.cnt === 0) {
        res.status(400).json({ error: 'Não é possível excluir o único DONO ativo do sistema.' });
        return;
      }
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);

    recordAuditLog(db, {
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

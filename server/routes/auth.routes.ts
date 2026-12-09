import crypto from 'node:crypto';
import { Router } from 'express';
import type { DbPool } from '../db/database.js';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import {
  authenticateMiddleware,
  clearSessionCookie,
  createSession,
  getClientIp,
  parseUnitsJson,
  setSessionCookie,
  type UserRole,
} from '../security/auth.js';
import { generateResetCode, hashPassword, hashToken, verifyPassword } from '../security/crypto.js';
import { recordAuditLog } from '../security/audit.js';
import { getIdleTimeoutMinutes } from '../db/init.js';
import { createRateLimiter } from '../security/rate-limit.js';

const loginSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(1, 'Informe a senha.'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.'),
  newPassword: z.string().min(8, 'A nova senha deve ter pelo menos 8 caracteres.'),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
});

const resetPasswordSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
  code: z.string().trim().min(4, 'Informe o código de redefinição.'),
  newPassword: z.string().min(8, 'A nova senha deve ter pelo menos 8 caracteres.'),
});

export function createAuthRouter(pool: DbPool, config: AppConfig): Router {
  const router = Router();
  const requireAuth = authenticateMiddleware(pool, config);

  // Throttle login attempts per IP+email to mitigate brute force (20 tries / 10 min).
  const loginRateLimiter = createRateLimiter({
    limit: 20,
    windowMs: 10 * 60 * 1000,
    keyPrefix: 'login',
    keyGenerator: (req) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      return `${ip}|${email}`;
    },
  });

  router.post('/login', loginRateLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
      return;
    }

    const { email, password } = parsed.data;
    const userResult = await pool.query(
      `SELECT id, name, email, password_hash, role, units_json, specialty, active, token_version
       FROM users WHERE email = $1`,
      [email]
    );
    const user = userResult.rows[0] as
      | {
          id: string;
          name: string;
          email: string;
          password_hash: string;
          role: UserRole;
          units_json: string;
          specialty: string;
          active: boolean;
          token_version: number;
        }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      recordAuditLog(pool, {
        actorUserId: user?.id ?? null,
        actorName: user?.name ?? email,
        actorRole: user?.role ?? 'DESCONHECIDO',
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'SESSION',
        summary: `Tentativa de login inválida para ${email}.`,
        ipAddress: getClientIp(req),
      });
      res.status(401).json({ error: 'E-mail ou senha inválidos.' });
      return;
    }

    if (!user.active) {
      recordAuditLog(pool, {
        actorUserId: user.id,
        actorName: user.name,
        actorRole: user.role,
        action: 'AUTH_LOGIN_BLOCKED_INACTIVE',
        entityType: 'SESSION',
        summary: `Tentativa de login em conta inativa: ${user.email}.`,
        ipAddress: getClientIp(req),
      });
      res.status(403).json({ error: 'Usuário inativo. Contate o administrador (DONO).' });
      return;
    }

    const allowedUnits = parseUnitsJson(user.units_json, user.role);
    if (user.role === 'INSTRUTOR' && allowedUnits.length === 0) {
      res.status(403).json({ error: 'Instrutor sem unidade liberada. Contate o administrador.' });
      return;
    }

    const { rawToken } = await createSession(pool, user, req);
    setSessionCookie(res, config, rawToken);

    const idleTimeoutMinutes = getIdleTimeoutMinutes(pool);
    recordAuditLog(pool, {
      actorUserId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: 'AUTH_LOGIN',
      entityType: 'SESSION',
      unit: user.role === 'DONO' ? 'ALL' : allowedUnits.join(','),
      summary: `${user.name} (${user.role}) realizou login no sistema.`,
      ipAddress: getClientIp(req),
    });

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        allowedUnits,
        specialty: user.specialty,
        idleTimeoutMinutes,
      },
    });
  });

  router.post('/logout', requireAuth, async (req, res) => {
    const actor = req.actor!;
    await pool.query('DELETE FROM sessions WHERE id = $1', [actor.sessionId]);
    clearSessionCookie(res, config);

    recordAuditLog(pool, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'AUTH_LOGOUT',
      entityType: 'SESSION',
      entityId: actor.sessionId,
      summary: `${actor.name} encerrou a sessão.`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.get('/me', requireAuth, async (req, res) => {
    const actor = req.actor!;
    res.json({
      user: {
        id: actor.userId,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        allowedUnits: actor.allowedUnits,
        specialty: actor.specialty,
        idleTimeoutMinutes: actor.idleTimeoutMinutes,
        lastActivityAt: actor.lastActivityAt,
      },
      serverNow: Date.now(),
    });
  });

  router.post('/change-password', requireAuth, async (req, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
      return;
    }

    const actor = req.actor!;
    const userResult = await pool.query(
      'SELECT id, password_hash, token_version FROM users WHERE id = $1',
      [actor.userId]
    );
    const user = userResult.rows[0] as { id: string; password_hash: string; token_version: number } | undefined;

    if (!user || !verifyPassword(parsed.data.currentPassword, user.password_hash)) {
      res.status(400).json({ error: 'Senha atual incorreta.' });
      return;
    }

    const nextVersion = user.token_version + 1;
    const now = new Date().toISOString();
    await pool.query(
      'UPDATE users SET password_hash = $1, token_version = $2, updated_at = $3 WHERE id = $4',
      [hashPassword(parsed.data.newPassword), nextVersion, now, actor.userId]
    );

    // Revoke old sessions and issue a fresh cookie for this session
    await pool.query('DELETE FROM sessions WHERE user_id = $1', [actor.userId]);
    const { rawToken } = await createSession(pool, { id: actor.userId, token_version: nextVersion }, req);
    setSessionCookie(res, config, rawToken);

    recordAuditLog(pool, {
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: actor.userId,
      summary: `${actor.name} alterou a própria senha.`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, message: 'Senha alterada com sucesso.' });
  });

  router.post('/forgot-password', async (req, res) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'E-mail inválido.' });
      return;
    }

    const userResult = await pool.query(
      'SELECT id, name, email, role, active FROM users WHERE email = $1',
      [parsed.data.email]
    );
    const user = userResult.rows[0] as
      | { id: string; name: string; email: string; role: string; active: boolean }
      | undefined;

    if (user && user.active) {
      const code = generateResetCode();
      const now = Date.now();
      const expiresAt = now + 15 * 60 * 1000;
      await pool.query(
        `INSERT INTO password_reset_tokens (id, user_id, code_hash, requested_by, expires_at, created_at)
         VALUES ($1, $2, $3, 'SELF', $4, $5)`,
      [crypto.randomUUID(), user.id, hashToken(code), expiresAt, new Date(now).toISOString()]
      );

      // Local server log for environments without SMTP configured
      console.info(`[FisioGestão][RESET DE SENHA] Usuário: ${user.email} | Código (15 min): ${code}`);

      recordAuditLog(pool, {
        actorUserId: user.id,
        actorName: user.name,
        actorRole: user.role,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'USER',
        entityId: user.id,
        summary: `Solicitação de redefinição de senha registrada para ${user.email}.`,
        ipAddress: getClientIp(req),
      });
    }

    // Uniform response to prevent user enumeration
    res.json({
      ok: true,
      message:
        'Se o e-mail estiver cadastrado e ativo, um código de redefinição (válido por 15 min) foi gerado. Solicite o código ao DONO no Painel Administrativo ou consulte o log local do servidor.',
    });
  });

  router.post('/reset-password', async (req, res) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
      return;
    }

    const { email, code, newPassword } = parsed.data;
    const userResult = await pool.query(
      'SELECT id, name, role, active, token_version FROM users WHERE email = $1',
      [email]
    );
    const user = userResult.rows[0] as
      | { id: string; name: string; role: string; active: boolean; token_version: number }
      | undefined;

    if (!user || !user.active) {
      res.status(400).json({ error: 'Código inválido ou expirado.' });
      return;
    }

    const codeHash = hashToken(code.trim().toUpperCase());
    const now = Date.now();
    const tokenResult = await pool.query(
      `SELECT id FROM password_reset_tokens
       WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL AND expires_at >= $3
       ORDER BY created_at DESC LIMIT 1`,
      [user.id, codeHash, now]
    );
    const tokenRow = tokenResult.rows[0] as { id: string } | undefined;

    if (!tokenRow) {
      res.status(400).json({ error: 'Código inválido ou expirado.' });
      return;
    }

    const nextVersion = user.token_version + 1;
    const nowIso = new Date(now).toISOString();

    await pool.query('UPDATE password_reset_tokens SET used_at = $1 WHERE id = $2', [now, tokenRow.id]);
    await pool.query(
      'UPDATE users SET password_hash = $1, token_version = $2, updated_at = $3 WHERE id = $4',
      [hashPassword(newPassword), nextVersion, nowIso, user.id]
    );
    await pool.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);

    recordAuditLog(pool, {
      actorUserId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'USER',
      entityId: user.id,
      summary: `Senha redefinida com sucesso para ${user.name}.`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, message: 'Senha redefinida com sucesso! Faça login com a nova senha.' });
  });

  return router;
}
import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DbPool } from '../db/database.js';
import { ALL_UNITS, type AppConfig, type UnitCode } from '../config.js';
import { getIdleTimeoutMinutes } from '../db/init.js';
import { generateOpaqueToken, hashToken } from './crypto.js';
import { recordAuditLog } from './audit.js';

export type UserRole = 'DONO' | 'INSTRUTOR';

export interface AuthenticatedActor {
  sessionId: string;
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  allowedUnits: UnitCode[];
  specialty: string;
  idleTimeoutMinutes: number;
  lastActivityAt: number;
}

export class HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

declare global {
  namespace Express {
    interface Request {
      actor?: AuthenticatedActor;
    }
  }
}

export function parseUnitsJson(unitsJson: string, role: UserRole): UnitCode[] {
  if (role === 'DONO') {
    return [...ALL_UNITS];
  }
  try {
    const parsed = JSON.parse(unitsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((u): u is UnitCode => u === 'LAFAIETE' || u === 'MONSENHOR');
  } catch {
    return [];
  }
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || '';
}

export async function createSession(
  pool: DbPool,
  user: { id: string; token_version: number },
  req: Request
): Promise<{ rawToken: string; expiresAt: number }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const nowMs = Date.now();
  const expiresAt = nowMs + 12 * 60 * 60 * 1000; // 12h absolute max
  const id = crypto.randomUUID();

  await pool.query(
    `INSERT INTO sessions (
      id, token_hash, user_id, token_version, last_activity_at, expires_at, ip_address, user_agent, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      id,
      tokenHash,
      user.id,
      user.token_version,
      nowMs,
      expiresAt,
      getClientIp(req),
      String(req.headers['user-agent'] ?? '').slice(0, 255),
      new Date(nowMs).toISOString()
    ]
  );

  return { rawToken, expiresAt };
}

export function setSessionCookie(res: Response, config: AppConfig, rawToken: string): void {
  res.cookie(config.cookieName, rawToken, {
    httpOnly: true,
    sameSite: config.isProduction ? 'none' : 'lax',
    secure: config.isProduction,
    path: '/',
    maxAge: 12 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: config.isProduction ? 'none' : 'lax',
    secure: config.isProduction,
    path: '/',
  });
}

export function authenticateMiddleware(pool: DbPool, config: AppConfig) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawToken = req.cookies?.[config.cookieName];
    if (!rawToken || typeof rawToken !== 'string') {
      res.status(401).json({ error: 'Sessão não autenticada.', code: 'UNAUTHENTICATED' });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const result = await pool.query(
      `SELECT
        s.id AS session_id,
        s.token_version AS session_token_version,
        s.last_activity_at,
        s.expires_at,
        u.id AS user_id,
        u.name,
        u.email,
        u.role,
        u.units_json,
        u.specialty,
        u.active,
        u.token_version AS user_token_version
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1`,
      [tokenHash]
    );
    const row = result.rows[0] as
      | {
          session_id: string;
          session_token_version: number;
          last_activity_at: number;
          expires_at: number;
          user_id: string;
          name: string;
          email: string;
          role: UserRole;
          units_json: string;
          specialty: string;
          active: boolean;
          user_token_version: number;
        }
      | undefined;

    if (!row) {
      clearSessionCookie(res, config);
      res.status(401).json({ error: 'Sessão inválida ou expirada.', code: 'INVALID_SESSION' });
      return;
    }

    if (!row.active || row.session_token_version !== row.user_token_version) {
      await pool.query('DELETE FROM sessions WHERE id = $1', [row.session_id]);
      clearSessionCookie(res, config);
      res.status(401).json({ error: 'Usuário inativo ou sessão revogada.', code: 'SESSION_REVOKED' });
      return;
    }

    const nowMs = Date.now();
    const idleMinutes = getIdleTimeoutMinutes(pool);
    const idleTimeoutMs = idleMinutes * 60 * 1000;

    if (nowMs > row.expires_at) {
      await pool.query('DELETE FROM sessions WHERE id = $1', [row.session_id]);
      clearSessionCookie(res, config);
      res.status(401).json({ error: 'Sessão expirada.', code: 'SESSION_EXPIRED' });
      return;
    }

    if (nowMs - row.last_activity_at > idleTimeoutMs) {
      await pool.query('DELETE FROM sessions WHERE id = $1', [row.session_id]);
      clearSessionCookie(res, config);
      recordAuditLog(pool, {
        actorUserId: row.user_id,
        actorName: row.name,
        actorRole: row.role,
        action: 'SESSION_IDLE_TIMEOUT',
        entityType: 'SESSION',
        entityId: row.session_id,
        summary: `Logout automático por inatividade (${idleMinutes} min) para ${row.name}.`,
        ipAddress: getClientIp(req),
      });
      res.status(401).json({
        error: 'Sua sessão foi encerrada automaticamente por inatividade.',
        code: 'SESSION_IDLE_EXPIRED',
      });
      return;
    }

    const allowedUnits = parseUnitsJson(row.units_json, row.role);
    if (row.role === 'INSTRUTOR' && allowedUnits.length === 0) {
      res.status(403).json({
        error: 'Instrutor sem unidade vinculada. Contate o administrador.',
        code: 'NO_UNIT_ASSIGNED',
      });
      return;
    }

    // Refresh activity timestamp unless it is a passive status poll
    if (req.headers['x-idle-check'] !== '1') {
      await pool.query('UPDATE sessions SET last_activity_at = $1 WHERE id = $2', [nowMs, row.session_id]);
    }

    req.actor = {
      sessionId: row.session_id,
      userId: row.user_id,
      name: row.name,
      email: row.email,
      role: row.role,
      allowedUnits,
      specialty: row.specialty,
      idleTimeoutMinutes: idleMinutes,
      lastActivityAt: req.headers['x-idle-check'] === '1' ? row.last_activity_at : nowMs,
    };

    next();
  };
}

export function requireRole(role: UserRole) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.actor) {
      res.status(401).json({ error: 'Não autenticado.', code: 'UNAUTHENTICATED' });
      return;
    }
    if (req.actor.role !== role) {
      res.status(403).json({
        error: 'Acesso negado: recurso restrito ao perfil DONO.',
        code: 'FORBIDDEN_ROLE',
      });
      return;
    }
    next();
  };
}

export function assertUnitAccess(actor: AuthenticatedActor, unit: string): UnitCode {
  if (unit !== 'LAFAIETE' && unit !== 'MONSENHOR') {
    throw new HttpError(400, 'Unidade inválida. Use LAFAIETE ou MONSENHOR.', 'INVALID_UNIT');
  }
  if (actor.role === 'DONO') {
    return unit;
  }
  if (!actor.allowedUnits.includes(unit)) {
    throw new HttpError(
      403,
      'Acesso negado: você não tem permissão para acessar ou alterar dados desta unidade.',
      'FORBIDDEN_UNIT'
    );
  }
  return unit;
}

export function resolveQueryUnits(actor: AuthenticatedActor, requestedUnit?: string): UnitCode[] {
  if (!requestedUnit || requestedUnit === 'ALL') {
    return actor.role === 'DONO' ? [...ALL_UNITS] : [...actor.allowedUnits];
  }
  const unit = assertUnitAccess(actor, requestedUnit);
  return [unit];
}

export function buildUnitInClause(units: UnitCode[]): { sql: string; params: string[] } {
  if (units.length === 0) {
    return { sql: '($1)', params: ['NULL'] };
  }
  const placeholders = units.map((_, i) => `$${i + 1}`).join(', ');
  return { sql: `(${placeholders})`, params: [...units] };
}
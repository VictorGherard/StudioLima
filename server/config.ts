import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type UnitCode = 'LAFAIETE' | 'MONSENHOR';
export const ALL_UNITS: UnitCode[] = ['LAFAIETE', 'MONSENHOR'];

export const UNIT_LABELS: Record<UnitCode, string> = {
  LAFAIETE: 'Lafaiete',
  MONSENHOR: 'Monsenhor',
};

export interface AppConfig {
  port: number;
  dbPath: string;
  dataKey: Buffer;
  cookieName: string;
  isProduction: boolean;
  frontendOrigin: string;
}

function resolveOrGenerateKey(envVarName: string, keyFilePath: string): Buffer {
  const fromEnv = process.env[envVarName];
  if (fromEnv && fromEnv.trim().length > 0) {
    const trimmed = fromEnv.trim();
    if (/^[0-9a-f]{64}$/i.test(trimmed)) return Buffer.from(trimmed, 'hex');
    return crypto.createHash('sha256').update(trimmed).digest();
  }

  if (fs.existsSync(keyFilePath)) {
    const raw = fs.readFileSync(keyFilePath, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
  }

  fs.mkdirSync(path.dirname(keyFilePath), { recursive: true });
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyFilePath, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

export function loadConfig(overrides?: Partial<{ dbPath: string; dataKey: Buffer; port: number }>): AppConfig {
  const dbPath = overrides?.dbPath ?? process.env.DB_PATH ?? path.resolve(process.cwd(), 'data', 'fisio.db');
  const keyDir = dbPath === ':memory:' ? path.resolve(process.cwd(), 'data') : path.dirname(dbPath);
  const dataKey =
    overrides?.dataKey ??
    (dbPath === ':memory:'
      ? crypto.randomBytes(32)
      : resolveOrGenerateKey('APP_DATA_KEY', path.join(keyDir, '.lgpd-key')));

  return {
    port: overrides?.port ?? Number(process.env.PORT ?? 3001),
    dbPath,
    dataKey,
    cookieName: 'fisio_session',
    isProduction: process.env.NODE_ENV === 'production',
    frontendOrigin: process.env.CORS_ORIGIN ?? process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173',
  };
}

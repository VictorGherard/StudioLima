import { createPool, query } from './pg-database.js';
import type { AppConfig } from '../config.js';

const SCHEMA = `
-- Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('DONO', 'INSTRUTOR')),
  units_json TEXT NOT NULL,
  specialty TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT true,
  token_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sessions
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_version INTEGER NOT NULL,
  last_activity_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Password reset tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  requested_by TEXT NOT NULL CHECK (requested_by IN ('SELF', 'DONO')),
  expires_at BIGINT NOT NULL,
  used_at BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Clients
CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit TEXT NOT NULL CHECK (unit IN ('LAFAIETE', 'MONSENHOR')),
  name TEXT NOT NULL,
  cpf_encrypted TEXT NOT NULL DEFAULT '',
  cpf_masked TEXT NOT NULL DEFAULT '***.***.***-**',
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  birth_date TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT '',
  monthly_fee_cents INTEGER NOT NULL DEFAULT 0,
  billing_day INTEGER NOT NULL DEFAULT 10,
  health_notes_encrypted TEXT NOT NULL DEFAULT '',
  lgpd_consent BOOLEAN NOT NULL DEFAULT true,
  lgpd_consent_date TEXT NOT NULL DEFAULT '',
  lgpd_anonymized BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Appointments
CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit TEXT NOT NULL CHECK (unit IN ('LAFAIETE', 'MONSENHOR')),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  instructor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  modality TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('AGENDADO', 'CONFIRMADO', 'PRESENTE', 'FALTA', 'REMARCADO', 'CANCELADO')),
  attendance_note TEXT NOT NULL DEFAULT '',
  recurrence_group_id TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Client evolutions
CREATE TABLE IF NOT EXISTS client_evolutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  unit TEXT NOT NULL CHECK (unit IN ('LAFAIETE', 'MONSENHOR')),
  appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  notes_encrypted TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Payments
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit TEXT NOT NULL CHECK (unit IN ('LAFAIETE', 'MONSENHOR')),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  method TEXT NOT NULL CHECK (method IN ('PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'DINHEIRO', 'TRANSFERENCIA')),
  status TEXT NOT NULL CHECK (status IN ('PAGO', 'PENDENTE', 'ESTORNADO')),
  due_date DATE NOT NULL,
  paid_at TIMESTAMPTZ,
  reference_month TEXT NOT NULL DEFAULT '',
  is_monthly_fee BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Audit logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  details_json JSONB NOT NULL DEFAULT '{}',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Settings
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_clients_unit ON clients(unit);
CREATE INDEX IF NOT EXISTS idx_appointments_unit_date ON appointments(unit, date);
CREATE INDEX IF NOT EXISTS idx_appointments_client ON appointments(client_id);
CREATE INDEX IF NOT EXISTS idx_evolutions_client ON client_evolutions(client_id);
CREATE INDEX IF NOT EXISTS idx_payments_unit_due ON payments(unit, due_date);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
`;

export async function initializeDatabase(config: AppConfig): Promise<void> {
  createPool(config);
  await query(SCHEMA);
  await ensureDefaultSettings();
}

async function ensureDefaultSettings(): Promise<void> {
  const now = new Date().toISOString();
  const defaults: Array<[string, string]> = [
    ['clinic_name', 'Studio Lima — Pilates & Fisioterapia'],
    ['idle_timeout_minutes', '15'],
    ['lafaiete_address', 'Rua Dr. Vitorino dos Santos Ribeiro, 379, Cachoeira (Lafaiete)'],
    ['monsenhor_address', 'Rua José Valentim da Rocha, Monsenhor Izidro'],
    ['clinic_phone', '(31) 97104-1349'],
    ['lgpd_dpo_contact', 'privacidade@studiolima.com.br'],
    ['lgpd_retention_years', '5'],
  ];

  for (const [key, value] of defaults) {
    await query(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
       ON CONFLICT (key) DO NOTHING`,
      [key, value, now]
    );
  }
}

export async function getSetting(key: string, fallback = ''): Promise<string> {
  const result = await query<{ value: string }>(
    'SELECT value FROM settings WHERE key = $1',
    [key]
  );
  return result.rows[0]?.value ?? fallback;
}

export async function getIdleTimeoutMinutes(): Promise<number> {
  const raw = Number(await getSetting('idle_timeout_minutes', '15'));
  if (!Number.isFinite(raw) || raw < 1) return 15;
  return Math.min(240, Math.floor(raw));
}
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function createDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('DONO', 'INSTRUTOR')),
      units_json TEXT NOT NULL,
      specialty TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_version INTEGER NOT NULL,
      last_activity_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      ip_address TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      requested_by TEXT NOT NULL CHECK(requested_by IN ('SELF', 'DONO')),
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      unit TEXT NOT NULL CHECK(unit IN ('LAFAIETE', 'MONSENHOR')),
      name TEXT NOT NULL,
      cpf_encrypted TEXT NOT NULL DEFAULT '',
      cpf_masked TEXT NOT NULL DEFAULT '***.***.***-**',
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      birth_date TEXT NOT NULL DEFAULT '',
      health_notes_encrypted TEXT NOT NULL DEFAULT '',
      lgpd_consent INTEGER NOT NULL DEFAULT 1 CHECK(lgpd_consent IN (0, 1)),
      lgpd_consent_date TEXT NOT NULL DEFAULT '',
      lgpd_anonymized INTEGER NOT NULL DEFAULT 0 CHECK(lgpd_anonymized IN (0, 1)),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      unit TEXT NOT NULL CHECK(unit IN ('LAFAIETE', 'MONSENHOR')),
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      instructor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      modality TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('AGENDADO', 'CONFIRMADO', 'PRESENTE', 'FALTA', 'REMARCADO', 'CANCELADO')),
      attendance_note TEXT NOT NULL DEFAULT '',
      recurrence_group_id TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS client_evolutions (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      unit TEXT NOT NULL CHECK(unit IN ('LAFAIETE', 'MONSENHOR')),
      appointment_id TEXT REFERENCES appointments(id) ON DELETE SET NULL,
      author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      notes_encrypted TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      unit TEXT NOT NULL CHECK(unit IN ('LAFAIETE', 'MONSENHOR')),
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      appointment_id TEXT REFERENCES appointments(id) ON DELETE SET NULL,
      description TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
      method TEXT NOT NULL CHECK(method IN ('PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'DINHEIRO', 'TRANSFERENCIA')),
      status TEXT NOT NULL CHECK(status IN ('PAGO', 'PENDENTE', 'ESTORNADO')),
      due_date TEXT NOT NULL,
      paid_at TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_clients_unit ON clients(unit);
    CREATE INDEX IF NOT EXISTS idx_appointments_unit_date ON appointments(unit, date);
    CREATE INDEX IF NOT EXISTS idx_appointments_client ON appointments(client_id);
    CREATE INDEX IF NOT EXISTS idx_evolutions_client ON client_evolutions(client_id);
    CREATE INDEX IF NOT EXISTS idx_payments_unit_due ON payments(unit, due_date);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);

  ensureAppointmentsColumns(db);
  ensureDefaultSettings(db);
  return db;
}

function ensureAppointmentsColumns(db: DatabaseSync): void {
  const columns = db.prepare('PRAGMA table_info(appointments)').all() as Array<{ name: string }>;
  if (!columns.some((c) => c.name === 'recurrence_group_id')) {
    db.exec("ALTER TABLE appointments ADD COLUMN recurrence_group_id TEXT NOT NULL DEFAULT ''");
  }
}

function ensureDefaultSettings(db: DatabaseSync): void {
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

  const stmt = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  for (const [key, value] of defaults) {
    stmt.run(key, value, now);
  }

  // Migrate old placeholder defaults if still untouched
  const migrations: Array<[string, string, string]> = [
    ['clinic_name', 'FisioGestão — Fisioterapia & Pilates', 'Studio Lima — Pilates & Fisioterapia'],
    [
      'lafaiete_address',
      'Unidade Lafaiete — Rua Pernambuco, 240, Centro',
      'Rua Dr. Vitorino dos Santos Ribeiro, 379, Cachoeira (Lafaiete)',
    ],
    [
      'monsenhor_address',
      'Unidade Monsenhor — Av. Monsenhor, 810, Bela Vista',
      'Rua José Valentim da Rocha, Monsenhor Izidro',
    ],
  ];
  const upd = db.prepare('UPDATE settings SET value = ?, updated_at = ? WHERE key = ? AND value = ?');
  for (const [key, oldVal, newVal] of migrations) {
    upd.run(newVal, now, key, oldVal);
  }
}

export function getSetting(db: DatabaseSync, key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function getIdleTimeoutMinutes(db: DatabaseSync): number {
  const raw = Number(getSetting(db, 'idle_timeout_minutes', '15'));
  if (!Number.isFinite(raw) || raw < 1) return 15;
  return Math.min(240, Math.floor(raw));
}

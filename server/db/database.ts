import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';

export interface QueryResultLike<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbPool {
  db: DatabaseSync;
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResultLike<T>>;
  on(event: string, listener: (...args: never[]) => void): void;
  end(): Promise<void>;
}

const BOOLEAN_COLUMNS = new Set(['active', 'lgpd_consent', 'lgpd_anonymized', 'is_monthly_fee']);

function bindValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  return value;
}

function expandPlaceholders(text: string, params: unknown[]): { sql: string; values: unknown[] } {
  const values: unknown[] = [];
  const sql = text
    .replace(/::[a-zA-Z_][a-zA-Z0-9_]*/g, '')
    .replace(/\$(\d+)/g, (_match, n: string) => {
      values.push(bindValue(params[Number(n) - 1]));
      return '?';
    });
  return { sql, values };
}

function convertRow(row: Record<string, unknown>): Record<string, unknown> {
  for (const col of BOOLEAN_COLUMNS) {
    if (col in row && (row[col] === 0 || row[col] === 1)) {
      row[col] = row[col] === 1;
    }
  }
  return row;
}

class SqlitePool implements DbPool {
  readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  on(_event: string, _listener: (...args: never[]) => void): void {
    // no-op: mantido para compatibilidade com a interface usada nas rotas
  }

  async end(): Promise<void> {
    this.db.close();
  }

  async query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<QueryResultLike<T>> {
    const { sql, values } = expandPlaceholders(text, params);
    const stmt = this.db.prepare(sql);
    const head = sql.trim().toUpperCase();
    if (head.startsWith('SELECT') || head.startsWith('WITH') || head.startsWith('PRAGMA')) {
      const raw = stmt.all(...(values as never[])) as Array<Record<string, unknown>>;
      const rows = raw.map((r) => convertRow({ ...r })) as unknown as T[];
      return { rows, rowCount: rows.length };
    }
    const result = stmt.run(...(values as never[]));
    return { rows: [], rowCount: Number(result.changes) };
  }
}

let activePool: SqlitePool | null = null;

export function createDbPool(config: AppConfig): DbPool {
  if (activePool) return activePool;
  if (config.dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  }
  const db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (config.dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  activePool = new SqlitePool(db);
  return activePool;
}

export function getPool(): DbPool {
  if (!activePool) throw new Error('Pool not initialized. Call createDbPool() first.');
  return activePool;
}

export async function query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResultLike<T>> {
  return getPool().query<T>(text, params);
}

export async function run(text: string, params?: unknown[]): Promise<{ rowCount: number }> {
  const result = await getPool().query(text, params);
  return { rowCount: result.rowCount };
}

export async function get<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T | undefined> {
  const result = await getPool().query<T>(text, params);
  return result.rows[0];
}

export async function all<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> {
  const result = await getPool().query<T>(text, params);
  return result.rows;
}

export async function transaction<T>(callback: (pool: DbPool) => Promise<T>): Promise<T> {
  const pool = getPool();
  await pool.query('BEGIN');
  try {
    const result = await callback(pool);
    await pool.query('COMMIT');
    return result;
  } catch (err) {
    await pool.query('ROLLBACK');
    throw err;
  }
}

export async function closePool(): Promise<void> {
  if (activePool) {
    await activePool.end();
    activePool = null;
  }
}

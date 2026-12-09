import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import type { AppConfig } from '../config.js';

let pool: Pool | null = null;

export function createPool(config: AppConfig): Pool {
  if (pool) return pool;

  pool = new Pool({
    connectionString: config.dbUrl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    // Supabase requires SSL
    ssl: config.isProduction ? { rejectUnauthorized: false } : false,
  });

  pool.on('error', (err) => {
    console.error('[PG Pool Error]', err);
  });

  return pool;
}

export function getPool(): Pool {
  if (!pool) throw new Error('Pool not initialized. Call createPool() first.');
  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params?: any[]): Promise<QueryResult<T>> {
  const p = getPool();
  return p.query<T>(text, params);
}

export async function getClient(): Promise<PoolClient> {
  const p = getPool();
  return p.connect();
}

export async function transaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

// Helper to mimic sqlite's `db.prepare().run()` for single statements
export async function run(text: string, params?: any[]): Promise<{ rowCount: number; lastInsertId?: string }> {
  const result = await query(text, params);
  return { rowCount: result.rowCount ?? 0 };
}

// Helper to mimic sqlite's `db.prepare().get()` for single row
export async function get<T extends QueryResultRow = QueryResultRow>(text: string, params?: any[]): Promise<T | undefined> {
  const result = await query<T>(text, params);
  return result.rows[0];
}

// Helper to mimic sqlite's `db.prepare().all()` for multiple rows
export async function all<T extends QueryResultRow = QueryResultRow>(text: string, params?: any[]): Promise<T[]> {
  const result = await query<T>(text, params);
  return result.rows;
}
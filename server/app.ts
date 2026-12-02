import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { DatabaseSync } from 'node:sqlite';
import { loadConfig, type AppConfig } from './config.js';
import { createDatabase } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { HttpError } from './security/auth.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createUsersRouter } from './routes/users.routes.js';
import { createClientsRouter } from './routes/clients.routes.js';
import { createAppointmentsRouter } from './routes/appointments.routes.js';
import { createPaymentsRouter } from './routes/payments.routes.js';
import { createAuditRouter, createDashboardRouter, createSettingsRouter } from './routes/admin.routes.js';
import { createPublicRouter } from './routes/public.routes.js';

export interface AppInstance {
  app: express.Express;
  db: DatabaseSync;
  config: AppConfig;
}

export function createApp(options?: {
  dbPath?: string;
  dataKey?: Buffer;
  port?: number;
  seed?: boolean;
}): AppInstance {
  const config = loadConfig({
    dbPath: options?.dbPath,
    dataKey: options?.dataKey,
    port: options?.port,
  });

  const db = createDatabase(config.dbPath);
  if (options?.seed !== false) {
    seedDatabaseIfEmpty(db, config.dataKey);
  }

  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // CORS for cross-origin frontend (e.g., Netlify) -> backend API with credentials
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && origin === config.frontendOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api/users', createUsersRouter(db, config));
  app.use('/api/clients', createClientsRouter(db, config));
  app.use('/api/appointments', createAppointmentsRouter(db, config));
  app.use('/api/payments', createPaymentsRouter(db, config));
  app.use('/api/dashboard', createDashboardRouter(db, config));
  app.use('/api/audit-logs', createAuditRouter(db, config));
  app.use('/api/settings', createSettingsRouter(db, config));
  app.use('/api/public', createPublicRouter(db, config));

  // API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint não encontrado.' });
  });

  // Serve built frontend in production or when dist exists
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    console.error('[API Error]', err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  });

  return { app, db, config };
}

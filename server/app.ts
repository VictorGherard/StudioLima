import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { loadConfig, type AppConfig } from './config.js';
import { createPool, query } from './db/pg-database.js';
import { initializeDatabase } from './db/pg-init.js';
import { seedDatabaseIfEmpty } from './db/pg-seed.js';
import { encryptSensitive, hashPassword, maskCpf } from './security/crypto.js';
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
  pool: Pool;
  config: AppConfig;
}

async function runSeedIfEmpty(pool: Pool, config: AppConfig): Promise<void> {
  const existingUsers = await pool.query('SELECT COUNT(*)::text AS cnt FROM users');
  if (Number(existingUsers.rows[0]?.cnt ?? '0') > 0) {
    return;
  }

  const now = new Date().toISOString();

  const donoId = crypto.randomUUID();
  const instrLafId = crypto.randomUUID();
  const instrMonId = crypto.randomUUID();
  const instrBothId = crypto.randomUUID();

  const insertUser = `
    INSERT INTO users (
      id, name, email, password_hash, role, units_json, specialty, active, token_version, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, true, 1, $8, $9)
  `;

  await pool.query(insertUser, [
    donoId,
    'Dra. Camila Andrade (Dona)',
    'dono@fisio.com',
    hashPassword('Dono@123'),
    'DONO',
    JSON.stringify(['LAFAIETE', 'MONSENHOR']),
    'Direção Clínica',
    now,
    now
  ]);

  await pool.query(insertUser, [
    instrLafId,
    'Lucas Ferreira',
    'lucas.lafaiete@fisio.com',
    hashPassword('Instrutor@123'),
    'INSTRUTOR',
    JSON.stringify(['LAFAIETE']),
    'Pilates Clínico & RPG',
    now,
    now
  ]);

  await pool.query(insertUser, [
    instrMonId,
    'Mariana Costa',
    'mariana.monsenhor@fisio.com',
    hashPassword('Instrutor@123'),
    'INSTRUTOR',
    JSON.stringify(['MONSENHOR']),
    'Fisioterapia Ortopédica',
    now,
    now
  ]);

  await pool.query(insertUser, [
    instrBothId,
    'Rafael Almeida',
    'rafael.ambas@fisio.com',
    hashPassword('Instrutor@123'),
    'INSTRUTOR',
    JSON.stringify(['LAFAIETE', 'MONSENHOR']),
    'Pilates & Reabilitação Esportiva',
    now,
    now
  ]);

  const clientsSeed = [
    {
      id: crypto.randomUUID(),
      unit: 'LAFAIETE',
      name: 'Ana Paula Ribeiro',
      cpf: '12345678901',
      phone: '(31) 99812-3401',
      email: 'ana.ribeiro@email.com',
      birthDate: '1988-04-15',
      planName: 'Pilates 2x/semana',
      monthlyFeeCents: 42000,
      billingDay: 5,
      healthNotes: 'Lombalgia crônica L4-L5; evitar flexão lombar com carga alta. Liberada para Pilates solo e aparelhos.',
    },
    {
      id: crypto.randomUUID(),
      unit: 'LAFAIETE',
      name: 'Bruno Henrique Souza',
      cpf: '23456789012',
      phone: '(31) 99745-8820',
      email: 'bruno.souza@email.com',
      birthDate: '1979-11-02',
      planName: 'Fisioterapia Ortopédica Mensal',
      monthlyFeeCents: 55000,
      billingDay: 10,
      healthNotes: 'Pós-operatório LCA joelho direito (12 semanas). Foco em fortalecimento de quadríceps e propriocepção.',
    },
    {
      id: crypto.randomUUID(),
      unit: 'LAFAIETE',
      name: 'Clara Mendes Oliveira',
      cpf: '34567890123',
      phone: '(31) 98821-1904',
      email: 'clara.mendes@email.com',
      birthDate: '1994-07-22',
      planName: 'RPG / Postural 1x/semana',
      monthlyFeeCents: 28000,
      billingDay: 15,
      healthNotes: 'Cervicalgia tensional relacionada ao trabalho. Sem contraindicações cardiovasculares.',
    },
    {
      id: crypto.randomUUID(),
      unit: 'MONSENHOR',
      name: 'Diego Martins Silva',
      cpf: '45678901234',
      phone: '(31) 99610-4471',
      email: 'diego.martins@email.com',
      birthDate: '1985-01-30',
      planName: 'Fisioterapia Ortopédica 2x/semana',
      monthlyFeeCents: 48000,
      billingDay: 5,
      healthNotes: 'Tendinopatia do supraespinhal ombro esquerdo. Evitar elevação acima de 90 graus com resistência.',
    },
    {
      id: crypto.randomUUID(),
      unit: 'MONSENHOR',
      name: 'Fernanda Rocha Lima',
      cpf: '56789012345',
      phone: '(31) 99123-7752',
      email: 'fernanda.rocha@email.com',
      birthDate: '1991-09-12',
      planName: 'Pilates Gestacional 2x/semana',
      monthlyFeeCents: 46000,
      billingDay: 10,
      healthNotes: 'Gestante 24 semanas — Pilates gestacional com foco em assoalho pélvico e mobilidade pélvica.',
    },
    {
      id: crypto.randomUUID(),
      unit: 'MONSENHOR',
      name: 'Gustavo Pereira Duarte',
      cpf: '67890123456',
      phone: '(31) 98455-9018',
      email: 'gustavo.duarte@email.com',
      birthDate: '1968-03-08',
      planName: 'Fisioterapia Motora 2x/semana',
      monthlyFeeCents: 39000,
      billingDay: 15,
      healthNotes: 'Artrose bilateral de joelhos e hipertensão controlada. Monitorar PA antes das sessões.',
    },
  ];

  const insertClient = `
    INSERT INTO clients (
      id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
      plan_name, monthly_fee_cents, billing_day,
      health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
      active, created_by, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, $13, false, true, $14, $15, $15)
  `;

  for (const c of clientsSeed) {
    await pool.query(insertClient, [
      c.id,
      c.unit,
      c.name,
      encryptSensitive(c.cpf, config.dataKey),
      maskCpf(c.cpf),
      c.phone,
      c.email,
      c.birthDate,
      c.planName,
      c.monthlyFeeCents,
      c.billingDay,
      encryptSensitive(c.healthNotes, config.dataKey),
      now.slice(0, 10),
      donoId,
      now
    ]);
  }

  const insertAppointment = `
    INSERT INTO appointments (
      id, unit, client_id, instructor_id, date, start_time, end_time,
      modality, status, attendance_note, created_by, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
  `;

  function daysOffsetIso(offsetDays: number): string {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }

  function getMondayOffsetDate(dayIndex: number): string {
    const now = new Date();
    const day = now.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const target = new Date(now);
    target.setDate(now.getDate() + diffToMonday + dayIndex);
    return target.toISOString().slice(0, 10);
  }

  const appt1 = crypto.randomUUID();
  const appt2 = crypto.randomUUID();
  const appt3 = crypto.randomUUID();
  const appt4 = crypto.randomUUID();
  const appt5 = crypto.randomUUID();
  const appt6 = crypto.randomUUID();

  const today = daysOffsetIso(0);
  const mon = getMondayOffsetDate(0);
  const tue = getMondayOffsetDate(1);
  const wed = getMondayOffsetDate(2);
  const thu = getMondayOffsetDate(3);
  const fri = getMondayOffsetDate(4);

  await pool.query(insertAppointment, [
    appt1, 'LAFAIETE', clientsSeed[0].id, instrLafId, today, '08:00', '09:00',
    'Pilates Clínico', 'PRESENTE', 'Boa tolerância aos exercícios de estabilização lombar.', instrLafId, now, now
  ]);
  await pool.query(insertAppointment, [
    appt2, 'LAFAIETE', clientsSeed[1].id, instrLafId, today, '09:30', '10:30',
    'Fisioterapia Ortopédica', 'CONFIRMADO', '', donoId, now, now
  ]);
  await pool.query(insertAppointment, [
    appt3, 'LAFAIETE', clientsSeed[2].id, instrBothId, wed === today ? thu : wed, '14:00', '15:00',
    'RPG / Postural', 'AGENDADO', '', instrBothId, now, now
  ]);
  await pool.query(insertAppointment, [
    appt4, 'MONSENHOR', clientsSeed[3].id, instrMonId, today, '08:30', '09:30',
    'Fisioterapia Ortopédica', 'PRESENTE', 'Ganho de 10 graus em abdução sem dor.', instrMonId, now, now
  ]);
  await pool.query(insertAppointment, [
    appt5, 'MONSENHOR', clientsSeed[4].id, instrMonId, tue === today ? fri : tue, '10:00', '11:00',
    'Pilates Gestacional', 'AGENDADO', '', instrMonId, now, now
  ]);
  await pool.query(insertAppointment, [
    appt6, 'MONSENHOR', clientsSeed[5].id, instrBothId, mon === today ? thu : mon, '16:00', '17:00',
    'Fisioterapia Motora', 'FALTA', 'Paciente avisou imprevisto familiar.', donoId, now, now
  ]);

  const insertEvolution = `
    INSERT INTO client_evolutions (
      id, client_id, unit, appointment_id, author_id, author_name, notes_encrypted, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  `;

  await pool.query(insertEvolution, [
    crypto.randomUUID(),
    clientsSeed[0].id,
    'LAFAIETE',
    appt1,
    instrLafId,
    'Lucas Ferreira',
    encryptSensitive('Sessão focada em ativação de transverso do abdome e ponte no Cadillac. Paciente sem dor após treino.', config.dataKey),
    now
  ]);
  await pool.query(insertEvolution, [
    crypto.randomUUID(),
    clientsSeed[3].id,
    'MONSENHOR',
    appt4,
    instrMonId,
    'Mariana Costa',
    encryptSensitive('Mobilização escapular + fortalecimento isométrico de manguito rotador. Evolução positiva na amplitude.', config.dataKey),
    now
  ]);

  const currentMonth = today.slice(0, 7);
  const insertPayment = `
    INSERT INTO payments (
      id, unit, client_id, appointment_id, description, amount_cents, method, status,
      due_date, paid_at, reference_month, is_monthly_fee, created_by, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
  `;

  await pool.query(insertPayment, [
    crypto.randomUUID(), 'LAFAIETE', clientsSeed[0].id, appt1,
    'Mensalidade Pilates 2x/semana', 42000, 'PIX', 'PAGO',
    `${currentMonth}-05`, today, currentMonth, true, donoId, now, now
  ]);
  await pool.query(insertPayment, [
    crypto.randomUUID(), 'LAFAIETE', clientsSeed[1].id, appt2,
    'Mensalidade Fisioterapia Ortopédica', 55000, 'CARTAO_CREDITO', 'PAGO',
    `${currentMonth}-10`, daysOffsetIso(-2), currentMonth, true, donoId, now, now
  ]);
  await pool.query(insertPayment, [
    crypto.randomUUID(), 'LAFAIETE', clientsSeed[2].id, null,
    'Mensalidade RPG / Postural 1x/semana', 28000, 'DINHEIRO', 'PENDENTE',
    `${currentMonth}-15`, null, currentMonth, true, donoId, now, now
  ]);
  await pool.query(insertPayment, [
    crypto.randomUUID(), 'MONSENHOR', clientsSeed[3].id, appt4,
    'Mensalidade Fisioterapia Ortopédica 2x/semana', 48000, 'PIX', 'PAGO',
    `${currentMonth}-05`, today, currentMonth, true, donoId, now, now
  ]);
  await pool.query(insertPayment, [
    crypto.randomUUID(), 'MONSENHOR', clientsSeed[4].id, appt5,
    'Mensalidade Pilates Gestacional', 46000, 'CARTAO_DEBITO', 'PAGO',
    `${currentMonth}-10`, daysOffsetIso(-1), currentMonth, true, donoId, now, now
  ]);
  await pool.query(insertPayment, [
    crypto.randomUUID(), 'MONSENHOR', clientsSeed[5].id, appt6,
    'Mensalidade Fisioterapia Motora', 39000, 'TRANSFERENCIA', 'PENDENTE',
    `${currentMonth}-15`, null, currentMonth, true, donoId, now, now
  ]);

  await pool.query(
    `INSERT INTO audit_logs (
      id, actor_user_id, actor_name, actor_role, action, entity_type, entity_id, unit, summary, details_json, ip_address, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      crypto.randomUUID(),
      donoId,
      'Dra. Camila Andrade (Dona)',
      'DONO',
      'SYSTEM_SEED',
      'SYSTEM',
      '',
      'ALL',
      'Inicialização do sistema com unidades Lafaiete e Monsenhor e usuários iniciais.',
      JSON.stringify({ units: ['LAFAIETE', 'MONSENHOR'] }),
      '127.0.0.1',
      now
    ]
  );
}

export async function createApp(options?: {
  dbUrl?: string;
  dataKey?: Buffer;
  port?: number;
  seed?: boolean;
}): Promise<AppInstance> {
  const config = loadConfig({
    dbUrl: options?.dbUrl,
    dataKey: options?.dataKey,
    port: options?.port,
  });

  // Initialize pool and schema
  const pool = createPool(config);
  await initializeDatabase(config);

  // Seed if empty
  if (options?.seed !== false) {
    await runSeedIfEmpty(pool, config);
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(express.json({ limit: '5mb' }));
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

  app.use('/api/auth', createAuthRouter(pool, config));
  app.use('/api/users', createUsersRouter(pool, config));
  app.use('/api/clients', createClientsRouter(pool, config));
  app.use('/api/appointments', createAppointmentsRouter(pool, config));
  app.use('/api/payments', createPaymentsRouter(pool, config));
  app.use('/api/dashboard', createDashboardRouter(pool, config));
  app.use('/api/audit-logs', createAuditRouter(pool, config));
  app.use('/api/settings', createSettingsRouter(pool, config));
  app.use('/api/public', createPublicRouter(pool, config));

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

  return { app, pool, config };
}

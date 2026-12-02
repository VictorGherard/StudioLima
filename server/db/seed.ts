import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { encryptSensitive, hashPassword, maskCpf } from '../security/crypto.js';

function daysOffsetIso(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function getMondayOffsetDate(dayIndex: number): string {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 1=Mon
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const target = new Date(now);
  target.setDate(now.getDate() + diffToMonday + dayIndex);
  return target.toISOString().slice(0, 10);
}

export function seedDatabaseIfEmpty(db: DatabaseSync, dataKey: Buffer): void {
  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
  if (existingUsers.cnt > 0) {
    return;
  }

  const now = new Date().toISOString();

  // Demo accounts (passwords hashed with scrypt + unique random salt)
  const donoId = crypto.randomUUID();
  const instrLafId = crypto.randomUUID();
  const instrMonId = crypto.randomUUID();
  const instrBothId = crypto.randomUUID();

  const insertUser = db.prepare(
    `INSERT INTO users (
      id, name, email, password_hash, role, units_json, specialty, active, token_version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
  );

  insertUser.run(
    donoId,
    'Dra. Camila Andrade (Dona)',
    'dono@fisio.com',
    hashPassword('Dono@123'),
    'DONO',
    JSON.stringify(['LAFAIETE', 'MONSENHOR']),
    'Direção Clínica',
    now,
    now
  );

  insertUser.run(
    instrLafId,
    'Lucas Ferreira',
    'lucas.lafaiete@fisio.com',
    hashPassword('Instrutor@123'),
    'INSTRUTOR',
    JSON.stringify(['LAFAIETE']),
    'Pilates Clínico & RPG',
    now,
    now
  );

  insertUser.run(
    instrMonId,
    'Mariana Costa',
    'mariana.monsenhor@fisio.com',
    hashPassword('Instrutor@123'),
    'INSTRUTOR',
    JSON.stringify(['MONSENHOR']),
    'Fisioterapia Ortopédica',
    now,
    now
  );

  insertUser.run(
    instrBothId,
    'Rafael Almeida',
    'rafael.ambas@fisio.com',
    hashPassword('Instrutor@123'),
    'INSTRUTOR',
    JSON.stringify(['LAFAIETE', 'MONSENHOR']),
    'Pilates & Reabilitação Esportiva',
    now,
    now
  );

  const clientsSeed = [
    {
      id: crypto.randomUUID(),
      unit: 'LAFAIETE',
      name: 'Ana Paula Ribeiro',
      cpf: '12345678901',
      phone: '(31) 99812-3401',
      email: 'ana.ribeiro@email.com',
      birthDate: '1988-04-15',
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
      healthNotes: 'Artrose bilateral de joelhos e hipertensão controlada. Monitorar PA antes das sessões.',
    },
  ];

  const insertClient = db.prepare(
    `INSERT INTO clients (
      id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
      health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
      active, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 1, ?, ?, ?)`
  );

  for (const c of clientsSeed) {
    insertClient.run(
      c.id,
      c.unit,
      c.name,
      encryptSensitive(c.cpf, dataKey),
      maskCpf(c.cpf),
      c.phone,
      c.email,
      c.birthDate,
      encryptSensitive(c.healthNotes, dataKey),
      now.slice(0, 10),
      donoId,
      now,
      now
    );
  }

  const insertAppointment = db.prepare(
    `INSERT INTO appointments (
      id, unit, client_id, instructor_id, date, start_time, end_time,
      modality, status, attendance_note, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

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

  insertAppointment.run(
    appt1,
    'LAFAIETE',
    clientsSeed[0].id,
    instrLafId,
    today,
    '08:00',
    '09:00',
    'Pilates Clínico',
    'PRESENTE',
    'Boa tolerância aos exercícios de estabilização lombar.',
    instrLafId,
    now,
    now
  );
  insertAppointment.run(
    appt2,
    'LAFAIETE',
    clientsSeed[1].id,
    instrLafId,
    today,
    '09:30',
    '10:30',
    'Fisioterapia Ortopédica',
    'CONFIRMADO',
    '',
    donoId,
    now,
    now
  );
  insertAppointment.run(
    appt3,
    'LAFAIETE',
    clientsSeed[2].id,
    instrBothId,
    wed === today ? thu : wed,
    '14:00',
    '15:00',
    'RPG / Postural',
    'AGENDADO',
    '',
    instrBothId,
    now,
    now
  );
  insertAppointment.run(
    appt4,
    'MONSENHOR',
    clientsSeed[3].id,
    instrMonId,
    today,
    '08:30',
    '09:30',
    'Fisioterapia Ortopédica',
    'PRESENTE',
    'Ganho de 10 graus em abdução sem dor.',
    instrMonId,
    now,
    now
  );
  insertAppointment.run(
    appt5,
    'MONSENHOR',
    clientsSeed[4].id,
    instrMonId,
    tue === today ? fri : tue,
    '10:00',
    '11:00',
    'Pilates Gestacional',
    'AGENDADO',
    '',
    instrMonId,
    now,
    now
  );
  insertAppointment.run(
    appt6,
    'MONSENHOR',
    clientsSeed[5].id,
    instrBothId,
    mon === today ? thu : mon,
    '16:00',
    '17:00',
    'Fisioterapia Motora',
    'FALTA',
    'Paciente avisou imprevisto familiar.',
    donoId,
    now,
    now
  );

  // Initial clinical evolution records (encrypted at rest)
  const insertEvolution = db.prepare(
    `INSERT INTO client_evolutions (
      id, client_id, unit, appointment_id, author_id, author_name, notes_encrypted, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertEvolution.run(
    crypto.randomUUID(),
    clientsSeed[0].id,
    'LAFAIETE',
    appt1,
    instrLafId,
    'Lucas Ferreira',
    encryptSensitive(
      'Sessão focada em ativação de transverso do abdome e ponte no Cadillac. Paciente sem dor após treino.',
      dataKey
    ),
    now
  );
  insertEvolution.run(
    crypto.randomUUID(),
    clientsSeed[3].id,
    'MONSENHOR',
    appt4,
    instrMonId,
    'Mariana Costa',
    encryptSensitive(
      'Mobilização escapular + fortalecimento isométrico de manguito rotador. Evolução positiva na amplitude.',
      dataKey
    ),
    now
  );

  // Payments (strictly accessible to DONO only)
  const insertPayment = db.prepare(
    `INSERT INTO payments (
      id, unit, client_id, appointment_id, description, amount_cents, method, status, due_date, paid_at, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertPayment.run(
    crypto.randomUUID(),
    'LAFAIETE',
    clientsSeed[0].id,
    appt1,
    'Plano Mensal Pilates 2x/semana',
    42000,
    'PIX',
    'PAGO',
    today,
    today,
    donoId,
    now,
    now
  );
  insertPayment.run(
    crypto.randomUUID(),
    'LAFAIETE',
    clientsSeed[1].id,
    appt2,
    'Pacote 10 sessões Fisioterapia LCA',
    95000,
    'CARTAO_CREDITO',
    'PAGO',
    daysOffsetIso(-2),
    daysOffsetIso(-2),
    donoId,
    now,
    now
  );
  insertPayment.run(
    crypto.randomUUID(),
    'LAFAIETE',
    clientsSeed[2].id,
    null,
    'Avaliação + Sessão RPG',
    18000,
    'DINHEIRO',
    'PENDENTE',
    daysOffsetIso(3),
    '',
    donoId,
    now,
    now
  );
  insertPayment.run(
    crypto.randomUUID(),
    'MONSENHOR',
    clientsSeed[3].id,
    appt4,
    'Pacote Reabilitação Ombro (8 sessões)',
    78000,
    'PIX',
    'PAGO',
    today,
    today,
    donoId,
    now,
    now
  );
  insertPayment.run(
    crypto.randomUUID(),
    'MONSENHOR',
    clientsSeed[4].id,
    appt5,
    'Plano Mensal Pilates Gestacional',
    46000,
    'CARTAO_DEBITO',
    'PAGO',
    daysOffsetIso(-1),
    daysOffsetIso(-1),
    donoId,
    now,
    now
  );
  insertPayment.run(
    crypto.randomUUID(),
    'MONSENHOR',
    clientsSeed[5].id,
    appt6,
    'Mensalidade Fisioterapia Motora',
    39000,
    'TRANSFERENCIA',
    'PENDENTE',
    daysOffsetIso(5),
    '',
    donoId,
    now,
    now
  );

  // Initial audit log entry
  db.prepare(
    `INSERT INTO audit_logs (
      id, actor_user_id, actor_name, actor_role, action, entity_type, entity_id, unit, summary, details_json, ip_address, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
  );
}

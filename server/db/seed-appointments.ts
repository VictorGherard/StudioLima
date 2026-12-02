import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../config.js';
import { createDatabase } from './database.js';

interface ClientRow {
  id: string;
  unit: 'LAFAIETE' | 'MONSENHOR';
  name: string;
}
interface InstructorRow {
  id: string;
  units_json: string;
}

const TIME_SLOTS = ['08:00', '10:00', '14:00', '16:00'];
const PATIENTS_PER_SLOT = 7; // 4 slots x 7 = 28 patients/day
const WEEKS = 4;

const MODALITIES = [
  'Pilates Clínico',
  'Fisioterapia Ortopédica',
  'RPG / Postural',
  'Pilates Solo',
  'Reabilitação Esportiva',
];

function endTime(start: string): string {
  const [h, m] = start.split(':').map(Number);
  const total = h * 60 + m + 60;
  const eh = Math.floor(total / 60) % 24;
  const em = total % 60;
  return `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
}

function buildWeekdays(from: Date, weeks: number): string[] {
  const days: string[] = [];
  const cursor = new Date(from);
  // advance to next Monday if not already Monday
  const day = cursor.getDay();
  const diffToMonday = day === 1 ? 0 : day === 0 ? 1 : 2 - day;
  cursor.setDate(cursor.getDate() + diffToMonday);
  let added = 0;
  while (added < weeks * 5) {
    const dow = cursor.getDay();
    if (dow >= 1 && dow <= 5) {
      days.push(cursor.toISOString().slice(0, 10));
      added += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function pickInstructor(instructors: InstructorRow[], unit: 'LAFAIETE' | 'MONSENHOR'): string | null {
  const match = instructors.find((i) => {
    try {
      const units = JSON.parse(i.units_json) as string[];
      return units.includes(unit);
    } catch {
      return false;
    }
  });
  return match?.id ?? null;
}

function main(): void {
  const config = loadConfig();
  const db = createDatabase(config.dbPath);
  try {
    const donoRow = db.prepare("SELECT id FROM users WHERE role = 'DONO' AND active = 1 LIMIT 1").get() as
      | { id: string }
      | undefined;
    const createdBy = donoRow?.id ?? null;

    const clients = db.prepare('SELECT id, unit, name FROM clients WHERE active = 1 ORDER BY unit, name').all() as unknown as ClientRow[];
    const instructors = db.prepare('SELECT id, units_json FROM users WHERE role = \'INSTRUTOR\' AND active = 1').all() as unknown as InstructorRow[];

    if (clients.length === 0) {
      console.log('Nenhum cliente ativo encontrado. Nada a agendar.');
      return;
    }

    const weekdays = buildWeekdays(new Date(), WEEKS);
    const now = new Date().toISOString();

    const existsStmt = db.prepare(
      'SELECT id FROM appointments WHERE client_id = ? AND date = ? AND start_time = ? LIMIT 1'
    );
    const insertAppt = db.prepare(
      `INSERT INTO appointments (
        id, unit, client_id, instructor_id, date, start_time, end_time,
        modality, status, attendance_note, recurrence_group_id, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'AGENDADO', '', '', ?, ?, ?)`
    );

    let inserted = 0;
    let skipped = 0;
    let clientIdx = 0;

    db.prepare('BEGIN').run();
    for (const date of weekdays) {
      for (const slot of TIME_SLOTS) {
        for (let n = 0; n < PATIENTS_PER_SLOT; n += 1) {
          const client = clients[clientIdx % clients.length];
          clientIdx += 1;
          const exists = existsStmt.get(client.id, date, slot) as { id: string } | undefined;
          if (exists) {
            skipped += 1;
            continue;
          }
          const instructorId = pickInstructor(instructors, client.unit);
          const modality = MODALITIES[(clientIdx + n) % MODALITIES.length];
          insertAppt.run(
            crypto.randomUUID(),
            client.unit,
            client.id,
            instructorId,
            date,
            slot,
            endTime(slot),
            modality,
            createdBy,
            now,
            now
          );
          inserted += 1;
        }
      }
    }
    db.prepare('COMMIT').run();

    const totalAppts = db.prepare('SELECT COUNT(*) AS cnt FROM appointments').get() as { cnt: number };
    console.log(`Agendamentos inseridos: ${inserted} | ignorados (já existiam): ${skipped}`);
    console.log(`Dias úteis processados: ${weekdays.length} (${weekdays[0]} .. ${weekdays[weekdays.length - 1]})`);
    console.log(`Total de agendamentos no banco: ${totalAppts.cnt}`);
  } finally {
    db.close();
  }
}

main();
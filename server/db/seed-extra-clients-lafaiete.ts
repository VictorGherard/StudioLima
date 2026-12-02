import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../config.js';
import { createDatabase } from './database.js';
import { encryptSensitive, maskCpf } from '../security/crypto.js';

interface ExtraClient {
  unit: 'LAFAIETE';
  name: string;
  cpf: string;
  phone: string;
  email: string;
  birthDate: string;
  healthNotes: string;
}

const EXTRA_CLIENTS: ExtraClient[] = [
  { unit: 'LAFAIETE', name: 'Adriana Peixoto Fontes', cpf: '40404535601', phone: '(31) 99801-4001', email: 'adriana.fontes@email.com', birthDate: '1985-02-11', healthNotes: 'Cervicalgia crônica por má postura no trabalho. RPG e ergonomia.' },
  { unit: 'LAFAIETE', name: 'Bruno Tavares Menezes', cpf: '50505646702', phone: '(31) 99802-4002', email: 'bruno.menezes@email.com', birthDate: '1978-07-23', healthNotes: 'Lombalgia pós-esforço com irradiação para glúteo. Pilates sem carga axial.' },
  { unit: 'LAFAIETE', name: 'Camila Farias Nogueira', cpf: '60606757803', phone: '(31) 99803-4003', email: 'camila.nogueira@email.com', birthDate: '1993-09-30', healthNotes: 'Tendinopatia do tendão de Aquiles esquerdo. Progressão excêntrica.' },
  { unit: 'LAFAIETE', name: 'Diego Cardoso Sampaio', cpf: '70707868904', phone: '(31) 99804-4004', email: 'diego.sampaio@email.com', birthDate: '1989-12-05', healthNotes: 'Pós-operatório de meniscectomia. Fortalecimento de quadríceps.' },
  { unit: 'LAFAIETE', name: 'Eduarda Lima Castro', cpf: '80808979005', phone: '(31) 99805-4005', email: 'eduarda.castro@email.com', birthDate: '1997-04-18', healthNotes: 'Dor lombar de esforço em bailarina. Correção de lordose e alongamento.' },
  { unit: 'LAFAIETE', name: 'Fábio Nunes Teixeira', cpf: '90909080106', phone: '(31) 99806-4006', email: 'fabio.teixeira@email.com', birthDate: '1971-06-27', healthNotes: 'Artrose de joelho bilateral. Exercícios de baixo impacto e fortalecimento.' },
  { unit: 'LAFAIETE', name: 'Giovana Rocha Pinto', cpf: '11119191207', phone: '(31) 99807-4007', email: 'giovana.pinto@email.com', birthDate: '2000-11-14', healthNotes: 'Escoliose leve em acompanhamento. RPG e consciência postural.' },
  { unit: 'LAFAIETE', name: 'Henrique Farias Barbosa', cpf: '22220202308', phone: '(31) 99808-4008', email: 'henrique.barbosa@email.com', birthDate: '1983-03-08', healthNotes: 'Capsulite adesiva ombro esquerdo. Mobilização progressiva.' },
  { unit: 'LAFAIETE', name: 'Isadora Campos Freitas', cpf: '33331313409', phone: '(31) 99809-4009', email: 'isadora.freitas@email.com', birthDate: '1995-08-21', healthNotes: 'Fascite plantar direita. Liberação miofascial e alongamento.' },
  { unit: 'LAFAIETE', name: 'Joao Pedro Alves Moura', cpf: '44442424510', phone: '(31) 99810-4010', email: 'joao.moura@email.com', birthDate: '1990-01-02', healthNotes: 'Luxação recidivante patelar. Fortalecimento de vasto medial.' },
  { unit: 'LAFAIETE', name: 'Larissa Coutinho Diniz', cpf: '55553535611', phone: '(31) 99811-4011', email: 'larissa.diniz2@email.com', birthDate: '1987-10-16', healthNotes: 'Síndrome do impacto no ombro. Fortalecimento de manguito rotador.' },
  { unit: 'LAFAIETE', name: 'Marcelo Bezerra Lemos', cpf: '66664646712', phone: '(31) 99812-4012', email: 'marcelo.lemos@email.com', birthDate: '1969-05-09', healthNotes: 'Sequela de fratura de tíbia. Recuperação de força e equilíbrio.' },
  { unit: 'LAFAIETE', name: 'Natália Machado Valente', cpf: '77775757813', phone: '(31) 99813-4013', email: 'natalia.valente@email.com', birthDate: '1992-02-25', healthNotes: 'Pubalgia em corredora. Fortalecimento de adutores e core.' },
  { unit: 'LAFAIETE', name: 'Otávio Serrano Coutinho', cpf: '88886868914', phone: '(31) 99814-4014', email: 'otavio.coutinho@email.com', birthDate: '1974-07-12', healthNotes: 'Hérnia de disco L4-L5. Pilates adaptado sem flexão com carga.' },
  { unit: 'LAFAIETE', name: 'Priscila Andrade Peixoto', cpf: '99997979015', phone: '(31) 99815-4015', email: 'priscila.peixoto@email.com', birthDate: '1998-12-28', healthNotes: 'Tendinopatia tibial posterior. Correção de pisada e fortalecimento.' },
  { unit: 'LAFAIETE', name: 'Rafael Duarte Fontes', cpf: '10108080116', phone: '(31) 99816-4016', email: 'rafael.fontes@email.com', birthDate: '1980-04-03', healthNotes: 'Lombociatalgia direita. Estabilização lombopélvica progressiva.' },
  { unit: 'LAFAIETE', name: 'Sabrina Nogueira Aguiar', cpf: '20209191217', phone: '(31) 99817-4017', email: 'sabrina.aguiar@email.com', birthDate: '1994-09-19', healthNotes: 'Cefaleia tensional associada a cervicalgia. RPG suave.' },
  { unit: 'LAFAIETE', name: 'Thiago Melo Fagundes', cpf: '30300202318', phone: '(31) 99818-4018', email: 'thiago.fagundes@email.com', birthDate: '1986-06-07', healthNotes: 'Entorse de tornozelo recorrente. Treino proprioceptivo.' },
  { unit: 'LAFAIETE', name: 'Vanessa Prado Siqueira', cpf: '40404535619', phone: '(31) 99819-4019', email: 'vanessa.siqueira@email.com', birthDate: '1991-03-24', healthNotes: 'Dor facetária lombar. Mobilização e estabilização segmentar.' },
  { unit: 'LAFAIETE', name: 'Wagner Batista Vasconcelos', cpf: '50505646720', phone: '(31) 99820-4020', email: 'wagner.vasconcelos@email.com', birthDate: '1966-08-30', healthNotes: 'Artrose de ombro com limitação. Mobilização suave supervisionada.' },
  { unit: 'LAFAIETE', name: 'Xênia Fontes Braga', cpf: '60606757821', phone: '(31) 99821-4021', email: 'xenia.braga2@email.com', birthDate: '1999-11-11', healthNotes: 'Epicondilite lateral direita. Fortalecimento isométrico de extensores.' },
  { unit: 'LAFAIETE', name: 'Yuri Queiroz Sampaio', cpf: '70707868922', phone: '(31) 99822-4022', email: 'yuri.sampaio@email.com', birthDate: '1988-02-16', healthNotes: 'Rotura muscular da panturrilha em recuperação. Retorno gradual.' },
  { unit: 'LAFAIETE', name: 'Zilda Monteiro Reis', cpf: '80808979023', phone: '(31) 99823-4023', email: 'zilda.reis2@email.com', birthDate: '1957-07-04', healthNotes: 'Osteoporose com dor torácica. Exercícios de baixo impacto.' },
  { unit: 'LAFAIETE', name: 'Adriano Furtado Leal', cpf: '90909080124', phone: '(31) 99824-4024', email: 'adriano.leal2@email.com', birthDate: '1982-12-20', healthNotes: 'Fibromialgia em controle. Exercícios leves e higiene do sono.' },
  { unit: 'LAFAIETE', name: 'Beatriz Coelho Sampaio', cpf: '11119191225', phone: '(31) 99825-4025', email: 'beatriz.sampaio2@email.com', birthDate: '1993-05-13', healthNotes: 'Condromalácia patelar. Fortalecimento de quadríceps e alinhamento.' },
  { unit: 'LAFAIETE', name: 'Caio Menezes Tovar', cpf: '22220202326', phone: '(31) 99826-4026', email: 'caio.tovar2@email.com', birthDate: '1976-10-08', healthNotes: 'Hérnia inguinal pós-cirúrgica. Fortalecimento de core sem sobrecarga.' },
  { unit: 'LAFAIETE', name: 'Débora Assis Fontenele', cpf: '33331313427', phone: '(31) 99827-4027', email: 'debora.fontenele2@email.com', birthDate: '1995-01-29', healthNotes: 'Disfunção temporomandibular. Postura e relaxamento cervical.' },
  { unit: 'LAFAIETE', name: 'Eduardo Pessoa Maranhão', cpf: '44442424528', phone: '(31) 99828-4028', email: 'eduardo.maranhao2@email.com', birthDate: '1962-04-17', healthNotes: 'Sequela de fratura de punho. Recuperação de amplitude e preensão.' },
  { unit: 'LAFAIETE', name: 'Flávia Nogueira Bittar', cpf: '55553535629', phone: '(31) 99829-4029', email: 'flavia.bittar2@email.com', birthDate: '1997-09-05', healthNotes: 'Tendinopatia do supraespinhal. Fortalecimento progressivo.' },
  { unit: 'LAFAIETE', name: 'Gustavo Ramos Valente', cpf: '66664646730', phone: '(31) 99830-4030', email: 'gustavo.valente2@email.com', birthDate: '1984-06-22', healthNotes: 'Lombalgia mecânica. Pilates com foco em estabilização lombar.' },
];

function pickDonoId(db: DatabaseSync): string | null {
  const row = db.prepare("SELECT id FROM users WHERE role = 'DONO' AND active = 1 LIMIT 1").get() as
    | { id: string }
    | undefined;
  return row?.id ?? null;
}

function main(): void {
  const config = loadConfig();
  const db = createDatabase(config.dbPath);
  try {
    const donoId = pickDonoId(db);
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const existsStmt = db.prepare('SELECT id FROM clients WHERE name = ? AND unit = ? LIMIT 1');
    const insertClient = db.prepare(
      `INSERT INTO clients (
        id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
        health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
        active, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 1, ?, ?, ?)`
    );

    let inserted = 0;
    let skipped = 0;
    db.prepare('BEGIN').run();
    for (const c of EXTRA_CLIENTS) {
      const exists = existsStmt.get(c.name, c.unit) as { id: string } | undefined;
      if (exists) {
        skipped += 1;
        continue;
      }
      insertClient.run(
        crypto.randomUUID(),
        c.unit,
        c.name,
        encryptSensitive(c.cpf, config.dataKey),
        maskCpf(c.cpf),
        c.phone,
        c.email,
        c.birthDate,
        encryptSensitive(c.healthNotes, config.dataKey),
        today,
        donoId,
        now,
        now
      );
      inserted += 1;
    }
    db.prepare('COMMIT').run();

    const total = db.prepare('SELECT COUNT(*) AS cnt FROM clients').get() as { cnt: number };
    const laf = db.prepare("SELECT COUNT(*) AS cnt FROM clients WHERE unit = 'LAFAIETE'").get() as {
      cnt: number;
    };
    console.log(`Pacientes fictícios (LAFAIETE) inseridos: ${inserted} | ignorados: ${skipped}`);
    console.log(`Total de clientes no banco: ${total.cnt} (LAFAIETE: ${laf.cnt})`);
  } finally {
    db.close();
  }
}

main();
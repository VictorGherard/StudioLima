import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../config.js';
import { createDatabase } from './database.js';
import { encryptSensitive, maskCpf } from '../security/crypto.js';

interface ExtraClient {
  unit: 'LAFAIETE' | 'MONSENHOR';
  name: string;
  cpf: string;
  phone: string;
  email: string;
  birthDate: string;
  healthNotes: string;
}

const EXTRA_CLIENTS: ExtraClient[] = [
  // LAFAIETE (15)
  { unit: 'LAFAIETE', name: 'Aline Barbosa Nogueira', cpf: '11122233344', phone: '(31) 99811-1001', email: 'aline.nogueira@email.com', birthDate: '1990-02-18', healthNotes: 'Lombalgia mecânica pós-gestacional. Liberada para Pilates solo com foco em core.' },
  { unit: 'LAFAIETE', name: 'Bernardo Lima Castro', cpf: '22233344455', phone: '(31) 99822-2002', email: 'bernardo.castro@email.com', birthDate: '1983-06-25', healthNotes: 'Hérnia de disco L5-S1 em tratamento conservador. Evitar hiperextensão lombar.' },
  { unit: 'LAFAIETE', name: 'Carolina Farias Pinto', cpf: '33344455566', phone: '(31) 99833-3003', email: 'carolina.pinto@email.com', birthDate: '1996-12-03', healthNotes: 'Tendinopatia patelar direita. Progressão de carga conforme tolerância.' },
  { unit: 'LAFAIETE', name: 'Daniel Moreira Azevedo', cpf: '44455566677', phone: '(31) 99844-4004', email: 'daniel.azevedo@email.com', birthDate: '1975-09-14', healthNotes: 'Artrose de quadril direito e rigidez. Foco em mobilidade e fortalecimento de glúteos.' },
  { unit: 'LAFAIETE', name: 'Elisa Cardoso Teixeira', cpf: '55566677788', phone: '(31) 99855-5005', email: 'elisa.teixeira@email.com', birthDate: '1999-04-07', healthNotes: 'Escoliose leve em acompanhamento. RPG e consciência postural.' },
  { unit: 'LAFAIETE', name: 'Felipe Ramos Barbosa', cpf: '66677788899', phone: '(31) 99866-6006', email: 'felipe.barbosa@email.com', birthDate: '1988-08-21', healthNotes: 'Entorse de tornozelo recorrente. Treino proprioceptivo e fortalecimento de fibulares.' },
  { unit: 'LAFAIETE', name: 'Gabriela Nunes Freitas', cpf: '77788899900', phone: '(31) 99877-7007', email: 'gabriela.freitas@email.com', birthDate: '1993-11-30', healthNotes: 'Cefaleia tensional e cervicalgia. Sem contraindicações. RPG suave.' },
  { unit: 'LAFAIETE', name: 'Henrique Alves Moura', cpf: '88899900011', phone: '(31) 99888-8008', email: 'henrique.moura@email.com', birthDate: '1970-05-19', healthNotes: 'Reabilitação pós-AVC (membro superior esquerdo). Foco em amplitude e coordenação.' },
  { unit: 'LAFAIETE', name: 'Isabela Rocha Sampaio', cpf: '99900011122', phone: '(31) 99899-9009', email: 'isabela.sampaio@email.com', birthDate: '2001-03-11', healthNotes: 'Dor lombar de esforço. Correção de padrão de levantamento de peso.' },
  { unit: 'LAFAIETE', name: 'Joao Vitor Pires Lemos', cpf: '10101202303', phone: '(31) 99810-1010', email: 'joao.lemos@email.com', birthDate: '1986-07-04', healthNotes: 'Capsulite adesiva ombro direito em fase de resolução. Mobilização progressiva.' },
  { unit: 'LAFAIETE', name: 'Larissa Campos Diniz', cpf: '20202313404', phone: '(31) 99821-2020', email: 'larissa.diniz@email.com', birthDate: '1997-10-16', healthNotes: 'Pubalgia em corredora amadora. Ajuste de treino e fortalecimento de adutores.' },
  { unit: 'LAFAIETE', name: 'Marcelo Tavares Bezerra', cpf: '30303424505', phone: '(31) 99832-3030', email: 'marcelo.bezerra@email.com', birthDate: '1979-01-27', healthNotes: 'Lombociatalgia direita. Pilates com foco em estabilização lombopélvica.' },
  { unit: 'LAFAIETE', name: 'Natália Serrano Machado', cpf: '40404535606', phone: '(31) 99843-4040', email: 'natalia.machado@email.com', birthDate: '1991-06-09', healthNotes: 'Fascite plantar direita. Alongamento e liberação miofascial.' },
  { unit: 'LAFAIETE', name: 'Otávio Camargo Valente', cpf: '50505646707', phone: '(31) 99854-5050', email: 'otavio.valente@email.com', birthDate: '1965-12-22', healthNotes: 'Osteoporose e dor torácica leve. Exercícios de baixo impacto supervisionados.' },
  { unit: 'LAFAIETE', name: 'Priscila Andrade Coutinho', cpf: '60606757808', phone: '(31) 99865-6060', email: 'priscila.coutinho@email.com', birthDate: '1994-05-28', healthNotes: 'Tendinopatia do tibial posterior. Correção de pisada e fortalecimento.' },

  // MONSENHOR (15)
  { unit: 'MONSENHOR', name: 'Renata Lopes Figueiredo', cpf: '70707868909', phone: '(31) 99876-7070', email: 'renata.figueiredo@email.com', birthDate: '1987-03-15', healthNotes: 'Lombalgia crônica com irradiação. Pilates adaptado sem carga axial alta.' },
  { unit: 'MONSENHOR', name: 'Sérgio Batista Aguiar', cpf: '80808979010', phone: '(31) 99887-8080', email: 'sergio.aguiar@email.com', birthDate: '1972-08-02', healthNotes: 'Pós-operatório de prótese total de joelho. Reabilitação funcional progressiva.' },
  { unit: 'MONSENHOR', name: 'Tatiane Melo Fagundes', cpf: '90909080111', phone: '(31) 99898-9090', email: 'tatiane.fagundes@email.com', birthDate: '1998-02-26', healthNotes: 'Cervicalgia pós-uso prolongado de celular. RPG e ergonomia.' },
  { unit: 'MONSENHOR', name: 'Ulisses Prado Vasconcelos', cpf: '11119191212', phone: '(31) 99809-1111', email: 'ulisses.vasconcelos@email.com', birthDate: '1981-10-08', healthNotes: 'Rotura muscular da panturrilha em recuperação. Retorno gradual à corrida.' },
  { unit: 'MONSENHOR', name: 'Vanessa Duarte Peixoto', cpf: '22220202313', phone: '(31) 99820-2222', email: 'vanessa.peixoto@email.com', birthDate: '1990-09-19', healthNotes: 'Síndrome do piriforme. Alongamento e fortalecimento de glúteo médio.' },
  { unit: 'MONSENHOR', name: 'Wagner Peixoto Siqueira', cpf: '33331313414', phone: '(31) 99831-3333', email: 'wagner.siqueira@email.com', birthDate: '1968-04-30', healthNotes: 'DPOC leve com intolerância ao esforço. Exercícios respiratórios e aeróbicos leves.' },
  { unit: 'MONSENHOR', name: 'Xênia Fontes Braga', cpf: '44442424515', phone: '(31) 99842-4444', email: 'xenia.braga@email.com', birthDate: '1995-07-23', healthNotes: 'Epicondilite lateral direita. Fortalecimento isométrico de extensores do punho.' },
  { unit: 'MONSENHOR', name: 'Yuri Fontes Queiroz', cpf: '55553535616', phone: '(31) 99853-5555', email: 'yuri.queiroz@email.com', birthDate: '1989-12-12', healthNotes: 'Dor facetária lombar. Estabilização segmentar e mobilização.' },
  { unit: 'MONSENHOR', name: 'Zilda Monteiro Reis', cpf: '66664646717', phone: '(31) 99864-6666', email: 'zilda.reis@email.com', birthDate: '1958-06-05', healthNotes: 'Artrose de ombro e limitação de amplitude. Mobilização suave supervisionada.' },
  { unit: 'MONSENHOR', name: 'Adriano Furtado Leal', cpf: '77775757818', phone: '(31) 99875-7777', email: 'adriano.leal@email.com', birthDate: '1992-01-17', healthNotes: 'Luxação recidivante do ombro. Fortalecimento de estabilizadores escapulares.' },
  { unit: 'MONSENHOR', name: 'Beatriz Coelho Sampaio', cpf: '88886868919', phone: '(31) 99886-8888', email: 'beatriz.sampaio@email.com', birthDate: '1984-11-09', healthNotes: 'Fibromialgia em controle. Exercícios de baixo impacto e higiene do sono.' },
  { unit: 'MONSENHOR', name: 'Caio Menezes Tovar', cpf: '99997979020', phone: '(31) 99897-9999', email: 'caio.tovar@email.com', birthDate: '1977-03-28', healthNotes: 'Hérnia inguinal pós-cirúrgica. Fortalecimento progressivo de core sem sobrecarga.' },
  { unit: 'MONSENHOR', name: 'Débora Assis Fontenele', cpf: '10108080121', phone: '(31) 99808-1212', email: 'debora.fontenele@email.com', birthDate: '2000-08-14', healthNotes: 'Condromalácia patelar. Fortalecimento de quadríceps e alinhamento.' },
  { unit: 'MONSENHOR', name: 'Eduardo Pessoa Maranhão', cpf: '20209191222', phone: '(31) 99819-2323', email: 'eduardo.maranhao@email.com', birthDate: '1963-05-21', healthNotes: 'Sequela de fratura de punho. Recuperação de amplitude e força de preensão.' },
  { unit: 'MONSENHOR', name: 'Flávia Nogueira Bittar', cpf: '30300202323', phone: '(31) 99830-3434', email: 'flavia.bittar@email.com', birthDate: '1996-02-02', healthNotes: 'Disfunção temporomandibular e cervicalgia associada. Postura e relaxamento.' },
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

    const existsStmt = db.prepare(
      'SELECT id FROM clients WHERE name = ? AND unit = ? LIMIT 1'
    );
    const insertClient = db.prepare(
      `INSERT INTO clients (
        id, unit, name, cpf_encrypted, cpf_masked, phone, email, birth_date,
        health_notes_encrypted, lgpd_consent, lgpd_consent_date, lgpd_anonymized,
        active, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 1, ?, ?, ?)`
    );

    let inserted = 0;
    let skipped = 0;
    const tx = db.prepare('BEGIN');
    tx.run();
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
    console.log(`Pacientes fictícios inseridos: ${inserted} | ignorados (já existiam): ${skipped}`);
    console.log(`Total de clientes no banco: ${total.cnt}`);
  } finally {
    db.close();
  }
}

main();
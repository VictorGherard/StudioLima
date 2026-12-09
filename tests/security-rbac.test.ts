import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.js';

interface SessionClient {
  cookie: string;
  request: (method: string, path: string, body?: unknown) => Promise<{
    status: number;
    data: any;
    headers: Headers;
  }>;
}

async function createHttpClient(baseUrl: string): Promise<SessionClient> {
  let cookie = '';
  return {
    get cookie() {
      return cookie;
    },
    async request(method: string, urlPath: string, body?: unknown) {
      const headers: Record<string, string> = {};
      if (cookie) headers['Cookie'] = cookie;
      if (body !== undefined) headers['Content-Type'] = 'application/json';

      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        cookie = setCookie.split(';')[0];
      }

      const data = await res.json().catch(() => ({}));
      return { status: res.status, data, headers: res.headers };
    },
  };
}

function startTestServer() {
  const { app, db, config } = createApp({ dbPath: ':memory:', seed: true });
  const server = http.createServer(app);
  return new Promise<{
    baseUrl: string;
    db: typeof db;
    close: () => Promise<void>;
  }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid server address');
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        db,
        close: () =>
          new Promise<void>((resClose) => {
            server.close(() => {
              db.close();
              resClose();
            });
          }),
      });
    });
    void config;
  });
}

test('RBAC, unit isolation, LGPD encryption, password reset, and idle timeout', async () => {
  const srv = await startTestServer();
  try {
    // 1. Passwords in DB are scrypt-hashed and health data is encrypted at rest
    const rawOwner = srv.db
      .prepare("SELECT password_hash FROM users WHERE email = 'dono@fisio.com'")
      .get() as { password_hash: string };
    assert.ok(rawOwner.password_hash.startsWith('scrypt$'));

    const rawClient = srv.db
      .prepare("SELECT health_notes_encrypted, cpf_encrypted FROM clients WHERE unit = 'LAFAIETE' LIMIT 1")
      .get() as { health_notes_encrypted: string; cpf_encrypted: string };
    assert.ok(rawClient.health_notes_encrypted.startsWith('gcm$'));
    assert.ok(!rawClient.health_notes_encrypted.includes('Lombalgia'));
    assert.ok(rawClient.cpf_encrypted.startsWith('gcm$'));

    // 2. Login as DONO
    const dono = await createHttpClient(srv.baseUrl);
    const donoLogin = await dono.request('POST', '/api/auth/login', {
      email: 'dono@fisio.com',
      password: 'Dono@123',
    });
    assert.equal(donoLogin.status, 200);
    assert.equal(donoLogin.data.user.role, 'DONO');

    // DONO accesses admin panel, payments (per-unit + consolidated), dashboard, audit, settings
    const usersRes = await dono.request('GET', '/api/users');
    assert.equal(usersRes.status, 200);
    assert.ok(usersRes.data.users.length >= 4);

    const paymentsRes = await dono.request('GET', '/api/payments?unit=ALL');
    assert.equal(paymentsRes.status, 200);
    assert.ok(paymentsRes.data.report.byUnit.LAFAIETE.paidCents > 0);
    assert.ok(paymentsRes.data.report.byUnit.MONSENHOR.paidCents > 0);
    assert.equal(
      paymentsRes.data.report.consolidated.paidCents,
      paymentsRes.data.report.byUnit.LAFAIETE.paidCents +
        paymentsRes.data.report.byUnit.MONSENHOR.paidCents
    );

    const allClientsRes = await dono.request('GET', '/api/clients?unit=ALL');
    assert.equal(allClientsRes.status, 200);
    const lafaieteClient = allClientsRes.data.clients.find((c: any) => c.unit === 'LAFAIETE');
    const monsenhorClient = allClientsRes.data.clients.find((c: any) => c.unit === 'MONSENHOR');
    assert.ok(lafaieteClient);
    assert.ok(monsenhorClient);

    const allApptsRes = await dono.request('GET', '/api/appointments?unit=ALL');
    const lafaieteAppt = allApptsRes.data.appointments.find((a: any) => a.unit === 'LAFAIETE');
    const monsenhorAppt = allApptsRes.data.appointments.find((a: any) => a.unit === 'MONSENHOR');
    assert.ok(lafaieteAppt);
    assert.ok(monsenhorAppt);

    // 3. Login as INSTRUTOR (Lafaiete only)
    const instrLaf = await createHttpClient(srv.baseUrl);
    const instrLogin = await instrLaf.request('POST', '/api/auth/login', {
      email: 'lucas.lafaiete@fisio.com',
      password: 'Instrutor@123',
    });
    assert.equal(instrLogin.status, 200);
    assert.equal(instrLogin.data.user.role, 'INSTRUTOR');
    assert.deepEqual(instrLogin.data.user.allowedUnits, ['LAFAIETE']);

    // Instructor sees ONLY Lafaiete clients and appointments
    const instrClients = await instrLaf.request('GET', '/api/clients');
    assert.equal(instrClients.status, 200);
    assert.ok(instrClients.data.clients.every((c: any) => c.unit === 'LAFAIETE'));

    // URL/query manipulation to Monsenhor MUST be blocked (403)
    assert.equal((await instrLaf.request('GET', '/api/clients?unit=MONSENHOR')).status, 403);
    assert.equal((await instrLaf.request('GET', `/api/clients/${monsenhorClient.id}`)).status, 403);
    assert.equal(
      (
        await instrLaf.request('PATCH', `/api/clients/${monsenhorClient.id}`, {
          name: 'Hack',
        })
      ).status,
      403
    );
    assert.equal(
      (
        await instrLaf.request('POST', '/api/clients', {
          unit: 'MONSENHOR',
          name: 'Invasor',
          phone: '(31) 99999-0000',
        })
      ).status,
      403
    );

    // Appointments unit isolation
    assert.equal((await instrLaf.request('GET', '/api/appointments?unit=MONSENHOR')).status, 403);
    assert.equal(
      (
        await instrLaf.request('PATCH', `/api/appointments/${monsenhorAppt.id}`, {
          status: 'CANCELADO',
        })
      ).status,
      403
    );

    // Instructor CANNOT delete clients or appointments even in their own unit
    assert.equal((await instrLaf.request('DELETE', `/api/clients/${lafaieteClient.id}`)).status, 403);
    assert.equal(
      (await instrLaf.request('DELETE', `/api/appointments/${lafaieteAppt.id}`)).status,
      403
    );

    // Instructor CANNOT bulk export or bulk import clients (DONO-only)
    assert.equal((await instrLaf.request('GET', '/api/clients/export')).status, 403);
    assert.equal(
      (
        await instrLaf.request('POST', '/api/clients/import', {
          format: 'json',
          content: '{"clients":[]}',
        })
      ).status,
      403
    );

    // Instructor CAN list and register payments in their own unit (without financial report totals)
    const instrPayments = await instrLaf.request('GET', '/api/payments');
    assert.equal(instrPayments.status, 200);
    assert.equal(instrPayments.data.report, null);
    assert.ok(instrPayments.data.payments.every((p: any) => p.unit === 'LAFAIETE'));

    // Instructor CANNOT query or create payments for another unit (403)
    assert.equal((await instrLaf.request('GET', '/api/payments?unit=MONSENHOR')).status, 403);
    assert.equal(
      (
        await instrLaf.request('POST', '/api/payments', {
          unit: 'MONSENHOR',
          clientId: monsenhorClient.id,
          description: 'Invasão',
          amountCents: 1000,
          method: 'PIX',
          dueDate: '2026-12-01',
        })
      ).status,
      403
    );

    // Instructor CAN create a payment for a client in their own unit (LAFAIETE)
    const instrCreatePay = await instrLaf.request('POST', '/api/payments', {
      unit: 'LAFAIETE',
      clientId: lafaieteClient.id,
      description: 'Sessão Avulsa Pilates',
      amountCents: 9500,
      method: 'PIX',
      status: 'PAGO',
      dueDate: '2026-12-01',
    });
    assert.equal(instrCreatePay.status, 201);

    // Instructor CANNOT refund (ESTORNADO) or delete payments (403 DONO-only)
    assert.equal(
      (
        await instrLaf.request('PATCH', `/api/payments/${instrCreatePay.data.id}`, {
          status: 'ESTORNADO',
        })
      ).status,
      403
    );
    assert.equal(
      (await instrLaf.request('DELETE', `/api/payments/${instrCreatePay.data.id}`)).status,
      403
    );

    // Monthly membership control: DONO sees totals, INSTRUTOR sees only own unit without totals
    const donoMonthly = await dono.request('GET', '/api/payments/monthly?month=2027-01&unit=ALL');
    assert.equal(donoMonthly.status, 200);
    assert.ok(donoMonthly.data.totals !== null);

    const instrMonthly = await instrLaf.request('GET', '/api/payments/monthly?month=2027-01');
    assert.equal(instrMonthly.status, 200);
    assert.equal(instrMonthly.data.totals, null);
    assert.ok(instrMonthly.data.items.every((i: any) => i.unit === 'LAFAIETE'));

    // Instructor CANNOT access or pay monthly fees for another unit (403)
    assert.equal(
      (await instrLaf.request('GET', '/api/payments/monthly?month=2027-01&unit=MONSENHOR')).status,
      403
    );
    assert.equal(
      (
        await instrLaf.request('POST', '/api/payments/monthly/pay', {
          clientId: monsenhorClient.id,
          month: '2027-01',
          amountCents: 45000,
          method: 'PIX',
        })
      ).status,
      403
    );

    // Instructor CAN generate and pay monthly fees for own unit (LAFAIETE)
    const genRes = await instrLaf.request('POST', '/api/payments/monthly/generate', {
      month: '2027-01',
      unit: 'LAFAIETE',
    });
    assert.equal(genRes.status, 201);
    assert.ok(genRes.data.createdCount >= 1);

    const payMonthlyRes = await instrLaf.request('POST', '/api/payments/monthly/pay', {
      clientId: lafaieteClient.id,
      month: '2027-01',
      amountCents: 42000,
      method: 'PIX',
    });
    assert.equal(payMonthlyRes.status, 200);

    // Instructor CANNOT access dashboard, users, audit-logs, settings
    assert.equal((await instrLaf.request('GET', '/api/dashboard')).status, 403);
    assert.equal((await instrLaf.request('GET', '/api/users')).status, 403);
    assert.equal((await instrLaf.request('GET', '/api/audit-logs')).status, 403);
    assert.equal((await instrLaf.request('GET', '/api/settings')).status, 403);
    assert.equal(
      (await instrLaf.request('PUT', '/api/settings', { idle_timeout_minutes: 5 })).status,
      403
    );

    // Instructor CAN create client in LAFAIETE (with DD/MM/AAAA birthday), schedule, mark attendance, and add clinical evolution
    const nowLocal = new Date();
    const todayBr = `${String(nowLocal.getDate()).padStart(2, '0')}/${String(nowLocal.getMonth() + 1).padStart(2, '0')}/1990`;
    const newClientRes = await instrLaf.request('POST', '/api/clients', {
      unit: 'LAFAIETE',
      name: 'Paciente Novo Lafaiete',
      cpf: '99988877766',
      phone: '(31) 98765-4321',
      birthDate: todayBr,
      healthNotes: 'Dor cervical leve',
      lgpdConsent: true,
    });
    assert.equal(newClientRes.status, 201);
    const createdClientId = newClientRes.data.client.id;

    // Birthday reminder endpoint respects unit isolation and highlights today's birthday
    const bdayRes = await instrLaf.request('GET', '/api/clients/birthdays?days=14');
    assert.equal(bdayRes.status, 200);
    assert.ok(bdayRes.data.upcoming.some((b: any) => b.id === createdClientId && b.isToday === true));
    assert.ok(bdayRes.data.upcoming.every((b: any) => b.unit === 'LAFAIETE'));
    assert.equal((await instrLaf.request('GET', '/api/clients/birthdays?unit=MONSENHOR')).status, 403);

    const newApptRes = await instrLaf.request('POST', '/api/appointments', {
      unit: 'LAFAIETE',
      clientId: createdClientId,
      date: '2026-12-10',
      startTime: '11:00',
      endTime: '12:00',
      modality: 'Pilates Clínico',
    });
    assert.equal(newApptRes.status, 201);

    const markPresent = await instrLaf.request('PATCH', `/api/appointments/${newApptRes.data.id}`, {
      status: 'PRESENTE',
      attendanceNote: 'Sessão concluída sem intercorrências',
    });
    assert.equal(markPresent.status, 200);

    const evoRes = await instrLaf.request('POST', `/api/clients/${createdClientId}/evolutions`, {
      notes: 'Paciente apresentou melhora na mobilidade cervical.',
      appointmentId: newApptRes.data.id,
    });
    assert.equal(evoRes.status, 201);

    // Recurring appointment: Mon (1) & Wed (3) for 4 weeks starting Monday 2026-12-07 => 8 sessions
    const recurringRes = await instrLaf.request('POST', '/api/appointments', {
      unit: 'LAFAIETE',
      clientId: createdClientId,
      date: '2026-12-07',
      startTime: '08:00',
      endTime: '09:00',
      modality: 'Pilates Clínico',
      recurrence: {
        enabled: true,
        frequency: 'WEEKLY',
        daysOfWeek: [1, 3],
        weeksCount: 4,
      },
    });
    assert.equal(recurringRes.status, 201);
    assert.equal(recurringRes.data.createdCount, 8);
    assert.ok(recurringRes.data.recurrenceGroupId);

    const recurringList = await instrLaf.request(
      'GET',
      '/api/appointments?from=2026-12-07&to=2026-12-30'
    );
    assert.equal(recurringList.status, 200);
    const seriesItems = recurringList.data.appointments.filter(
      (a: any) => a.recurrenceGroupId === recurringRes.data.recurrenceGroupId
    );
    assert.equal(seriesItems.length, 8);

    // Recurring appointment in unauthorized unit MUST still be blocked (403)
    const forbiddenRecurring = await instrLaf.request('POST', '/api/appointments', {
      unit: 'MONSENHOR',
      clientId: monsenhorClient.id,
      date: '2026-12-07',
      startTime: '08:00',
      endTime: '09:00',
      modality: 'Pilates Clínico',
      recurrence: {
        enabled: true,
        frequency: 'WEEKLY',
        daysOfWeek: [1],
        weeksCount: 4,
      },
    });
    assert.equal(forbiddenRecurring.status, 403);

    // 4. Instructor with BOTH units granted by DONO
    const instrBoth = await createHttpClient(srv.baseUrl);
    const bothLogin = await instrBoth.request('POST', '/api/auth/login', {
      email: 'rafael.ambas@fisio.com',
      password: 'Instrutor@123',
    });
    assert.equal(bothLogin.status, 200);
    assert.deepEqual(bothLogin.data.user.allowedUnits, ['LAFAIETE', 'MONSENHOR']);
    assert.equal((await instrBoth.request('GET', '/api/clients?unit=MONSENHOR')).status, 200);
    // Still blocked from admin panel & consolidated financial reports
    const bothPayments = await instrBoth.request('GET', '/api/payments');
    assert.equal(bothPayments.status, 200);
    assert.equal(bothPayments.data.report, null);
    assert.equal((await instrBoth.request('GET', '/api/users')).status, 403);

    // 5. Password reset flow & session invalidation
    const lafUser = usersRes.data.users.find((u: any) => u.email === 'lucas.lafaiete@fisio.com');
    const codeRes = await dono.request('POST', `/api/users/${lafUser.id}/reset-code`);
    assert.equal(codeRes.status, 200);
    const resetCode = codeRes.data.code;

    const resetDone = await (
      await createHttpClient(srv.baseUrl)
    ).request('POST', '/api/auth/reset-password', {
      email: 'lucas.lafaiete@fisio.com',
      code: resetCode,
      newPassword: 'NovaSenha@2026',
    });
    assert.equal(resetDone.status, 200);

    // Old instructor session must now be invalid
    const oldSessionCheck = await instrLaf.request('GET', '/api/auth/me');
    assert.equal(oldSessionCheck.status, 401);

    // Login with new password works
    const relogin = await instrLaf.request('POST', '/api/auth/login', {
      email: 'lucas.lafaiete@fisio.com',
      password: 'NovaSenha@2026',
    });
    assert.equal(relogin.status, 200);

    // 6. Server-side automatic logout on inactivity
    const staleTimestamp = Date.now() - 20 * 60 * 1000; // 20 min ago (> 15 min default)
    srv.db
      .prepare('UPDATE sessions SET last_activity_at = ? WHERE user_id = ?')
      .run(staleTimestamp, lafUser.id);

    const idleRes = await instrLaf.request('GET', '/api/clients');
    assert.equal(idleRes.status, 401);
    assert.equal(idleRes.data.code, 'SESSION_IDLE_EXPIRED');

    // 7. DONO audit log contains actions
    const auditRes = await dono.request('GET', '/api/audit-logs?limit=50');
    assert.equal(auditRes.status, 200);
    const actions = new Set(auditRes.data.logs.map((l: any) => l.action));
    assert.ok(actions.has('CLIENT_CREATE'));
    assert.ok(actions.has('APPOINTMENT_CREATE'));
    assert.ok(actions.has('APPOINTMENT_RECURRING_CREATE'));
    assert.ok(actions.has('EVOLUTION_CREATE'));
    assert.ok(actions.has('SESSION_IDLE_TIMEOUT'));
    assert.ok(actions.has('PASSWORD_RESET_COMPLETED'));

    // 8. DONO can bulk export (JSON & CSV) and import clients (for Railway migration)
    const exportJson = await dono.request('GET', '/api/clients/export?unit=ALL&format=json');
    assert.equal(exportJson.status, 200);
    assert.ok(exportJson.data.clients.length >= 6);

    const importNew = await dono.request('POST', '/api/clients/import', {
      format: 'csv',
      mode: 'skip',
      content:
        '"Nome";"Data de Nascimento";"CPF Completo";"Contato";"Unidade";"Presenca / Agendamentos";"Status"\n"Maria Importada Railway";"15/08/1980";"111.222.333-44";"31 99999-8888";"Monsenhor";"Sem agendamentos";""',
    });
    assert.equal(importNew.status, 201);
    assert.equal(importNew.data.importedCount, 1);

    // Re-importing same client in skip mode ignores duplicate
    const importSkip = await dono.request('POST', '/api/clients/import', {
      format: 'json',
      mode: 'skip',
      content: JSON.stringify({ clients: [{ name: 'Maria Importada Railway', unit: 'MONSENHOR', phone: '31 99999-8888' }] }),
    });
    assert.equal(importSkip.status, 201);
    assert.equal(importSkip.data.importedCount, 0);
    assert.equal(importSkip.data.skippedCount, 1);

    // 9. DONO can delete the test client
    const delClient = await dono.request('DELETE', `/api/clients/${createdClientId}`);
    assert.equal(delClient.status, 200);
  } finally {
    await srv.close();
  }
});

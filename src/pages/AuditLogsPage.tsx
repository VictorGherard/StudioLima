import { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { apiFetch, formatDateTimeBR } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { AuditLog } from '../types';

export function AuditLogsPage() {
  const { selectedUnit } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (selectedUnit !== 'ALL') qs.set('unit', selectedUnit);
      if (actionFilter) qs.set('action', actionFilter);
      const res = await apiFetch<{ logs: AuditLog[] }>(`/api/audit-logs?${qs.toString()}`);
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar histórico.');
    } finally {
      setLoading(false);
    }
  }, [selectedUnit, actionFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <History className="h-6 w-6 text-[#B48832]" />
            Histórico de Ações (Auditoria)
          </h1>
          <p className="text-sm text-slate-500">
            Registro completo de quem fez o quê e quando: logins, clientes, agendamentos e pagamentos.
          </p>
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">Todas as ações</option>
          <option value="AUTH_LOGIN">Login</option>
          <option value="SESSION_IDLE_TIMEOUT">Logout por inatividade</option>
          <option value="CLIENT_CREATE">Criar cliente</option>
          <option value="CLIENT_UPDATE">Editar cliente</option>
          <option value="CLIENT_DELETE">Excluir cliente</option>
          <option value="HEALTH_DATA_VIEW">Acesso a dados clínicos</option>
          <option value="EVOLUTION_CREATE">Evolução clínica</option>
          <option value="APPOINTMENT_CREATE">Criar agendamento</option>
          <option value="APPOINTMENT_UPDATE">Editar agendamento</option>
          <option value="APPOINTMENT_CANCEL">Cancelar agendamento</option>
          <option value="APPOINTMENT_DELETE">Excluir agendamento</option>
          <option value="PAYMENT_CREATE">Criar pagamento</option>
          <option value="PAYMENT_UPDATE">Editar pagamento</option>
          <option value="PAYMENT_DELETE">Excluir pagamento</option>
          <option value="USER_CREATE">Criar usuário</option>
          <option value="USER_UPDATE">Editar usuário</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Data / Hora</th>
                <th className="px-4 py-3">Usuário</th>
                <th className="px-4 py-3">Ação</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Descrição</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Carregando logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Nenhum registro encontrado.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                      {formatDateTimeBR(log.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{log.actor_name}</div>
                      <div className="text-[11px] text-slate-500">{log.actor_role}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{log.unit || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{log.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Check, Trash2, UserCheck } from 'lucide-react';
import { apiFetch, formatDateBR } from '../api/client';
import { UnitBadge } from '../components/StatusBadge';
import type { ClientSummary } from '../types';

export function PendingClientsPage() {
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ clients: ClientSummary[] }>('/api/clients?unit=ALL');
      setClients(res.clients.filter((c) => c.pending));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar pendentes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const approve = async (client: ClientSummary) => {
    setBusyId(client.id);
    setError('');
    try {
      await apiFetch(`/api/clients/${client.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: true }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao aprovar cliente.');
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (client: ClientSummary) => {
    if (!window.confirm(`Recusar e excluir o cadastro de ${client.name}? Esta ação é irreversível.`)) return;
    setBusyId(client.id);
    setError('');
    try {
      await apiFetch(`/api/clients/${client.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao recusar cadastro.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Clientes Pendentes</h1>
        <p className="text-sm text-slate-500">
          Cadastros enviados pelos pacientes aguardando aprovação. Aprove para liberar o acesso ou recuse para excluir.
        </p>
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
                <th className="px-4 py-3">Paciente</th>
                <th className="px-4 py-3">Contato</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Nascimento</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Carregando pendentes...
                  </td>
                </tr>
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Nenhum cadastro pendente.
                  </td>
                </tr>
              ) : (
                clients.map((client) => (
                  <tr key={client.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{client.name}</div>
                      {client.email && <div className="text-xs text-slate-500">{client.email}</div>}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{client.phone}</td>
                    <td className="px-4 py-3">
                      <UnitBadge unit={client.unit} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {client.birthDate ? formatDateBR(client.birthDate) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void approve(client)}
                          disabled={busyId === client.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" /> Aprovar
                        </button>
                        <button
                          type="button"
                          onClick={() => void reject(client)}
                          disabled={busyId === client.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Recusar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {!loading && clients.length === 0 && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <UserCheck className="h-4 w-4 text-emerald-600" />
          Tudo em dia — nenhum paciente aguardando aprovação.
        </div>
      )}
    </div>
  );
}
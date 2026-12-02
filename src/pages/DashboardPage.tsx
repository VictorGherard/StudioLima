import { useCallback, useEffect, useState } from 'react';
import { Activity, Building2, CalendarCheck, CreditCard, Users } from 'lucide-react';
import { apiFetch, formatCurrencyBRL, formatDateTimeBR } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { UnitBadge } from '../components/StatusBadge';
import { UNIT_LABELS, type AuditLog, type UnitCode } from '../types';

interface DashboardData {
  summary: {
    activeClients: number;
    totalClients: number;
    appointmentsToday: number;
    presentToday: number;
    totalAppointments: number;
    presentTotal: number;
    absentTotal: number;
    cancelledTotal: number;
    paidCents: number;
    pendingCents: number;
  };
  unitBreakdown: Array<{
    unit: UnitCode;
    activeClients: number;
    appointments: number;
    paidCents: number;
  }>;
  recentLogs: AuditLog[];
}

export function DashboardPage() {
  const { selectedUnit } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = selectedUnit !== 'ALL' ? `?unit=${selectedUnit}` : '?unit=ALL';
      const res = await apiFetch<DashboardData>(`/api/dashboard${qs}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dashboard.');
    }
  }, [selectedUnit]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
        {error}
      </div>
    );
  }

  if (!data) {
    return <div className="text-sm text-slate-500 p-4">Carregando indicadores...</div>;
  }

  const { summary, unitBreakdown, recentLogs } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard Executivo</h1>
        <p className="text-sm text-slate-500">
          Visão geral {selectedUnit === 'ALL' ? 'consolidada (Lafaiete + Monsenhor)' : `da unidade ${UNIT_LABELS[selectedUnit]}`}.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Clientes Ativos</span>
            <Users className="h-4 w-4 text-[#B48832]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{summary.activeClients}</p>
          <p className="mt-1 text-xs text-slate-500">{summary.totalClients} cadastrados no total</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Agenda Hoje</span>
            <CalendarCheck className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{summary.appointmentsToday}</p>
          <p className="mt-1 text-xs text-slate-500">{summary.presentToday} presenças registradas</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Receita Recebida</span>
            <CreditCard className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700">
            {formatCurrencyBRL(summary.paidCents)}
          </p>
          <p className="mt-1 text-xs text-amber-700">
            Pendente: {formatCurrencyBRL(summary.pendingCents)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Atendimentos Totais</span>
            <Activity className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{summary.totalAppointments}</p>
          <p className="mt-1 text-xs text-slate-500">
            Presenças: {summary.presentTotal} · Faltas: {summary.absentTotal}
          </p>
        </div>
      </div>

      {/* Unit Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
            <Building2 className="h-4 w-4 text-[#B48832]" />
            Desempenho por Unidade
          </h2>
          <div className="space-y-3">
            {unitBreakdown.map((u) => (
              <div
                key={u.unit}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div>
                  <UnitBadge unit={u.unit} />
                  <p className="mt-1.5 text-xs text-slate-600">
                    {u.activeClients} clientes ativos · {u.appointments} agendamentos
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Receita paga</p>
                  <p className="text-base font-bold text-emerald-700">
                    {formatCurrencyBRL(u.paidCents)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-bold text-slate-900 mb-4">Últimas Ações Registradas</h2>
          <div className="space-y-2.5">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between text-slate-500 mb-0.5">
                  <span className="font-semibold text-slate-800">{log.actor_name}</span>
                  <span>{formatDateTimeBR(log.created_at)}</span>
                </div>
                <p className="text-slate-700">{log.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

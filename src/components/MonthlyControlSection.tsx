import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  LayoutGrid,
  Printer,
  Table as TableIcon,
} from 'lucide-react';
import { apiFetch, formatCurrencyBRL, formatDateBR } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Modal } from './Modal';
import { UnitBadge } from './StatusBadge';
import { StudioLimaLogo } from './StudioLimaLogo';
import {
  UNIT_LABELS,
  type MonthlyComputedStatus,
  type MonthlyControlItem,
  type PaymentMethod,
} from '../types';

interface MonthlyResponse {
  month: string;
  items: MonthlyControlItem[];
  counts: {
    total: number;
    paid: number;
    pending: number;
    overdue: number;
    unbilled: number;
  };
  totals: {
    paidCents: number;
    pendingCents: number;
    expectedCents: number;
  } | null;
}

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const BUCKETS = [
  { key: '1-7', label: 'Venc. Dias 01–07', min: 1, max: 7 },
  { key: '8-15', label: 'Venc. Dias 08–15', min: 8, max: 15 },
  { key: '16-23', label: 'Venc. Dias 16–23', min: 16, max: 23 },
  { key: '24-31', label: 'Venc. Dias 24–31', min: 24, max: 31 },
];

const STATUS_BADGE: Record<MonthlyComputedStatus, { label: string; cls: string }> = {
  PAGO: { label: 'PAGO', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PENDENTE: { label: 'PENDENTE', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  ATRASADO: { label: 'ATRASADO', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  SEM_LANCAMENTO: {
    label: 'NÃO GERADO',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

function shiftMonth(monthIso: string, delta: number): string {
  const [y, m] = monthIso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(monthIso: string): string {
  const [y, m] = monthIso.split('-').map(Number);
  const name = MONTH_NAMES_PT[(m ?? 1) - 1] ?? m;
  return `${name} de ${y}`;
}

export function MonthlyControlSection({ onDataChanged }: { onDataChanged?: () => void }) {
  const { user, selectedUnit } = useAuth();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [viewMode, setViewMode] = useState<'GRID' | 'TABLE'>('TABLE');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [search, setSearch] = useState('');

  const [data, setData] = useState<MonthlyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Quick Pay Modal
  const [payItem, setPayItem] = useState<MonthlyControlItem | null>(null);
  const [payAmountReais, setPayAmountReais] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('PIX');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payPlanName, setPayPlanName] = useState('');
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [paySaving, setPaySaving] = useState(false);

  // Plan Config Modal
  const [planItem, setPlanItem] = useState<MonthlyControlItem | null>(null);
  const [planName, setPlanName] = useState('');
  const [planFeeReais, setPlanFeeReais] = useState('');
  const [planBillingDay, setPlanBillingDay] = useState('10');
  const [planSaving, setPlanSaving] = useState(false);

  const isOwner = user?.role === 'DONO';

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ month });
      if (selectedUnit !== 'ALL') qs.set('unit', selectedUnit);
      const res = await apiFetch<MonthlyResponse>(`/api/payments/monthly?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar mensalidades.');
    } finally {
      setLoading(false);
    }
  }, [month, selectedUnit]);

  useEffect(() => {
    void loadMonthly();
  }, [loadMonthly]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    return data.items.filter((item) => {
      if (statusFilter && item.computedStatus !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          item.clientName.toLowerCase().includes(q) ||
          item.planName.toLowerCase().includes(q) ||
          item.clientPhone.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [data, statusFilter, search]);

  const handleGenerateMonth = async () => {
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ createdCount: number }>('/api/payments/monthly/generate', {
        method: 'POST',
        body: JSON.stringify({
          month,
          unit: selectedUnit !== 'ALL' ? selectedUnit : 'ALL',
        }),
      });
      setFeedback(
        res.createdCount > 0
          ? `${res.createdCount} mensalidade(s) gerada(s) para ${formatMonthTitle(month)}.`
          : 'Todas as mensalidades com plano configurado já estavam geradas para este mês.'
      );
      await loadMonthly();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar mensalidades.');
    }
  };

  const openPayModal = (item: MonthlyControlItem) => {
    setPayItem(item);
    const cents = item.amountCents > 0 ? item.amountCents : item.monthlyFeeCents;
    setPayAmountReais((cents / 100).toFixed(2));
    setPayMethod(item.method || 'PIX');
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayPlanName(item.planName || 'Mensalidade Pilates');
    setSaveAsDefault(item.monthlyFeeCents === 0);
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payItem) return;
    setPaySaving(true);
    setError('');
    try {
      const amountCents = Math.round(Number(payAmountReais.replace(',', '.')) * 100);
      await apiFetch('/api/payments/monthly/pay', {
        method: 'POST',
        body: JSON.stringify({
          clientId: payItem.clientId,
          month,
          amountCents,
          method: payMethod,
          paidAt: payDate,
          planName: payPlanName,
          billingDay: payItem.billingDay,
          savePlanAsDefault: saveAsDefault,
        }),
      });
      setPayItem(null);
      setFeedback(`Pagamento registrado para ${payItem.clientName}!`);
      await loadMonthly();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar pagamento.');
    } finally {
      setPaySaving(false);
    }
  };

  const openPlanModal = (item: MonthlyControlItem) => {
    setPlanItem(item);
    setPlanName(item.planName || '');
    setPlanFeeReais((item.monthlyFeeCents / 100).toFixed(2));
    setPlanBillingDay(String(item.billingDay || 10));
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planItem) return;
    setPlanSaving(true);
    setError('');
    try {
      const monthlyFeeCents = Math.round(Number(planFeeReais.replace(',', '.')) * 100);
      await apiFetch(`/api/payments/monthly/plan/${planItem.clientId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          planName,
          monthlyFeeCents: Number.isFinite(monthlyFeeCents) ? Math.max(0, monthlyFeeCents) : 0,
          billingDay: Number(planBillingDay) || 10,
        }),
      });
      setPlanItem(null);
      setFeedback(`Plano de ${planItem.clientName} atualizado.`);
      await loadMonthly();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar plano.');
    } finally {
      setPlanSaving(false);
    }
  };

  const unitHeaderLabel =
    selectedUnit === 'ALL'
      ? isOwner
        ? 'Todas as unidades (Lafaiete + Monsenhor Izidro)'
        : user?.allowedUnits.map((u) => UNIT_LABELS[u]).join(' + ') ?? ''
      : UNIT_LABELS[selectedUnit];

  return (
    <div className="space-y-5">
      {/* Controls & Month Navigator (same visual rhythm as Grade Semanal) */}
      <div className="no-print print:hidden flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="min-w-[165px] text-center rounded-lg border border-[#DFC996] bg-[#FAF5E8] px-3 py-1.5 text-sm font-bold text-[#3B2C0F]">
            {formatMonthTitle(month)}
          </div>
          <button
            type="button"
            onClick={() => setMonth(new Date().toISOString().slice(0, 7))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Mês atual
          </button>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
            aria-label="Próximo mês"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-300 bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'TABLE'
                  ? 'bg-[#141311] text-[#F2D78C]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" />
              Tabela de Controle
            </button>
            <button
              type="button"
              onClick={() => setViewMode('GRID')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'GRID'
                  ? 'bg-[#141311] text-[#F2D78C]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Grade (Estilo Agenda)
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleGenerateMonth()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#C89F4D] bg-[#FAF5E8] px-3.5 py-2 text-xs font-semibold text-[#8C661F] hover:bg-[#F3E7C8]"
          >
            <CalendarPlus className="h-4 w-4" />
            Gerar Mensalidades do Mês
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#C89F4D] px-4 py-2 text-xs font-semibold text-[#141312] hover:bg-[#B48C3B] shadow-xs"
          >
            <Printer className="h-4 w-4" />
            Imprimir Tabela
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print print:hidden rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {feedback && (
        <div className="no-print print:hidden rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Summary Bar */}
      {data && (
        <div className="no-print print:hidden grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Clientes Ativos</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{data.counts.total}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase text-emerald-700">Pagos</p>
            <p className="mt-1 text-xl font-bold text-emerald-800">{data.counts.paid}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase text-amber-800">Pendentes</p>
            <p className="mt-1 text-xl font-bold text-amber-900">{data.counts.pending}</p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase text-rose-700">Atrasados</p>
            <p className="mt-1 text-xl font-bold text-rose-800">{data.counts.overdue}</p>
          </div>
          {isOwner && data.totals && (
            <>
              <div className="rounded-xl border border-[#DFC996] bg-[#FAF5E8] p-3.5">
                <p className="text-[11px] font-semibold uppercase text-[#8C661F]">Recebido (Mês)</p>
                <p className="mt-1 text-lg font-bold text-emerald-700">
                  {formatCurrencyBRL(data.totals.paidCents)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Em Aberto</p>
                <p className="mt-1 text-lg font-bold text-amber-700">
                  {formatCurrencyBRL(data.totals.pendingCents)}
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="no-print print:hidden rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-wrap gap-3 items-center">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar cliente ou plano..."
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm min-w-[220px]"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        >
          <option value="">Todas as situações</option>
          <option value="PAGO">PAGO</option>
          <option value="PENDENTE">PENDENTE</option>
          <option value="ATRASADO">ATRASADO</option>
          <option value="SEM_LANCAMENTO">NÃO GERADO</option>
        </select>
      </div>

      {/* GRID VIEW (Styled like WeeklyGridPage / Agenda Semanal!) */}
      {viewMode === 'GRID' && (
        <div className="no-print print:hidden">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Carregando mensalidades...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {BUCKETS.map((bucket) => {
                const bucketItems = filteredItems.filter(
                  (i) => i.billingDay >= bucket.min && i.billingDay <= bucket.max
                );
                return (
                  <div
                    key={bucket.key}
                    className="rounded-2xl border border-slate-200 bg-white flex flex-col min-h-[280px]"
                  >
                    <div className="px-3.5 py-3 border-b border-[#DFC996] bg-[#FAF5E8] flex items-center justify-between gap-2 rounded-t-2xl">
                      <span className="font-bold text-sm text-[#1A1816]">{bucket.label}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-[#8C661F] border border-[#DFC996]">
                        {bucketItems.length}
                      </span>
                    </div>

                    <div className="p-3 space-y-2.5 flex-1">
                      {bucketItems.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-8">
                          Nenhum vencimento nesta faixa
                        </p>
                      ) : (
                        bucketItems.map((item) => {
                          const badge = STATUS_BADGE[item.computedStatus];
                          return (
                            <div
                              key={item.clientId}
                              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-bold text-slate-800">
                                  Dia {String(item.billingDay).padStart(2, '0')} ·{' '}
                                  {item.amountCents > 0
                                    ? formatCurrencyBRL(item.amountCents)
                                    : 'Sem valor'}
                                </span>
                                <UnitBadge unit={item.unit} />
                              </div>

                              <div>
                                <p className="text-sm font-semibold text-slate-900 leading-tight">
                                  {item.clientName}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {item.planName || 'Plano não configurado'}
                                </p>
                              </div>

                              <div className="flex items-center justify-between gap-1 pt-1">
                                <span
                                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>

                                <div className="flex items-center gap-1">
                                  {item.computedStatus !== 'PAGO' && (
                                    <button
                                      type="button"
                                      onClick={() => openPayModal(item)}
                                      className="rounded-md bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-200 inline-flex items-center gap-1"
                                    >
                                      <Check className="h-3 w-3" /> Receber
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openPlanModal(item)}
                                    title="Configurar plano e dia de vencimento"
                                    className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PRINTABLE CONTROL TABLE (always rendered for printing; visible on screen in TABLE mode) */}
      <div className={viewMode === 'TABLE' ? 'block' : 'hidden print:block'}>
        {/* Formal Studio Lima Print Header */}
        <div className="print-only mb-4 border-b-2 border-[#C89F4D] pb-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <StudioLimaLogo compact glow={false} />
              <div>
                <h2 className="font-serif text-lg font-bold tracking-wider text-slate-900">
                  STUDIO LIMA — PILATES &amp; FISIOTERAPIA
                </h2>
                <p className="text-xs text-slate-600">
                  Controle de Mensalidades · <strong>{formatMonthTitle(month)}</strong>
                </p>
                <p className="text-xs text-slate-600">Unidade: {unitHeaderLabel}</p>
              </div>
            </div>
            <div className="text-right text-[11px] text-slate-600">
              <p className="font-semibold">Tel e Zap: (31) 97104-1349</p>
              <p>Emitido em: {formatDateBR(new Date().toISOString().slice(0, 10))}</p>
            </div>
          </div>
        </div>

        <div className="print-clean rounded-2xl border border-[#DFC996] bg-white overflow-hidden shadow-xs">
          <div className="no-print print:hidden bg-[#FAF5E8] border-b border-[#DFC996] px-4 py-3 flex items-center justify-between">
            <span className="text-sm font-bold text-[#3B2C0F]">
              Tabela de Controle de Mensalidades — {formatMonthTitle(month)}
            </span>
            <span className="text-xs text-[#8C661F]">
              Pronta para impressão em A4 (clique em &quot;Imprimir Tabela&quot;)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-[#141311] text-[#F5DC96] print:bg-slate-100 print:text-slate-900 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2.5 border-b border-slate-200 w-8">#</th>
                  <th className="px-3 py-2.5 border-b border-slate-200">Cliente</th>
                  <th className="px-3 py-2.5 border-b border-slate-200">Unidade</th>
                  <th className="px-3 py-2.5 border-b border-slate-200">Plano</th>
                  <th className="px-3 py-2.5 border-b border-slate-200">Vencimento</th>
                  <th className="px-3 py-2.5 border-b border-slate-200">Valor</th>
                  <th className="px-3 py-2.5 border-b border-slate-200">Forma</th>
                  <th className="px-3 py-2.5 border-b border-slate-200">Situação</th>
                  <th className="px-3 py-2.5 border-b border-slate-200">Pgto / Conferência</th>
                  <th className="no-print print:hidden px-3 py-2.5 border-b border-slate-200 text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                      Carregando tabela...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                      Nenhum cliente encontrado para este filtro.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item, idx) => {
                    const badge = STATUS_BADGE[item.computedStatus];
                    return (
                      <tr key={item.clientId} className="hover:bg-[#FAF5E8]/40">
                        <td className="px-3 py-2.5 text-xs text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">{item.clientName}</div>
                          <div className="text-xs text-slate-500">{item.clientPhone}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <UnitBadge unit={item.unit} />
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-700">
                          {item.planName || <span className="text-slate-400">Não definido</span>}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-xs font-medium text-slate-800">
                          {formatDateBR(item.dueDate)}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-slate-900">
                          {item.amountCents > 0 ? formatCurrencyBRL(item.amountCents) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">
                          {item.computedStatus === 'PAGO' ? item.method : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">
                          {item.computedStatus === 'PAGO' && item.paidAt ? (
                            <span className="text-emerald-700 font-medium">
                              Pago em {formatDateBR(item.paidAt)}
                            </span>
                          ) : (
                            <span className="text-slate-400">[ &nbsp; ] ____/____</span>
                          )}
                        </td>
                        <td className="no-print print:hidden px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {item.computedStatus !== 'PAGO' && (
                              <button
                                type="button"
                                onClick={() => openPayModal(item)}
                                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1"
                              >
                                <Check className="h-3.5 w-3.5" /> Receber
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openPlanModal(item)}
                              title="Configurar plano mensal"
                              className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1"
                            >
                              <Edit3 className="h-3.5 w-3.5" /> Plano
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Print Footer Summary */}
        {data && (
          <div className="print-only mt-4 pt-3 border-t border-slate-300 flex items-center justify-between text-xs text-slate-700">
            <div>
              Resumo: <strong>{data.counts.paid}</strong> pagos ·{' '}
              <strong>{data.counts.pending}</strong> pendentes ·{' '}
              <strong>{data.counts.overdue}</strong> atrasados ·{' '}
              <strong>{data.counts.total}</strong> clientes ativos
            </div>
            {isOwner && data.totals && (
              <div>
                Recebido: <strong>{formatCurrencyBRL(data.totals.paidCents)}</strong> · Em aberto:{' '}
                <strong>{formatCurrencyBRL(data.totals.pendingCents)}</strong>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal: Receive / Register Monthly Payment */}
      <Modal
        open={Boolean(payItem)}
        title={`Registrar Mensalidade — ${payItem?.clientName ?? ''}`}
        onClose={() => setPayItem(null)}
      >
        <form onSubmit={handleConfirmPay} className="space-y-4">
          <div className="rounded-xl bg-[#FAF5E8] border border-[#DFC996] p-3 text-xs text-[#3B2C0F]">
            Competência: <strong>{formatMonthTitle(month)}</strong> · Unidade:{' '}
            <strong>{payItem ? UNIT_LABELS[payItem.unit] : ''}</strong>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Plano</label>
              <input
                type="text"
                value={payPlanName}
                onChange={(e) => setPayPlanName(e.target.value)}
                placeholder="Ex: Pilates 2x/semana"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payAmountReais}
                onChange={(e) => setPayAmountReais(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Forma de Pagamento
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PIX">PIX</option>
                <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                <option value="CARTAO_DEBITO">Cartão de Débito</option>
                <option value="DINHEIRO">Dinheiro</option>
                <option value="TRANSFERENCIA">Transferência</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Data do Pagamento
              </label>
              <input
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={saveAsDefault}
              onChange={(e) => setSaveAsDefault(e.target.checked)}
              className="rounded border-slate-300 text-[#C89F4D]"
            />
            Salvar este plano e valor como mensalidade padrão do cliente
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayItem(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={paySaving}
              className="rounded-lg bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] hover:bg-[#B48C3B]"
            >
              {paySaving ? 'Registrando...' : 'Confirmar Pagamento'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Configure Client Monthly Plan */}
      <Modal
        open={Boolean(planItem)}
        title={`Plano Mensal — ${planItem?.clientName ?? ''}`}
        onClose={() => setPlanItem(null)}
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Nome do Plano / Frequência
            </label>
            <input
              type="text"
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="Ex: Pilates 2x/semana"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Valor Mensal (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={planFeeReais}
                onChange={(e) => setPlanFeeReais(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Dia de Vencimento (1 a 31)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                required
                value={planBillingDay}
                onChange={(e) => setPlanBillingDay(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPlanItem(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={planSaving}
              className="rounded-lg bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] hover:bg-[#B48C3B]"
            >
              {planSaving ? 'Salvando...' : 'Salvar Plano'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

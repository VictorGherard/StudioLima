import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck2, CreditCard, ListChecks, Plus, Trash2 } from 'lucide-react';
import { apiFetch, formatCurrencyBRL, formatDateBR } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { MonthlyControlSection } from '../components/MonthlyControlSection';
import { PaymentStatusBadge, UnitBadge } from '../components/StatusBadge';
import {
  UNIT_LABELS,
  type ClientSummary,
  type Payment,
  type PaymentMethod,
  type PaymentStatus,
  type PaymentUnitSummary,
  type UnitCode,
} from '../types';

interface PaymentsResponse {
  payments: Payment[];
  report: {
    consolidated: PaymentUnitSummary;
    byUnit: Record<UnitCode, PaymentUnitSummary>;
  } | null;
}

export function PaymentsPage() {
  const { user, selectedUnit } = useAuth();
  const [activeTab, setActiveTab] = useState<'MONTHLY' | 'TRANSACTIONS'>('MONTHLY');
  const [data, setData] = useState<PaymentsResponse | null>(null);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');
  const [error, setError] = useState('');

  const isOwner = user?.role === 'DONO';
  const availableUnits: UnitCode[] = isOwner
    ? ['LAFAIETE', 'MONSENHOR']
    : (user?.allowedUnits ?? ['LAFAIETE']);

  const [modalOpen, setModalOpen] = useState(false);
  const [formUnit, setFormUnit] = useState<UnitCode>('LAFAIETE');
  const [formClientId, setFormClientId] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formAmountReais, setFormAmountReais] = useState('180.00');
  const [formMethod, setFormMethod] = useState<PaymentMethod>('PIX');
  const [formStatus, setFormStatus] = useState<PaymentStatus>('PAGO');
  const [formDueDate, setFormDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams();
      if (selectedUnit !== 'ALL') qs.set('unit', selectedUnit);
      if (statusFilter) qs.set('status', statusFilter);
      if (fromFilter) qs.set('from', fromFilter);
      if (toFilter) qs.set('to', toFilter);

      const unitQs = selectedUnit !== 'ALL' ? `?unit=${selectedUnit}` : '';

      const [payRes, cliRes] = await Promise.all([
        apiFetch<PaymentsResponse>(`/api/payments?${qs.toString()}`),
        apiFetch<{ clients: ClientSummary[] }>(`/api/clients${unitQs}`),
      ]);
      setData(payRes);
      setClients(cliRes.clients.filter((c) => c.active && !c.lgpdAnonymized));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar pagamentos.');
    }
  }, [selectedUnit, statusFilter, fromFilter, toFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreateModal = () => {
    const unit: UnitCode =
      selectedUnit !== 'ALL' ? selectedUnit : availableUnits[0] ?? 'LAFAIETE';
    setFormUnit(unit);
    setFormClientId(clients.find((c) => c.unit === unit)?.id ?? '');
    setFormDesc('');
    setFormAmountReais('200.00');
    setFormMethod('PIX');
    setFormStatus('PAGO');
    setFormDueDate(new Date().toISOString().slice(0, 10));
    setModalOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const parsedAmount = Math.round(Number(formAmountReais.replace(',', '.')) * 100);
      await apiFetch('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          unit: formUnit,
          clientId: formClientId,
          description: formDesc,
          amountCents: parsedAmount,
          method: formMethod,
          status: formStatus,
          dueDate: formDueDate,
        }),
      });
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar pagamento.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (p: Payment, status: PaymentStatus) => {
    try {
      await apiFetch(`/api/payments/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar pagamento.');
    }
  };

  const handleDelete = async (p: Payment) => {
    if (!window.confirm(`Excluir pagamento "${p.description}"?`)) return;
    try {
      await apiFetch(`/api/payments/${p.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir pagamento.');
    }
  };

  const formClients = clients.filter((c) => c.unit === formUnit);
  const report = data?.report ?? null;

  return (
    <div className="space-y-6">
      <div className="no-print print:hidden flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isOwner ? 'Mensalidades & Pagamentos' : 'Mensalidades & Pagamentos'}
          </h1>
          <p className="text-sm text-slate-500">
            {isOwner
              ? 'Controle mensal por cliente com tabela imprimível, lançamentos e relatórios financeiros.'
              : 'Controle de mensalidades e registro de pagamentos dos clientes da sua unidade.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-300 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('MONTHLY')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                activeTab === 'MONTHLY'
                  ? 'bg-[#141311] text-[#F2D78C]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarCheck2 className="h-4 w-4" />
              Controle de Mensalidades
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('TRANSACTIONS')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                activeTab === 'TRANSACTIONS'
                  ? 'bg-[#141311] text-[#F2D78C]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListChecks className="h-4 w-4" />
              {isOwner ? 'Lançamentos & Relatórios' : 'Lançamentos Avulsos'}
            </button>
          </div>
          {activeTab === 'TRANSACTIONS' && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-[#C89F4D] px-4 py-2.5 text-sm font-semibold text-[#141312] hover:bg-[#B48C3B]"
            >
              <Plus className="h-4 w-4" />
              Novo Pagamento
            </button>
          )}
        </div>
      </div>

      {activeTab === 'MONTHLY' ? (
        <MonthlyControlSection onDataChanged={() => void load()} />
      ) : (
        <>
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
              {error}
            </div>
          )}

          {/* Financial Report Cards: DONO-only */}
          {isOwner && report && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['LAFAIETE', 'MONSENHOR'] as const).map((unit) => {
                const rep = report.byUnit[unit];
                return (
                  <div key={unit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between mb-2">
                      <UnitBadge unit={unit} />
                      <span className="text-xs text-slate-500">{rep.totalCount} lançamentos</span>
                    </div>
                    <p className="text-xs text-slate-500">Recebido</p>
                    <p className="text-xl font-bold text-emerald-700">{formatCurrencyBRL(rep.paidCents)}</p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                      <span>Pendente: {formatCurrencyBRL(rep.pendingCents)}</span>
                      <span>Estornado: {formatCurrencyBRL(rep.refundedCents)}</span>
                    </div>
                  </div>
                );
              })}

              <div className="rounded-2xl border border-[#DFC996] bg-[#FAF5E8]/70 p-5 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#C89F4D] px-2.5 py-0.5 text-xs font-semibold text-[#141312]">
                    <CreditCard className="h-3 w-3" /> Consolidado (Ambas)
                  </span>
                  <span className="text-xs text-slate-600">
                    {report.consolidated.totalCount} lançamentos
                  </span>
                </div>
                <p className="text-xs text-slate-600">Total Recebido</p>
                <p className="text-xl font-bold text-[#3B2C0F]">
                  {formatCurrencyBRL(report.consolidated.paidCents)}
                </p>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-700">
                  <span>Pendente: {formatCurrencyBRL(report.consolidated.pendingCents)}</span>
                  <span>Estornado: {formatCurrencyBRL(report.consolidated.refundedCents)}</span>
                </div>
              </div>
            </div>
          )}

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">Todos</option>
            <option value="PAGO">PAGO</option>
            <option value="PENDENTE">PENDENTE</option>
            <option value="ESTORNADO">ESTORNADO</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">De</label>
          <input
            type="date"
            value={fromFilter}
            onChange={(e) => setFromFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Até</label>
          <input
            type="date"
            value={toFilter}
            onChange={(e) => setToFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Vencimento</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Descrição</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Valor</th>
                <th className="px-4 py-3">Forma</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Carregando...
                  </td>
                </tr>
              ) : data.payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Nenhum pagamento encontrado.
                  </td>
                </tr>
              ) : (
                data.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">{formatDateBR(p.dueDate)}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{p.clientName}</td>
                    <td className="px-4 py-3 text-slate-700">{p.description}</td>
                    <td className="px-4 py-3">
                      <UnitBadge unit={p.unit} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatCurrencyBRL(p.amountCents)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.method}</td>
                    <td className="px-4 py-3">
                      <PaymentStatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {p.status !== 'PAGO' && (
                          <button
                            type="button"
                            onClick={() => void handleStatusChange(p, 'PAGO')}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                          >
                            Marcar Pago
                          </button>
                        )}
                        {isOwner && p.status === 'PAGO' && (
                          <button
                            type="button"
                            onClick={() => void handleStatusChange(p, 'ESTORNADO')}
                            className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                          >
                            Estornar
                          </button>
                        )}
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(p)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Excluir pagamento"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      <Modal open={modalOpen} title="Registrar Pagamento" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Unidade</label>
              <select
                value={formUnit}
                disabled={availableUnits.length === 1}
                onChange={(e) => {
                  const u = e.target.value as UnitCode;
                  setFormUnit(u);
                  setFormClientId(clients.find((c) => c.unit === u)?.id ?? '');
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              >
                {availableUnits.map((u) => (
                  <option key={u} value={u}>
                    {UNIT_LABELS[u]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Cliente</label>
              <select
                required
                value={formClientId}
                onChange={(e) => setFormClientId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Selecione...</option>
                {formClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Descrição</label>
            <input
              type="text"
              required
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="Ex: Mensalidade Pilates 2x/semana"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={formAmountReais}
                onChange={(e) => setFormAmountReais(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Forma</label>
              <select
                value={formMethod}
                onChange={(e) => setFormMethod(e.target.value as PaymentMethod)}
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
              <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as PaymentStatus)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PAGO">PAGO</option>
                <option value="PENDENTE">PENDENTE</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Vencimento</label>
            <input
              type="date"
              required
              value={formDueDate}
              onChange={(e) => setFormDueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
            >
              {saving ? 'Salvando...' : 'Registrar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Lock,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  apiFetch,
  apiFetchText,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { UnitBadge } from '../components/StatusBadge';
import {
  UNIT_LABELS,
  type AppointmentStatus,
  type ClientAppointment,
  type ClientDetail,
  type ClientEvolution,
  type ClientPayment,
  type ClientSummary,
  type UnitCode,
} from '../types';

const STATUS_ORDER: AppointmentStatus[] = [
  'PRESENTE',
  'FALTA',
  'CANCELADO',
  'AGENDADO',
  'CONFIRMADO',
  'REMARCADO',
];

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  PRESENTE: 'Presente',
  FALTA: 'Falta',
  CANCELADO: 'Cancelado',
  AGENDADO: 'Agendado',
  CONFIRMADO: 'Confirmado',
  REMARCADO: 'Remarcado',
};

const STATUS_DOT: Record<AppointmentStatus, string> = {
  PRESENTE: 'bg-emerald-500',
  FALTA: 'bg-amber-500',
  CANCELADO: 'bg-rose-500',
  AGENDADO: 'bg-sky-500',
  CONFIRMADO: 'bg-indigo-500',
  REMARCADO: 'bg-purple-500',
};

function maskBirthDateBR(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function isoToBrDate(iso: string): string {
  if (!iso) return '';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(iso)) return iso;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function brDateToIso(br: string): string | null {
  const trimmed = br.trim();
  if (!trimmed) return '';
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < 1900 || year > new Date().getFullYear() || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function ClientsPage() {
  const { user, selectedUnit } = useAuth();
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formUnit, setFormUnit] = useState<UnitCode>('LAFAIETE');
  const [formName, setFormName] = useState('');
  const [formCpf, setFormCpf] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formBirthDate, setFormBirthDate] = useState('');
  const [formPlanName, setFormPlanName] = useState('');
  const [formMonthlyFeeReais, setFormMonthlyFeeReais] = useState('');
  const [formBillingDay, setFormBillingDay] = useState('10');
  const [formHealthNotes, setFormHealthNotes] = useState('');
  const [formLgpdConsent, setFormLgpdConsent] = useState(true);
  const [formActive, setFormActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Clinical / LGPD Detail modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailClient, setDetailClient] = useState<ClientDetail | null>(null);
  const [evolutions, setEvolutions] = useState<ClientEvolution[]>([]);
  const [detailAppointments, setDetailAppointments] = useState<ClientAppointment[]>([]);
  const [detailPayments, setDetailPayments] = useState<ClientPayment[]>([]);
  const [healthRevealed, setHealthRevealed] = useState(false);
  const [newEvoNote, setNewEvoNote] = useState('');
  const [savingEvo, setSavingEvo] = useState(false);

  // Bulk Export / Import modals (DONO-only)
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<'skip' | 'update'>('skip');
  const [importFileName, setImportFileName] = useState('');
  const [importContent, setImportContent] = useState('');
  const [importFormat, setImportFormat] = useState<'json' | 'csv'>('json');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [bulkSuccess, setBulkSuccess] = useState('');

  const isOwner = user?.role === 'DONO';
  const availableUnits: UnitCode[] = isOwner
    ? ['LAFAIETE', 'MONSENHOR']
    : (user?.allowedUnits ?? ['LAFAIETE']);

  const loadClients = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (selectedUnit !== 'ALL') qs.set('unit', selectedUnit);
      if (search.trim()) qs.set('q', search.trim());
      const res = await apiFetch<{ clients: ClientSummary[] }>(`/api/clients?${qs.toString()}`);
      setClients(res.clients);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar clientes.');
    } finally {
      setLoading(false);
    }
  }, [selectedUnit, search]);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const openCreateModal = () => {
    const defaultUnit: UnitCode =
      selectedUnit !== 'ALL' ? selectedUnit : availableUnits[0] ?? 'LAFAIETE';
    setEditingId(null);
    setFormUnit(defaultUnit);
    setFormName('');
    setFormCpf('');
    setFormPhone('');
    setFormEmail('');
    setFormBirthDate('');
    setFormPlanName('Pilates 2x/semana');
    setFormMonthlyFeeReais('');
    setFormBillingDay('10');
    setFormHealthNotes('');
    setFormLgpdConsent(true);
    setFormActive(true);
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = async (client: ClientSummary) => {
    setError('');
    setFormError('');
    try {
      const res = await apiFetch<{ client: ClientDetail }>(`/api/clients/${client.id}`);
      setEditingId(client.id);
      setFormUnit(res.client.unit);
      setFormName(res.client.name);
      setFormCpf(res.client.cpf);
      setFormPhone(res.client.phone);
      setFormEmail(res.client.email);
      setFormBirthDate(isoToBrDate(res.client.birthDate));
      setFormPlanName(res.client.planName ?? '');
      setFormMonthlyFeeReais(
        res.client.monthlyFeeCents && res.client.monthlyFeeCents > 0
          ? (res.client.monthlyFeeCents / 100).toFixed(2)
          : ''
      );
      setFormBillingDay(String(res.client.billingDay ?? 10));
      setFormHealthNotes(res.client.healthNotes);
      setFormLgpdConsent(res.client.lgpdConsent);
      setFormActive(res.client.active);
      setFormOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados do cliente.');
    }
  };

  const openDetailModal = async (client: ClientSummary, reveal = false) => {
    setError('');
    try {
      const qs = reveal ? '?revealHealth=1' : '';
      const res = await apiFetch<{
        client: ClientDetail;
        evolutions: ClientEvolution[];
        appointments: ClientAppointment[];
        payments: ClientPayment[];
      }>(`/api/clients/${client.id}${qs}`);
      setDetailClient(res.client);
      setEvolutions(res.evolutions);
      setDetailAppointments(res.appointments ?? []);
      setDetailPayments(res.payments ?? []);
      setHealthRevealed(reveal);
      setNewEvoNote('');
      setDetailOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao abrir prontuário.');
    }
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const isoBirthDate = brDateToIso(formBirthDate);
    if (isoBirthDate === null) {
      setFormError('Data de nascimento inválida. Informe no padrão DD/MM/AAAA.');
      return;
    }

    setSaving(true);
    try {
      const feeReaisNum = Number(formMonthlyFeeReais.replace(',', '.'));
      const monthlyFeeCents =
        formMonthlyFeeReais.trim() && Number.isFinite(feeReaisNum) && feeReaisNum >= 0
          ? Math.round(feeReaisNum * 100)
          : 0;
      const billingDay = Math.min(31, Math.max(1, Number(formBillingDay) || 10));

      const payload = {
        unit: formUnit,
        name: formName,
        cpf: formCpf,
        phone: formPhone,
        email: formEmail,
        birthDate: isoBirthDate,
        planName: formPlanName,
        monthlyFeeCents,
        billingDay,
        healthNotes: formHealthNotes,
        lgpdConsent: formLgpdConsent,
        active: formActive,
      };
      if (editingId) {
        await apiFetch(`/api/clients/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/clients', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setFormOpen(false);
      await loadClients();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar cliente.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEvolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailClient) return;
    setSavingEvo(true);
    try {
      await apiFetch(`/api/clients/${detailClient.id}/evolutions`, {
        method: 'POST',
        body: JSON.stringify({ notes: newEvoNote }),
      });
      await openDetailModal(detailClient, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar evolução.');
    } finally {
      setSavingEvo(false);
    }
  };

  const handleDeleteClient = async (client: ClientSummary) => {
    if (
      !window.confirm(
        `Tem certeza que deseja EXCLUIR permanentemente o cliente ${client.name}? Esta ação apaga agendamentos e evoluções.`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/clients/${client.id}`, { method: 'DELETE' });
      await loadClients();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir cliente.');
    }
  };

  const handleBulkExport = async (format: 'json' | 'csv') => {
    setExporting(true);
    setError('');
    setBulkSuccess('');
    try {
      const qs = new URLSearchParams({ format });
      if (selectedUnit !== 'ALL') qs.set('unit', selectedUnit);
      const dateTag = new Date().toISOString().slice(0, 10);

      if (format === 'csv') {
        const csv = await apiFetchText(`/api/clients/export?${qs.toString()}`);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `clientes-studio-lima-${dateTag}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        setBulkSuccess('Planilha CSV de clientes exportada com sucesso!');
      } else {
        const json = await apiFetch<{ count: number }>(`/api/clients/export?${qs.toString()}`);
        const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `clientes-studio-lima-${dateTag}.json`;
        a.click();
        URL.revokeObjectURL(url);
        setBulkSuccess(`Backup JSON (${json.count} cliente(s)) exportado com sucesso!`);
      }
      setExportOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao exportar clientes.');
    } finally {
      setExporting(false);
    }
  };

  const handleImportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setImportFileName(file.name);
    setImportFormat(file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json');
    const text = await file.text();
    setImportContent(text);
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importContent.trim()) {
      setImportError('Selecione um arquivo .json ou .csv para importar.');
      return;
    }
    setImporting(true);
    setImportError('');
    setBulkSuccess('');
    try {
      const res = await apiFetch<{
        importedCount: number;
        updatedCount: number;
        skippedCount: number;
        duplicatesInFile: number;
      }>('/api/clients/import', {
        method: 'POST',
        body: JSON.stringify({
          format: importFormat,
          content: importContent,
          mode: importMode,
        }),
      });
      setImportOpen(false);
      setImportFileName('');
      setImportContent('');
      setBulkSuccess(
        `Importação concluída: ${res.importedCount} novo(s), ${res.updatedCount} atualizado(s), ${res.skippedCount} já existente(s) ignorado(s).`
      );
      await loadClients();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Erro ao importar clientes.');
    } finally {
      setImporting(false);
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const pendingPayments = detailPayments.filter((p) => p.status === 'PENDENTE');
  const overduePayments = pendingPayments.filter((p) => p.dueDate < todayIso);
  const financialStatus =
    overduePayments.length > 0
      ? { label: 'Em atraso', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
      : pendingPayments.length > 0
        ? { label: 'Pendente (a vencer)', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
        : detailPayments.length > 0
          ? { label: 'Em dia', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
          : { label: 'Sem pagamentos', cls: 'bg-slate-100 text-slate-600 border-slate-200' };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Clientes & Prontuário</h1>
          <p className="text-sm text-slate-500">
            Dados clínicos e CPF criptografados em repouso. Acesso restrito às unidades autorizadas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isOwner && (
            <>
              <button
                type="button"
                onClick={() => {
                  setImportError('');
                  setImportFileName('');
                  setImportContent('');
                  setImportOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[#DFC996] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#8C661F] hover:bg-[#FAF5E8]"
              >
                <Upload className="h-4 w-4" />
                Importar Clientes
              </button>
              <button
                type="button"
                onClick={() => setExportOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#DFC996] bg-[#FAF5E8] px-3.5 py-2.5 text-sm font-semibold text-[#8C661F] hover:bg-[#F3E7C8]"
              >
                <Download className="h-4 w-4" />
                Exportar Clientes
              </button>
            </>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#C89F4D] px-4 py-2.5 text-sm font-semibold text-[#141312] hover:bg-[#B48C3B] shadow-xs"
          >
            <UserPlus className="h-4 w-4" />
            Novo Cliente
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {bulkSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{bulkSuccess}</span>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, telefone ou e-mail..."
            className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-[#C89F4D] focus:outline-none"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">CPF (Mascarado)</th>
                <th className="px-4 py-3">Contato</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Presença</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Carregando clientes...
                  </td>
                </tr>
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Nenhum cliente encontrado nesta unidade.
                  </td>
                </tr>
              ) : (
                clients.map((client) => (
                  <tr key={client.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void openDetailModal(client, false)}
                        className="font-semibold text-slate-900 hover:text-[#9E7524] hover:underline text-left"
                        title="Abrir ficha completa do paciente"
                      >
                        {client.name}
                      </button>
                      {client.birthDate && (
                        <div className="text-xs text-slate-500">
                          Nasc.: {formatDateBR(client.birthDate)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{client.cpfMasked}</td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800">{client.phone}</div>
                      {client.email && <div className="text-xs text-slate-500">{client.email}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <UnitBadge unit={client.unit} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5 text-[11px]">
                        {STATUS_ORDER.filter((s) => (client.statusCounts[s] ?? 0) > 0).length === 0 ? (
                          <span className="text-slate-400">Sem agendamentos</span>
                        ) : (
                          STATUS_ORDER.filter((s) => (client.statusCounts[s] ?? 0) > 0).map((s) => (
                            <span key={s} className="inline-flex items-center gap-1.5 text-slate-700">
                              <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[s]}`} />
                              {STATUS_LABEL[s]}: <b className="text-slate-900">{client.statusCounts[s]}</b>
                            </span>
                          ))
                        )}
                        {client.lastPresentDate && (
                          <span className="text-[10px] text-slate-500">
                            Última presença: {formatDateBR(client.lastPresentDate)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      {!client.active && (
                        <span className="inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700">
                          Inativo
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openDetailModal(client, false)}
                          className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100 inline-flex items-center gap-1"
                        >
                          <FileText className="h-3.5 w-3.5" /> Prontuário / Evolução
                        </button>
                        <button
                          type="button"
                          onClick={() => void openEditModal(client)}
                          title="Editar cliente"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteClient(client)}
                            title="Excluir cliente (Somente DONO)"
                            className="rounded-lg border border-rose-300 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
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

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        title={editingId ? 'Editar Cliente' : 'Cadastrar Novo Cliente'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleSaveClient} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Unidade</label>
              <select
                value={formUnit}
                disabled={availableUnits.length === 1}
                onChange={(e) => setFormUnit(e.target.value as UnitCode)}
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
              <label className="block text-sm font-medium text-slate-700 mb-1">Nome completo</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">CPF</label>
              <input
                type="text"
                value={formCpf}
                onChange={(e) => setFormCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Telefone</label>
              <input
                type="text"
                required
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="(31) 99999-9999"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Nascimento (DD/MM/AAAA)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={formBirthDate}
                onChange={(e) => setFormBirthDate(maskBirthDateBR(e.target.value))}
                placeholder="DD/MM/AAAA"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">E-mail</label>
            <input
              type="email"
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-[#DFC996] bg-[#FAF5E8]/60 p-3">
            <div>
              <label className="block text-xs font-semibold text-[#3B2C0F] mb-1">
                Plano Mensal
              </label>
              <input
                type="text"
                value={formPlanName}
                onChange={(e) => setFormPlanName(e.target.value)}
                placeholder="Ex: Pilates 2x/semana"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3B2C0F] mb-1">
                Mensalidade (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={formMonthlyFeeReais}
                onChange={(e) => setFormMonthlyFeeReais(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3B2C0F] mb-1">
                Dia Vencimento
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={formBillingDay}
                onChange={(e) => setFormBillingDay(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Dados de Saúde / Anamnese
            </label>
            <textarea
              rows={3}
              value={formHealthNotes}
              onChange={(e) => setFormHealthNotes(e.target.value)}
              placeholder="Queixas, diagnósticos, restrições clínicas..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={formActive}
                onChange={(e) => setFormActive(e.target.checked)}
                className="rounded border-slate-300 text-[#B48832]"
              />
              Cliente ativo
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
            >
              {saving ? 'Salvando...' : 'Salvar Cliente'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail / Health / Evolutions Modal */}
      <Modal
        open={detailOpen}
        title={`Prontuário — ${detailClient?.name ?? ''}`}
        onClose={() => setDetailOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        {detailClient && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="text-sm space-y-0.5">
                <div className="flex items-center gap-2">
                  <UnitBadge unit={detailClient.unit} />
                  <span className="text-slate-600">{detailClient.phone}</span>
                </div>
                <p className="text-xs text-slate-500">
                  CPF: <span className="font-mono">{healthRevealed ? detailClient.cpf || 'Não informado' : detailClient.cpfMasked}</span>
                </p>
              </div>
            </div>

            {/* Health Block */}
            <div className="rounded-xl border border-[#DFC996] bg-[#FAF5E8]/70 p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h4 className="text-sm font-semibold text-[#1A1816] flex items-center gap-1.5">
                  <Lock className="h-4 w-4 text-[#9E7524]" />
                  Dados de Saúde
                </h4>
                {!healthRevealed && (
                  <button
                    type="button"
                    onClick={() => void openDetailModal(detailClient, true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#C89F4D] px-3 py-1 text-xs font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
                  >
                    <Eye className="h-3.5 w-3.5" /> Revelar Dados Clínicos
                  </button>
                )}
              </div>
              {healthRevealed ? (
                <p className="text-sm text-slate-800 whitespace-pre-wrap">
                  {detailClient.healthNotes || 'Nenhuma observação clínica cadastrada.'}
                </p>
              ) : (
                <p className="text-xs text-slate-600">
                  Conteúdo ocultado. Clique em &quot;Revelar Dados Clínicos&quot; para visualizar.
                </p>
              )}
            </div>

            {/* Attendance / Appointments */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="text-sm font-semibold text-slate-800 mb-2">Atendimentos (Frequência)</h4>
              {detailAppointments.length === 0 ? (
                <p className="text-xs text-slate-500">Nenhum agendamento registrado.</p>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {detailAppointments.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-slate-800 whitespace-nowrap">
                          {formatDateBR(a.date)}
                        </span>
                        <span className="text-slate-500 whitespace-nowrap">
                          {a.startTime}–{a.endTime}
                        </span>
                        <span className="text-slate-600 truncate">{a.modality}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-slate-500 truncate max-w-[120px]">
                          {a.instructorName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border ${
                            a.status === 'PRESENTE'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : a.status === 'FALTA'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : a.status === 'CANCELADO'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-sky-50 text-sky-700 border-sky-200'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              a.status === 'PRESENTE'
                                ? 'bg-emerald-500'
                                : a.status === 'FALTA'
                                  ? 'bg-amber-500'
                                  : a.status === 'CANCELADO'
                                    ? 'bg-rose-500'
                                    : 'bg-sky-500'
                            }`}
                          />
                          {STATUS_LABEL[a.status]}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Financial / Mensalidade */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h4 className="text-sm font-semibold text-slate-800">Financeiro / Mensalidade</h4>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${financialStatus.cls}`}
                >
                  {financialStatus.label}
                </span>
              </div>
              {detailPayments.length === 0 ? (
                <p className="text-xs text-slate-500">Nenhum pagamento registrado.</p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {detailPayments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 truncate">{p.description}</p>
                        <p className="text-[10px] text-slate-500">
                          Venc.: {formatDateBR(p.dueDate)}
                          {p.paidAt ? ` · Pago em ${formatDateBR(p.paidAt)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold text-slate-900">
                          {formatCurrencyBRL(p.amountCents)}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium border ${
                            p.status === 'PAGO'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : p.status === 'PENDENTE'
                                ? p.dueDate < todayIso
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-200 text-slate-700 border-slate-300'
                          }`}
                        >
                          {p.status === 'PENDENTE' && p.dueDate < todayIso ? 'ATRASADO' : p.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Add Evolution */}
            <form onSubmit={handleAddEvolution} className="space-y-2">
              <label className="block text-sm font-semibold text-slate-800">
                Nova Anotação de Evolução
              </label>
              <textarea
                required
                rows={3}
                value={newEvoNote}
                onChange={(e) => setNewEvoNote(e.target.value)}
                placeholder="Registre a evolução do atendimento..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingEvo}
                  className="rounded-lg bg-[#C89F4D] px-4 py-2 text-xs font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
                >
                  {savingEvo ? 'Registrando...' : 'Adicionar Evolução'}
                </button>
              </div>
            </form>

            {/* Evolution Timeline */}
            <div className="space-y-2.5">
              <h4 className="text-sm font-semibold text-slate-800">Histórico de Evoluções</h4>
              {!healthRevealed ? (
                <p className="text-xs text-slate-500">
                  Clique em &quot;Revelar Dados Clínicos&quot; acima para visualizar as evoluções anteriores.
                </p>
              ) : evolutions.length === 0 ? (
                <p className="text-xs text-slate-500">Nenhuma evolução registrada ainda.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {evolutions.map((ev) => (
                    <div key={ev.id} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
                      <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                        <span className="font-semibold text-slate-700">{ev.authorName}</span>
                        <span>{formatDateTimeBR(ev.createdAt)}</span>
                      </div>
                      <p className="text-slate-800 whitespace-pre-wrap">{ev.notes}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Export Clients Modal (DONO-only) */}
      <Modal
        open={exportOpen}
        title="Exportar Base de Clientes"
        onClose={() => setExportOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Exporte todos os clientes da seleção atual (
            <strong>
              {selectedUnit === 'ALL' ? 'Todas as unidades' : UNIT_LABELS[selectedUnit]}
            </strong>
            ) para subir no Railway ou guardar como backup.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleBulkExport('json')}
              className="rounded-xl border border-[#C89F4D] bg-[#FAF5E8] p-4 text-left hover:bg-[#F3E7C8] transition-colors"
            >
              <p className="text-sm font-bold text-[#3B2C0F]">Backup Completo (.JSON)</p>
              <p className="mt-1 text-xs text-[#8C661F]">
                Recomendado para migrar ao Railway. Inclui planos mensais, dados clínicos e evoluções.
              </p>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleBulkExport('csv')}
              className="rounded-xl border border-slate-300 bg-white p-4 text-left hover:bg-slate-50 transition-colors"
            >
              <p className="text-sm font-bold text-slate-900">Planilha Excel (.CSV)</p>
              <p className="mt-1 text-xs text-slate-600">
                Compatível com Excel e reimportação de clientes em tabela.
              </p>
            </button>
          </div>
        </div>
      </Modal>

      {/* Import Clients Modal (DONO-only) */}
      <Modal
        open={importOpen}
        title="Importar Base de Clientes"
        onClose={() => setImportOpen(false)}
      >
        <form onSubmit={handleBulkImport} className="space-y-4">
          {importError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {importError}
            </div>
          )}

          <p className="text-xs text-slate-600">
            Envie o arquivo <strong>.json</strong> exportado ou uma planilha <strong>.csv</strong>{' '}
            (separada por ponto e vírgula). Todos os CPFs e dados clínicos serão criptografados automaticamente no servidor.
          </p>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Selecionar arquivo (.json ou .csv)
            </label>
            <input
              type="file"
              accept=".json,.csv,application/json,text/csv"
              onChange={(e) => void handleImportFileSelect(e)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2 text-sm"
            />
            {importFileName && (
              <p className="mt-1 text-xs text-emerald-700 font-medium">
                Arquivo carregado: {importFileName} ({importFormat.toUpperCase()})
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Se o cliente já existir na mesma unidade:
            </label>
            <select
              value={importMode}
              onChange={(e) => setImportMode(e.target.value as 'skip' | 'update')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="skip">Ignorar clientes já cadastrados (Recomendado)</option>
              <option value="update">Atualizar dados dos clientes existentes</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={importing || !importContent}
              className="rounded-lg bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] hover:bg-[#B48C3B] disabled:opacity-50"
            >
              {importing ? 'Importando...' : 'Importar Agora'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

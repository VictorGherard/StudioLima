import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Edit3,
  FileText,
  Repeat,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatDateBR } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { AppointmentModal } from '../components/AppointmentModal';
import { Modal } from '../components/Modal';
import { AppointmentStatusBadge, UnitBadge } from '../components/StatusBadge';
import type {
  Appointment,
  AppointmentStatus,
  ClientSummary,
  InstructorOption,
  UnitCode,
} from '../types';

export function AgendaPage() {
  const { user, selectedUnit } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [instructors, setInstructors] = useState<InstructorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [instructorFilter, setInstructorFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);

  // Evolution quick modal
  const [evoAppt, setEvoAppt] = useState<Appointment | null>(null);
  const [evoNotes, setEvoNotes] = useState('');
  const [evoSaving, setEvoSaving] = useState(false);

  const isOwner = user?.role === 'DONO';
  const availableUnits: UnitCode[] = isOwner
    ? ['LAFAIETE', 'MONSENHOR']
    : (user?.allowedUnits ?? ['LAFAIETE']);
  const defaultUnit: UnitCode =
    selectedUnit !== 'ALL' ? selectedUnit : availableUnits[0] ?? 'LAFAIETE';

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (selectedUnit !== 'ALL') qs.set('unit', selectedUnit);
      if (dateFilter) {
        qs.set('from', dateFilter);
        qs.set('to', dateFilter);
      }
      if (statusFilter) qs.set('status', statusFilter);
      if (instructorFilter) qs.set('instructorId', instructorFilter);

      const unitQs = selectedUnit !== 'ALL' ? `?unit=${selectedUnit}` : '';

      const [apptsRes, clientsRes, instRes] = await Promise.all([
        apiFetch<{ appointments: Appointment[] }>(`/api/appointments?${qs.toString()}`),
        apiFetch<{ clients: ClientSummary[] }>(`/api/clients${unitQs}`),
        apiFetch<{ instructors: InstructorOption[] }>(`/api/appointments/instructors${unitQs}`),
      ]);

      setAppointments(apptsRes.appointments);
      setClients(clientsRes.clients.filter((c) => c.active && !c.lgpdAnonymized));
      setInstructors(instRes.instructors);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar agenda.');
    } finally {
      setLoading(false);
    }
  }, [selectedUnit, dateFilter, statusFilter, instructorFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingAppt(null);
    setModalOpen(true);
  };

  const openEditModal = (appt: Appointment) => {
    setEditingAppt(appt);
    setModalOpen(true);
  };

  const updateStatusQuick = async (appt: Appointment, status: AppointmentStatus) => {
    try {
      await apiFetch(`/api/appointments/${appt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    }
  };

  const handleDelete = async (appt: Appointment) => {
    if (!window.confirm(`Excluir permanentemente o agendamento de ${appt.clientName}?`)) return;
    try {
      await apiFetch(`/api/appointments/${appt.id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir agendamento.');
    }
  };

  const handleAddEvolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evoAppt) return;
    setEvoSaving(true);
    try {
      await apiFetch(`/api/clients/${evoAppt.clientId}/evolutions`, {
        method: 'POST',
        body: JSON.stringify({
          notes: evoNotes,
          appointmentId: evoAppt.id,
        }),
      });
      setEvoAppt(null);
      setEvoNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar evolução.');
    } finally {
      setEvoSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Agenda de Atendimentos</h1>
          <p className="text-sm text-slate-500">
            Crie, edite, remarque, cancele e registre presença/falta e evolução clínica.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-[#C89F4D] px-4 py-2.5 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B] shadow-xs"
        >
          <CalendarPlus className="h-4 w-4" />
          Novo Agendamento
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Data</label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">Todos</option>
            <option value="AGENDADO">AGENDADO</option>
            <option value="CONFIRMADO">CONFIRMADO</option>
            <option value="PRESENTE">PRESENTE</option>
            <option value="FALTA">FALTA</option>
            <option value="REMARCADO">REMARCADO</option>
            <option value="CANCELADO">CANCELADO</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Instrutor</label>
          <select
            value={instructorFilter}
            onChange={(e) => setInstructorFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">Todos</option>
            {instructors.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </div>
        {(dateFilter || statusFilter || instructorFilter) && (
          <button
            type="button"
            onClick={() => {
              setDateFilter('');
              setStatusFilter('');
              setInstructorFilter('');
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {/* Appointments Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Data / Horário</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Modalidade</th>
                <th className="px-4 py-3">Instrutor</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Carregando agendamentos...
                  </td>
                </tr>
              ) : appointments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Nenhum agendamento encontrado para os filtros atuais.
                  </td>
                </tr>
              ) : (
                appointments.map((appt) => (
                  <tr key={appt.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <span>{formatDateBR(appt.date)}</span>
                        {appt.recurrenceGroupId && (
                          <span
                            title="Agendamento fixo recorrente"
                            className="inline-flex items-center gap-0.5 rounded bg-[#FAF3E1] px-1.5 py-0.5 text-[10px] font-semibold text-[#8C661F]"
                          >
                            <Repeat className="h-2.5 w-2.5" /> Fixo
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {appt.startTime} – {appt.endTime}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{appt.clientName}</div>
                      <div className="text-xs text-slate-500">{appt.clientPhone}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800">{appt.modality}</div>
                      {appt.attendanceNote && (
                        <div className="text-xs text-slate-500 max-w-xs truncate">
                          {appt.attendanceNote}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{appt.instructorName}</td>
                    <td className="px-4 py-3">
                      <UnitBadge unit={appt.unit} />
                    </td>
                    <td className="px-4 py-3">
                      <AppointmentStatusBadge status={appt.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => void updateStatusQuick(appt, 'PRESENTE')}
                          title="Registrar Presença"
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1"
                        >
                          <Check className="h-3.5 w-3.5" /> Presença
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateStatusQuick(appt, 'FALTA')}
                          title="Registrar Falta"
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                        >
                          Falta
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEvoAppt(appt);
                            setEvoNotes('');
                          }}
                          title="Registrar Evolução"
                          className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100 inline-flex items-center gap-1"
                        >
                          <FileText className="h-3.5 w-3.5" /> Evolução
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(appt)}
                          title="Editar / Remarcar"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {appt.status !== 'CANCELADO' && (
                          <button
                            type="button"
                            onClick={() => void updateStatusQuick(appt, 'CANCELADO')}
                            title="Cancelar agendamento"
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(appt)}
                            title="Excluir agendamento (Somente DONO)"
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

      <AppointmentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={loadData}
        editingAppt={editingAppt}
        initialDate={dateFilter || new Date().toISOString().slice(0, 10)}
        defaultUnit={defaultUnit}
        availableUnits={availableUnits}
        clients={clients}
        instructors={instructors}
      />

      {/* Quick Evolution Modal */}
      <Modal
        open={Boolean(evoAppt)}
        title={`Registrar Evolução — ${evoAppt?.clientName ?? ''}`}
        onClose={() => setEvoAppt(null)}
      >
        <form onSubmit={handleAddEvolution} className="space-y-4">
          <p className="text-xs text-slate-500">
            Esta anotação será armazenada com segurança.
          </p>
          <textarea
            required
            rows={4}
            value={evoNotes}
            onChange={(e) => setEvoNotes(e.target.value)}
            placeholder="Descreva exercícios realizados, evolução funcional, queixas ou conduta..."
            className="w-full rounded-xl border border-slate-300 p-3 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEvoAppt(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Fechar
            </button>
            <button
              type="submit"
              disabled={evoSaving}
              className="rounded-lg bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
            >
              {evoSaving ? 'Registrando...' : 'Salvar Evolução'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

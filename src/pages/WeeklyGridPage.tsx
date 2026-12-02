import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Printer,
  Repeat,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatDateBR, formatDateTimeBR } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { AppointmentModal } from '../components/AppointmentModal';
import { AppointmentStatusBadge, UnitBadge } from '../components/StatusBadge';
import { StudioLimaLogo } from '../components/StudioLimaLogo';
import type {
  Appointment,
  AppointmentStatus,
  ClientSummary,
  InstructorOption,
  UnitCode,
} from '../types';

const DAY_NAMES = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function getMonday(baseDate: Date): Date {
  const d = new Date(baseDate);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function WeeklyGridPage() {
  const { user, selectedUnit } = useAuth();
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [instructors, setInstructors] = useState<InstructorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);
  const [modalDate, setModalDate] = useState<string>(toIsoDate(new Date()));

  const isOwner = user?.role === 'DONO';
  const availableUnits: UnitCode[] = isOwner
    ? ['LAFAIETE', 'MONSENHOR']
    : (user?.allowedUnits ?? ['LAFAIETE']);
  const defaultUnit: UnitCode =
    selectedUnit !== 'ALL' ? selectedUnit : availableUnits[0] ?? 'LAFAIETE';

  const weekDays = useMemo(
    () => DAY_NAMES.map((label, idx) => ({ label, iso: toIsoDate(addDays(weekStart, idx)) })),
    [weekStart]
  );

  const printSlots = useMemo(() => {
    const set = new Set(appointments.filter((a) => a.status !== 'CANCELADO').map((a) => a.startTime));
    return Array.from(set).sort();
  }, [appointments]);

  const loadWeek = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (selectedUnit !== 'ALL') qs.set('unit', selectedUnit);
      qs.set('from', weekDays[0].iso);
      qs.set('to', weekDays[weekDays.length - 1].iso);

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
      setError(err instanceof Error ? err.message : 'Erro ao carregar grade semanal.');
    } finally {
      setLoading(false);
    }
  }, [selectedUnit, weekDays]);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek]);

  const openScheduleModal = (dayIso?: string) => {
    setSuccessMsg('');
    setEditingAppt(null);
    setModalDate(dayIso ?? toIsoDate(new Date()));
    setModalOpen(true);
  };

  const openEditModal = (appt: Appointment) => {
    setSuccessMsg('');
    setEditingAppt(appt);
    setModalDate(appt.date);
    setModalOpen(true);
  };

  const markAttendance = async (appt: Appointment, status: AppointmentStatus) => {
    try {
      await apiFetch(`/api/appointments/${appt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadWeek();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar presença.');
    }
  };

  const cancelAppointment = async (appt: Appointment) => {
    if (!window.confirm(`Cancelar o agendamento de "${appt.clientName}" em ${formatDateBR(appt.date)} (${appt.startTime})?`)) {
      return;
    }
    try {
      await apiFetch(`/api/appointments/${appt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'CANCELADO' }),
      });
      await loadWeek();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar agendamento.');
    }
  };

  return (
    <>
      <div className="space-y-6 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Grade Semanal</h1>
          <p className="text-sm text-slate-500">
            Semana de {formatDateBR(weekDays[0].iso)} até {formatDateBR(weekDays[5].iso)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWeekStart((w) => addDays(w, -7))}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
            aria-label="Semana anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(getMonday(new Date()))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Semana atual
          </button>
          <button
            type="button"
            onClick={() => setWeekStart((w) => addDays(w, 7))}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
            aria-label="Próxima semana"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" />
            Imprimir
          </button>
          <button
            type="button"
            onClick={() => openScheduleModal(weekDays[0].iso)}
            className="ml-1 inline-flex items-center gap-2 rounded-xl bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B] shadow-xs"
          >
            <CalendarPlus className="h-4 w-4" />
            Agendar Paciente
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Carregando grade semanal...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4">
          {weekDays.map((day) => {
            const dayAppts = appointments.filter((a) => a.date === day.iso);
            const isToday = day.iso === toIsoDate(new Date());
            return (
              <div
                key={day.iso}
                className={`rounded-2xl border bg-white flex flex-col min-h-[280px] ${
                  isToday ? 'border-[#C89F4D] ring-1 ring-[#C89F4D]/35' : 'border-slate-200'
                }`}
              >
                <div
                  className={`px-3.5 py-3 border-b flex items-center justify-between gap-2 ${
                    isToday ? 'bg-[#FAF5E8] border-[#DFC996]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div>
                    <span className="font-bold text-slate-900">{day.label}</span>
                    <span className="ml-1.5 text-xs text-slate-500">
                      {formatDateBR(day.iso).slice(0, 5)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 border border-slate-200">
                      {dayAppts.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => openScheduleModal(day.iso)}
                      title={`Agendar em ${day.label} (${formatDateBR(day.iso)})`}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#C89F4D] px-2 py-1 text-[11px] font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
                    >
                      <Plus className="h-3 w-3" />
                      Agendar
                    </button>
                  </div>
                </div>

                <div className="p-3 space-y-2.5 flex-1">
                  {dayAppts.length === 0 ? (
                    <div className="text-center py-8 space-y-2">
                      <p className="text-xs text-slate-400">Sem horários</p>
                      <button
                        type="button"
                        onClick={() => openScheduleModal(day.iso)}
                        className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-[#C89F4D] hover:text-[#9E7524]"
                      >
                        <Plus className="h-3 w-3" /> Marcar horário
                      </button>
                    </div>
                  ) : (
                    dayAppts.map((appt) => (
                      <div
                        key={appt.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-bold text-slate-800">
                              {appt.startTime} – {appt.endTime}
                            </span>
                            {appt.recurrenceGroupId && (
                              <span
                                title="Horário fixo recorrente"
                                className="inline-flex items-center gap-0.5 rounded bg-[#FAF3E1] px-1.5 py-0.5 text-[10px] font-semibold text-[#8C661F]"
                              >
                                <Repeat className="h-2.5 w-2.5" /> Fixo
                              </span>
                            )}
                          </div>
                          <UnitBadge unit={appt.unit} />
                        </div>
                        <div className="flex items-start gap-1.5">
                          <button
                            type="button"
                            onClick={() => void cancelAppointment(appt)}
                            disabled={appt.status === 'CANCELADO'}
                            title="Cancelar agendamento"
                            className="mt-0.5 shrink-0 rounded p-0.5 text-rose-600 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                          <p className="text-sm font-semibold text-slate-900 leading-tight">
                            {appt.clientName}
                          </p>
                        </div>
                        <p className="text-xs text-slate-500">
                          {appt.modality} · {appt.instructorName}
                        </p>
                        <div className="flex items-center justify-between pt-1 gap-1">
                          <AppointmentStatusBadge status={appt.status} />
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void markAttendance(appt, 'PRESENTE')}
                              className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            >
                              Presente
                            </button>
                            <button
                              type="button"
                              onClick={() => void markAttendance(appt, 'FALTA')}
                              className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-amber-100 text-amber-800 hover:bg-amber-200"
                            >
                              Falta
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(appt)}
                              title="Editar / Remarcar"
                              className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AppointmentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={async (count) => {
          if (count && count > 1) {
            setSuccessMsg(`${count} agendamentos recorrentes criados com sucesso!`);
          } else if (editingAppt) {
            setSuccessMsg('Agendamento atualizado com sucesso.');
          } else {
            setSuccessMsg('Agendamento criado com sucesso.');
          }
          await loadWeek();
        }}
        editingAppt={editingAppt}
        initialDate={modalDate}
        defaultUnit={defaultUnit}
        availableUnits={availableUnits}
        clients={clients}
        instructors={instructors}
      />
      </div>

      {/* Print-only compact weekly grid (max 2 pages, organized by time slot) */}
      <div className="hidden print:block print-sheet text-black">
        <style>{`
          @page { size: A4 landscape; margin: 8mm; }
          .print-sheet { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; }
          .print-sheet * { box-sizing: border-box; }
          .print-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; background: linear-gradient(90deg,#141311 0%,#1f1b15 60%,#2a2318 100%); color: #f5efe2; border: 1px solid #C99E48; border-radius: 10px; padding: 8px 14px; margin-bottom: 8px; }
          .print-banner .left { display: flex; align-items: center; gap: 12px; }
          .print-banner .brand { font-family: Georgia, 'Times New Roman', serif; font-size: 19px; font-weight: 700; letter-spacing: 2px; color: #f3d991; }
          .print-banner .sub { font-size: 8px; letter-spacing: 3px; color: #d8b467; margin-top: 1px; }
          .print-banner .right { text-align: right; font-size: 9px; color: #e7dcc4; }
          .print-banner .chip { display: inline-block; background: #C99E48; color: #141312; font-size: 8.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; margin-left: 6px; letter-spacing: .5px; }
          .print-banner .right b { color: #f3d991; }
          .print-legend { display: flex; gap: 14px; font-size: 8px; color: #475569; margin: 2px 2px 6px; }
          .print-legend span { display: inline-flex; align-items: center; gap: 4px; }
          .print-legend i { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }
          .print-sheet table { border-collapse: separate; border-spacing: 0; width: 100%; table-layout: fixed; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
          .print-sheet thead th { background: #1f2937; color: #f8fafc; font-size: 9px; text-align: center; letter-spacing: .6px; padding: 5px 4px; border-right: 1px solid #374151; border-bottom: 2px solid #C99E48; }
          .print-sheet thead th:last-child { border-right: none; }
          .print-sheet thead th .dow { font-weight: 700; }
          .print-sheet thead th .dt { font-weight: 400; opacity: .8; font-size: 8px; }
          .print-sheet tbody th { background: #fbf7ee; color: #8C661F; font-size: 9px; font-weight: 700; text-align: center; white-space: nowrap; padding: 5px 3px; border-right: 1px solid #e2d6b8; border-top: 1px solid #e5e7eb; }
          .print-sheet tbody td { padding: 4px 5px; vertical-align: top; border-top: 1px solid #e5e7eb; border-right: 1px solid #e5e7eb; }
          .print-sheet tbody td:last-child { border-right: none; }
          .print-sheet tbody tr:nth-child(even) td { background: #f8fafc; }
          .print-appt { font-size: 8.3px; line-height: 1.25; margin-bottom: 2px; padding: 1px 4px 1px 5px; border-left: 2px solid #C99E48; background: #fffdf8; border-radius: 3px; break-inside: avoid; }
          .print-appt .num { color: #b48832; font-weight: 700; margin-right: 3px; }
          .print-empty { font-size: 8px; color: #cbd5e1; }
          .print-sheet tr { break-inside: avoid; }
          .print-foot { display: flex; justify-content: space-between; font-size: 7.5px; color: #94a3b8; margin-top: 6px; border-top: 1px solid #e2e8f0; padding-top: 3px; }
        `}</style>

        <div className="print-banner">
          <div className="left">
            <StudioLimaLogo compact glow={false} />
            <div>
              <div className="brand">STUDIO LIMA</div>
              <div className="sub">PILATES &amp; FISIOTERAPIA</div>
            </div>
          </div>
          <div className="right">
            <div>Filial: <b>{selectedUnit === 'ALL' ? 'Lafaiete + Monsenhor' : selectedUnit === 'LAFAIETE' ? 'Lafaiete' : 'Monsenhor'}</b><span className="chip">GRADE SEMANAL</span></div>
            <div>Semana: <b>{formatDateBR(weekDays[0].iso)} a {formatDateBR(weekDays[5].iso)}</b></div>
          </div>
        </div>

        <div className="print-legend">
          <span><i style={{ background: '#C99E48' }} /> Horário / Paciente</span>
          <span><i style={{ background: '#1f2937' }} /> Dia da semana</span>
          <span>Atendimentos por horário (seg–sáb)</span>
        </div>

        <table>
          <thead>
            <tr>
              <th style={{ width: '8%' }}>Horário</th>
              {weekDays.map((d) => (
                <th key={d.iso}>
                  <span className="dow">{d.label}</span>{' '}
                  <span className="dt">{formatDateBR(d.iso).slice(0, 5)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {printSlots.length === 0 ? (
              <tr>
                <td colSpan={weekDays.length + 1} style={{ textAlign: 'center', fontSize: '9px' }}>
                  Nenhum agendamento na semana.
                </td>
              </tr>
            ) : (
              printSlots.map((slot) => (
                <tr key={slot}>
                  <th>{slot}</th>
                  {weekDays.map((d) => {
                    const cellAppts = appointments
                      .filter((a) => a.date === d.iso && a.startTime === slot && a.status !== 'CANCELADO')
                      .sort((a, b) => a.clientName.localeCompare(b.clientName));
                    return (
                      <td key={d.iso}>
                        {cellAppts.length === 0 ? (
                          <span className="print-empty">—</span>
                        ) : (
                          cellAppts.map((a, i) => (
                            <div key={a.id} className="print-appt">
                              <span className="num">{i + 1}</span>
                              {a.clientName}
                            </div>
                          ))
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="print-foot">
          <span>Studio Lima — Pilates &amp; Fisioterapia · Tel (31) 97104-1349</span>
          <span>Gerado em {formatDateTimeBR(new Date().toISOString())}</span>
        </div>
      </div>
    </>
  );
}

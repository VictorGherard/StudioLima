import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Repeat } from 'lucide-react';
import { apiFetch, formatDateBR } from '../api/client';
import { Modal } from './Modal';
import {
  UNIT_LABELS,
  type Appointment,
  type AppointmentStatus,
  type ClientSummary,
  type InstructorOption,
  type UnitCode,
} from '../types';

export const APPOINTMENT_MODALITIES = [
  'Pilates Clínico',
  'Pilates Gestacional',
  'Fisioterapia Ortopédica',
  'Fisioterapia Motora',
  'RPG / Postural',
  'Avaliação Inicial',
];

const WEEKDAY_OPTIONS: Array<{ dow: number; label: string }> = [
  { dow: 1, label: 'Seg' },
  { dow: 2, label: 'Ter' },
  { dow: 3, label: 'Qua' },
  { dow: 4, label: 'Qui' },
  { dow: 5, label: 'Sex' },
  { dow: 6, label: 'Sáb' },
];

function getWeekdayFromIso(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return 1;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

function previewRecurringDates(
  startDateIso: string,
  frequency: 'WEEKLY' | 'BIWEEKLY',
  daysOfWeek: number[],
  endMode: 'WEEKS' | 'UNTIL',
  weeksCount: number,
  untilDate: string
): string[] {
  if (!startDateIso) return [];
  const [y, m, d] = startDateIso.split('-').map(Number);
  const startDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const startWeekday = startDate.getUTCDay();
  const targetDays = new Set(daysOfWeek.length > 0 ? daysOfWeek : [startWeekday]);
  const startWeekSunday = new Date(startDate);
  startWeekSunday.setUTCDate(startDate.getUTCDate() - startWeekday);

  const stepWeeks = frequency === 'BIWEEKLY' ? 2 : 1;
  const maxWeeks = endMode === 'UNTIL' && untilDate ? 52 : weeksCount;
  const dates: string[] = [];

  for (let week = 0; week < maxWeeks; week += stepWeeks) {
    for (let dow = 0; dow < 7; dow++) {
      if (!targetDays.has(dow)) continue;
      const candidate = new Date(startWeekSunday);
      candidate.setUTCDate(startWeekSunday.getUTCDate() + week * 7 + dow);
      const iso = candidate.toISOString().slice(0, 10);
      if (iso < startDateIso) continue;
      if (endMode === 'UNTIL' && untilDate && iso > untilDate) continue;
      dates.push(iso);
      if (dates.length >= 104) break;
    }
    if (dates.length >= 104) break;
  }
  return dates;
}

interface AppointmentModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (createdCount?: number) => void | Promise<void>;
  editingAppt: Appointment | null;
  initialDate?: string;
  defaultUnit: UnitCode;
  availableUnits: UnitCode[];
  clients: ClientSummary[];
  instructors: InstructorOption[];
}

export function AppointmentModal({
  open,
  onClose,
  onSaved,
  editingAppt,
  initialDate,
  defaultUnit,
  availableUnits,
  clients,
  instructors,
}: AppointmentModalProps) {
  const [unit, setUnit] = useState<UnitCode>(defaultUnit);
  const [clientId, setClientId] = useState('');
  const [clientIds, setClientIds] = useState<string[]>([]);
  const [instructorId, setInstructorId] = useState('');
  const [date, setDate] = useState(initialDate ?? new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [modality, setModality] = useState(APPOINTMENT_MODALITIES[0]);
  const [status, setStatus] = useState<AppointmentStatus>('AGENDADO');
  const [note, setNote] = useState('');

  // Recurrence state (for creating fixed recurring schedule)
  const [recurring, setRecurring] = useState(false);
  const [frequency, setFrequency] = useState<'WEEKLY' | 'BIWEEKLY'>('WEEKLY');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1]);
  const [endMode, setEndMode] = useState<'WEEKS' | 'UNTIL'>('WEEKS');
  const [weeksCount, setWeeksCount] = useState(8);
  const [untilDate, setUntilDate] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingAppt) {
      setUnit(editingAppt.unit);
      setClientId(editingAppt.clientId);
      setInstructorId(editingAppt.instructorId ?? '');
      setDate(editingAppt.date);
      setStartTime(editingAppt.startTime);
      setEndTime(editingAppt.endTime);
      setModality(editingAppt.modality);
      setStatus(editingAppt.status);
      setNote(editingAppt.attendanceNote);
      setRecurring(false);
    } else {
      const targetDate = initialDate || new Date().toISOString().slice(0, 10);
      setUnit(defaultUnit);
      setClientId(clients.find((c) => c.unit === defaultUnit)?.id ?? '');
      setClientIds([]);
      setInstructorId(instructors.find((i) => i.units.includes(defaultUnit))?.id ?? '');
      setDate(targetDate);
      setStartTime('09:00');
      setEndTime('10:00');
      setModality(APPOINTMENT_MODALITIES[0]);
      setStatus('AGENDADO');
      setNote('');
      setRecurring(false);
      setFrequency('WEEKLY');
      const dow = getWeekdayFromIso(targetDate);
      setDaysOfWeek([dow === 0 ? 1 : dow]);
      setEndMode('WEEKS');
      setWeeksCount(8);
      setUntilDate('');
    }
  }, [open, editingAppt, initialDate, defaultUnit, clients, instructors]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.relative')) {
        setShowClientDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredClients = useMemo(
    () => clients.filter((c) => c.unit === unit),
    [clients, unit]
  );
  const filteredInstructors = useMemo(
    () => instructors.filter((i) => i.units.includes(unit)),
    [instructors, unit]
  );

  const previewDates = useMemo(() => {
    if (editingAppt || !recurring) return [];
    return previewRecurringDates(date, frequency, daysOfWeek, endMode, weeksCount, untilDate);
  }, [editingAppt, recurring, date, frequency, daysOfWeek, endMode, weeksCount, untilDate]);

  const toggleDay = (dow: number) => {
    setDaysOfWeek((prev) => {
      if (prev.includes(dow)) {
        return prev.length > 1 ? prev.filter((d) => d !== dow) : prev;
      }
      return [...prev, dow].sort((a, b) => a - b);
    });
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (!editingAppt && recurring && daysOfWeek.length === 1) {
      const dow = getWeekdayFromIso(nextDate);
      if (dow >= 1 && dow <= 6) {
        setDaysOfWeek([dow]);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingAppt) {
        await apiFetch(`/api/appointments/${editingAppt.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            unit,
            clientId,
            instructorId: instructorId || null,
            date,
            startTime,
            endTime,
            modality,
            status,
            attendanceNote: note,
          }),
        });
        onClose();
        await onSaved(1);
      } else {
        const selectedClients = clientIds.length > 0 ? clientIds : (clientId ? [clientId] : []);
        if (selectedClients.length === 0) {
          setError('Selecione pelo menos um cliente.');
          setSaving(false);
          return;
        }

        let totalCreated = 0;
        for (const cid of selectedClients) {
          const payload: Record<string, unknown> = {
            unit,
            clientId: cid,
            instructorId: instructorId || null,
            date,
            startTime,
            endTime,
            modality,
            status,
            attendanceNote: note,
          };
          if (recurring) {
            payload.recurrence = {
              enabled: true,
              frequency,
              daysOfWeek,
              ...(endMode === 'UNTIL' && untilDate ? { untilDate } : { weeksCount }),
            };
          }
          const res = await apiFetch<{ createdCount?: number }>('/api/appointments', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          totalCreated += res.createdCount ?? 1;
        }
        onClose();
        await onSaved(totalCreated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar agendamento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={editingAppt ? 'Editar / Remarcar Agendamento' : 'Agendar Paciente'}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Unidade</label>
            <select
              value={unit}
              disabled={availableUnits.length === 1 || Boolean(editingAppt)}
              onChange={(e) => {
                const u = e.target.value as UnitCode;
                setUnit(u);
                setClientId(clients.find((c) => c.unit === u)?.id ?? '');
                setClientIds([]);
                setInstructorId(instructors.find((i) => i.units.includes(u))?.id ?? '');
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
            <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="AGENDADO">AGENDADO</option>
              <option value="CONFIRMADO">CONFIRMADO</option>
              <option value="PRESENTE">PRESENTE</option>
              <option value="FALTA">FALTA</option>
              <option value="REMARCADO">REMARCADO</option>
              <option value="CANCELADO">CANCELADO</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Cliente(s) <span className="text-xs font-normal text-slate-500">(múltiplos: cria um agendamento por cliente)</span>
            </label>
            <div className="relative">
              <div
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm flex items-center gap-2 min-h-[42px] cursor-pointer hover:border-[#C89F4D]"
                onClick={() => setShowClientDropdown(!showClientDropdown)}
              >
                {clientIds.length === 0 ? (
                  <span className="text-slate-500">Selecione um ou mais clientes...</span>
                ) : clientIds.length === 1 ? (
                  <span className="font-medium text-slate-900">
                    {filteredClients.find((c) => c.id === clientIds[0])?.name ?? clientIds[0]}
                  </span>
                ) : (
                  <span className="font-medium text-slate-900">{clientIds.length} clientes selecionados</span>
                )}
                <ChevronDown className={`h-4 w-4 ml-auto transition-transform ${showClientDropdown ? 'rotate-180' : ''}`} />
              </div>
              {showClientDropdown && (
                <div className="absolute z-10 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-slate-300 bg-white shadow-lg">
                  <div className="p-2 border-b border-slate-200 flex items-center gap-2">
                    <input
                      type="checkbox"
                      ref={(el) => {
                        if (el) {
                          el.indeterminate = clientIds.length > 0 && clientIds.length < filteredClients.length;
                        }
                      }}
                      checked={clientIds.length === filteredClients.length && filteredClients.length > 0}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setClientIds(filteredClients.map((c) => c.id));
                        } else {
                          setClientIds([]);
                        }
                      }}
                      className="rounded border-slate-300 text-[#C89F4D] h-4 w-4"
                    />
                    <span className="text-xs text-slate-600">
                      {clientIds.length === filteredClients.length && filteredClients.length > 0
                        ? 'Desmarcar todos'
                        : 'Selecionar todos'}
                    </span>
                  </div>
                  <div className="max-h-48 overflow-y-auto p-1">
                    {filteredClients.map((c) => (
                      <label
                        key={c.id}
                        className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={clientIds.includes(c.id)}
                          onChange={(e) => {
                            setClientIds((prev) =>
                              e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                            );
                          }}
                          className="rounded border-slate-300 text-[#C89F4D] h-4 w-4"
                        />
                        <span className="text-sm text-slate-900 truncate">{c.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Instrutor</label>
            <select
              value={instructorId}
              onChange={(e) => setInstructorId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Sem atribuição</option>
              {filteredInstructors.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {recurring ? 'Data inicial' : 'Data'}
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Início</label>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Término</label>
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Modalidade</label>
          <select
            value={modality}
            onChange={(e) => setModality(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {APPOINTMENT_MODALITIES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {/* Recurrence Section (when creating new appointment) */}
        {!editingAppt && (
          <div className="rounded-xl border border-[#DFC996] bg-[#FAF5E8]/70 p-4 space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-[#1A1816] cursor-pointer">
              <input
                type="checkbox"
                checked={recurring}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setRecurring(checked);
                  if (checked) {
                    const dow = getWeekdayFromIso(date);
                    if (dow >= 1 && dow <= 6) setDaysOfWeek([dow]);
                  }
                }}
                className="rounded border-[#C89F4D] text-[#B48832] h-4 w-4"
              />
              <Repeat className="h-4 w-4 text-[#9E7524]" />
              Agendamento recorrente (horário fixo semanal)
            </label>

            {recurring && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Frequência
                    </label>
                    <select
                      value={frequency}
                      onChange={(e) => setFrequency(e.target.value as 'WEEKLY' | 'BIWEEKLY')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="WEEKLY">Semanal (toda semana)</option>
                      <option value="BIWEEKLY">Quinzenal (a cada 2 semanas)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Duração da recorrência
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={endMode}
                        onChange={(e) => setEndMode(e.target.value as 'WEEKS' | 'UNTIL')}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="WEEKS">Por semanas</option>
                        <option value="UNTIL">Até data</option>
                      </select>

                      {endMode === 'WEEKS' ? (
                        <select
                          value={weeksCount}
                          onChange={(e) => setWeeksCount(Number(e.target.value))}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value={4}>4 semanas (1 mês)</option>
                          <option value={8}>8 semanas (2 meses)</option>
                          <option value={12}>12 semanas (3 meses)</option>
                          <option value={24}>24 semanas (6 meses)</option>
                          <option value={52}>52 semanas (1 ano)</option>
                        </select>
                      ) : (
                        <input
                          type="date"
                          required
                          min={date}
                          value={untilDate}
                          onChange={(e) => setUntilDate(e.target.value)}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Dias fixos da semana (ex: Seg e Qua para 2x/semana)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_OPTIONS.map((d) => {
                      const active = daysOfWeek.includes(d.dow);
                      return (
                        <button
                          key={d.dow}
                          type="button"
                          onClick={() => toggleDay(d.dow)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-[#C89F4D] text-[#141312] font-semibold border-[#C89F4D]'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {previewDates.length > 0 && (
                  <div className="rounded-lg bg-white border border-[#DFC996] px-3 py-2 text-xs text-[#3B2C0F]">
                    Serão criados <strong>{previewDates.length}</strong> agendamentos fixos às{' '}
                    <strong>{startTime}</strong> (de {formatDateBR(previewDates[0])} até{' '}
                    {formatDateBR(previewDates[previewDates.length - 1])}).
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Observação de presença/remarcação
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B] disabled:opacity-50"
          >
            {saving
              ? 'Salvando...'
              : recurring && !editingAppt && previewDates.length > 1
                ? `Agendar ${previewDates.length} sessões`
                : 'Salvar Agendamento'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

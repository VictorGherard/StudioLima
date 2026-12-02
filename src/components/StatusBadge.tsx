import { UNIT_LABELS, type AppointmentStatus, type PaymentStatus, type UnitCode } from '../types';

const APPOINTMENT_COLORS: Record<AppointmentStatus, string> = {
  AGENDADO: 'bg-sky-50 text-sky-700 border-sky-200',
  CONFIRMADO: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PRESENTE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FALTA: 'bg-amber-50 text-amber-800 border-amber-200',
  REMARCADO: 'bg-purple-50 text-purple-700 border-purple-200',
  CANCELADO: 'bg-rose-50 text-rose-700 border-rose-200',
};

const PAYMENT_COLORS: Record<PaymentStatus, string> = {
  PAGO: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDENTE: 'bg-amber-50 text-amber-800 border-amber-200',
  ESTORNADO: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function UnitBadge({ unit }: { unit: UnitCode }) {
  const color =
    unit === 'LAFAIETE'
      ? 'bg-[#FAF3E1] text-[#8C661F] border-[#DFC996]'
      : 'bg-[#1A1816] text-[#E6C577] border-[#C99E48]/50';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${color}`}>
      {UNIT_LABELS[unit] ?? unit}
    </span>
  );
}

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${APPOINTMENT_COLORS[status] ?? 'bg-slate-100 text-slate-700'}`}
    >
      {status}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${PAYMENT_COLORS[status] ?? 'bg-slate-100 text-slate-700'}`}
    >
      {status}
    </span>
  );
}

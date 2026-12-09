export type UnitCode = 'LAFAIETE' | 'MONSENHOR';
export type UnitFilter = UnitCode | 'ALL';
export type UserRole = 'DONO' | 'INSTRUTOR';

export const UNIT_LABELS: Record<UnitCode, string> = {
  LAFAIETE: 'Lafaiete',
  MONSENHOR: 'Monsenhor',
};

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  allowedUnits: UnitCode[];
  specialty: string;
  idleTimeoutMinutes: number;
  lastActivityAt?: number;
}

export interface SystemUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  units: UnitCode[];
  specialty: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  hasPendingResetRequest?: boolean;
}

export interface ClientSummary {
  id: string;
  unit: UnitCode;
  name: string;
  cpfMasked: string;
  phone: string;
  email: string;
  birthDate: string;
  planName?: string;
  monthlyFeeCents?: number;
  billingDay?: number;
  hasHealthNotes: boolean;
  lgpdConsent: boolean;
  lgpdConsentDate: string;
  lgpdAnonymized: boolean;
  active: boolean;
  pending: boolean;
  statusCounts: Partial<Record<AppointmentStatus, number>>;
  lastPresentDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientDetail extends ClientSummary {
  cpf: string;
  healthNotes: string;
}

export interface ClientEvolution {
  id: string;
  clientId: string;
  unit: UnitCode;
  appointmentId: string | null;
  authorId: string | null;
  authorName: string;
  notes: string;
  createdAt: string;
}

export interface ClientAppointment {
  id: string;
  unit: UnitCode;
  date: string;
  startTime: string;
  endTime: string;
  modality: string;
  status: AppointmentStatus;
  attendanceNote: string;
  instructorName: string;
}

export interface ClientPayment {
  id: string;
  unit: UnitCode;
  description: string;
  amountCents: number;
  method: PaymentMethod;
  status: PaymentStatus;
  dueDate: string;
  paidAt: string;
}

export type AppointmentStatus =
  | 'AGENDADO'
  | 'CONFIRMADO'
  | 'PRESENTE'
  | 'FALTA'
  | 'REMARCADO'
  | 'CANCELADO';

export interface Appointment {
  id: string;
  unit: UnitCode;
  clientId: string;
  clientName: string;
  clientPhone: string;
  instructorId: string | null;
  instructorName: string;
  date: string;
  startTime: string;
  endTime: string;
  modality: string;
  status: AppointmentStatus;
  attendanceNote: string;
  recurrenceGroupId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstructorOption {
  id: string;
  name: string;
  specialty: string;
  units: UnitCode[];
}

export type PaymentMethod =
  | 'PIX'
  | 'CARTAO_CREDITO'
  | 'CARTAO_DEBITO'
  | 'DINHEIRO'
  | 'TRANSFERENCIA';

export type PaymentStatus = 'PAGO' | 'PENDENTE' | 'ESTORNADO';

export interface Payment {
  id: string;
  unit: UnitCode;
  clientId: string;
  clientName: string;
  appointmentId: string | null;
  description: string;
  amountCents: number;
  method: PaymentMethod;
  status: PaymentStatus;
  dueDate: string;
  paidAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentUnitSummary {
  paidCents: number;
  pendingCents: number;
  refundedCents: number;
  totalCount: number;
}

export type MonthlyComputedStatus = 'PAGO' | 'PENDENTE' | 'ATRASADO' | 'SEM_LANCAMENTO';

export interface MonthlyControlItem {
  clientId: string;
  clientName: string;
  clientPhone: string;
  unit: UnitCode;
  planName: string;
  monthlyFeeCents: number;
  billingDay: number;
  paymentId: string | null;
  paymentStatus: PaymentStatus | null;
  computedStatus: MonthlyComputedStatus;
  amountCents: number;
  method: PaymentMethod;
  dueDate: string;
  paidAt: string;
  description: string;
}

export interface AuditLog {
  id: string;
  actor_user_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  unit: string;
  summary: string;
  details_json: string;
  ip_address: string;
  created_at: string;
}

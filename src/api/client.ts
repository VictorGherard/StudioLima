export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let onSessionExpiredHandler: ((reason?: string) => void) | null = null;

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export function setSessionExpiredHandler(handler: ((reason?: string) => void) | null) {
  onSessionExpiredHandler = handler;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const code = typeof data.code === 'string' ? data.code : 'ERROR';
    const message = typeof data.error === 'string' ? data.error : `Erro HTTP ${res.status}`;
    if (res.status === 401 && onSessionExpiredHandler && !url.includes('/api/auth/login')) {
      onSessionExpiredHandler(code === 'SESSION_IDLE_EXPIRED' ? 'inactivity' : 'expired');
    }
    throw new ApiError(res.status, message, code);
  }

  return data as T;
}

export async function apiFetchText(url: string): Promise<string> {
  const res = await fetch(`${API_BASE}${url}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const code = typeof data.code === 'string' ? data.code : 'ERROR';
    const message = typeof data.error === 'string' ? data.error : `Erro HTTP ${res.status}`;
    if (res.status === 401 && onSessionExpiredHandler) {
      onSessionExpiredHandler(code === 'SESSION_IDLE_EXPIRED' ? 'inactivity' : 'expired');
    }
    throw new ApiError(res.status, message, code);
  }
  return res.text();
}

export function formatCurrencyBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function formatDateTimeBR(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
}

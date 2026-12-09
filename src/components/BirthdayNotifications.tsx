import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Cake, MessageCircle, RefreshCw, X } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { UnitBadge } from './StatusBadge';
import type { UnitCode } from '../types';

interface BirthdayItem {
  id: string;
  unit: UnitCode;
  name: string;
  phone: string;
  birthDate: string;
  dayMonth: string;
  ageTurning: number;
  daysUntil: number;
  isToday: boolean;
}

interface BirthdaysResponse {
  upcoming: BirthdayItem[];
  monthBirthdays: BirthdayItem[];
  todayCount: number;
  upcomingCount: number;
}

function buildWhatsAppUrl(phone: string, clientName: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  const full = digits.startsWith('55') ? digits : `55${digits}`;
  const firstName = clientName.trim().split(/\s+/)[0] || clientName;
  const text = encodeURIComponent(
    `Olá, ${firstName}! Nós do Studio Lima — Pilates & Fisioterapia desejamos a você um feliz aniversário, com muita saúde, movimento e equilíbrio!`
  );
  return `https://wa.me/${full}?text=${text}`;
}

export function BirthdayNotifications() {
  const { user, selectedUnit } = useAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'UPCOMING' | 'MONTH'>('UPCOMING');
  const [data, setData] = useState<BirthdaysResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadBirthdays = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ days: '14' });
      if (selectedUnit !== 'ALL') qs.set('unit', selectedUnit);
      const res = await apiFetch<BirthdaysResponse>(`/api/clients/birthdays?${qs.toString()}`);
      setData(res);
    } catch {
      // Fail silently on passive bell refresh
    } finally {
      setLoading(false);
    }
  }, [user, selectedUnit]);

  useEffect(() => {
    void loadBirthdays();
  }, [loadBirthdays]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const badgeCount = data?.upcomingCount ?? 0;
  const hasToday = (data?.todayCount ?? 0) > 0;
  const list = tab === 'UPCOMING' ? (data?.upcoming ?? []) : (data?.monthBirthdays ?? []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadBirthdays();
        }}
        aria-label="Notificações de aniversário"
        title="Lembretes de aniversário"
        className={`relative inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
          hasToday
            ? 'border-[#C89F4D] bg-[#FAF3E1] text-[#8C661F] hover:bg-[#F3E7C8]'
            : 'border-[#E6DFD1] bg-[#FAF8F3] text-slate-700 hover:border-[#C89F4D]'
        }`}
      >
        <Bell className={`h-4 w-4 ${hasToday ? 'text-[#B48832]' : 'text-slate-600'}`} />
        <span className="hidden sm:inline">Aniversários</span>
        {badgeCount > 0 && (
          <span
            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
              hasToday
                ? 'bg-[#C89F4D] text-[#141312]'
                : 'bg-[#141311] text-[#F2D78C]'
            }`}
          >
            {badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#DFC996] bg-white shadow-2xl z-50 overflow-hidden">
          <div className="bg-[#141311] text-[#F5EFE2] px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cake className="h-4 w-4 text-[#D4AA56]" />
              <div>
                <p className="text-sm font-semibold text-[#F5DC96]">Lembretes de Aniversário</p>
                <p className="text-[11px] text-slate-400">
                  {hasToday
                    ? `${data?.todayCount} aniversariante(s) hoje!`
                    : 'Próximos 14 dias e mês atual'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void loadBirthdays()}
                title="Atualizar"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar notificações"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex border-b border-slate-200 bg-[#FAF8F3] px-3 pt-2 gap-1">
            <button
              type="button"
              onClick={() => setTab('UPCOMING')}
              className={`rounded-t-lg px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors ${
                tab === 'UPCOMING'
                  ? 'border-[#C89F4D] text-[#8C661F] bg-white'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Próximos 14 dias ({data?.upcomingCount ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setTab('MONTH')}
              className={`rounded-t-lg px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors ${
                tab === 'MONTH'
                  ? 'border-[#C89F4D] text-[#8C661F] bg-white'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Mês atual ({data?.monthBirthdays.length ?? 0})
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {list.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Nenhum aniversariante encontrado neste período.
              </div>
            ) : (
              list.map((item) => {
                const waUrl = buildWhatsAppUrl(item.phone, item.name);
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 flex items-start justify-between gap-3 ${
                      item.isToday ? 'bg-[#FAF5E8]/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {item.name}
                        </span>
                        {item.isToday ? (
                          <span className="rounded-full bg-[#C89F4D] px-2 py-0.5 text-[10px] font-bold text-[#141312]">
                            Hoje!
                          </span>
                        ) : item.daysUntil === 1 ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                            Amanhã
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            Em {item.daysUntil}d
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="font-medium text-[#8C661F]">{item.dayMonth}</span>
                        <span>· {item.ageTurning} anos</span>
                        <UnitBadge unit={item.unit} />
                      </div>
                    </div>

                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Enviar parabéns pelo WhatsApp"
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Parabéns
                      </a>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

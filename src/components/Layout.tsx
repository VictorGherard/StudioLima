import React, { useCallback, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Building2,
  Calendar,
  CalendarDays,
  Clock,
  CreditCard,
  History,
  KeyRound,
  LayoutDashboard,
  Link2,
  LogOut,
  UserCheck,
  MapPin,
  Phone,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useIdleTimeout } from '../hooks/useIdleTimeout';
import { UNIT_LABELS, type UnitFilter } from '../types';
import { apiFetch } from '../api/client';
import { Modal } from './Modal';
import { StudioLimaLogo } from './StudioLimaLogo';
import { BirthdayNotifications } from './BirthdayNotifications';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, ownerOnly: true },
  { to: '/agenda', label: 'Agenda', icon: Calendar },
  { to: '/clientes', label: 'Clientes', icon: Users },
  { to: '/grade-semanal', label: 'Grade Semanal', icon: CalendarDays },
  { to: '/pagamentos', label: 'Pagamentos', icon: CreditCard },
  { to: '/link-cadastro', label: 'Link de Cadastro', icon: Link2, ownerOnly: true },
  { to: '/clientes-pendentes', label: 'Clientes Pendentes', icon: UserCheck, ownerOnly: true },
  { to: '/instrutores', label: 'Instrutores', icon: UsersRound, ownerOnly: true },
  { to: '/usuarios', label: 'Usuários', icon: UserCog, ownerOnly: true },
  { to: '/auditoria', label: 'Auditoria', icon: History, ownerOnly: true },
  { to: '/configuracoes', label: 'Configurações', icon: Settings, ownerOnly: true },
];

const UNIT_ADDRESSES = {
  LAFAIETE: 'Rua Dr. Vitorino dos Santos Ribeiro, 379, Cachoeira',
  MONSENHOR: 'Rua José Valentim da Rocha, Monsenhor Izidro',
};

export function Layout() {
  const { user, selectedUnit, setSelectedUnit, logout } = useAuth();
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const handleIdleTimeout = useCallback(() => {
    void logout('inactivity');
  }, [logout]);

  const { secondsRemaining, resetActivity } = useIdleTimeout({
    enabled: Boolean(user),
    timeoutMinutes: user?.idleTimeoutMinutes ?? 15,
    warningSeconds: 60,
    onTimeout: handleIdleTimeout,
  });

  if (!user) return null;

  const isOwner = user.role === 'DONO';
  // Instructor strictly sees ONLY Agenda, Clientes, and Grade Semanal
  const visibleNav = NAV_ITEMS.filter((item) => isOwner || !item.ownerOnly);
  const showUnitSelector = isOwner || user.allowedUnits.length > 1;

  const activeAddress =
    selectedUnit === 'LAFAIETE'
      ? UNIT_ADDRESSES.LAFAIETE
      : selectedUnit === 'MONSENHOR'
        ? UNIT_ADDRESSES.MONSENHOR
        : !isOwner && user.allowedUnits.length === 1
          ? UNIT_ADDRESSES[user.allowedUnits[0]]
          : 'Cachoeira (Lafaiete) & Monsenhor Izidro';

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    setPwSaving(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setPwSuccess('Senha alterada com sucesso!');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F4EE] flex flex-col lg:flex-row">
      {/* Studio Lima Matte Obsidian & Gold Sidebar */}
      <aside className="w-full lg:w-64 bg-[#141311] text-[#F5EFE2] flex flex-col shrink-0 border-b lg:border-b-0 lg:border-r border-[#C99E48]/25 print:hidden">
        <div className="flex items-center gap-3 px-4 py-4 border-b border-[#C99E48]/20">
          <StudioLimaLogo compact glow={false} />
          <div className="min-w-0">
            <p className="font-serif tracking-[0.14em] text-base font-semibold bg-gradient-to-r from-[#F3D991] to-[#C99E48] bg-clip-text text-transparent">
              STUDIO LIMA
            </p>
            <p className="text-[10px] tracking-[0.16em] text-[#C9A45C]">
              PILATES &amp; FISIOTERAPIA
            </p>
          </div>
        </div>

        <div className="px-4 py-3 border-b border-[#C99E48]/15">
          <div className="rounded-xl bg-[#1D1B18] border border-[#C99E48]/20 p-3">
            <p className="text-[11px] font-medium text-slate-400">Usuário conectado</p>
            <p className="text-sm font-semibold text-white truncate">{user.name}</p>
            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isOwner
                    ? 'bg-[#D4AA56]/20 text-[#F2D78C] border border-[#D4AA56]/40'
                    : 'bg-white/10 text-slate-200 border border-white/15'
                }`}
              >
                <ShieldCheck className="h-3 w-3" />
                {user.role}
              </span>
              {!isOwner && (
                <span className="text-[11px] text-[#D8B467]">
                  {user.allowedUnits.map((u) => UNIT_LABELS[u]).join(' + ')}
                </span>
              )}
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-[#E3C172] to-[#C59B45] text-[#141312] font-semibold shadow-sm'
                      : 'text-slate-300 hover:bg-[#1F1D19] hover:text-[#F3D991]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="px-4 py-3 border-t border-[#C99E48]/15 text-[11px] text-slate-400 space-y-1">
          <div className="flex items-center gap-1.5 text-[#D8B467]">
            <Phone className="h-3.5 w-3.5" />
            <span>Telefone e Whatsapp: (31) 97104-1349</span>
          </div>
          <p className="text-[10px] tracking-[0.18em] text-slate-500">
            CORPO • MENTE • EQUILÍBRIO
          </p>
        </div>

        <div className="p-3 border-t border-[#C99E48]/20 space-y-1">
          <button
            type="button"
            onClick={() => {
              setPwError('');
              setPwSuccess('');
              setPwModalOpen(true);
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-slate-300 hover:bg-[#1F1D19] hover:text-[#F3D991]"
          >
            <KeyRound className="h-4 w-4" />
            <span>Redefinir minha senha</span>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-rose-300 hover:bg-rose-950/50 hover:text-rose-200"
          >
            <LogOut className="h-4 w-4" />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {secondsRemaining !== null && (
          <div className="bg-[#D4AA56] text-[#141312] px-4 py-2 text-sm font-medium flex items-center justify-between gap-4 print:hidden">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                Sessão inativa: logout automático em <strong>{secondsRemaining}s</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={resetActivity}
              className="rounded-lg bg-[#141312] px-3 py-1 text-xs font-semibold text-[#F3D991] hover:bg-black"
            >
              Continuar conectado
            </button>
          </div>
        )}

        <header className="bg-white border-b border-[#E6DFD1] px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div className="flex flex-wrap items-center gap-3">
            <Building2 className="h-5 w-5 text-[#B48832]" />
            {showUnitSelector ? (
              <div className="flex items-center gap-2">
                <label htmlFor="unit-selector" className="text-sm font-medium text-slate-600">
                  Unidade:
                </label>
                <select
                  id="unit-selector"
                  value={selectedUnit}
                  onChange={(e) => setSelectedUnit(e.target.value as UnitFilter)}
                  className="rounded-lg border border-[#D9CEB8] bg-[#FAF8F3] px-3 py-1.5 text-sm font-medium text-[#1A1816] focus:border-[#C59B45] focus:outline-none"
                >
                  <option value="ALL">
                    {isOwner
                      ? 'Todas as unidades (Lafaiete + Monsenhor)'
                      : 'Minhas unidades liberadas'}
                  </option>
                  {(isOwner ? (['LAFAIETE', 'MONSENHOR'] as const) : user.allowedUnits).map((u) => (
                    <option key={u} value={u}>
                      {UNIT_LABELS[u]}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-sm text-slate-500">Unidade vinculada:</span>
                <span className="rounded-full bg-[#FAF3E1] border border-[#DFC996] px-3 py-0.5 text-sm font-semibold text-[#8C661F]">
                  {UNIT_LABELS[user.allowedUnits[0]]}
                </span>
              </div>
            )}

            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-500 border-l border-[#E6DFD1] pl-3">
              <MapPin className="h-3.5 w-3.5 text-[#B48832]" />
              {activeAddress}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <BirthdayNotifications />
          </div>
        </header>

        <main className="flex-1 p-6 print:p-0">
          <Outlet />
        </main>
      </div>

      <Modal open={pwModalOpen} title="Alterar minha senha" onClose={() => setPwModalOpen(false)}>
        <form onSubmit={handleChangePassword} className="space-y-4">
          {pwError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">
              {pwError}
            </div>
          )}
          {pwSuccess && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">
              {pwSuccess}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Senha atual</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Nova senha (mín. 8 caracteres)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPwModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Fechar
            </button>
            <button
              type="submit"
              disabled={pwSaving}
              className="rounded-lg bg-[#C59B45] px-4 py-2 text-sm font-semibold text-[#141312] hover:bg-[#B48832] disabled:opacity-50"
            >
              {pwSaving ? 'Salvando...' : 'Atualizar senha'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

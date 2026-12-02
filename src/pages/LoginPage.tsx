import React, { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Phone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api/client';
import { StudioLimaLogo } from '../components/StudioLimaLogo';

export function LoginPage() {
  const { user, login, logoutReason, clearLogoutReason } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={user.role === 'DONO' ? '/dashboard' : '/agenda'} replace />;
  }

  const inactivityReason =
    logoutReason ||
    (searchParams.get('reason') === 'inactivity'
      ? 'Sua sessão foi encerrada automaticamente por inatividade.'
      : null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    clearLogoutReason();
    setSubmitting(true);
    try {
      const loggedUser = await login(email, password);
      navigate(loggedUser.role === 'DONO' ? '/dashboard' : '/agenda', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao entrar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInfo(res.message);
      setMode('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao solicitar redefinição.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code: resetCode, newPassword }),
      });
      setInfo(res.message);
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código inválido ou expirado.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#100F0D] text-[#F5EFE2] flex items-center justify-center p-4 overflow-hidden">
      {/* Subtle botanical leaf silhouette & warm gold ambient glow matching the clinic cards */}
      <div className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-[#D4AA56]/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#B78B35]/10 blur-3xl" />
      <svg
        viewBox="0 0 260 220"
        className="pointer-events-none absolute right-0 top-0 h-64 w-64 text-[#25211B] opacity-70"
        aria-hidden="true"
      >
        <path
          d="M260 10 C190 35 145 75 110 135 M185 45 C155 38 132 45 120 62 C145 68 168 62 185 45 Z M155 82 C128 74 106 82 95 98 C118 104 140 98 155 82 Z M215 68 C222 92 214 114 196 126 C188 104 196 82 215 68 Z"
          fill="currentColor"
        />
      </svg>

      <div className="relative w-full max-w-5xl rounded-3xl border border-[#C99E48]/35 bg-[#161512]/95 shadow-[0_25px_70px_rgba(0,0,0,0.75)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Brand Panel (inspired directly by Studio Lima cards) */}
        <div className="lg:col-span-5 relative bg-gradient-to-b from-[#1A1815] via-[#151311] to-[#11100E] p-8 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#C99E48]/35">
          {/* Curved golden accent on desktop edge */}
          <svg
            viewBox="0 0 40 400"
            preserveAspectRatio="none"
            className="hidden lg:block pointer-events-none absolute top-0 -right-5 h-full w-10"
            aria-hidden="true"
          >
            <path
              d="M20 0 Q38 120 18 220 T20 400"
              fill="none"
              stroke="#D4AA56"
              strokeWidth="2"
              strokeOpacity="0.65"
            />
          </svg>

          <div className="flex flex-col items-center pt-2">
            <StudioLimaLogo glow />
          </div>

          <div className="mt-8 space-y-4 border-t border-[#C99E48]/25 pt-6 text-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D4AA56]/60 text-[#D4AA56]">
                <MapPin className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AA56]">
                  Unidade Cachoeira (Lafaiete)
                </p>
                <p className="text-slate-200 leading-snug">
                  Rua Dr. Vitorino dos Santos Ribeiro, 379, Cachoeira
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D4AA56]/60 text-[#D4AA56]">
                <MapPin className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AA56]">
                  Unidade Monsenhor Izidro
                </p>
                <p className="text-slate-200 leading-snug">
                  Rua José Valentim da Rocha, Monsenhor Izidro
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D4AA56]/60 text-[#D4AA56]">
                <Phone className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D4AA56]">
                  Tel e Zap
                </p>
                <p className="text-base font-semibold tracking-wide text-white">(31) 97104-1349</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Login + Demo Panel */}
        <div className="lg:col-span-7 p-8 flex flex-col justify-between bg-[#141311]">
          <div>
            {inactivityReason && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm text-amber-200">
                <AlertCircle className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
                <span>{inactivityReason}</span>
              </div>
            )}

            {error && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200">
                <AlertCircle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-sm text-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400 mt-0.5" />
                <span>{info}</span>
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h1 className="text-xl font-bold text-[#F5DC96]">Acesso ao Sistema</h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Entre com seu usuário e senha para acessar sua unidade.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">E-mail</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-[#D4AA56] absolute left-3.5 top-3" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu.email@fisio.com"
                      className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AA56] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Senha</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-[#D4AA56] absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AA56] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfo('');
                      setMode('forgot');
                    }}
                    className="text-[#E2BF71] hover:text-[#F5DC96] font-medium"
                  >
                    Esqueci minha senha / Redefinir
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-gradient-to-r from-[#E6C577] via-[#D4AA56] to-[#B78B35] py-2.5 text-sm font-bold text-[#141312] shadow-md hover:brightness-105 transition-all disabled:opacity-50"
                >
                  {submitting ? 'Autenticando...' : 'Entrar'}
                </button>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <h2 className="text-xl font-bold text-[#F5DC96]">Redefinir senha</h2>
                <p className="text-xs text-slate-400">
                  Informe seu e-mail para gerar um código de redefinição (válido por 15 minutos). Você também pode solicitar o código ao DONO no Painel Administrativo.
                </p>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">
                    E-mail cadastrado
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] px-3 py-2.5 text-sm text-white focus:border-[#D4AA56] focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="flex-1 rounded-xl border border-[#C99E48]/35 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/5"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 rounded-xl bg-gradient-to-r from-[#E6C577] to-[#B78B35] py-2.5 text-sm font-bold text-[#141312]"
                  >
                    Solicitar código
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setMode('reset')}
                  className="text-xs text-[#E2BF71] hover:underline font-medium"
                >
                  Já tenho um código de redefinição
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                <h2 className="text-xl font-bold text-[#F5DC96]">Informar código e nova senha</h2>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">E-mail</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">
                    Código de 8 caracteres
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-[#D4AA56] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                      placeholder="EX: A1B2C3D4"
                      className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] pl-10 pr-3 py-2 text-sm uppercase text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">
                    Nova senha (mín. 8 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="flex-1 rounded-xl border border-[#C99E48]/35 py-2.5 text-sm font-medium text-slate-300"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 rounded-xl bg-gradient-to-r from-[#E6C577] to-[#B78B35] py-2.5 text-sm font-bold text-[#141312]"
                  >
                    Confirmar nova senha
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

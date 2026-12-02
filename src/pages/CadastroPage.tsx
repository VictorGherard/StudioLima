import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail, Phone, User } from 'lucide-react';
import { apiFetch } from '../api/client';
import { StudioLimaLogo } from '../components/StudioLimaLogo';
import { UNIT_LABELS, type UnitCode } from '../types';

function maskBirthDateBR(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function CadastroPage() {
  const [unit, setUnit] = useState<UnitCode>('LAFAIETE');
  const [name, setName] = useState('');
  const [cpf, setCpf] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [healthNotes, setHealthNotes] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/public/register', {
        method: 'POST',
        body: JSON.stringify({
          unit,
          name,
          cpf,
          phone,
          email,
          birthDate,
          healthNotes,
          lgpdConsent: true,
        }),
      });
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar cadastro.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#100F0D] text-[#F5EFE2] flex items-center justify-center p-4 overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-[#D4AA56]/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#B78B35]/10 blur-3xl" />

      <div className="relative w-full max-w-2xl rounded-3xl border border-[#C99E48]/35 bg-[#161512]/95 shadow-[0_25px_70px_rgba(0,0,0,0.75)] p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <StudioLimaLogo glow={false} />
        </div>

        {success ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/40">
              <CheckCircle2 className="h-7 w-7 text-emerald-400" />
            </div>
            <h1 className="text-xl font-bold text-[#F5DC96]">Cadastro enviado!</h1>
            <p className="text-sm text-slate-300">
              Seus dados foram recebidos e seu cadastro está <b>pendente de aprovação</b>. A equipe Studio Lima entrará em contato para confirmar sua matrícula e horários.
            </p>
            <Link
              to="/login"
              className="inline-block mt-2 rounded-xl border border-[#C99E48]/35 px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/5"
            >
              Ir para o login da equipe
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="text-center mb-2">
              <h1 className="text-xl font-bold text-[#F5DC96]">Auto-cadastro de Paciente</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Preencha seus dados para solicitar seu cadastro na Studio Lima.
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200">
                <AlertCircle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">Unidade de interesse</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as UnitCode)}
                className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] px-3 py-2.5 text-sm text-white focus:border-[#D4AA56] focus:outline-none"
              >
                {(Object.keys(UNIT_LABELS) as UnitCode[]).map((u) => (
                  <option key={u} value={u}>
                    {UNIT_LABELS[u]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">Nome completo</label>
              <div className="relative">
                <User className="h-4 w-4 text-[#D4AA56] absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome completo"
                  className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AA56] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">CPF (opcional)</label>
                <input
                  type="text"
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AA56] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Nascimento (DD/MM/AAAA)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={birthDate}
                  onChange={(e) => setBirthDate(maskBirthDateBR(e.target.value))}
                  placeholder="DD/MM/AAAA"
                  className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AA56] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Telefone / WhatsApp</label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-[#D4AA56] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(31) 99999-9999"
                    className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AA56] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">E-mail (opcional)</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-[#D4AA56] absolute left-3.5 top-3" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu.email@email.com"
                    className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AA56] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                Observações de saúde (opcional)
              </label>
              <textarea
                rows={2}
                value={healthNotes}
                onChange={(e) => setHealthNotes(e.target.value)}
                placeholder="Doenças, restrições, lesões ou informações relevantes..."
                className="w-full rounded-xl border border-[#C99E48]/35 bg-[#1D1B18] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#D4AA56] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-gradient-to-r from-[#E6C577] via-[#D4AA56] to-[#B78B35] py-2.5 text-sm font-bold text-[#141312] shadow-md hover:brightness-105 transition-all disabled:opacity-50"
            >
              {submitting ? 'Enviando...' : 'Enviar Cadastro'}
            </button>

            <div className="text-center">
              <Link to="/login" className="text-xs text-[#E2BF71] hover:underline font-medium">
                Já sou da equipe — ir para o login
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
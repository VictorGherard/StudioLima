import React, { useEffect, useState } from 'react';
import { Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function SettingsPage() {
  const { refreshUser } = useAuth();
  const [clinicName, setClinicName] = useState('');
  const [idleTimeoutMinutes, setIdleTimeoutMinutes] = useState('15');
  const [lafaieteAddress, setLafaieteAddress] = useState('');
  const [monsenhorAddress, setMonsenhorAddress] = useState('');
  const [clinicPhone, setClinicPhone] = useState('(31) 97104-1349');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void apiFetch<{ settings: Record<string, string> }>('/api/settings')
      .then((res) => {
        setClinicName(res.settings.clinic_name ?? '');
        setIdleTimeoutMinutes(res.settings.idle_timeout_minutes ?? '15');
        setLafaieteAddress(res.settings.lafaiete_address ?? '');
        setMonsenhorAddress(res.settings.monsenhor_address ?? '');
        setClinicPhone(res.settings.clinic_phone ?? '(31) 97104-1349');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Erro ao carregar configurações.'));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          clinic_name: clinicName,
          idle_timeout_minutes: Number(idleTimeoutMinutes),
          lafaiete_address: lafaieteAddress,
          monsenhor_address: monsenhorAddress,
          clinic_phone: clinicPhone,
        }),
      });
      await refreshUser();
      setMessage('Configurações salvas e registradas no histórico de auditoria.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Configurações do Sistema</h1>
        <p className="text-sm text-slate-500">
          Somente o DONO pode alterar parâmetros das unidades e tempo de inatividade.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          {message}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Nome da Clínica</label>
            <input
              type="text"
              required
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Telefone / WhatsApp
            </label>
            <input
              type="text"
              required
              value={clinicPhone}
              onChange={(e) => setClinicPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Endereço — Unidade Lafaiete
            </label>
            <input
              type="text"
              required
              value={lafaieteAddress}
              onChange={(e) => setLafaieteAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Endereço — Unidade Monsenhor
            </label>
            <input
              type="text"
              required
              value={monsenhorAddress}
              onChange={(e) => setMonsenhorAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#B48832]" />
            Segurança
          </h2>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Logout por inatividade (min)
            </label>
            <input
              type="number"
              min={1}
              max={240}
              required
              value={idleTimeoutMinutes}
              onChange={(e) => setIdleTimeoutMinutes(e.target.value)}
              className="w-full sm:max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#C89F4D] px-5 py-2.5 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Salvando...' : 'Salvar Configurações'}
          </button>
        </div>
      </form>
    </div>
  );
}

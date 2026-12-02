import React, { useCallback, useEffect, useState } from 'react';
import {
  Edit3,
  KeyRound,
  Power,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { UnitBadge } from '../components/StatusBadge';
import { UNIT_LABELS, type SystemUser, type UnitCode, type UserRole } from '../types';

export function UsersAdminPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create / Edit User modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SystemUser | null>(null);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('INSTRUTOR');
  const [formUnits, setFormUnits] = useState<UnitCode[]>(['LAFAIETE']);
  const [formSpecialty, setFormSpecialty] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Reset Password / Code modal
  const [resetUser, setResetUser] = useState<SystemUser | null>(null);
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [directPassword, setDirectPassword] = useState('');
  const [resetFeedback, setResetFeedback] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ users: SystemUser[] }>('/api/users');
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar usuários.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const openCreateModal = () => {
    setEditingUser(null);
    setFormName('');
    setFormEmail('');
    setFormPassword('');
    setFormRole('INSTRUTOR');
    setFormUnits(['LAFAIETE']);
    setFormSpecialty('');
    setFormActive(true);
    setModalOpen(true);
  };

  const openEditModal = (u: SystemUser) => {
    setEditingUser(u);
    setFormName(u.name);
    setFormEmail(u.email);
    setFormPassword('');
    setFormRole(u.role);
    setFormUnits(u.units);
    setFormSpecialty(u.specialty);
    setFormActive(u.active);
    setModalOpen(true);
  };

  const toggleUnit = (unit: UnitCode) => {
    setFormUnits((prev) => {
      if (prev.includes(unit)) {
        return prev.length > 1 ? prev.filter((u) => u !== unit) : prev;
      }
      return [...prev, unit];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const effectiveUnits: UnitCode[] =
        formRole === 'DONO' ? ['LAFAIETE', 'MONSENHOR'] : formUnits;

      if (editingUser) {
        await apiFetch(`/api/users/${editingUser.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: formName,
            email: formEmail,
            role: formRole,
            units: effectiveUnits,
            specialty: formSpecialty,
            active: formActive,
          }),
        });
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            name: formName,
            email: formEmail,
            password: formPassword,
            role: formRole,
            units: effectiveUnits,
            specialty: formSpecialty,
            active: formActive,
          }),
        });
      }
      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar usuário.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: SystemUser) => {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !u.active }),
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar status.');
    }
  };

  const handleDelete = async (u: SystemUser) => {
    if (!window.confirm(`Excluir permanentemente o usuário ${u.name}?`)) return;
    try {
      await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir usuário.');
    }
  };

  const handleGenerateResetCode = async () => {
    if (!resetUser) return;
    setResetFeedback('');
    try {
      const res = await apiFetch<{ code: string }>(`/api/users/${resetUser.id}/reset-code`, {
        method: 'POST',
      });
      setGeneratedCode(res.code);
      await loadUsers();
    } catch (err) {
      setResetFeedback(err instanceof Error ? err.message : 'Erro ao gerar código.');
    }
  };

  const handleSetPasswordDirectly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setResetFeedback('');
    try {
      await apiFetch(`/api/users/${resetUser.id}/set-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: directPassword }),
      });
      setDirectPassword('');
      setResetFeedback('Senha redefinida com sucesso! Todas as sessões anteriores foram encerradas.');
    } catch (err) {
      setResetFeedback(err instanceof Error ? err.message : 'Erro ao definir senha.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Painel Administrativo de Usuários</h1>
          <p className="text-sm text-slate-500">
            Somente o DONO acessa este painel. Crie, edite, desative, exclua usuários e defina as unidades de cada instrutor.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-[#C89F4D] px-4 py-2.5 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
        >
          <UserPlus className="h-4 w-4" />
          Novo Usuário
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3">Unidade(s)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Carregando usuários...
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{u.name}</div>
                        {u.specialty && <div className="text-xs text-slate-500">{u.specialty}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{u.email}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            u.role === 'DONO'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          }`}
                        >
                          <ShieldCheck className="h-3 w-3" />
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {u.role === 'DONO' ? (
                            <span className="text-xs font-medium text-slate-700">
                              Todas (Lafaiete + Monsenhor)
                            </span>
                          ) : (
                            u.units.map((unit) => <UnitBadge key={unit} unit={unit} />)
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                            u.active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {u.active ? 'Ativo' : 'Inativo'}
                        </span>
                        {u.hasPendingResetRequest && (
                          <span className="ml-1.5 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                            Redefinição pendente
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setResetUser(u);
                              setGeneratedCode(null);
                              setDirectPassword('');
                              setResetFeedback('');
                            }}
                            title="Redefinir senha / Gerar código"
                            className="rounded-lg border border-amber-200 bg-amber-50 p-1.5 text-amber-800 hover:bg-amber-100"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title="Editar usuário"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(u)}
                                title={u.active ? 'Desativar usuário' : 'Ativar usuário'}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <Power className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(u)}
                                title="Excluir usuário"
                                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit User Modal */}
      <Modal
        open={modalOpen}
        title={editingUser ? 'Editar Usuário' : 'Criar Novo Usuário'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nome</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                required
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {!editingUser && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Senha inicial (mín. 8 caracteres)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Perfil</label>
              <select
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="INSTRUTOR">INSTRUTOR</option>
                <option value="DONO">DONO</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Especialidade</label>
              <input
                type="text"
                value={formSpecialty}
                onChange={(e) => setFormSpecialty(e.target.value)}
                placeholder="Ex: Pilates Clínico"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {formRole === 'INSTRUTOR' ? (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Unidades liberadas para este instrutor
              </label>
              <div className="flex gap-4">
                {(['LAFAIETE', 'MONSENHOR'] as const).map((unit) => (
                  <label key={unit} className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={formUnits.includes(unit)}
                      onChange={() => toggleUnit(unit)}
                      className="rounded border-slate-300 text-[#B48832]"
                    />
                    {UNIT_LABELS[unit]}
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              Usuários com perfil DONO possuem acesso total às unidades Lafaiete e Monsenhor.
            </p>
          )}

          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={formActive}
              onChange={(e) => setFormActive(e.target.checked)}
              className="rounded border-slate-300 text-[#B48832]"
            />
            Usuário ativo
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#C89F4D] px-4 py-2 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
            >
              {saving ? 'Salvando...' : 'Salvar Usuário'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password / Code Modal */}
      <Modal
        open={Boolean(resetUser)}
        title={`Redefinir Senha — ${resetUser?.name ?? ''}`}
        onClose={() => setResetUser(null)}
      >
        <div className="space-y-5">
          {resetFeedback && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">
              {resetFeedback}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <h4 className="text-sm font-semibold text-slate-900">
              Opção 1: Gerar código único de redefinição (15 min)
            </h4>
            <p className="text-xs text-slate-600">
              O usuário usa este código na tela de login (&quot;Esqueci minha senha&quot;) para escolher uma nova senha.
            </p>
            <button
              type="button"
              onClick={() => void handleGenerateResetCode()}
              className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Gerar código de redefinição
            </button>
            {generatedCode && (
              <div className="rounded-lg bg-white border border-amber-300 p-3 text-center">
                <p className="text-xs text-slate-500">Código gerado (uso único):</p>
                <p className="text-xl font-mono font-bold tracking-widest text-slate-900 mt-1">
                  {generatedCode}
                </p>
              </div>
            )}
          </div>

          <form onSubmit={handleSetPasswordDirectly} className="rounded-xl border border-slate-200 p-4 space-y-3">
            <h4 className="text-sm font-semibold text-slate-900">
              Opção 2: Definir nova senha diretamente
            </h4>
            <input
              type="password"
              required
              minLength={8}
              value={directPassword}
              onChange={(e) => setDirectPassword(e.target.value)}
              placeholder="Nova senha (mín. 8 caracteres)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#C89F4D] px-3.5 py-2 text-xs font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
            >
              Salvar nova senha agora
            </button>
          </form>
        </div>
      </Modal>
    </div>
  );
}

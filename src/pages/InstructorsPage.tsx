import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserCog, UsersRound } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { UnitBadge } from '../components/StatusBadge';
import type { SystemUser } from '../types';

export function InstructorsPage() {
  const { selectedUnit } = useAuth();
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ users: SystemUser[] }>('/api/users');
      setUsers(res.users.filter((u) => u.role === 'INSTRUTOR'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar instrutores.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered =
    selectedUnit === 'ALL' ? users : users.filter((u) => u.units.includes(selectedUnit));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Instrutores</h1>
          <p className="text-sm text-slate-500">
            Equipe técnica vinculada às unidades Lafaiete e Monsenhor.
          </p>
        </div>
        <Link
          to="/usuarios"
          className="inline-flex items-center gap-2 rounded-xl bg-[#C89F4D] px-4 py-2.5 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
        >
          <UserCog className="h-4 w-4" />
          Gerenciar Permissões e Unidades
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((inst) => (
          <div
            key={inst.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FAF3E1] text-[#9E7524]">
                  <UsersRound className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900">{inst.name}</h3>
                  <p className="text-xs text-slate-500">{inst.specialty || 'Fisioterapia / Pilates'}</p>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  inst.active
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {inst.active ? 'Ativo' : 'Inativo'}
              </span>
            </div>

            <p className="text-xs text-slate-500">{inst.email}</p>

            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-xs text-slate-500 mr-1">Unidades liberadas:</span>
              {inst.units.map((u) => (
                <UnitBadge key={u} unit={u} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

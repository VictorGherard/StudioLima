import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

export function AccessDeniedPage() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Acesso Restrito</h1>
        <p className="mt-2 text-sm text-slate-600">
          Seu perfil de acesso não possui permissão para visualizar ou gerenciar esta área. As regras de segurança são aplicadas no servidor e no banco de dados.
        </p>
        <Link
          to="/agenda"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-[#C89F4D] px-5 py-2.5 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
        >
          Voltar para a Agenda
        </Link>
      </div>
    </div>
  );
}

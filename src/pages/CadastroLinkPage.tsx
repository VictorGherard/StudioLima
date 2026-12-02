import { useState } from 'react';
import { Check, Copy, ExternalLink, Link2, QrCode, Users } from 'lucide-react';

export function CadastroLinkPage() {
  const link = `${window.location.origin}/cadastro`;
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Link de Auto-cadastro</h1>
        <p className="text-sm text-slate-500">
          Compartilhe este link com seus pacientes para que eles preencham o próprio cadastro.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2 text-slate-700">
          <Link2 className="h-5 w-5 text-[#B48832]" />
          <h2 className="text-sm font-semibold">Link público de cadastro</h2>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            readOnly
            value={link}
            className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 font-mono"
          />
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C89F4D] px-4 py-2.5 text-sm font-semibold text-[#141312] font-semibold hover:bg-[#B48C3B]"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copiado!' : 'Copiar link'}
          </button>
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-4 w-4" />
            Abrir
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
              <Users className="h-3.5 w-3.5 text-[#B48832]" />
              Preenchimento próprio
            </div>
            <p className="text-[11px] text-slate-500">
              O paciente informa nome, contato e unidade.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
              <QrCode className="h-3.5 w-3.5 text-[#B48832]" />
              Envie por WhatsApp
            </div>
            <p className="text-[11px] text-slate-500">
              Cole o link na conversa ou transforme em QR Code para impressão.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
              <Check className="h-3.5 w-3.5 text-[#B48832]" />
              Entra na fila
            </div>
            <p className="text-[11px] text-slate-500">
              O cadastro aparece na aba Clientes como pendente (inativo) para aprovação.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
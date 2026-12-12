import React, { useState } from 'react';
import { Check, Copy, Smartphone, X } from 'lucide-react';
import type { PaymentLinkPayload } from '../utils/shareLinks';
import { formatMoney } from '../utils/currency';

interface PaymentConfirmModalProps {
  payload: PaymentLinkPayload | null;
  onClose: () => void;
  onConfirmPaid: (payload: PaymentLinkPayload) => void;
}

export const PaymentConfirmModal: React.FC<PaymentConfirmModalProps> = ({
  payload,
  onClose,
  onConfirmPaid,
}) => {
  const [copied, setCopied] = useState(false);

  if (!payload) return null;

  const handleCopy = () => {
    if (!payload.toPhone) return;
    navigator.clipboard?.writeText(payload.toPhone);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pay-link-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <h2 id="pay-link-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Enlace de pago rápido
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar enlace de pago"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Grupo: <span className="font-medium text-slate-900 dark:text-slate-100">{payload.groupName}</span>
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {payload.fromName} debe abonar a {payload.toName}:
          </p>
          <p className="text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(payload.amount, payload.currency)}
          </p>
        </div>

        {payload.toPhone && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>Bizum a {payload.toName}:</span>
              <span className="font-mono font-semibold">{payload.toPhone}</span>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 flex items-center gap-1 hover:underline"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => onConfirmPaid(payload)}
            className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
          >
            Ya hice el Bizum (Confirmar)
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Check, Copy, Smartphone, X } from 'lucide-react';
import type { CurrencyCode, Group, PaymentMethod, Settlement } from '../types/finance';
import { CURRENCY_LIST } from '../utils/currency';

interface SettlementModalProps {
  isOpen: boolean;
  group: Group;
  initialFromId?: string;
  initialToId?: string;
  initialAmount?: number;
  onClose: () => void;
  onSave: (settlement: Settlement) => void;
}

export const SettlementModal: React.FC<SettlementModalProps> = ({
  isOpen,
  group,
  initialFromId,
  initialToId,
  initialAmount,
  onClose,
  onSave,
}) => {
  const [fromId, setFromId] = useState(initialFromId ?? group.members[1]?.id ?? group.members[0]?.id ?? '');
  const [toId, setToId] = useState(initialToId ?? group.members[0]?.id ?? '');
  const [amount, setAmount] = useState(initialAmount ? initialAmount.toFixed(2) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(group.currency);
  const [method, setMethod] = useState<PaymentMethod>('bizum');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFromId(initialFromId ?? group.members[1]?.id ?? group.members[0]?.id ?? '');
      setToId(initialToId ?? group.members[0]?.id ?? '');
      setAmount(initialAmount ? initialAmount.toFixed(2) : '');
      setCurrency(group.currency);
      setMethod('bizum');
      setDate(new Date().toISOString().slice(0, 10));
      setNote('');
      setError(null);
    }
  }, [isOpen, initialFromId, initialToId, initialAmount, group]);

  if (!isOpen) return null;

  const recipient = group.members.find((m) => m.id === toId);

  const handleCopyPhone = () => {
    if (!recipient?.phone) return;
    navigator.clipboard?.writeText(recipient.phone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(amount.replace(',', '.'));
    if (fromId === toId) {
      setError('Quien paga y quien recibe deben ser personas distintas.');
      return;
    }
    if (Number.isNaN(numeric) || numeric <= 0) {
      setError('Introduce un importe válido mayor que 0.');
      return;
    }

    onSave({
      id: `stl-${Date.now()}`,
      groupId: group.id,
      fromId,
      toId,
      amount: numeric,
      currency,
      method,
      date,
      note: note.trim() || `${method === 'bizum' ? 'Bizum' : method === 'transfer' ? 'Transferencia' : 'Efectivo'} registrado`,
      createdAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settlement-modal-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="settlement-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Anotar Bizum o pago
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de Bizum"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="stl-from"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Quien envía el dinero
              </label>
              <select
                id="stl-from"
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              >
                {group.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="stl-to"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Quien recibe el dinero
              </label>
              <select
                id="stl-to"
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              >
                {group.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {method === 'bizum' && recipient?.phone && (
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>Bizum de {recipient.name}:</span>
                <span className="font-mono font-semibold">{recipient.phone}</span>
              </div>
              <button
                type="button"
                onClick={handleCopyPhone}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 flex items-center gap-1 hover:underline"
              >
                {copiedPhone ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedPhone ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label
                htmlFor="stl-amount"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Importe
              </label>
              <input
                id="stl-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="stl-currency"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Moneda
              </label>
              <select
                id="stl-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Método de pago
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'bizum', label: 'Bizum' },
                  { id: 'transfer', label: 'Transferencia' },
                  { id: 'cash', label: 'Efectivo' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                    method === m.id
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="stl-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Fecha
              </label>
              <input
                id="stl-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="stl-note"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Nota (opcional)
              </label>
              <input
                id="stl-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. Cena viernes"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
            >
              Confirmar cobro / pago
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

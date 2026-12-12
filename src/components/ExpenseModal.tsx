import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Gift, Loader2, Receipt, X } from 'lucide-react';
import type { CategoryId, CurrencyCode, Expense, Group, SplitMode } from '../types/finance';
import { calculateExpenseShares } from '../utils/calculations';
import { CATEGORY_LIST } from '../utils/categories';
import { convertCurrency, CURRENCY_LIST, formatMoney } from '../utils/currency';
import { recognizeReceiptImage } from '../utils/receiptOcr';

interface ExpenseModalProps {
  isOpen: boolean;
  group: Group;
  editingExpense?: Expense | null;
  onClose: () => void;
  onSave: (expense: Expense) => void;
}

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
  isOpen,
  group,
  editingExpense,
  onClose,
  onSave,
}) => {
  const defaultPayer =
    group.members.find((m) => m.isCurrentUser)?.id ?? group.members[0]?.id ?? '';

  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(group.currency);
  const [category, setCategory] = useState<CategoryId>('bares');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidById, setPaidById] = useState(defaultPayer);
  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [participantIds, setParticipantIds] = useState<string[]>(
    group.members.map((m) => m.id)
  );
  const [exactStrs, setExactStrs] = useState<Record<string, string>>({});
  const [fixedStrs, setFixedStrs] = useState<Record<string, string>>({});
  const [isGift, setIsGift] = useState(false);
  const [giftForId, setGiftForId] = useState('');
  const [notes, setNotes] = useState('');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrCandidates, setOcrCandidates] = useState<number[]>([]);
  const [ocrRawText, setOcrRawText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmountStr(String(editingExpense.amount));
      setCurrency(editingExpense.currency);
      setCategory(editingExpense.category);
      setDate(editingExpense.date);
      setPaidById(editingExpense.paidById);
      setSplitMode(editingExpense.splitMode);
      setParticipantIds(editingExpense.participantIds);
      const exactInit: Record<string, string> = {};
      for (const [k, v] of Object.entries(editingExpense.shares)) {
        exactInit[k] = String(v);
      }
      setExactStrs(exactInit);
      const fixedInit: Record<string, string> = {};
      if (editingExpense.fixedAmounts) {
        for (const [k, v] of Object.entries(editingExpense.fixedAmounts)) {
          fixedInit[k] = String(v);
        }
      }
      setFixedStrs(fixedInit);
      setIsGift(Boolean(editingExpense.isGift));
      setGiftForId(editingExpense.giftForId ?? '');
      setNotes(editingExpense.notes ?? '');
      setOcrRawText(editingExpense.receiptText ?? '');
    } else {
      setTitle('');
      setAmountStr('');
      setCurrency(group.currency);
      setCategory('bares');
      setDate(new Date().toISOString().slice(0, 10));
      setPaidById(defaultPayer);
      setSplitMode('equal');
      setParticipantIds(group.members.map((m) => m.id));
      setExactStrs({});
      setFixedStrs({});
      setIsGift(false);
      setGiftForId('');
      setNotes('');
      setOcrRawText('');
    }
    setOcrCandidates([]);
    setError(null);
  }, [isOpen, editingExpense, group, defaultPayer]);

  const parsedAmount = useMemo(() => {
    const num = parseFloat(amountStr.replace(',', '.'));
    return Number.isNaN(num) ? 0 : num;
  }, [amountStr]);

  const amountInGroupCurrency = useMemo(() => {
    if (parsedAmount <= 0) return 0;
    return convertCurrency(parsedAmount, currency, group.currency);
  }, [parsedAmount, currency, group.currency]);

  const effectiveParticipants = useMemo(() => {
    let list = participantIds;
    if (isGift && giftForId) {
      list = list.filter((id) => id !== giftForId);
    }
    if (splitMode === 'for_other') {
      const others = list.filter((id) => id !== paidById);
      if (others.length > 0) return others;
    }
    return list;
  }, [participantIds, isGift, giftForId, splitMode, paidById]);

  const previewShares = useMemo(() => {
    const exactNums: Record<string, number> = {};
    for (const [k, v] of Object.entries(exactStrs)) {
      const n = parseFloat(v.replace(',', '.'));
      if (!Number.isNaN(n) && n >= 0) exactNums[k] = n;
    }
    const fixedNums: Record<string, number> = {};
    for (const [k, v] of Object.entries(fixedStrs)) {
      const n = parseFloat(v.replace(',', '.'));
      if (!Number.isNaN(n) && n > 0) fixedNums[k] = n;
    }
    return calculateExpenseShares({
      totalAmount: amountInGroupCurrency,
      splitMode,
      participantIds: effectiveParticipants,
      paidById,
      exactAmounts: exactNums,
      fixedAmounts: fixedNums,
    });
  }, [amountInGroupCurrency, splitMode, effectiveParticipants, paidById, exactStrs, fixedStrs]);

  if (!isOpen) return null;

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setOcrLoading(true);
    setOcrProgress(0);
    try {
      const result = await recognizeReceiptImage(file, (p) => setOcrProgress(p));
      setOcrRawText(result.rawText);
      setOcrCandidates(result.candidates);
      if (result.total !== null) {
        setAmountStr(result.total.toFixed(2));
        if (!title.trim()) {
          setTitle('Ticket escaneado');
        }
      } else {
        setError('No se pudo detectar un total claro en la imagen. Puedes introducirlo a mano.');
      }
    } catch {
      setError('Error al leer la foto del ticket. Introduce el importe manualmente.');
    } finally {
      setOcrLoading(false);
    }
  };

  const toggleParticipant = (id: string) => {
    setParticipantIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Introduce un concepto para el gasto.');
      return;
    }
    if (parsedAmount <= 0) {
      setError('Introduce un importe válido mayor que 0.');
      return;
    }
    if (effectiveParticipants.length === 0) {
      setError('Selecciona al menos una persona involucrada.');
      return;
    }

    if (splitMode === 'exact') {
      const sumExact = Object.values(previewShares).reduce((a, b) => a + b, 0);
      if (Math.abs(sumExact - amountInGroupCurrency) > 0.05) {
        setError(
          `La suma de importes (${formatMoney(sumExact, group.currency)}) no coincide con el total (${formatMoney(amountInGroupCurrency, group.currency)}).`
        );
        return;
      }
    }

    if (splitMode === 'fixed_plus_equal') {
      const fixedSum = effectiveParticipants.reduce((acc, id) => {
        const val = parseFloat((fixedStrs[id] ?? '0').replace(',', '.'));
        return acc + (Number.isNaN(val) ? 0 : Math.max(0, val));
      }, 0);
      if (fixedSum > amountInGroupCurrency + 0.01) {
        setError('Las partes fijas superan el importe total del gasto.');
        return;
      }
    }

    if (isGift && !giftForId) {
      setError('En Modo Regalo debes indicar quién es la persona regalada.');
      return;
    }

    const fixedAmounts: Record<string, number> = {};
    if (splitMode === 'fixed_plus_equal') {
      for (const id of effectiveParticipants) {
        const val = parseFloat((fixedStrs[id] ?? '0').replace(',', '.'));
        if (!Number.isNaN(val) && val > 0) {
          fixedAmounts[id] = val;
        }
      }
    }

    onSave({
      id: editingExpense?.id ?? `exp-${Date.now()}`,
      groupId: group.id,
      title: title.trim(),
      amount: parsedAmount,
      currency,
      amountInGroupCurrency,
      category,
      date,
      paidById,
      splitMode,
      participantIds: effectiveParticipants,
      shares: previewShares,
      fixedAmounts: Object.keys(fixedAmounts).length > 0 ? fixedAmounts : undefined,
      isGift,
      giftForId: isGift ? giftForId : undefined,
      notes: notes.trim() || undefined,
      receiptText: ocrRawText || undefined,
      createdAt: editingExpense?.createdAt ?? new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 id="expense-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {editingExpense ? 'Editar gasto' : 'Nuevo gasto compartido'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grupo: {group.name} · Moneda base {group.currency}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de gasto"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Receipt OCR & Manual Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-6">
              <label
                htmlFor="exp-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Concepto
              </label>
              <input
                id="exp-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Cena tapas, Taxi, Factura luz..."
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="exp-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Importe total
              </label>
              <input
                id="exp-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="exp-currency"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Moneda
              </label>
              <select
                id="exp-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {currency !== group.currency && parsedAmount > 0 && (
            <p className="text-xs text-teal-700 dark:text-teal-400 font-mono">
              Equivalente en moneda del grupo: {formatMoney(amountInGroupCurrency, group.currency)}
            </p>
          )}

          {/* Receipt photo upload (Tesseract OCR) */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2.5">
              <Receipt className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <div className="text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Foto del ticket (OCR local)
                </span>
                <p className="text-slate-500 dark:text-slate-400">
                  Sube o fotografía el ticket para detectar el total automáticamente.
                </p>
              </div>
            </div>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
              {ocrLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Leyendo {ocrProgress}%
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5" />
                  Escanear ticket
                </>
              )}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleReceiptUpload}
                className="sr-only"
                disabled={ocrLoading}
              />
            </label>
          </div>

          {ocrCandidates.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Importes detectados:</span>
              {ocrCandidates.map((cand) => (
                <button
                  key={cand}
                  type="button"
                  onClick={() => setAmountStr(cand.toFixed(2))}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 font-mono hover:border-teal-600 text-slate-800 dark:text-slate-200"
                >
                  {formatMoney(cand, currency)}
                </button>
              ))}
            </div>
          )}

          {/* Category, Date, Payer */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="exp-category"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Categoría
              </label>
              <select
                id="exp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              >
                {CATEGORY_LIST.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="exp-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Fecha
              </label>
              <input
                id="exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="exp-payer"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Pagado por
              </label>
              <select
                id="exp-payer"
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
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

          {/* 4 Split Modes */}
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Modalidad de reparto
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'equal', label: 'A escote (igual)' },
                  { id: 'exact', label: 'Cada uno lo suyo' },
                  { id: 'fixed_plus_equal', label: 'Fijo + resto igual' },
                  { id: 'for_other', label: 'Pagar por otro' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setSplitMode(mode.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    splitMode === mode.id
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          {/* Participants & Share inputs */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {splitMode === 'for_other'
                  ? '¿Por quién se paga este gasto?'
                  : 'Personas involucradas en este gasto'}
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setParticipantIds(group.members.map((m) => m.id))}
                  className="text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Todos
                </button>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <button
                  type="button"
                  onClick={() => setParticipantIds([])}
                  className="text-slate-500 hover:underline"
                >
                  Ninguno
                </button>
                {group.families.map((fam) => (
                  <React.Fragment key={fam.id}>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        setParticipantIds((prev) =>
                          Array.from(new Set([...prev, ...fam.memberIds]))
                        )
                      }
                      className="text-teal-700 dark:text-teal-400 hover:underline"
                    >
                      +{fam.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {group.members.map((m) => {
                const isGiftTarget = isGift && giftForId === m.id;
                const isDisabledForOther = splitMode === 'for_other' && m.id === paidById;
                const checked = effectiveParticipants.includes(m.id);
                const computedShare = previewShares[m.id] ?? 0;

                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                  >
                    <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isGiftTarget || isDisabledForOther}
                        onChange={() => toggleParticipant(m.id)}
                        className="w-4 h-4 accent-teal-700 rounded"
                      />
                      <span className="truncate text-slate-800 dark:text-slate-200">
                        {m.name}
                      </span>
                      {isGiftTarget && (
                        <span className="text-xs text-pink-600 dark:text-pink-400">
                          (Persona regalada)
                        </span>
                      )}
                      {isDisabledForOther && (
                        <span className="text-xs text-slate-400">(Pagador)</span>
                      )}
                    </label>

                    {splitMode === 'exact' && checked && (
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Importe exacto de ${m.name}`}
                        value={exactStrs[m.id] ?? ''}
                        onChange={(e) =>
                          setExactStrs((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        placeholder="0.00"
                        className="w-24 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono text-xs"
                      />
                    )}

                    {splitMode === 'fixed_plus_equal' && checked && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label={`Aporte fijo de ${m.name}`}
                          value={fixedStrs[m.id] ?? ''}
                          onChange={(e) =>
                            setFixedStrs((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="Fijo (opcional)"
                          className="w-28 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono text-xs"
                        />
                        <span className="font-mono text-xs text-slate-500 w-20 text-right tabular-nums">
                          {formatMoney(computedShare, group.currency)}
                        </span>
                      </div>
                    )}

                    {(splitMode === 'equal' || splitMode === 'for_other') && (
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {checked ? formatMoney(computedShare, group.currency) : '—'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gift Mode & Notes */}
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isGift}
                onChange={(e) => {
                  setIsGift(e.target.checked);
                  if (e.target.checked && !giftForId) {
                    const candidate = group.members.find((m) => m.id !== paidById);
                    if (candidate) setGiftForId(candidate.id);
                  }
                }}
                className="w-4 h-4 accent-teal-700 rounded"
              />
              <Gift className="w-4 h-4 text-pink-600 dark:text-pink-400" />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Modo Regalo (ocultar gasto a la persona regalada)
              </span>
            </label>

            {isGift && (
              <div>
                <label
                  htmlFor="exp-gift-for"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  ¿Para quién es el regalo?
                </label>
                <select
                  id="exp-gift-for"
                  value={giftForId}
                  onChange={(e) => setGiftForId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
                >
                  {group.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
            >
              {editingExpense ? 'Guardar cambios' : 'Añadir gasto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

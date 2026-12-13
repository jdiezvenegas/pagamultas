import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, QrCode, ScanLine, UserPlus, Users, X } from 'lucide-react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import type { CategoryId, Expense, Group, Member, QuickQrSession } from '../types/finance';
import { calculateExpenseShares } from '../utils/calculations';
import { CATEGORY_LIST } from '../utils/categories';
import { formatMoney } from '../utils/currency';
import { resolveShareOrigin } from '../utils/serverUrl';
import { decodeQrJoinToken, encodeQrJoinUrl } from '../utils/shareLinks';

interface QrSplitModalProps {
  isOpen: boolean;
  group: Group;
  publicServerUrl?: string;
  incomingSession?: QuickQrSession | null;
  onClose: () => void;
  onAddManualMember: (name: string, phone?: string) => Member;
  onSaveSplitExpense: (expense: Expense) => void;
}

export const QrSplitModal: React.FC<QrSplitModalProps> = ({
  isOpen,
  group,
  publicServerUrl,
  incomingSession,
  onClose,
  onAddManualMember,
  onSaveSplitExpense,
}) => {
  const host = group.members.find((m) => m.isCurrentUser) ?? group.members[0];

  const [title, setTitle] = useState(incomingSession?.title ?? 'Cuenta de bar en mesa');
  const [amountStr, setAmountStr] = useState(
    incomingSession ? String(incomingSession.amount) : '40'
  );
  const [category, setCategory] = useState<CategoryId>(incomingSession?.category ?? 'bares');
  const [paidById, setPaidById] = useState(incomingSession?.hostId ?? host?.id ?? '');
  const [participantIds, setParticipantIds] = useState<string[]>(
    incomingSession?.participantIds ?? group.members.map((m) => m.id)
  );
  const [newFriendName, setNewFriendName] = useState('');
  const [newFriendPhone, setNewFriendPhone] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [scanInput, setScanInput] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (incomingSession) {
      setTitle(incomingSession.title);
      setAmountStr(String(incomingSession.amount));
      setCategory(incomingSession.category);
      setPaidById(incomingSession.hostId);
      setParticipantIds(incomingSession.participantIds);
    } else {
      setParticipantIds(group.members.map((m) => m.id));
      setPaidById(host?.id ?? '');
    }
    setScanError(null);
  }, [isOpen, incomingSession, group.id]);

  const numericAmount = useMemo(() => {
    const n = parseFloat(amountStr.replace(',', '.'));
    return Number.isNaN(n) ? 0 : Math.max(0, n);
  }, [amountStr]);

  const sessionPayload: QuickQrSession = useMemo(
    () => ({
      id: incomingSession?.id ?? `qr-${group.id}`,
      title: title.trim() || 'Cuenta compartida',
      groupId: group.id,
      hostId: paidById,
      amount: numericAmount,
      currency: group.currency,
      category,
      participantIds,
      createdAt: new Date().toISOString(),
    }),
    [incomingSession?.id, group.id, group.currency, title, paidById, numericAmount, category, participantIds]
  );

  const shareOrigin = useMemo(
    () => resolveShareOrigin(publicServerUrl),
    [publicServerUrl]
  );

  const shareUrl = useMemo(
    () => encodeQrJoinUrl(sessionPayload, shareOrigin),
    [sessionPayload, shareOrigin]
  );

  useEffect(() => {
    if (!isOpen) return;
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [isOpen, shareUrl]);

  if (!isOpen) return null;

  const perPersonShare =
    participantIds.length > 0 && numericAmount > 0
      ? numericAmount / participantIds.length
      : 0;

  const handleToggleParticipant = (id: string) => {
    setParticipantIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const handleAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFriendName.trim();
    const cleanPhone = newFriendPhone.trim();
    if (!clean) return;
    const created = onAddManualMember(clean, cleanPhone || undefined);
    setParticipantIds((prev) => Array.from(new Set([...prev, created.id])));
    setNewFriendName('');
    setNewFriendPhone('');
  };

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleDecodeLink = () => {
    setScanError(null);
    const decoded = decodeQrJoinToken(scanInput);
    if (!decoded) {
      setScanError('El código o enlace QR no es válido.');
      return;
    }
    setTitle(decoded.title);
    setAmountStr(String(decoded.amount));
    setCategory(decoded.category);
    setParticipantIds(decoded.participantIds);
    setScanInput('');
  };

  const handleQrImageScan = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);
        if (code?.data) {
          const decoded = decodeQrJoinToken(code.data);
          if (decoded) {
            setTitle(decoded.title);
            setAmountStr(String(decoded.amount));
            setCategory(decoded.category);
            setParticipantIds(decoded.participantIds);
          } else {
            setScanError('QR detectado, pero no pertenece a una cuenta de CuotaClara.');
          }
        } else {
          setScanError('No se detectó ningún código QR en la imagen.');
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmSplit = () => {
    if (numericAmount <= 0 || participantIds.length === 0) {
      setScanError('Indica un importe mayor que 0 y al menos una persona.');
      return;
    }
    const shares = calculateExpenseShares({
      totalAmount: numericAmount,
      splitMode: 'equal',
      participantIds,
      paidById,
    });
    onSaveSplitExpense({
      id: `exp-qr-${Date.now()}`,
      groupId: group.id,
      title: title.trim() || 'Cuenta QR compartida',
      amount: numericAmount,
      currency: group.currency,
      amountInGroupCurrency: numericAmount,
      category,
      date: new Date().toISOString().slice(0, 10),
      paidById,
      splitMode: 'equal',
      participantIds,
      shares,
      notes: `Reparto por QR a partes iguales (${participantIds.length} personas)`,
      createdAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h2 id="qr-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Cuenta rápida por QR (Bar / Mesa)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Escanead el QR para uniros al reparto a partes iguales o ajustad los asistentes a mano.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana QR"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left: QR Code & Join Scanner */}
          <div className="md:col-span-5 flex flex-col items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-4">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Código QR para unirse a la cuenta compartida"
                className="w-48 h-48 rounded-lg border border-slate-200 bg-white p-2"
              />
            ) : (
              <div className="w-48 h-48 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs text-slate-500">
                Generando QR...
              </div>
            )}

            <div className="text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Por defecto a partes iguales
              </p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {formatMoney(perPersonShare, group.currency)} / persona
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyUrl}
              className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Enlace copiado' : 'Copiar enlace de invitación'}
            </button>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center break-all">
              URL QR: <span className="font-mono">{shareOrigin}</span>
            </p>

            <div className="w-full pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
              <label className="cursor-pointer w-full py-2 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 hover:border-teal-600">
                <ScanLine className="w-3.5 h-3.5" />
                Escanear foto de otro QR
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleQrImageScan}
                  className="sr-only"
                />
              </label>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  aria-label="Pegar enlace QR recibido"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="Pegar enlace ?join=..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <button
                  type="button"
                  onClick={handleDecodeLink}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 text-xs font-medium"
                >
                  Unirse
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Session Controls & Manual Add/Remove */}
          <div className="md:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="qr-title"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Concepto de la cuenta
                </label>
                <input
                  id="qr-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="qr-amount"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Importe total ({group.currency})
                </label>
                <input
                  id="qr-amount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="qr-payer"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Quien paga en caja
                </label>
                <select
                  id="qr-payer"
                  value={paidById}
                  onChange={(e) => setPaidById(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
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
                  htmlFor="qr-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Categoría
                </label>
                <select
                  id="qr-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CategoryId)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {CATEGORY_LIST.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Personas en esta cuenta ({participantIds.length})
                </span>
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setParticipantIds(group.members.map((m) => m.id))}
                    className="text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setParticipantIds([])}
                    className="text-slate-500 hover:underline"
                  >
                    Limpiar
                  </button>
                </div>
              </div>

              <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {group.members.map((m) => {
                  const included = participantIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className="flex items-center justify-between px-3 py-2 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={included}
                          onChange={() => handleToggleParticipant(m.id)}
                          className="w-4 h-4 accent-teal-700 rounded"
                        />
                        <span className="text-slate-800 dark:text-slate-200">{m.name}</span>
                      </span>
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {included ? formatMoney(perPersonShare, group.currency) : '—'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Add person manually (Name + Phone) */}
            <form onSubmit={handleAddFriend} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                aria-label="Añadir nueva persona a mano"
                value={newFriendName}
                onChange={(e) => setNewFriendName(e.target.value)}
                placeholder="Nombre (ej. Javier)"
                className="sm:col-span-5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="tel"
                aria-label="Teléfono de la persona"
                value={newFriendPhone}
                onChange={(e) => setNewFriendPhone(e.target.value)}
                placeholder="Teléfono (opcional)"
                className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
              <button
                type="submit"
                className="sm:col-span-3 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Añadir
              </button>
            </form>

            {scanError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {scanError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={handleConfirmSplit}
                className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
              >
                Guardar cuenta en el grupo
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

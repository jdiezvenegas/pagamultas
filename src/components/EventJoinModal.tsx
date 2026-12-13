import React, { useEffect, useState } from 'react';
import { CheckCircle2, Phone, QrCode, User, X } from 'lucide-react';
import QRCode from 'qrcode';
import { registerEventAttendee } from '../services/storage';
import type { QuickQrSession } from '../types/finance';
import { formatMoney } from '../utils/currency';
import { resolveShareOrigin } from '../utils/serverUrl';
import { encodeAttendeeCheckinUrl } from '../utils/shareLinks';

interface EventJoinModalProps {
  session: QuickQrSession | null;
  publicServerUrl: string;
  initialName?: string;
  initialPhone?: string;
  onClose: () => void;
  onJoinedLocally: (params: {
    session: QuickQrSession;
    name: string;
    phone: string;
  }) => void;
}

export const EventJoinModal: React.FC<EventJoinModalProps> = ({
  session,
  publicServerUrl,
  initialName = '',
  initialPhone = '',
  onClose,
  onJoinedLocally,
}) => {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState(false);
  const [serverSynced, setServerSynced] = useState(false);
  const [checkinQrUrl, setCheckinQrUrl] = useState('');
  const [checkinLink, setCheckinLink] = useState('');

  useEffect(() => {
    if (!session) return;
    setName(initialName);
    setPhone(initialPhone);
    setError(null);
    setRegistered(false);
    setServerSynced(false);
    setCheckinQrUrl('');
    setCheckinLink('');
  }, [session?.id, initialName, initialPhone]);

  if (!session) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const digits = cleanPhone.replace(/[^0-9]/g, '');

    if (cleanName.length < 2) {
      setError('Introduce tu nombre para registrarte en el evento.');
      return;
    }
    if (cleanPhone && digits.length < 9) {
      setError('Si indicas teléfono, introduce un número válido (mínimo 9 dígitos).');
      return;
    }

    setError(null);
    setSubmitting(true);
    let synced = false;
    try {
      await registerEventAttendee({
        eventId: session.id,
        name: cleanName,
        phone: cleanPhone || undefined,
        baseUrl: publicServerUrl,
      });
      synced = true;
    } catch {
      synced = false;
    } finally {
      setSubmitting(false);
    }

    const origin = resolveShareOrigin(publicServerUrl);
    const link = encodeAttendeeCheckinUrl(
      {
        eventId: session.id,
        name: cleanName,
        ...(cleanPhone ? { phone: cleanPhone } : {}),
      },
      origin
    );
    setCheckinLink(link);
    QRCode.toDataURL(link, {
      width: 200,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setCheckinQrUrl(url))
      .catch(() => setCheckinQrUrl(''));

    onJoinedLocally({
      session,
      name: cleanName,
      phone: cleanPhone,
    });
    setServerSynced(synced);
    setRegistered(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-join-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl my-8">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
            <div>
              <h2
                id="event-join-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Registrarse en el evento
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {session.groupName || session.title}
                {session.hostName ? ` · Organiza ${session.hostName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar registro del evento"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Concepto</p>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {session.title}
            </p>
          </div>
          {session.amount > 0 && (
            <div className="text-right">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total actual</p>
              <p className="text-sm font-semibold font-mono text-slate-900 dark:text-slate-100">
                {formatMoney(session.amount, session.currency)}
              </p>
            </div>
          )}
        </div>

        {!registered ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="join-event-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Tu nombre
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="join-event-name"
                  type="text"
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Laura"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="join-event-phone"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Tu teléfono (Bizum / WhatsApp)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="join-event-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej. 612345678"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {submitting ? 'Registrando...' : 'Registrarme en el evento'}
            </button>
          </form>
        ) : (
          <div className="space-y-4 text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ¡Registrado como {name.trim()}!
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {serverSynced
                  ? 'El organizador recibirá tus datos automáticamente en la lista del gasto.'
                  : 'El servidor no respondió; enseña este QR al organizador para añadirte al instante.'}
              </p>
            </div>

            {checkinQrUrl && (
              <div className="flex flex-col items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <img
                  src={checkinQrUrl}
                  alt="Código QR de confirmación de registro"
                  className="w-40 h-40 rounded-lg bg-white p-1.5"
                />
                {checkinLink && (
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(checkinLink)}
                    className="text-xs text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    Copiar código de registro (?checkin=)
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
            >
              Continuar en Pagamultas
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

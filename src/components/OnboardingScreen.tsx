import React, { useState } from 'react';
import { ArrowRight, Globe, Phone, ShieldCheck, User } from 'lucide-react';
import { normalizePublicServerUrl } from '../utils/serverUrl';

interface OnboardingScreenProps {
  initialName?: string;
  initialPhone?: string;
  initialPublicServerUrl?: string;
  requiresServerPasscode?: boolean;
  onComplete: (params: {
    name: string;
    phone: string;
    publicServerUrl: string;
    passcode?: string;
  }) => Promise<void> | void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  initialName = '',
  initialPhone = '',
  initialPublicServerUrl = '',
  requiresServerPasscode = false,
  onComplete,
}) => {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [serverUrl, setServerUrl] = useState(initialPublicServerUrl);
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const digits = cleanPhone.replace(/[^0-9]/g, '');
    const rawUrl = serverUrl.trim();
    const normalizedUrl = rawUrl ? normalizePublicServerUrl(rawUrl) : '';

    if (cleanName.length < 2) {
      setError('Introduce tu nombre (al menos 2 caracteres).');
      return;
    }
    if (digits.length < 9) {
      setError('Introduce un número de teléfono válido (al menos 9 dígitos) para Bizum y WhatsApp.');
      return;
    }
    if (rawUrl && !normalizedUrl) {
      setError('La dirección pública del servidor debe empezar por https:// o http://');
      return;
    }
    if (requiresServerPasscode && !passcode.trim()) {
      setError('Introduce la clave de acceso del servidor.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onComplete({
        name: cleanName,
        phone: cleanPhone,
        publicServerUrl: normalizedUrl,
        passcode: passcode.trim() || undefined,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar la sesión en el servidor.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-6 shadow-sm">
        <div className="flex items-center gap-3.5">
          <img
            src="/app-icon.png"
            alt="Icono de la aplicación"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display">
              CuotaClara
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Todos tus datos se quedan guardados únicamente en tu dispositivo.
            </p>
          </div>
        </div>

        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Configura tu perfil para empezar
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Usaremos tu nombre y teléfono en tus grupos, cobros por Bizum y enlaces de WhatsApp.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="onboarding-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Tu nombre
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="onboarding-name"
                type="text"
                autoFocus
                value={name}
                onChange={(e) => {
                  setError(null);
                  setName(e.target.value);
                }}
                placeholder="Ej. Miguel"
                className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="onboarding-phone"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Tu número de teléfono (Bizum / WhatsApp)
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="onboarding-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setError(null);
                  setPhone(e.target.value);
                }}
                placeholder="Ej. 612345678"
                className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="onboarding-server-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Dirección pública del servidor (opcional, para APK o QR remoto)
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="onboarding-server-url"
                type="url"
                value={serverUrl}
                onChange={(e) => {
                  setError(null);
                  setServerUrl(e.target.value);
                }}
                placeholder="https://cuentas.tudominio.com"
                className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          {requiresServerPasscode && (
            <div>
              <label
                htmlFor="onboarding-passcode"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Clave del servidor (SERVER_PASSCODE)
              </label>
              <input
                id="onboarding-passcode"
                type="password"
                value={passcode}
                onChange={(e) => {
                  setError(null);
                  setPasscode(e.target.value);
                }}
                placeholder="Introduce la clave para abrir sesión"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <span>{submitting ? 'Iniciando sesión...' : 'Entrar a la aplicación'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};

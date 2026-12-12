import React, { useState } from 'react';
import { Fingerprint, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { LockConfig } from '../types/finance';

interface LockScreenProps {
  config: LockConfig;
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ config, onUnlock }) => {
  const [pinInput, setPinInput] = useState('');
  const [patternInput, setPatternInput] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [biometricLoading, setBiometricLoading] = useState(false);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!config.pin || pinInput === config.pin) {
      setError(null);
      onUnlock();
    } else {
      setError('PIN o contraseña incorrectos.');
      setPinInput('');
    }
  };

  const handlePatternDotClick = (dotIndex: number) => {
    setError(null);
    if (patternInput.includes(dotIndex)) return;
    const next = [...patternInput, dotIndex];
    setPatternInput(next);

    if (config.pattern && next.length === config.pattern.length) {
      const matches = next.every((val, idx) => val === config.pattern?.[idx]);
      if (matches) {
        onUnlock();
      } else {
        setError('Patrón incorrecto. Inténtalo de nuevo.');
        setTimeout(() => setPatternInput([]), 400);
      }
    }
  };

  const handleBiometricUnlock = async () => {
    setError(null);
    setBiometricLoading(true);
    try {
      if (typeof window !== 'undefined' && window.PublicKeyCredential && config.biometricCredentialId) {
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);
        const rawId = Uint8Array.from(atob(config.biometricCredentialId), (c) => c.charCodeAt(0));
        await navigator.credentials.get({
          publicKey: {
            challenge,
            allowCredentials: [{ id: rawId, type: 'public-key' }],
            userVerification: 'preferred',
            timeout: 30000,
          },
        });
        onUnlock();
      } else {
        setError('Biometría no disponible en este navegador. Usa tu PIN alternativo.');
      }
    } catch {
      setError('No se completó la verificación biométrica.');
    } finally {
      setBiometricLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <img
            src="/app-icon.png"
            alt="Icono de la aplicación"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              CuotaClara bloqueada
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Verifica tu identidad para acceder a tus cuentas
            </p>
          </div>
        </div>

        {config.method === 'pin' && (
          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="unlock-pin"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Contraseña o PIN
              </label>
              <input
                id="unlock-pin"
                type="password"
                value={pinInput}
                onChange={(e) => {
                  setError(null);
                  setPinInput(e.target.value);
                }}
                placeholder="Introduce tu clave"
                autoFocus
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              Desbloquear
            </button>
          </form>
        )}

        {config.method === 'pattern' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Pulsa los puntos en el orden de tu patrón ({patternInput.length}/{config.pattern?.length ?? 4}):
            </p>
            <div className="grid grid-cols-3 gap-4 max-w-[220px] mx-auto py-2">
              {Array.from({ length: 9 }, (_, i) => {
                const order = patternInput.indexOf(i);
                const selected = order !== -1;
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Punto de patrón ${i + 1}`}
                    onClick={() => handlePatternDotClick(i)}
                    className={`w-14 h-14 rounded-full border-2 flex items-center justify-center font-mono text-sm font-semibold transition-colors ${
                      selected
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-600'
                    }`}
                  >
                    {selected ? order + 1 : i + 1}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setPatternInput([]);
                setError(null);
              }}
              className="w-full py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Reiniciar patrón
            </button>
          </div>
        )}

        {config.method === 'biometric' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={handleBiometricUnlock}
              disabled={biometricLoading}
              className="w-full py-3 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2"
            >
              <Fingerprint className="w-5 h-5" />
              {biometricLoading ? 'Verificando...' : 'Desbloquear con biometría'}
            </button>

            {config.pin && (
              <form onSubmit={handlePinSubmit} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <label
                  htmlFor="fallback-pin"
                  className="block text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  O usar PIN de respaldo
                </label>
                <div className="flex gap-2">
                  <input
                    id="fallback-pin"
                    type="password"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="PIN"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium"
                  >
                    Entrar
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="mt-4 text-sm text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {error}
          </p>
        )}
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  Fingerprint,
  Globe,
  Lock,
  Moon,
  RotateCcw,
  Server,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import type { ServerHealthInfo, ServerSessionInfo } from '../services/storage';
import type { AppSettings, AppState, CurrencyCode, Group, LockMethod } from '../types/finance';
import { CURRENCY_LIST } from '../utils/currency';
import { countExpiredLocalRecords } from '../utils/retention';
import {
  DEFAULT_PUBLIC_SERVER_URL,
  normalizePublicServerUrl,
  resolveShareOrigin,
} from '../utils/serverUrl';

interface SettingsViewProps {
  state: AppState;
  activeGroup?: Group;
  activeViewerId: string;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onUpdateProfile: (name: string, phone: string) => void;
  onChangeViewer: (groupId: string, memberId: string) => void;
  onLockNow: () => void;
  onPruneOldData: () => { totalDeleted: number; cutoffDate: string };
  onResetLocalData: () => void;
  serverHealth?: ServerHealthInfo | null;
  serverSession?: ServerSessionInfo | null;
  onStartServerSession?: (passcode?: string) => Promise<void>;
  onCloseServerSession?: () => Promise<void>;
}

const RETENTION_OPTIONS = [1, 2, 3, 6, 12, 24];

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  activeGroup,
  activeViewerId,
  onUpdateSettings,
  onUpdateProfile,
  onChangeViewer,
  onLockNow,
  onPruneOldData,
  onResetLocalData,
  serverHealth,
  serverSession,
  onStartServerSession,
  onCloseServerSession,
}) => {
  const { settings } = state;
  const [profileName, setProfileName] = useState(settings.currentUserName);
  const [profilePhone, setProfilePhone] = useState(settings.currentUserPhone);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const [pinDraft, setPinDraft] = useState(settings.lock.pin ?? '');
  const [patternDraft, setPatternDraft] = useState<number[]>(settings.lock.pattern ?? []);
  const [lockMessage, setLockMessage] = useState<string | null>(null);

  const [pruneMessage, setPruneMessage] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [serverPasscodeInput, setServerPasscodeInput] = useState('');
  const [publicUrlDraft, setPublicUrlDraft] = useState(settings.publicServerUrl ?? '');
  const [publicUrlMessage, setPublicUrlMessage] = useState<string | null>(null);
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [serverBusy, setServerBusy] = useState(false);

  const retentionSummary = useMemo(
    () => countExpiredLocalRecords(state, settings.retentionMonths),
    [state, settings.retentionMonths]
  );

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = profileName.trim();
    const cleanPhone = profilePhone.trim();
    const digits = cleanPhone.replace(/[^0-9]/g, '');
    if (cleanName.length < 2) {
      setProfileMessage('El nombre debe tener al menos 2 caracteres.');
      return;
    }
    if (digits.length < 9) {
      setProfileMessage('Introduce un teléfono válido (mínimo 9 dígitos).');
      return;
    }
    onUpdateProfile(cleanName, cleanPhone);
    setProfileMessage('Perfil actualizado en este dispositivo.');
  };

  const handleMethodChange = (method: LockMethod) => {
    setLockMessage(null);
    if (method === 'none') {
      onUpdateSettings({
        lock: { enabled: false, method: 'none' },
      });
    } else {
      onUpdateSettings({
        lock: {
          ...settings.lock,
          enabled: true,
          method,
        },
      });
    }
  };

  const handleSavePin = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinDraft.trim().length < 4) {
      setLockMessage('La clave debe tener al menos 4 caracteres.');
      return;
    }
    onUpdateSettings({
      lock: {
        ...settings.lock,
        enabled: true,
        method: 'pin',
        pin: pinDraft.trim(),
      },
    });
    setLockMessage('Contraseña / PIN guardado correctamente.');
  };

  const handlePatternDot = (dot: number) => {
    setLockMessage(null);
    if (patternDraft.includes(dot)) return;
    setPatternDraft((prev) => [...prev, dot]);
  };

  const handleSavePattern = () => {
    if (patternDraft.length < 4) {
      setLockMessage('Selecciona al menos 4 puntos para tu patrón.');
      return;
    }
    onUpdateSettings({
      lock: {
        ...settings.lock,
        enabled: true,
        method: 'pattern',
        pattern: patternDraft,
      },
    });
    setLockMessage(`Patrón de ${patternDraft.length} puntos guardado.`);
  };

  const handleSetupBiometric = async () => {
    setLockMessage(null);
    if (typeof window === 'undefined' || !window.PublicKeyCredential) {
      setLockMessage('Tu navegador no admite biometría WebAuthn. Puedes usar PIN o patrón.');
      return;
    }
    try {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const userId = new Uint8Array(16);
      window.crypto.getRandomValues(userId);

      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'CuotaClara' },
          user: {
            id: userId,
            name: settings.currentUserName || 'Usuario',
            displayName: settings.currentUserName || 'Usuario',
          },
          pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'preferred',
          },
          timeout: 30000,
        },
      })) as PublicKeyCredential | null;

      if (cred) {
        const b64Id = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
        onUpdateSettings({
          lock: {
            ...settings.lock,
            enabled: true,
            method: 'biometric',
            biometricCredentialId: b64Id,
            pin: pinDraft.trim() || settings.lock.pin || '1234',
          },
        });
        setLockMessage('Biometría activada (con PIN de respaldo).');
      }
    } catch {
      setLockMessage(
        'No se detectó lector biométrico en este entorno. Selecciona PIN o Patrón para probar el bloqueo.'
      );
    }
  };

  const handleDownloadBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cuotaclara-copia-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Ajustes, Perfil y Retención Local
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Todos tus datos permanecen guardados en tu dispositivo. Gestiona tu perfil, retención y seguridad.
        </p>
      </div>

      {/* User Profile (Local) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Tu perfil en este dispositivo
          </h2>
        </div>

        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label
              htmlFor="settings-user-name"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Nombre
            </label>
            <input
              id="settings-user-name"
              type="text"
              value={profileName}
              onChange={(e) => {
                setProfileMessage(null);
                setProfileName(e.target.value);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="settings-user-phone"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Teléfono (Bizum / WhatsApp)
            </label>
            <input
              id="settings-user-phone"
              type="tel"
              value={profilePhone}
              onChange={(e) => {
                setProfileMessage(null);
                setProfilePhone(e.target.value);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
            />
          </div>

          <button
            type="submit"
            className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
          >
            Guardar perfil
          </button>
        </form>

        {profileMessage && (
          <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">{profileMessage}</p>
        )}
      </section>

      {/* Local Retention & Delete Old Data Button */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Retención en el dispositivo y borrado de datos antiguos
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Elige cuántos meses quieres conservar en tu dispositivo y elimina manualmente los gastos y pagos más antiguos.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              const res = onPruneOldData();
              setPruneMessage(
                res.totalDeleted > 0
                  ? `Se eliminaron ${res.totalDeleted} movimientos anteriores al ${res.cutoffDate}.`
                  : `No había movimientos anteriores al ${res.cutoffDate}.`
              );
            }}
            className="py-2 px-4 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            Borrar datos antiguos
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label
              htmlFor="retention-months"
              className="block font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Meses a conservar en el dispositivo
            </label>
            <select
              id="retention-months"
              value={settings.retentionMonths}
              onChange={(e) => {
                setPruneMessage(null);
                onUpdateSettings({ retentionMonths: Number(e.target.value) });
              }}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              {RETENTION_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m} {m === 1 ? 'mes' : 'meses'}
                </option>
              ))}
            </select>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <span className="block text-slate-500 dark:text-slate-400">Fecha mínima conservada</span>
            <span className="font-mono font-semibold text-sm text-slate-900 dark:text-slate-100">
              {retentionSummary.cutoffDate}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <span className="block text-slate-500 dark:text-slate-400">Listos para borrar</span>
            <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
              {retentionSummary.expiredExpenses} gastos · {retentionSummary.expiredSettlements} pagos
            </span>
          </div>
        </div>

        {pruneMessage && (
          <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">{pruneMessage}</p>
        )}
      </section>

      {/* Appearance & Currency */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Apariencia y moneda
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Tema de interfaz
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`flex-1 py-2.5 px-3 rounded-lg border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                  settings.theme === 'light'
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Sun className="w-4 h-4" />
                Modo claro
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                className={`flex-1 py-2.5 px-3 rounded-lg border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                  settings.theme === 'dark'
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Moon className="w-4 h-4" />
                Modo oscuro
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="default-currency"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Moneda predeterminada para tu saldo mensual
            </label>
            <select
              id="default-currency"
              value={settings.defaultCurrency}
              onChange={(e) =>
                onUpdateSettings({ defaultCurrency: e.target.value as CurrencyCode })
              }
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} ({c.symbol})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Gift Mode Viewer Switcher */}
      {activeGroup && activeGroup.members.length > 1 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Modo Regalo: simular vista de otro miembro
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cambia quién está viendo el grupo &ldquo;{activeGroup.name}&rdquo; para comprobar que la persona regalada no ve el gasto sorpresa.
          </p>
          <div className="flex flex-wrap gap-2">
            {activeGroup.members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeViewer(activeGroup.id, m.id)}
                className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  activeViewerId === m.id
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Ver como {m.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Security & Lock */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Protección al arrancar la aplicación (opcional)
            </h2>
          </div>

          {settings.lock.enabled && (
            <button
              type="button"
              onClick={onLockNow}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Probar bloqueo ahora
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              { id: 'none', label: 'Desactivada' },
              { id: 'pin', label: 'Contraseña / PIN' },
              { id: 'pattern', label: 'Patrón 3×3' },
              { id: 'biometric', label: 'Biometría' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleMethodChange(m.id)}
              className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                settings.lock.method === m.id
                  ? 'bg-teal-700 border-teal-700 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {settings.lock.method === 'pin' && (
          <form onSubmit={handleSavePin} className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label
                htmlFor="settings-pin"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Contraseña o PIN (mínimo 4 caracteres)
              </label>
              <input
                id="settings-pin"
                type="password"
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value)}
                placeholder="Ej. 4829"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
            >
              Guardar clave
            </button>
          </form>
        )}

        {settings.lock.method === 'pattern' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pulsa al menos 4 puntos en orden para definir tu patrón de desbloqueo:
            </p>
            <div className="grid grid-cols-3 gap-3 max-w-[200px]">
              {Array.from({ length: 9 }, (_, i) => {
                const order = patternDraft.indexOf(i);
                const selected = order !== -1;
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Configurar punto patrón ${i + 1}`}
                    onClick={() => handlePatternDot(i)}
                    className={`w-12 h-12 rounded-full border-2 font-mono text-xs font-semibold ${
                      selected
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {selected ? order + 1 : i + 1}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPatternDraft([])}
                className="py-1.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Limpiar
              </button>
              <button
                type="button"
                onClick={handleSavePattern}
                className="py-1.5 px-3 rounded-lg bg-teal-700 text-white text-xs font-medium"
              >
                Guardar patrón
              </button>
            </div>
          </div>
        )}

        {settings.lock.method === 'biometric' && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSetupBiometric}
              className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center gap-2"
            >
              <Fingerprint className="w-4 h-4" />
              Registrar huella / FaceID (WebAuthn)
            </button>
          </div>
        )}

        {lockMessage && (
          <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">{lockMessage}</p>
        )}
      </section>

      {/* Active Server Session & Public URL (Web, APK, QR) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sesión activa y dirección pública del servidor
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              El servidor almacena únicamente sesiones activas en memoria. Ningún gasto, grupo o teléfono se guarda en el servidor.
            </p>
          </div>

          {serverSession && onCloseServerSession ? (
            <button
              type="button"
              disabled={serverBusy}
              onClick={async () => {
                setServerBusy(true);
                setServerMessage(null);
                try {
                  await onCloseServerSession();
                  setServerMessage('Sesión cerrada en el servidor. Tus datos siguen en local.');
                } finally {
                  setServerBusy(false);
                }
              }}
              className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cerrar sesión del servidor
            </button>
          ) : (
            onStartServerSession &&
            !serverHealth?.requiresPasscode && (
              <button
                type="button"
                disabled={serverBusy}
                onClick={async () => {
                  setServerBusy(true);
                  setServerMessage(null);
                  try {
                    await onStartServerSession();
                    setServerMessage('Sesión activa iniciada en el servidor.');
                  } catch {
                    setServerMessage('No se pudo conectar con el servidor de sesiones.');
                  } finally {
                    setServerBusy(false);
                  }
                }}
                className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Iniciar sesión en servidor
              </button>
            )
          )}
        </div>

        {/* Configurable Public URL for Web, APK & QR invitations */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const raw = publicUrlDraft.trim();
            if (!raw) {
              setPublicUrlDraft(DEFAULT_PUBLIC_SERVER_URL);
              onUpdateSettings({ publicServerUrl: DEFAULT_PUBLIC_SERVER_URL });
              setPublicUrlMessage(`Dirección pública restablecida a ${DEFAULT_PUBLIC_SERVER_URL}.`);
              return;
            }
            const normalized = normalizePublicServerUrl(raw);
            if (!normalized) {
              setPublicUrlMessage('Introduce una URL válida que empiece por https:// o http://');
              return;
            }
            setPublicUrlDraft(normalized);
            onUpdateSettings({ publicServerUrl: normalized });
            setPublicUrlMessage(`Dirección pública guardada: ${normalized} (aplicada en Web, APK y QR).`);
          }}
          className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800"
        >
          <label
            htmlFor="settings-public-server-url"
            className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            Dirección pública del servidor (Web, APK y códigos QR de invitación)
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="settings-public-server-url"
              type="url"
              value={publicUrlDraft}
              onChange={(e) => {
                setPublicUrlMessage(null);
                setPublicUrlDraft(e.target.value);
              }}
              placeholder="https://cuentas.aescote.es o https://mi-casa.duckdns.org:8443"
              className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
            />
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium whitespace-nowrap"
            >
              Guardar URL
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Dominio activo para QR y enlaces WhatsApp:{' '}
            <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
              {resolveShareOrigin(settings.publicServerUrl)}
            </span>
          </p>
          {publicUrlMessage && (
            <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">{publicUrlMessage}</p>
          )}
        </form>

        {serverSession && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="block text-slate-500 dark:text-slate-400">Titular de la sesión</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {serverSession.displayName}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="block text-slate-500 dark:text-slate-400">Caducidad de sesión</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {new Date(serverSession.expiresAt).toLocaleString('es-ES')}
              </span>
            </div>
          </div>
        )}

        {serverHealth?.requiresPasscode && !serverSession && onStartServerSession && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!serverPasscodeInput.trim()) return;
              setServerBusy(true);
              setServerMessage(null);
              try {
                await onStartServerSession(serverPasscodeInput.trim());
                setServerPasscodeInput('');
                setServerMessage('Sesión activa iniciada en el servidor.');
              } catch {
                setServerMessage('Clave de servidor incorrecta.');
              } finally {
                setServerBusy(false);
              }
            }}
            className="flex flex-wrap items-end gap-3 pt-1"
          >
            <div className="flex-1 min-w-[200px]">
              <label
                htmlFor="settings-server-passcode"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Clave del servidor (SERVER_PASSCODE)
              </label>
              <input
                id="settings-server-passcode"
                type="password"
                value={serverPasscodeInput}
                onChange={(e) => setServerPasscodeInput(e.target.value)}
                placeholder="Introduce la clave para abrir sesión"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={serverBusy}
              className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium disabled:opacity-50"
            >
              Abrir sesión
            </button>
          </form>
        )}

        {serverMessage && (
          <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">{serverMessage}</p>
        )}
      </section>

      {/* Data Backup & Reset */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Copia de seguridad local
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Exporta tus cuentas locales en JSON o borra todos los datos de este dispositivo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar JSON
          </button>

          {!confirmClearAll ? (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="py-2 px-3.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs font-medium flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Borrar todos los datos locales
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClearAll(false);
                  onResetLocalData();
                }}
                className="py-2 px-3 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-medium"
              >
                Confirmar borrado total
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

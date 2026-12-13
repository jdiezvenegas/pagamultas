// Capacitor APK configuration for Pagamultas (CuotaClara)
// Permite compilar el APK apuntando al servidor remoto configurado (Cloudflare Tunnel o HTTPS :8443)
// o sobrescribirlo dinámicamente desde Ajustes / Onboarding dentro de la app.

const publicServerUrl =
  (process.env.VITE_PUBLIC_SERVER_URL || '').trim() || 'https://cuentas.aescote.es';

const config = {
  appId: 'com.pagamultas.cuotaclara',
  appName: 'Pagamultas',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    // Si deseas que el APK cargue directamente la web servida por tu servidor remoto:
    // url: publicServerUrl || undefined,
    cleartext: false,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  ...(publicServerUrl ? { extra: { publicServerUrl } } : {}),
};

export default config;

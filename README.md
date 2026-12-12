# Pagamultas (CuotaClara) — Servidor de sesiones activas en Docker

Aplicación de reparto de gastos donde **todos los datos financieros, grupos y perfil permanecen exclusivamente en local en tu dispositivo**. El contenedor Docker almacena únicamente **sesiones activas en memoria** sin guardar datos personales ni movimientos en disco.

## Puesta en marcha rápida con Docker

1. Opcionalmente configura una clave de acceso (`SERVER_PASSCODE`) en `.env` si quieres restringir quién abre sesión en tu contenedor:

```bash
cp .env.example .env
```

2. Arranca el contenedor:

```bash
docker compose up -d --build
```

3. Abre la aplicación en `http://localhost:3000`.

## Privacidad y limpieza en el dispositivo

- **Datos 100% locales**: Al iniciar la aplicación introduces tu nombre y número de teléfono, que se guardan junto con tus grupos y gastos únicamente en el almacenamiento local del navegador.
- **Servidor solo de sesiones activas**: El backend gestiona sesiones activas en memoria con caducidad configurable (`SESSION_TTL_HOURS=24`) y nunca persiste tus gastos ni tus cuentas.
- **Retención configurable en el dispositivo**: En **Ajustes** puedes elegir cuántos meses deseas conservar en el dispositivo y pulsar **Borrar datos antiguos** cuando quieras limpiar movimientos anteriores.

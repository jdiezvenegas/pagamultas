# Pagamultas (CuotaClara)

Aplicación gratuita y sin publicidad de gastos compartidos con modo oscuro por defecto, almacenamiento **100% local** en el dispositivo, limpieza configurable de datos antiguos y servidor Docker de **sesiones activas en memoria** compatible con **DIGI España (CG-NAT)** vía **Cloudflare Tunnel** o **HTTPS directo en TCP 8443 + DNS dinámico**.

Toda la configuración Docker (`Dockerfile`, `docker-compose.yml`, `Caddyfile`, script de exportación de imagen y guía completa de instalación, acceso remoto y seguridad) se encuentra en la carpeta [`docker/`](./docker/README.md).

## Inicio rápido (Cloudflare Tunnel para CG-NAT)

```bash
cp docker/.env.example docker/.env
# Rellena PUBLIC_SERVER_URL y CLOUDFLARE_TUNNEL_TOKEN en docker/.env
docker compose -f docker/docker-compose.yml --env-file docker/.env --profile tunnel up -d --build
```

Consulta [`docker/README.md`](./docker/README.md) para la opción alternativa **HTTPS en puerto TCP 8443 + DuckDNS**, exportación de la imagen Docker y configuración de la dirección pública en Web, APK y códigos QR.

## Compilar el APK Android

```bash
# Opcional: exporta la URL pública antes de compilar si quieres que venga preconfigurada
# export VITE_PUBLIC_SERVER_URL="https://cuentas.tudominio.com"
./build-apk.sh
```


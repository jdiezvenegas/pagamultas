# Guía de Despliegue Docker, Acceso Remoto (DIGI España / CG-NAT) y Seguridad — Pagamultas

Esta carpeta (`docker/`) contiene toda la infraestructura Docker del servidor de **Pagamultas (CuotaClara)**, preparado para funcionar tanto detrás de **CG-NAT (DIGI España)** mediante **Cloudflare Tunnel**, como mediante acceso directo por **HTTPS en el puerto TCP 8443 + DNS Dinámico**.

> **Arquitectura de privacidad**: El servidor Docker almacena **únicamente sesiones activas en memoria** (`SESSION_TTL_HOURS`). Todos tus grupos, gastos, pagos Bizum, perfil y teléfono se guardan exclusivamente en el dispositivo del usuario. No existe base de datos ni panel de administración expuesto a Internet.

---

## 1. Requisitos previos e instalación

1. Instala **Docker Engine** y **Docker Compose v2** (`docker compose version`).
2. Copia el archivo de entorno dentro de esta carpeta:

```bash
cp docker/.env.example docker/.env
```

3. Edita `docker/.env` con tus valores:
   - `PUBLIC_SERVER_URL`: URL pública con la que accederás desde el navegador, el APK y los códigos QR (por ejemplo `https://cuentas.tudominio.com` o `https://mi-casa.duckdns.org:8443`).
   - `SERVER_PASSCODE` *(opcional pero recomendado)*: Clave para abrir sesión en el servidor.

---

## 2. Opción A (Recomendada para DIGI España con CG-NAT): Cloudflare Tunnel

Con **DIGI España** en fibra residencial estándar sueles estar detrás de **CG-NAT**, lo que impide abrir puertos en el router y cambiar de IP pública no sirve para conexiones entrantes sin pagar IP pública fija/dinámica adicional. **Cloudflare Tunnel (`cloudflared`)** crea un túnel saliente cifrado hacia Cloudflare sin abrir ningún puerto en tu router.

### Pasos en Cloudflare Zero Trust

1. Añade un dominio a tu cuenta gratuita de **Cloudflare**.
2. Entra en **Cloudflare Zero Trust → Networks → Tunnels → Create a tunnel**.
3. Elige **Cloudflared**, ponle nombre (p. ej. `pagamultas`) y copia el **Tunnel Token** (`TUNNEL_TOKEN`).
4. En **Public Hostname** del túnel añade:
   - **Subdomain / Domain**: `cuentas.tudominio.com`
   - **Service Type**: `HTTP`
   - **URL**: `pagamultas:3000`
5. *(Recomendado)* Añade una regla WAF o ruta previa para bloquear `/api/admin*`, aunque el servidor ya bloquea `/api/admin` ante cualquier cabecera proxy o IP no local.

### Arranque con Docker Compose (`tunnel`)

En `docker/.env`:

```env
PUBLIC_SERVER_URL=https://cuentas.tudominio.com
CLOUDFLARE_TUNNEL_TOKEN=tu_token_de_cloudflare
SERVER_PASSCODE=una_clave_larga_y_segura
```

Ejecuta desde la raíz del repositorio:

```bash
docker compose -f docker/docker-compose.yml --env-file docker/.env --profile tunnel up -d --build
```

Comprueba que el servidor responde por HTTPS en `https://cuentas.tudominio.com/api/health`.

---

## 3. Opción B (Alternativa sin CG-NAT / IP Pública DIGI): Acceso directo TCP 8443 con HTTPS + DNS Dinámico

Si tienes desactivado CG-NAT (por ejemplo con la opción **Conexión Plus / IP pública de DIGI España**) y prefieres conexión directa sin pasar por Cloudflare Tunnel:

### A. DNS Dinámico (DuckDNS)

1. Crea un subdominio gratuito en [duckdns.org](https://www.duckdns.org) (ejemplo: `mi-casa.duckdns.org`) y copia tu `TOKEN`.
2. Configura `docker/.env`:

```env
PUBLIC_SERVER_URL=https://mi-casa.duckdns.org:8443
DIRECT_DOMAIN=mi-casa.duckdns.org
DIRECT_HTTPS_PORT=8443
DUCKDNS_SUBDOMAINS=mi-casa
DUCKDNS_TOKEN=tu_token_duckdns
SERVER_PASSCODE=una_clave_larga_y_segura
```

### B. Redirección de puertos en el router DIGI

En la configuración del router DIGI (**Port Forwarding / Servidor Virtual**):

- Abre únicamente el puerto **TCP `8443` externo → TCP `8443` interno** hacia la IP local del equipo donde corre Docker.
- **No abras el puerto 3000** ni ningún otro puerto interno.
- *Nota sobre certificados TLS en 8443*: Si no abres los puertos 80/443 para la validación automática ACME de Let's Encrypt, edita `docker/Caddyfile` y descomenta `tls internal` (o monta tu certificado TLS propio en `/data` / plugin DNS de Caddy).

### C. Arranque con Docker Compose (`direct-https` + `ddns`)

```bash
docker compose -f docker/docker-compose.yml --env-file docker/.env --profile direct-https --profile ddns up -d --build
```

---

## 4. Exportar / importar la imagen Docker portable

Para dejar una copia empaquetada de la imagen Docker del servidor en `docker/images/pagamultas-server.tar.gz`:

```bash
chmod +x docker/build-image.sh
PUBLIC_SERVER_URL=https://cuentas.tudominio.com ./docker/build-image.sh
```

En cualquier otra máquina con Docker:

```bash
docker load < docker/images/pagamultas-server.tar.gz
```

---

## 5. Configurar la dirección pública en Web, APK y Códigos QR

La URL pública (`https://cuentas.tudominio.com` o `https://mi-casa.duckdns.org:8443`) se puede establecer de dos formas complementarias:

1. **En tiempo de ejecución (Web y APK instalado)**:
   - En la pantalla inicial de bienvenida o en **Ajustes → Sesión activa y dirección pública del servidor**, introduce la URL pública y pulsa **Guardar URL**.
   - Desde ese instante, las sesiones API, los **códigos QR de invitación (`?join=`)** y los **enlaces de confirmación por WhatsApp (`?pay=`)** generados desde la web o el APK usarán automáticamente ese dominio público.
2. **Preconfigurada en la compilación del APK (Capacitor)** y Docker:
   - Exporta la variable antes de construir el bundle web para Android:

```bash
VITE_PUBLIC_SERVER_URL=https://cuentas.tudominio.com npm run build
npx cap sync android
```

   - De este modo el APK ya lleva la dirección pública por defecto, y el usuario aún podrá cambiarla en **Ajustes** si cambia de servidor.

---

## 6. Medidas de seguridad aplicadas

- **Cero bases de datos expuestas**: No hay contenedor de base de datos ni puertos SQL/NoSQL abiertos; los datos financieros viven solo en el dispositivo del cliente.
- **Puerto HTTP interno aislado**: `pagamultas` solo escucha en `127.0.0.1:3000` en el host y se comunica con `cloudflared` / `caddy` por red Docker interna (`pagamultas_internal`).
- **Bloqueo administrativo remoto**: Tanto `server.ts` como `Caddyfile` devuelven `403` ante cualquier petición remota o con cabeceras proxy hacia `/api/admin*`.
- **Contenedor sin privilegios**: Ejecuta como usuario `node`, `no-new-privileges:true` y `cap_drop: [ALL]`.
- **CORS restringido**: Solo acepta el propio dominio público (`PUBLIC_SERVER_URL` / `ALLOWED_ORIGINS`) y los orígenes locales de Capacitor APK (`https://localhost`, `capacitor://localhost`).
- **Tokens en memoria**: El token Bearer de sesión nunca se guarda en `localStorage` ni `sessionStorage`.

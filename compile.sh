#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$project_dir"

rebuild_docker=false
skip_apk=false

for arg in "$@"; do
  case "$arg" in
    --docker|--all)
      rebuild_docker=true
      ;;
    --docker-only)
      rebuild_docker=true
      skip_apk=true
      ;;
    --help|-h)
      cat << 'EOF'
Uso: ./compile.sh [opciones]

Opciones:
  (sin opciones)   Actualiza dependencias, verifica TypeScript, compila la web y genera pagamultas.apk
  --docker         Recompila web + APK y reconstruye/reinicia los contenedores Docker según docker/.env
  --all            Igual que --docker
  --docker-only    Solo reconstruye/reinicia los contenedores Docker según docker/.env
EOF
      exit 0
      ;;
    *)
      echo "Opción no reconocida: $arg (usa --help para ver las opciones)" >&2
      exit 1
      ;;
  esac
done

# Cargar nvm automáticamente si está instalado (útil en Ubuntu para usar Node 22)
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
  if nvm ls 22 >/dev/null 2>&1; then
    nvm use 22 >/dev/null
  fi
fi

# Leer un valor simple de docker/.env sin ejecutarlo como shell
read_dotenv_var() {
  local key="$1"
  local file="$project_dir/docker/.env"
  [[ -f "$file" ]] || return 0
  local line
  line="$(grep -E "^[[:space:]]*${key}=" "$file" | tail -n 1 || true)"
  line="${line#*=}"
  line="${line%\"}"
  line="${line#\"}"
  line="${line%\'}"
  line="${line#\'}"
  printf '%s' "$line"
}

if [[ -z "${VITE_PUBLIC_SERVER_URL:-}" ]]; then
  env_public_url="$(read_dotenv_var PUBLIC_SERVER_URL)"
  if [[ -n "$env_public_url" ]]; then
    export VITE_PUBLIC_SERVER_URL="$env_public_url"
    echo "Usando PUBLIC_SERVER_URL de docker/.env: $VITE_PUBLIC_SERVER_URL"
  fi
fi

if [[ "$skip_apk" == false ]]; then
  if [[ -z "${ANDROID_HOME:-}" && -z "${ANDROID_SDK_ROOT:-}" && ! -f android/local.properties && -d "$HOME/Android/Sdk" ]]; then
    export ANDROID_HOME="$HOME/Android/Sdk"
  fi

  if [[ -n "${ANDROID_HOME:-}" ]]; then
    export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
  fi

  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1 || ! command -v java >/dev/null 2>&1; then
    echo "Error: necesitas tener instalados Node.js (v22+), npm y Java (JDK 17+)." >&2
    exit 1
  fi

  node_major="$(node -p "parseInt(process.versions.node.split('.')[0], 10)")"
  if (( node_major < 20 )); then
    echo "Error: se detectó Node $(node -v). Actualiza a Node.js v22 LTS antes de compilar." >&2
    exit 1
  fi

  echo "Instalando/actualizando dependencias de Node..."
  npm install --no-audit --no-fund

  if [[ ! -x node_modules/.bin/cap || ! -d node_modules/@capacitor/android ]]; then
    echo "Instalando Capacitor para Android..."
    npm install --no-audit --no-fund @capacitor/core
    npm install --no-audit --no-fund -D @capacitor/cli @capacitor/android
  fi

  echo "Verificando TypeScript..."
  npm run lint

  echo "Limpiando y compilando la aplicación web..."
  npm run clean
  npm run build

  if [[ ! -d android ]]; then
    echo "Creando el proyecto Android por primera vez..."
    ./node_modules/.bin/cap add android
  fi

  echo "Sincronizando el proyecto Android..."
  ./node_modules/.bin/cap sync android

  if [[ -f android/gradlew ]]; then
    chmod +x android/gradlew
  fi

  echo "Generando el APK..."
  (cd android && ./gradlew assembleDebug)
  cp android/app/build/outputs/apk/debug/app-debug.apk "$project_dir/pagamultas.apk"
  echo "APK generado: $project_dir/pagamultas.apk"
fi

if [[ "$rebuild_docker" == true ]]; then
  if ! command -v docker >/dev/null 2>&1; then
    echo "Error: Docker no está instalado en este sistema." >&2
    exit 1
  fi

  if [[ ! -f docker/.env ]]; then
    echo "Error: falta docker/.env. Copia docker/.env.example a docker/.env y configúralo." >&2
    exit 1
  fi

  tunnel_token="$(read_dotenv_var CLOUDFLARE_TUNNEL_TOKEN)"
  duckdns_token="$(read_dotenv_var DUCKDNS_TOKEN)"
  direct_domain="$(read_dotenv_var DIRECT_DOMAIN)"

  compose_profiles=()
  if [[ -n "$tunnel_token" ]]; then
    compose_profiles+=(--profile tunnel)
  elif [[ -n "$direct_domain" && "$direct_domain" != "mi-casa.duckdns.org" ]]; then
    compose_profiles+=(--profile direct-https)
    if [[ -n "$duckdns_token" ]]; then
      compose_profiles+=(--profile ddns)
    fi
  fi

  echo "Reconstruyendo y levantando contenedores Docker..."
  docker compose -f docker/docker-compose.yml --env-file docker/.env ${compose_profiles[@]+"${compose_profiles[@]}"} up -d --build
  docker compose -f docker/docker-compose.yml ps
fi

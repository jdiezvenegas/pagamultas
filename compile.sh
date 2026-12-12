#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$project_dir"

if [[ -z "${ANDROID_HOME:-}" && -z "${ANDROID_SDK_ROOT:-}" && ! -f android/local.properties && -d "$HOME/Android/Sdk" ]]; then
  export ANDROID_HOME="$HOME/Android/Sdk"
fi

if ! command -v npm >/dev/null 2>&1 || ! command -v java >/dev/null 2>&1; then
  echo "Error: necesitas tener instalados Node.js, npm y Java (JDK 17+)." >&2
  exit 1
fi

if [[ ! -d node_modules ]]; then
  echo "Instalando dependencias de Node..."
  npm install
fi

if [[ ! -x node_modules/.bin/cap || ! -d node_modules/@capacitor/android ]]; then
  echo "Instalando Capacitor para Android..."
  npm install --no-audit --no-fund @capacitor/core
  npm install --no-audit --no-fund -D @capacitor/cli @capacitor/android
fi

echo "Compilando la aplicación web..."
npm run build

if [[ ! -d android ]]; then
  echo "Creando el proyecto Android por primera vez..."
  ./node_modules/.bin/cap add android
fi

echo "Sincronizando el proyecto Android..."
./node_modules/.bin/cap sync android

echo "Generando el APK de prueba..."
(cd android && ./gradlew assembleDebug)
cp android/app/build/outputs/apk/debug/app-debug.apk "$project_dir/pagamultas.apk"
echo "APK generado: $project_dir/pagamultas.apk"

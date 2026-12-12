#!/usr/bin/env sh
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT_DIR="$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$SCRIPT_DIR/images"
OUT_FILE="$OUT_DIR/pagamultas-server.tar.gz"

mkdir -p "$OUT_DIR"

echo "Construyendo imagen Docker pagamultas-server:latest..."
docker build \
  -f "$SCRIPT_DIR/Dockerfile" \
  --build-arg "VITE_PUBLIC_SERVER_URL=${PUBLIC_SERVER_URL:-}" \
  -t pagamultas-server:latest \
  "$ROOT_DIR"

echo "Exportando imagen portable a $OUT_FILE..."
docker save pagamultas-server:latest | gzip > "$OUT_FILE"
echo "Listo. Para cargarla en otro servidor: docker load < docker/images/pagamultas-server.tar.gz"

#!/bin/sh
# Empaqueta la extensión en dist/ (lista para "Cargar descomprimida" o para la Chrome Web Store).
set -e
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
mkdir -p dist
OUT="dist/reimagina-tu-casa-v$VERSION.zip"
rm -f "$OUT"
zip -qr "$OUT" manifest.json src popup options icons
echo "$OUT"

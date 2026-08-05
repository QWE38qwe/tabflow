#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(sed -n 's/.*"version": "\([^"]*\)".*/\1/p' "$ROOT/manifest.json" | head -1)"
STAGE="$ROOT/dist/tabflow-$VERSION"
ARCHIVE="$ROOT/dist/tabflow-$VERSION.zip"

rm -rf "$STAGE" "$ARCHIVE"
mkdir -p "$STAGE/icons"

for file in background.js manager.html manager.js manifest.json options.css options.html options.js styles.css; do
  cp "$ROOT/$file" "$STAGE/$file"
done

cp "$ROOT"/icons/icon*.png "$STAGE/icons/"

# Demo data is only for repository screenshots and is not shipped to users.
sed -i '' '/<script src="demo\.js"><\/script>/d' "$STAGE/manager.html"
sed -i '' '/<script src="demo\.js"><\/script>/d' "$STAGE/options.html"

(
  cd "$STAGE"
  zip -qr "$ARCHIVE" .
)

echo "$ARCHIVE"

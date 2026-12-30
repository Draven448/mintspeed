#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT/engine"

if ! command -v cargo >/dev/null 2>&1; then
  echo "Rust/Cargo is required. Install it from https://rustup.rs/"
  exit 1
fi

cargo build --release
mkdir -p \
  "$HOME/.local/bin" \
  "$HOME/.local/share/cinnamon/applets/mintspeed@local" \
  "$HOME/.config/mintspeed"
install -m 755 target/release/mintspeed-engine "$HOME/.local/bin/mintspeed-engine"

cp "$ROOT"/cinnamon-applet/* \
  "$HOME/.local/share/cinnamon/applets/mintspeed@local"/

if [ ! -f "$HOME/.config/mintspeed/limit_bytes" ]; then
  printf '1000000000\n' > "$HOME/.config/mintspeed/limit_bytes"
fi

echo
echo "MintSpeed 2.0 installed."
echo "Your existing unit setting is preserved."
echo "Remove MintSpeed from the panel and add it again, or log out and back in."

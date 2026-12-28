#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT/engine"

if ! command -v cargo >/dev/null 2>&1; then
  echo "Rust/Cargo is missing. Install Rust first: https://rustup.rs/"
  exit 1
fi

cargo build --release
mkdir -p "$HOME/.local/bin"
install -m 755 target/release/mintspeed-engine "$HOME/.local/bin/mintspeed-engine"

APPLET_DIR="$HOME/.local/share/cinnamon/applets/mintspeed@martin"
mkdir -p "$APPLET_DIR"
cp "$ROOT"/cinnamon-applet/* "$APPLET_DIR"/

echo
echo "MintSpeed engine and applet installed."
echo "Open System Settings → Applets, find MintSpeed, and add it to the panel."

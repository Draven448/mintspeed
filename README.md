# MintSpeed

MintSpeed is a lightweight network speed indicator for the Cinnamon desktop.
It combines a small Rust engine, which reads Linux network counters, with a
Cinnamon panel applet that shows download and upload rates.

## Features

- Download and upload speeds in the Cinnamon panel
- 1-second update interval
- Right-click unit selection:
  - `KB/s`
  - `MB/s`
  - `Mb/s`
- Automatically starts when the applet is loaded
- Remembers the selected unit
- No external runtime dependencies or network requests

## How it works

The Rust engine reads byte counters from `/sys/class/net/*/statistics`. It
ignores the loopback interface and interfaces whose `operstate` is `down`.
Every second, it calculates the receive and transmit delta for each active
interface and reports the interface with the greatest combined traffic.

The engine writes two tab-separated values to standard output:

```text
download_bytes_per_second    upload_bytes_per_second
```

The Cinnamon applet reads that output and formats the values using the selected
display unit.

## Requirements

- Linux Mint with Cinnamon
- Rust and Cargo, for building the engine
- GJS/Gio support provided by Cinnamon

To install Rust with rustup:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

Restart your terminal after installation, or reload your shell configuration,
before continuing.

## Quick install

From the repository root:

```bash
./install.sh
```

The installer builds the release binary and copies the files into:

- Engine: `~/.local/bin/mintspeed-engine`
- Applet: `~/.local/share/cinnamon/applets/mintspeed@martin`

After installation:

1. Open **System Settings**.
2. Open **Applets**.
3. Find **MintSpeed**.
4. Add it to the Cinnamon panel.

If the applet is not listed immediately, restart Cinnamon by pressing
<kbd>Alt</kbd>+<kbd>F2</kbd>, entering `r`, and pressing <kbd>Enter</kbd>.
Logging out and back in also refreshes the applet list.

## Manual install

### 1. Build the engine

```bash
cd engine
cargo build --release
```

### 2. Install the engine

```bash
mkdir -p ~/.local/bin
install -m 755 target/release/mintspeed-engine ~/.local/bin/mintspeed-engine
cd ..
```

### 3. Install the applet

```bash
mkdir -p ~/.local/share/cinnamon/applets/mintspeed@martin
cp cinnamon-applet/* ~/.local/share/cinnamon/applets/mintspeed@martin/
```

Then add the applet through **System Settings -> Applets**.

## Usage

The panel label displays download and upload activity:

```text
↓ 12.3 KB/s  ↑ 1.2 KB/s
```

- Right-click the applet to change the display unit.
- The choice is stored at `~/.config/mintspeed/unit`.
- The default unit is `KB/s`.
- Add or remove the applet using **System Settings -> Applets**.
- The engine is started and stopped with the applet.

Unit conversion is based on decimal values:

- `KB/s`: bytes per second / 1000
- `MB/s`: bytes per second / 1,000,000
- `Mb/s`: bits per second (`bytes per second * 8 / 1,000,000`)

## Development

Build the engine for development:

```bash
cd engine
cargo build
```

Run the engine directly:

```bash
cargo run
```

It prints one `rx_bytes tx_bytes` line per second. Example:

```text
12345 6789
13000 7020
```

Run the Rust test/build checks:

```bash
cd engine
cargo test
cargo clippy -- -D warnings
```

The applet source is in `cinnamon-applet/`. Restart or reload Cinnamon after
editing it, then remove and re-add the applet if it does not reload.

## Project layout

```text
.
├── engine/
│   ├── Cargo.toml
│   └── src/main.rs
├── cinnamon-applet/
│   ├── applet.js
│   ├── metadata.json
│   └── settings-schema.json
├── install.sh
└── README.md
```

## Troubleshooting

### The applet shows `MintSpeed!`

Check that the engine is installed at `~/.local/bin/mintspeed-engine` and is
executable:

```bash
ls -l ~/.local/bin/mintspeed-engine
~/.local/bin/mintspeed-engine
```

The engine should print receive and transmit byte counts every second.

### The applet is missing from Cinnamon

Confirm that the applet directory name matches the UUID in `metadata.json`:

```text
~/.local/share/cinnamon/applets/mintspeed@martin
```

Then restart Cinnamon or log out and back in.

### The applet does not update

Check Cinnamon's logs and JavaScript errors:

```bash
journalctl --user -f
```

You can also log out and back in to start a clean Cinnamon session.

### Reset the display unit

Remove the saved unit file to return to `KB/s`:

```bash
rm -f ~/.config/mintspeed/unit
```

## Uninstall

First remove MintSpeed from the Cinnamon panel in **System Settings ->
Applets**. Then remove its files:

```bash
rm -f ~/.local/bin/mintspeed-engine
rm -rf ~/.local/share/cinnamon/applets/mintspeed@martin
rm -rf ~/.config/mintspeed
```

## Privacy

MintSpeed only reads local kernel network counters and does not transmit
network data. It does not collect usage statistics or require elevated
permissions.

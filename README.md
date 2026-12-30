# MintSpeed 2.0

MintSpeed combines a small Rust engine with a Cinnamon panel applet. It shows
download and upload speeds and adds persistent usage and interface details.

## Features

- Download and upload speeds in the Cinnamon panel
- Peak download and upload speeds since the engine started
- Daily upload/download totals saved across restarts
- 60-sample download and upload sparklines
- Default-route interface and IPv4 address
- Combined daily upload/download alerts
- Right-click unit and alert selection
- Existing `KB/s`, `MB/s`, or `Mb/s` setting preserved on upgrade

The engine has no third-party crate dependencies. It reads Linux counters from
`/sys/class/net` and uses `date`, `ip`, and `notify-send`.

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

## Upgrade or install

From the repository root:

```bash
./install.sh
```

The engine is installed at `~/.local/bin/mintspeed-engine`, and the applet at
`~/.local/share/cinnamon/applets/mintspeed@local`.

Remove the old applet from the panel and add MintSpeed again, or log out and
back in if Cinnamon does not detect the 2.0 applet immediately.

## Alerts

Right-click MintSpeed and choose **Daily data alert**:

- Off
- 500 MB
- 1 GB
- 2 GB
- 5 GB
- 10 GB

The threshold is combined daily download plus upload. It notifies once per day
and defaults to 1 GB. Daily state is stored at
`~/.local/state/mintspeed/daily`; the threshold is stored at
`~/.config/mintspeed/limit_bytes`.

## Usage

The panel label displays download and upload activity:

```text
↓ 12.3 KB/s  ↑ 1.2 KB/s
```

- Right-click the applet to change the display unit or data alert.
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

It prints nine tab-separated fields per second:

```text
rx tx peak_rx peak_tx daily_rx daily_tx interface ipv4 limit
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
~/.local/share/cinnamon/applets/mintspeed@local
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
rm -rf ~/.local/share/cinnamon/applets/mintspeed@local
rm -rf ~/.config/mintspeed
```

## Privacy

MintSpeed only reads local kernel network counters and does not transmit
network data. It does not collect usage statistics or require elevated
permissions.

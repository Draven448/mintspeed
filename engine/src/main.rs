use std::{
    collections::HashMap,
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    process::Command,
    thread,
    time::Duration,
};

#[derive(Clone, Copy, Default)]
struct Counters {
    rx: u64,
    tx: u64,
}

fn home_path(parts: &[&str]) -> PathBuf {
    let mut path = PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    for part in parts {
        path.push(part);
    }
    path
}

fn read_counters(path: &Path) -> Option<Counters> {
    let rx = fs::read_to_string(path.join("statistics/rx_bytes"))
        .ok()?
        .trim()
        .parse()
        .ok()?;
    let tx = fs::read_to_string(path.join("statistics/tx_bytes"))
        .ok()?
        .trim()
        .parse()
        .ok()?;
    Some(Counters { rx, tx })
}

fn snapshot() -> HashMap<String, Counters> {
    let mut result = HashMap::new();
    let Ok(entries) = fs::read_dir("/sys/class/net") else {
        return result;
    };

    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name == "lo" {
            continue;
        }

        let path = entry.path();
        let state = fs::read_to_string(path.join("operstate")).unwrap_or_default();
        if state.trim() == "down" {
            continue;
        }

        if let Some(counters) = read_counters(&path) {
            result.insert(name, counters);
        }
    }
    result
}

fn today() -> String {
    Command::new("date")
        .arg("+%F")
        .output()
        .ok()
        .filter(|output| output.status.success())
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
        .filter(|day| !day.is_empty())
        .unwrap_or_else(|| "unknown-day".into())
}

fn default_route_interface() -> Option<String> {
    let route = fs::read_to_string("/proc/net/route").ok()?;
    for line in route.lines().skip(1) {
        let columns: Vec<&str> = line.split_whitespace().collect();
        if columns.len() > 3 && columns[1] == "00000000" {
            let flags = u16::from_str_radix(columns[3], 16).unwrap_or(0);
            if flags & 1 == 1 {
                return Some(columns[0].to_string());
            }
        }
    }
    None
}

fn ipv4_for(interface: &str) -> String {
    Command::new("ip")
        .args([
            "-4", "-o", "addr", "show", "dev", interface, "scope", "global",
        ])
        .output()
        .ok()
        .and_then(|output| {
            let text = String::from_utf8_lossy(&output.stdout);
            text.split_whitespace()
                .collect::<Vec<_>>()
                .windows(2)
                .find(|words| words[0] == "inet")
                .map(|words| words[1].split('/').next().unwrap_or("-").to_string())
        })
        .unwrap_or_else(|| "-".into())
}

fn read_limit(path: &Path) -> u64 {
    fs::read_to_string(path)
        .ok()
        .and_then(|value| value.trim().parse().ok())
        .unwrap_or(1_000_000_000)
}

fn load_state(path: &Path, day: &str) -> (u64, u64, bool) {
    if let Ok(state) = fs::read_to_string(path) {
        let fields: Vec<&str> = state.split_whitespace().collect();
        if fields.len() >= 4 && fields[0] == day {
            return (
                fields[1].parse().unwrap_or(0),
                fields[2].parse().unwrap_or(0),
                fields[3] == "1",
            );
        }
    }
    (0, 0, false)
}

fn save_state(path: &Path, day: &str, rx: u64, tx: u64, alerted: bool) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let temporary = path.with_extension("tmp");
    if fs::write(
        &temporary,
        format!("{day} {rx} {tx} {}\n", if alerted { 1 } else { 0 }),
    )
    .is_ok()
    {
        let _ = fs::rename(temporary, path);
    }
}

fn notify(limit: u64, used: u64) {
    let used_gb = used as f64 / 1_000_000_000.0;
    let limit_gb = limit as f64 / 1_000_000_000.0;
    let _ = Command::new("notify-send")
        .args([
            "MintSpeed data alert",
            &format!("Daily usage: {used_gb:.2} GB of {limit_gb:.2} GB"),
        ])
        .spawn();
}

fn main() {
    let state_path = home_path(&[".local", "state", "mintspeed", "daily"]);
    let limit_path = home_path(&[".config", "mintspeed", "limit_bytes"]);
    let mut day = today();
    let (mut daily_rx, mut daily_tx, mut alerted) = load_state(&state_path, &day);
    let mut previous = snapshot();
    let mut peak_rx = 0_u64;
    let mut peak_tx = 0_u64;
    let mut tick = 0_u64;
    let mut cached_iface = String::from("-");
    let mut cached_ip = String::from("-");

    loop {
        thread::sleep(Duration::from_secs(1));
        tick += 1;

        let new_day = today();
        if new_day != day {
            day = new_day;
            daily_rx = 0;
            daily_tx = 0;
            alerted = false;
        }

        let current = snapshot();
        let mut selected: Option<(String, u64, u64)> = None;

        if let Some(name) = default_route_interface() {
            if let (Some(now), Some(old)) = (current.get(&name), previous.get(&name)) {
                selected = Some((
                    name,
                    now.rx.saturating_sub(old.rx),
                    now.tx.saturating_sub(old.tx),
                ));
            }
        }
        if selected.is_none() {
            for (name, now) in &current {
                if let Some(old) = previous.get(name) {
                    let rx = now.rx.saturating_sub(old.rx);
                    let tx = now.tx.saturating_sub(old.tx);
                    let combined = rx.saturating_add(tx);
                    if selected
                        .as_ref()
                        .map(|(_, old_rx, old_tx)| combined > old_rx.saturating_add(*old_tx))
                        .unwrap_or(true)
                    {
                        selected = Some((name.clone(), rx, tx));
                    }
                }
            }
        }

        let (iface, rx, tx) = selected.unwrap_or_else(|| ("-".into(), 0, 0));
        if iface != cached_iface {
            cached_ip = if iface == "-" {
                "-".into()
            } else {
                ipv4_for(&iface)
            };
            cached_iface = iface.clone();
        }

        peak_rx = peak_rx.max(rx);
        peak_tx = peak_tx.max(tx);
        daily_rx = daily_rx.saturating_add(rx);
        daily_tx = daily_tx.saturating_add(tx);

        let limit = read_limit(&limit_path);
        let total = daily_rx.saturating_add(daily_tx);
        if limit > 0 && !alerted && total >= limit {
            notify(limit, total);
            alerted = true;
        }

        if tick.is_multiple_of(5) || alerted {
            save_state(&state_path, &day, daily_rx, daily_tx, alerted);
        }

        println!(
            "{rx}\t{tx}\t{peak_rx}\t{peak_tx}\t{daily_rx}\t{daily_tx}\t{iface}\t{cached_ip}\t{limit}"
        );
        let _ = io::stdout().flush();
        previous = current;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loads_state_only_for_matching_day() {
        let dir = std::env::temp_dir().join(format!("mintspeed-state-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("daily");
        fs::write(&path, "2026-12-30 12 34 1\n").unwrap();
        assert_eq!(load_state(&path, "2026-12-30"), (12, 34, true));
        assert_eq!(load_state(&path, "2026-12-31"), (0, 0, false));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn limit_falls_back_when_missing_or_invalid() {
        let path = std::env::temp_dir().join(format!("mintspeed-limit-{}", std::process::id()));
        let _ = fs::remove_file(&path);
        assert_eq!(read_limit(&path), 1_000_000_000);
        fs::write(&path, "not-a-number\n").unwrap();
        assert_eq!(read_limit(&path), 1_000_000_000);
        fs::write(&path, "500000000\n").unwrap();
        assert_eq!(read_limit(&path), 500_000_000);
        let _ = fs::remove_file(path);
    }
}

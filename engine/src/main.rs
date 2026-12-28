use std::{
    collections::HashMap,
    fs,
    io::{self, Write},
    path::Path,
    thread,
    time::Duration,
};

#[derive(Clone, Copy, Default)]
struct Counters {
    rx: u64,
    tx: u64,
}

fn read_counters(path: &Path) -> Option<Counters> {
    let rx = fs::read_to_string(path.join("statistics/rx_bytes"))
        .ok()?.trim().parse().ok()?;
    let tx = fs::read_to_string(path.join("statistics/tx_bytes"))
        .ok()?.trim().parse().ok()?;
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

fn main() {
    let mut previous = snapshot();

    loop {
        thread::sleep(Duration::from_secs(1));
        let current = snapshot();

        // Select the interface with the greatest traffic delta this interval.
        // This avoids summing virtual interfaces that can mirror the same traffic.
        let mut best_rate = 0_u64;
        let mut rx_rate = 0_u64;
        let mut tx_rate = 0_u64;

        for (name, now) in &current {
            if let Some(old) = previous.get(name) {
                let rx = now.rx.saturating_sub(old.rx);
                let tx = now.tx.saturating_sub(old.tx);
                let combined = rx.saturating_add(tx);
                if combined > best_rate {
                    best_rate = combined;
                    rx_rate = rx;
                    tx_rate = tx;
                }
            }
        }

        println!("{rx_rate}\t{tx_rate}");
        let _ = io::stdout().flush();
        previous = current;
    }
}

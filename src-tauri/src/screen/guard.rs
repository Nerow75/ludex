use super::keeper::{Keeper, Outcome, Owner};
use crate::session;
use std::collections::HashMap;
use std::time::Duration;
use sysinfo::System;

const POLL: Duration = Duration::from_secs(5);
const GONE_AFTER: u64 = 30;
const APPEARS_WITHIN: u64 = 180;
const RETRIES: u32 = 24;

fn over(launched: u64, seen: Option<u64>, now: u64, boot: u64) -> bool {
    if launched < boot {
        return true;
    }
    match seen {
        Some(seen) => now.saturating_sub(seen) > GONE_AFTER,
        None => now.saturating_sub(launched) > APPEARS_WITHIN,
    }
}

fn wait_for_games(keeper: &Keeper, mut waiting: Vec<Owner>) {
    let Ok(mut system) = System::new() else { return };
    let boot = System::boot_time().unwrap_or(0);
    let mut seen: HashMap<String, u64> = HashMap::new();
    loop {
        let known = keeper.owners();
        waiting.retain(|o| known.contains(o));
        let procs = session::list_processes(&mut system, false);
        let now = session::unix_now();
        waiting.retain(|owner| {
            if owner.launched >= boot && procs.iter().any(|p| owner.roots.iter().any(|root| p.exe.starts_with(root.as_str()))) {
                seen.insert(owner.game_id.clone(), now);
                return true;
            }
            if !over(owner.launched, seen.get(&owner.game_id).copied(), now, boot) {
                return true;
            }
            if let Err(e) = keeper.leave(&owner.game_id, owner.launched) {
                log::warn!("Écran non remis comme avant : {e}");
            }
            false
        });
        if waiting.is_empty() {
            return;
        }
        std::thread::sleep(POLL);
    }
}

pub fn recover(keeper: &Keeper) {
    if !keeper.pending() {
        return;
    }
    wait_for_games(keeper, keeper.owners());
    for _ in 0..RETRIES {
        if !matches!(keeper.settle(), Ok(Outcome::Partly) | Err(_)) {
            return;
        }
        std::thread::sleep(POLL);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_game_is_over_once_gone_for_a_while_or_after_a_restart() {
        assert!(!over(1_000, None, 1_100, 10));
        assert!(over(1_000, None, 1_181, 10));
        assert!(!over(1_000, Some(5_000), 5_030, 10));
        assert!(over(1_000, Some(5_000), 5_031, 10));
        assert!(over(1_000, None, 1_001, 1_000 + 1));
        assert!(over(1_000, Some(1_000), 1_001, 1_001));
    }
}

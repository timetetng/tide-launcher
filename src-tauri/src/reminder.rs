//! Upstream incremental-update reminder bridge.
//!
//! The detection, schedule/notice cache, TTL/retry cooldown, bundle selection
//! and wording all live in the installed ww-manager package. This module only
//! releases the embedded probe next to the other isolated helpers and runs it
//! with ww-manager's Python in a background blocking task. Nothing in the
//! ww-manager installation is modified; only its documented reminder caches
//! (`incremental_reminder.json`, `incremental_schedule.json`) are written by
//! upstream's own helpers.

use std::env;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::config;
use crate::process;

const PROBE_SOURCE: &str = include_str!("../resources/ww_reminder_probe.py");
/// Worst case network work inside upstream's refresh (calendar 4 URLs + notice
/// menu/2 details + bundle config URLs, each 5s timeout). It runs in
/// `spawn_blocking`, so the UI is never blocked while this waits.
const PROBE_TIMEOUT: Duration = Duration::from_secs(90);
const FIXTURE_ENV: &str = "WW_LAUNCHER_UPDATE_REMINDER_FILE";

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct UpdateReminder {
    pub available: bool,
    pub is_predownload: bool,
    pub target_version: String,
    pub title: String,
    pub body: String,
    pub schedule_lines: Vec<String>,
    pub signature: String,
    pub checked_at: Option<f64>,
    pub server: String,
    pub tier: String,
    pub common_version: String,
    pub tier_version: String,
    pub release_kind: String,
    pub apply_policy: String,
    pub suppressed_reason: Option<String>,
}

impl UpdateReminder {
    pub fn unavailable(reason: impl Into<String>) -> Self {
        Self {
            suppressed_reason: Some(reason.into()),
            ..Self::default()
        }
    }
}

fn probe_path() -> Result<PathBuf, String> {
    let dir = env::temp_dir().join("ww-launcher-tauri");
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建提醒探测临时目录：{e}"))?;
    let path = dir.join("ww_reminder_probe.py");
    let needs_write = fs::read_to_string(&path)
        .map(|existing| existing != PROBE_SOURCE)
        .unwrap_or(true);
    if needs_write {
        fs::write(&path, PROBE_SOURCE).map_err(|e| format!("无法释放提醒探测脚本：{e}"))?;
    }
    Ok(path)
}

/// Test-only fixture: the E2E runner points this variable at a JSON file
/// (or a file containing `null`). Production never sets it and goes through
/// the real upstream probe below.
fn fixture_reminder() -> Option<UpdateReminder> {
    let raw_path = env::var(FIXTURE_ENV).ok()?;
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return None;
    }
    let text = match fs::read_to_string(trimmed) {
        Ok(text) => text,
        Err(_) => return Some(UpdateReminder::unavailable("fixture-missing")),
    };
    let text = text.trim_start_matches('\u{feff}').trim();
    if text.is_empty() || text == "null" {
        return Some(UpdateReminder::default());
    }
    match serde_json::from_str::<UpdateReminder>(text) {
        Ok(parsed) => Some(parsed),
        Err(_) => Some(UpdateReminder::unavailable("fixture-invalid")),
    }
}

/// Always resolves to a plain value; disabled/network/context errors become
/// `available: false` and never surface as a UI error dialog.
pub fn latest() -> UpdateReminder {
    if let Some(fixture) = fixture_reminder() {
        return fixture;
    }

    let Some(python) = config::find_ww_python() else {
        return UpdateReminder::unavailable("no-python");
    };
    if !python.is_file() {
        return UpdateReminder::unavailable("no-python");
    }
    let cfg = config::load();
    let Some(game_dir) = cfg.game_dir.as_ref().filter(|path| path.is_dir()) else {
        return UpdateReminder::unavailable("no-game-dir");
    };
    let script = match probe_path() {
        Ok(path) => path,
        Err(_) => return UpdateReminder::unavailable("probe-write-failed"),
    };
    let mut cmd = process::hidden_command(&python);
    cmd.arg("-X")
        .arg("utf8")
        .arg(&script)
        .arg("--game-dir")
        .arg(game_dir)
        .current_dir(env::temp_dir());
    let captured = match process::capture(cmd, PROBE_TIMEOUT) {
        Ok(value) => value,
        Err(_) => return UpdateReminder::unavailable("probe-failed"),
    };
    if captured.exit_code != 0 {
        return UpdateReminder::unavailable("probe-failed");
    }
    let text = captured.stdout.trim();
    if text.is_empty() {
        return UpdateReminder::unavailable("probe-empty");
    }
    match serde_json::from_str::<UpdateReminder>(text) {
        Ok(parsed) => parsed,
        Err(_) => UpdateReminder::unavailable("probe-invalid"),
    }
}

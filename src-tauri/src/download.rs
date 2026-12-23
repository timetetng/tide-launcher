use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::config::{self, CACHE_MODES, SERVER_IDS};
use crate::state::AppState;

pub const DOWNLOAD_EVENT: &str = "launcher://download-event";
const CHECKPOINT_FILE: &str = "download-checkpoint.json";
const CHECKPOINT_SCHEMA: u32 = 1;
const CHECKPOINT_INTERVAL_MS: u64 = 650;
const RESUMABLE_ACTIONS: [&str; 3] = ["incremental-download", "checkout", "sync"];

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TransferProgress {
    pub action: String,
    pub label: String,
    pub completed_bytes: u64,
    pub total_bytes: u64,
    pub speed_bps: f64,
    pub percent: f64,
    pub eta_seconds: Option<f64>,
    pub file: Option<String>,
    pub downloading: bool,
    pub indeterminate: bool,
    pub updated_at_ms: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DownloadCheckpoint {
    pub schema: u32,
    pub action: String,
    pub label: String,
    #[serde(default)]
    pub target: Option<String>,
    #[serde(default)]
    pub cache_mode: Option<String>,
    #[serde(default)]
    pub force_verify: bool,
    #[serde(default)]
    pub paused: bool,
    pub progress: TransferProgress,
    pub saved_at_ms: u64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct RawProgress {
    #[serde(default)]
    pub downloading: bool,
    #[serde(default)]
    pub completed: f64,
    #[serde(default)]
    pub total: f64,
    #[serde(default)]
    pub speed: f64,
    #[serde(default)]
    pub file: Option<String>,
    #[serde(default)]
    pub timestamp_ms: u64,
}

#[derive(Clone, Debug, Default)]
pub struct ResumeSpec {
    pub resumable: bool,
    pub action: String,
    pub label: String,
    pub target: Option<String>,
    pub cache_mode: Option<String>,
    pub force_verify: bool,
}

impl ResumeSpec {
    pub fn resumable(action: &str, label: &str) -> Self {
        Self {
            resumable: true,
            action: action.to_string(),
            label: label.to_string(),
            ..Self::default()
        }
    }

    pub fn non_resumable(action: &str, label: &str) -> Self {
        Self {
            resumable: false,
            action: action.to_string(),
            label: label.to_string(),
            ..Self::default()
        }
    }
}

#[derive(Default)]
pub struct DownloadRuntime {
    pub active: bool,
    pub spec: Option<ResumeSpec>,
    pub progress: Option<TransferProgress>,
    pub has_transfer: bool,
    last_saved_ms: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn checkpoint_path() -> PathBuf {
    config::config_dir().join(CHECKPOINT_FILE)
}

fn persist_checkpoint(checkpoint: &DownloadCheckpoint) -> Result<(), String> {
    let path = checkpoint_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("无法创建下载断点目录：{e}"))?;
    }
    let json = serde_json::to_vec(checkpoint).map_err(|e| format!("无法编码下载断点：{e}"))?;
    let temp = path.with_file_name(format!(
        "{}.{}.{}.tmp",
        CHECKPOINT_FILE,
        std::process::id(),
        now_ms()
    ));
    fs::write(&temp, &json).map_err(|e| format!("无法写入下载断点：{e}"))?;
    if fs::rename(&temp, &path).is_err() {
        let _ = fs::remove_file(&path);
        fs::rename(&temp, &path).map_err(|e| {
            let _ = fs::remove_file(&temp);
            format!("无法保存下载断点：{e}")
        })?;
    }
    Ok(())
}

fn remove_checkpoint() {
    let _ = fs::remove_file(checkpoint_path());
}

fn checkpoint_from(rt: &DownloadRuntime, paused: bool) -> Option<DownloadCheckpoint> {
    let spec = rt.spec.as_ref()?;
    let progress = rt.progress.as_ref()?;
    if !spec.resumable || !rt.has_transfer {
        return None;
    }
    Some(DownloadCheckpoint {
        schema: CHECKPOINT_SCHEMA,
        action: spec.action.clone(),
        label: spec.label.clone(),
        target: spec.target.clone(),
        cache_mode: spec.cache_mode.clone(),
        force_verify: spec.force_verify,
        paused,
        progress: progress.clone(),
        saved_at_ms: now_ms(),
    })
}

/// Start tracking a new long-running transfer operation. Existing checkpoint
/// files are left on disk until the new operation either makes transfer
/// progress (which atomically replaces them) or completes successfully.
pub fn begin_operation(state: &AppState, spec: ResumeSpec) {
    let mut rt = state.download.lock().unwrap_or_else(|e| e.into_inner());
    rt.active = true;
    rt.spec = Some(spec);
    rt.progress = None;
    rt.has_transfer = false;
    rt.last_saved_ms = 0;
}

pub fn handle_progress(app: &AppHandle, state: &AppState, raw: RawProgress) {
    let mut persist: Option<DownloadCheckpoint> = None;
    let payload = {
        let mut rt = state.download.lock().unwrap_or_else(|e| e.into_inner());
        if !rt.active {
            return;
        }
        let spec = rt.spec.clone().unwrap_or_default();
        let total_bytes = if raw.total.is_finite() && raw.total > 0.0 {
            raw.total.round() as u64
        } else {
            0
        };
        let completed_bytes = if raw.completed.is_finite() && raw.completed > 0.0 {
            raw.completed.round() as u64
        } else {
            0
        };
        let completed_bytes = completed_bytes.min(total_bytes.max(completed_bytes));
        let percent = if total_bytes > 0 {
            ((completed_bytes as f64 / total_bytes as f64) * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        };
        let speed_bps = if raw.downloading && raw.speed.is_finite() && raw.speed > 0.0 {
            raw.speed
        } else {
            0.0
        };
        let eta_seconds = if speed_bps > 1.0 && total_bytes > completed_bytes {
            Some((total_bytes - completed_bytes) as f64 / speed_bps)
        } else {
            None
        };
        let timestamp = if raw.timestamp_ms > 0 {
            raw.timestamp_ms
        } else {
            now_ms()
        };
        let payload = TransferProgress {
            action: spec.action.clone(),
            label: spec.label.clone(),
            completed_bytes,
            total_bytes,
            speed_bps,
            percent,
            eta_seconds,
            file: raw.file.filter(|value| !value.trim().is_empty()),
            downloading: raw.downloading,
            indeterminate: total_bytes == 0,
            updated_at_ms: timestamp,
        };
        if raw.downloading {
            rt.has_transfer = true;
        }
        rt.progress = Some(payload.clone());
        if rt.has_transfer && spec.resumable {
            let due = timestamp.saturating_sub(rt.last_saved_ms) >= CHECKPOINT_INTERVAL_MS
                || timestamp < rt.last_saved_ms;
            if due {
                if let Some(checkpoint) = checkpoint_from(&rt, false) {
                    persist = Some(checkpoint);
                    rt.last_saved_ms = timestamp;
                }
            }
        }
        payload
    };
    if let Some(checkpoint) = persist {
        let _ = persist_checkpoint(&checkpoint);
    }
    let _ = app.emit(DOWNLOAD_EVENT, &payload);
}

/// Finish the tracked operation. Success removes any pending checkpoint;
/// a failed resumable transfer keeps the latest snapshot for the next launch.
pub fn finish_operation(state: &AppState, success: bool) {
    let mut rt = state.download.lock().unwrap_or_else(|e| e.into_inner());
    if !rt.active {
        return;
    }
    let resumable = rt.spec.as_ref().map(|s| s.resumable).unwrap_or(false);
    if success {
        if resumable {
            // Clear a pending checkpoint only when this operation actually
            // transferred bytes or completed the same kind of saved work.
            // A healthy launch that runs a no-op checkout must not erase an
            // unrelated interrupted predownload's checkpoint.
            let spec_action = rt.spec.as_ref().map(|s| s.action.clone()).unwrap_or_default();
            let saved_action = pending_download().map(|saved| saved.action);
            if rt.has_transfer || saved_action.as_deref() == Some(spec_action.as_str()) {
                remove_checkpoint();
            }
        }
    } else if resumable {
        if let Some(checkpoint) = checkpoint_from(&rt, true) {
            let _ = persist_checkpoint(&checkpoint);
        }
    }
    rt.active = false;
    rt.spec = None;
    rt.progress = None;
    rt.has_transfer = false;
    rt.last_saved_ms = 0;
}

/// Close priority: save the last known progress synchronously, request worker
/// cancellation, and kill the active child tree without waiting for task logic.
pub fn interrupt_for_close(state: &AppState) {
    state.request_cancel();
    {
        let mut rt = state.download.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(checkpoint) = checkpoint_from(&rt, true) {
            let _ = persist_checkpoint(&checkpoint);
            rt.last_saved_ms = now_ms();
        }
    }
    if let Some(pid) = state.active_pid() {
        crate::process::terminate_process_tree(pid);
    }
}

/// "Enter the game" priority: only a running, resumable incremental download
/// can be paused. Save a paused checkpoint synchronously, mark the pause
/// reason, then stop the active child tree. Returns false when there is no
/// such transfer to pause (the caller then just continues its launch flow).
pub fn pause_active(state: &AppState) -> bool {
    let pid;
    {
        let mut rt = state.download.lock().unwrap_or_else(|e| e.into_inner());
        let is_incremental = rt.active
            && rt
                .spec
                .as_ref()
                .map(|spec| spec.resumable && spec.action == "incremental-download")
                .unwrap_or(false);
        if !is_incremental {
            return false;
        }
        if let Some(checkpoint) = checkpoint_from(&rt, true) {
            let _ = persist_checkpoint(&checkpoint);
            rt.last_saved_ms = now_ms();
        }
        state.request_pause();
        pid = state.active_pid();
    }
    if let Some(pid) = pid {
        crate::process::terminate_process_tree(pid);
    }
    true
}

/// Manually cancel the current job (download, update, predownload, resource
/// download, backend update, ...): mark the cancellation request and kill the
/// active child process tree. Returns false when no job is running.
pub fn cancel_active(state: &AppState) -> bool {
    let pid = state.active_pid();
    if pid.is_none() && !state.has_active_job() {
        return false;
    }
    state.request_user_cancel();
    if let Some(pid) = pid {
        crate::process::terminate_process_tree(pid);
    }
    true
}

fn valid_pending(checkpoint: &DownloadCheckpoint) -> bool {
    if checkpoint.schema != CHECKPOINT_SCHEMA {
        return false;
    }
    if !RESUMABLE_ACTIONS.contains(&checkpoint.action.as_str()) {
        return false;
    }
    if checkpoint.action == "checkout" {
        let valid_target = checkpoint
            .target
            .as_deref()
            .map(|v| SERVER_IDS.contains(&v))
            .unwrap_or(false);
        if !valid_target {
            return false;
        }
        if let Some(mode) = checkpoint.cache_mode.as_deref() {
            if !CACHE_MODES.contains(&mode) {
                return false;
            }
        }
    }
    checkpoint.progress.completed_bytes <= checkpoint.progress.total_bytes.max(checkpoint.progress.completed_bytes)
}

pub fn pending_download() -> Option<DownloadCheckpoint> {
    let bytes = fs::read(checkpoint_path()).ok()?;
    let checkpoint: DownloadCheckpoint = serde_json::from_slice(&bytes).ok()?;
    valid_pending(&checkpoint).then_some(checkpoint)
}

pub fn discard_pending() -> Result<(), String> {
    match fs::remove_file(checkpoint_path()) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("无法丢弃已保存的下载进度：{error}")),
    }
}

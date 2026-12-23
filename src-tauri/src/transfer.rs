use std::env;
use std::fs;
use std::io::{BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::Value;
use tauri::AppHandle;

use crate::config;
use crate::download::{self, RawProgress, ResumeSpec};
use crate::process::{self, emit_log};
use crate::state::{AppState, CancelReason};

const BRIDGE_SOURCE: &str = include_str!("../resources/ww_transfer_bridge.py");
const PROTOCOL_PREFIX: &str = "@@WW_TRANSFER@@";

#[derive(Clone, Debug, Default)]
pub struct RunOutcome {
    pub exit_code: Option<i32>,
    /// The launcher window was closed while the child was running.
    pub interrupted: bool,
    /// The person pressed Cancel in the UI.
    pub cancelled: bool,
    pub stalled: bool,
    /// The user asked to enter the game; the resumable transfer was frozen
    /// and its checkpoint kept instead of being treated as an error.
    pub paused: bool,
}

impl RunOutcome {
    pub fn success(&self) -> bool {
        self.exit_code == Some(0)
            && !self.interrupted
            && !self.cancelled
            && !self.stalled
            && !self.paused
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum StreamKind {
    Stdout,
    Stderr,
}

struct RunOnce {
    outcome: RunOutcome,
    bridge_unavailable: bool,
}

fn env_nonempty(name: &str) -> Option<String> {
    env::var(name)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

fn bridge_path() -> Result<PathBuf, String> {
    let dir = env::temp_dir().join("ww-launcher-tauri");
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建临时目录：{e}"))?;
    let path = dir.join("ww_transfer_bridge.py");
    let needs_write = fs::read_to_string(&path)
        .map(|existing| existing != BRIDGE_SOURCE)
        .unwrap_or(true);
    if needs_write {
        fs::write(&path, BRIDGE_SOURCE).map_err(|e| format!("无法释放下载进度桥接脚本：{e}"))?;
    }
    Ok(path)
}

fn bridge_python() -> Option<PathBuf> {
    if env_nonempty("WW_LAUNCHER_DIRECT_WW").as_deref() == Some("1") {
        return None;
    }
    if let Some(path) = env_nonempty("WW_LAUNCHER_TRANSFER_PYTHON") {
        return Some(PathBuf::from(path));
    }
    let python = config::find_ww_python()?;
    let name = python
        .file_name()
        .map(|v| v.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if name.starts_with("python") {
        Some(python)
    } else {
        None
    }
}

/// Default seconds are intentionally conservative because a healthy ww task
/// can stay silent while hashing or merging. Tests can shorten via env.
pub fn stall_timeout(default_seconds: u64) -> Duration {
    env_nonempty("WW_LAUNCHER_TOOL_STALL_MS")
        .and_then(|v| v.parse::<u64>().ok())
        .map(Duration::from_millis)
        .unwrap_or_else(|| Duration::from_secs(default_seconds))
}

fn kill_child(child: &mut Child) {
    if let Ok(Some(_)) = child.try_wait() {
        return;
    }
    process::terminate_process_tree(child.id());
    let _ = child.kill();
    let _ = child.wait();
}

fn spawn_reader<R: Read + Send + 'static>(
    pipe: R,
    kind: StreamKind,
    sender: mpsc::Sender<(StreamKind, String)>,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let mut reader = BufReader::new(pipe);
        let mut carry: Vec<u8> = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            match reader.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(count) => {
                    for byte in &chunk[..count] {
                        if *byte == b'\n' || *byte == b'\r' {
                            if !carry.is_empty() {
                                let text = process::strip_ansi(&String::from_utf8_lossy(&carry));
                                if !text.trim().is_empty() {
                                    let _ = sender.send((kind, text));
                                }
                                carry.clear();
                            }
                        } else {
                            // Keep ANSI escape bytes in the buffer; strip_ansi
                            // removes complete escape sequences per segment.
                            carry.push(*byte);
                        }
                    }
                }
            }
        }
        if !carry.is_empty() {
            let text = process::strip_ansi(&String::from_utf8_lossy(&carry));
            if !text.trim().is_empty() {
                let _ = sender.send((kind, text));
            }
        }
    })
}

struct LineState {
    last_activity: Instant,
    last_progress_key: Option<(u64, u64, bool)>,
    bridge_unavailable: bool,
}

fn handle_protocol_line(
    app: &AppHandle,
    state: &AppState,
    action: &str,
    payload: &str,
    lines: &mut LineState,
) {
    let Ok(value) = serde_json::from_str::<Value>(payload) else {
        return;
    };
    let event = value.get("event").and_then(Value::as_str).unwrap_or("");
    match event {
        "progress" => {
            if let Ok(raw) = serde_json::from_value::<RawProgress>(value) {
                let key = (
                    raw.completed.max(0.0).round() as u64,
                    raw.total.max(0.0).round() as u64,
                    raw.downloading,
                );
                let processing_at_full_progress =
                    raw.total > 0.0 && raw.completed >= raw.total;
                if lines.last_progress_key != Some(key)
                    || !raw.downloading
                    || processing_at_full_progress
                {
                    lines.last_activity = Instant::now();
                    lines.last_progress_key = Some(key);
                }
                download::handle_progress(app, state, raw);
            }
        }
        "activity" => {
            // Local hashing/merge phases are making progress even when no
            // network bytes are moving; this is not a helper stall.
            lines.last_activity = Instant::now();
        }
        "bridge-unavailable" => {
            lines.bridge_unavailable = true;
        }
        "bridge-ready" | "exit" => {}
        other => {
            emit_log(
                app,
                action,
                format!("[提示] 传输桥接事件：{other}"),
                Some("warn"),
            );
        }
    }
}

fn run_once(
    app: &AppHandle,
    state: &AppState,
    action: &str,
    ww: &Path,
    game_dir: &Path,
    ww_args: &[String],
    stdin_payload: Option<&str>,
    stall: Option<Duration>,
    force_direct: bool,
) -> Result<RunOnce, String> {
    let python = if force_direct { None } else { bridge_python() };
    let mut cmd = if let Some(python) = python.as_deref() {
        let bridge = bridge_path()?;
        let mut cmd = process::hidden_command(python);
        cmd.arg("-X")
            .arg("utf8")
            .arg(&bridge)
            .arg("--")
            .args(ww_args);
        cmd
    } else {
        let mut cmd = process::hidden_command(ww);
        cmd.args(ww_args);
        cmd
    };
    cmd.current_dir(game_dir)
        .stdin(if stdin_payload.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("无法启动命令：{e}"))?;
    let pid = child.id();
    if let Some(payload) = stdin_payload {
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(payload.as_bytes());
            let _ = stdin.flush();
        }
    }
    if !state.register_child(pid) {
        kill_child(&mut child);
        state.clear_child(pid);
        let reason = state.cancel_reason();
        let paused = reason == Some(CancelReason::Pause);
        let cancelled = reason == Some(CancelReason::Cancel);
        let interrupted = reason == Some(CancelReason::Close);
        return Ok(RunOnce {
            outcome: RunOutcome {
                exit_code: None,
                interrupted,
                cancelled,
                stalled: false,
                paused,
            },
            bridge_unavailable: false,
        });
    }
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let (sender, receiver) = mpsc::channel::<(StreamKind, String)>();
    let out_handle = stdout.map(|pipe| spawn_reader(pipe, StreamKind::Stdout, sender.clone()));
    let err_handle = stderr.map(|pipe| spawn_reader(pipe, StreamKind::Stderr, sender.clone()));
    drop(sender);

    let mut lines = LineState {
        last_activity: Instant::now(),
        last_progress_key: None,
        bridge_unavailable: false,
    };
    let mut stalled = false;
    let mut interrupted = false;
    let mut cancelled = false;
    let mut paused = false;
    let exit_code: Option<i32> = loop {
        while let Ok((kind, text)) = receiver.try_recv() {
            process_line(app, state, action, kind, &text, &mut lines);
        }
        match child.try_wait() {
            Ok(Some(status)) => {
                break Some(status.code().unwrap_or(-1));
            }
            Ok(None) => {}
            Err(error) => {
                kill_child(&mut child);
                if let Some(handle) = out_handle {
                    let _ = handle.join();
                }
                if let Some(handle) = err_handle {
                    let _ = handle.join();
                }
                state.clear_child(pid);
                return Err(format!("等待命令结束失败：{error}"));
            }
        }
        if state.is_cancelled() {
            match state.cancel_reason() {
                Some(CancelReason::Pause) => paused = true,
                Some(CancelReason::Cancel) => cancelled = true,
                _ => interrupted = true,
            }
            kill_child(&mut child);
            break child.try_wait().ok().flatten().and_then(|s| s.code());
        }
        if let Some(limit) = stall {
            if !stalled && lines.last_activity.elapsed() >= limit {
                stalled = true;
                kill_child(&mut child);
                break child.try_wait().ok().flatten().and_then(|s| s.code());
            }
        }
        match receiver.recv_timeout(Duration::from_millis(40)) {
            Ok((kind, text)) => {
                process_line(app, state, action, kind, &text, &mut lines);
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => {
                thread::sleep(Duration::from_millis(25));
            }
        }
    };

    if let Some(handle) = out_handle {
        let _ = handle.join();
    }
    if let Some(handle) = err_handle {
        let _ = handle.join();
    }
    while let Ok((kind, text)) = receiver.try_recv() {
        process_line(app, state, action, kind, &text, &mut lines);
    }
    state.clear_child(pid);
    // The child may have exited on the same tick a pause/close was requested;
    // never let that race turn a paused transfer into a successful completion.
    match state.cancel_reason() {
        Some(CancelReason::Pause) => {
            paused = true;
            interrupted = false;
            cancelled = false;
        }
        Some(CancelReason::Close) => {
            interrupted = true;
            paused = false;
            cancelled = false;
        }
        Some(CancelReason::Cancel) => {
            cancelled = true;
            interrupted = false;
            paused = false;
        }
        None => {}
    }
    Ok(RunOnce {
        outcome: RunOutcome {
            exit_code,
            interrupted,
            cancelled,
            stalled,
            paused,
        },
        bridge_unavailable: lines.bridge_unavailable,
    })
}

fn process_line(
    app: &AppHandle,
    state: &AppState,
    action: &str,
    _kind: StreamKind,
    text: &str,
    lines: &mut LineState,
) {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return;
    }
    if let Some(payload) = trimmed.strip_prefix(PROTOCOL_PREFIX) {
        handle_protocol_line(app, state, action, payload, lines);
        return;
    }
    emit_log(app, action, text.to_string(), None);
    lines.last_activity = Instant::now();
}

/// Run a ww command while streaming structured transfer progress. The bridge
/// keeps upstream's package untouched; if its Python entry is unavailable the
/// command transparently falls back to invoking the configured ww executable.
pub fn run_ww(
    app: &AppHandle,
    state: &AppState,
    action: &str,
    ww: &Path,
    game_dir: &Path,
    ww_args: &[String],
    stdin_payload: Option<&str>,
    spec: ResumeSpec,
    stall: Option<Duration>,
) -> Result<RunOutcome, String> {
    download::begin_operation(state, spec);
    let first = run_once(
        app, state, action, ww, game_dir, ww_args, stdin_payload, stall, false,
    );
    let result = match first {
        Ok(result) if result.bridge_unavailable => {
            run_once(
                app, state, action, ww, game_dir, ww_args, stdin_payload, stall, true,
            )
        }
        other => other,
    };
    let finished = match result {
        Ok(result) => {
            download::finish_operation(state, result.outcome.success());
            Ok(result.outcome)
        }
        Err(error) => {
            download::finish_operation(state, false);
            Err(error)
        }
    };
    state.clear_cancel();
    finished
}

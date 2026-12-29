//! Game process session state: 1 Hz running-pid polling, launch timeout
//! tracking, hot-patch restart lock consumption, and game log tailing.

use std::collections::HashSet;
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::config::{self, LaunchSettings};
use crate::process::emit_log;
use crate::runtime;
use crate::state::AppState;
use crate::ww;

pub const GAME_ACTION: &str = "game";
pub const GAME_STATE_EVENT: &str = "launcher://game-state";

const POLL_INTERVAL: Duration = Duration::from_secs(1);
const LAUNCH_TIMEOUT: Duration = Duration::from_secs(25);
const PID_DEAD_GRACE: Duration = Duration::from_secs(1);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameStatus {
    pub running: bool,
    pub launching: bool,
    pub stopping: bool,
}

#[derive(Clone, Debug, Default)]
pub struct GameSession {
    status: GameStatus,
    launching_since: Option<Instant>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PollOutcome {
    pub previous_running: bool,
    pub running: bool,
    pub changed: bool,
    pub restart_eligible: bool,
    pub launch_timeout: bool,
}

impl GameSession {
    pub fn status(&self) -> GameStatus {
        self.status
    }

    pub fn begin_launch(&mut self, now: Instant) {
        self.status.launching = true;
        self.launching_since = Some(now);
    }

    pub fn launch_failed(&mut self) {
        self.status.launching = false;
        self.launching_since = None;
    }

    pub fn begin_stop(&mut self) {
        self.status.stopping = true;
    }

    pub fn finish_stop(&mut self, success: bool) {
        self.status.stopping = false;
        if success {
            self.status.running = false;
            self.status.launching = false;
            self.launching_since = None;
        }
    }

    pub fn finish_force_kill(&mut self) {
        self.status = GameStatus::default();
        self.launching_since = None;
    }

    pub fn poll(&mut self, running: bool, now: Instant) -> PollOutcome {
        let before = self.status;
        let was_running = self.status.running;
        let restart_eligible =
            was_running && !running && !self.status.stopping && !self.status.launching;
        let mut launch_timeout = false;
        self.status.running = running;
        if running {
            if self.status.launching {
                self.status.launching = false;
                self.launching_since = None;
            }
        } else if self.status.launching
            && self
                .launching_since
                .is_some_and(|started| now.saturating_duration_since(started) > LAUNCH_TIMEOUT)
        {
            self.status.launching = false;
            self.launching_since = None;
            launch_timeout = true;
        }
        PollOutcome {
            previous_running: was_running,
            running,
            changed: before != self.status,
            restart_eligible,
            launch_timeout,
        }
    }
}

pub fn emit_status(app: &AppHandle, state: &AppState) {
    let _ = app.emit(GAME_STATE_EVENT, state.game_status());
}

pub fn spawn_monitor(app: AppHandle, state: AppState) {
    let _ = thread::Builder::new()
        .name("ww-game-monitor".into())
        .spawn(move || {
            let mut last = state.game_status();
            loop {
                thread::sleep(POLL_INTERVAL);
                let cfg = config::load();
                let game_dir = cfg.game_dir.clone();
                let settings = LaunchSettings::from_config(&cfg);
                let running = game_dir
                    .as_deref()
                    .filter(|path| path.is_dir())
                    .is_some_and(|path| runtime::game_running(path, &settings));
                let outcome = state.game_poll(running);
                if outcome.launch_timeout {
                    emit_log(
                        &app,
                        GAME_ACTION,
                        "[提示] 未检测到游戏主进程，请查看运行日志",
                        Some("warn"),
                    );
                }
                let current = state.game_status();
                if current != last {
                    emit_status(&app, &state);
                    last = current;
                }
                if outcome.restart_eligible {
                    let Some(game_dir) = game_dir.as_deref() else {
                        continue;
                    };
                    if runtime::take_restart_lock(game_dir) {
                        emit_log(
                            &app,
                            GAME_ACTION,
                            "检测到热补丁重启标记，正在重新启动游戏",
                            None,
                        );
                        let request = state
                            .last_launch_request()
                            .unwrap_or_else(|| ww::restart_request(&state, game_dir));
                        let app_restart = app.clone();
                        let state_restart = state.clone();
                        let _ = thread::Builder::new()
                            .name("ww-game-restart".into())
                            .spawn(move || {
                                let _ = ww::launch(&app_restart, &state_restart, request);
                            });
                    }
                }
            }
        });
}

fn game_log_is_noise(line: &str) -> bool {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.contains('\u{FFFD}') || trimmed.starts_with("fixme:") {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("logwindows: error:") {
        return lower.contains("[callstack]")
            || lower.contains("can't get jsstacktrace")
            || lower.contains("can't get csharpstacktrace")
            || trimmed == "LogWindows: Error:";
    }
    if lower.starts_with("logd3d12rhi: error:") || lower.starts_with("logpakfile: error:") {
        return false;
    }
    if lower.starts_with("logkuropak: error:") {
        return !lower.contains("mounted failed");
    }
    const SIGNALS: [&str; 8] = [
        "wine: unimplemented function",
        "wine: call from",
        "unhandled exception",
        "native crash reporting",
        "fatal error!",
        "assertion failed",
        "out of memory",
        "backtrace:",
    ];
    !SIGNALS.iter().any(|signal| lower.contains(signal))
}

fn game_log_key(line: &str) -> String {
    line.chars()
        .filter(|character| character.is_alphabetic())
        .flat_map(char::to_lowercase)
        .take(160)
        .collect()
}

#[cfg(unix)]
fn pid_alive(pid: u32) -> bool {
    let Ok(stat) = fs::read_to_string(format!("/proc/{pid}/stat")) else {
        return false;
    };
    let Some((_, rest)) = stat.rsplit_once(')') else {
        return false;
    };
    !matches!(rest.trim_start().chars().next(), Some('Z' | 'X') | None)
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(
        desired_access: u32,
        inherit_handle: i32,
        process_id: u32,
    ) -> *mut core::ffi::c_void;
    fn GetExitCodeProcess(handle: *mut core::ffi::c_void, exit_code: *mut u32) -> i32;
}

#[cfg(windows)]
fn pid_alive(pid: u32) -> bool {
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const STILL_ACTIVE: u32 = 259;
    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if !handle.is_null() {
        let mut code = 0u32;
        let ok = unsafe { GetExitCodeProcess(handle, &mut code) };
        unsafe {
            windows_sys::Win32::Foundation::CloseHandle(handle);
        }
        return ok != 0 && code == STILL_ACTIVE;
    }
    crate::process::running_game_processes()
        .iter()
        .any(|process| process.pid == pid)
}

pub fn spawn_log_tail(app: AppHandle, path: PathBuf, pid: u32) {
    let _ = thread::Builder::new()
        .name("ww-game-log".into())
        .spawn(move || {
            let mut seen = HashSet::new();
            let mut offset = fs::metadata(&path)
                .map(|meta| meta.len().saturating_sub(16 * 1024))
                .unwrap_or(0);
            let mut dead_since: Option<Instant> = None;
            let mut carry = String::new();
            let deadline = Instant::now() + Duration::from_secs(30 * 60);
            loop {
                if let Ok(mut file) = fs::File::open(&path) {
                    let len = file.metadata().map(|meta| meta.len()).unwrap_or(0);
                    if len > offset {
                        if file.seek(SeekFrom::Start(offset)).is_ok() {
                            let mut buffer = Vec::new();
                            if file.read_to_end(&mut buffer).is_ok() {
                                offset += buffer.len() as u64;
                                carry.push_str(&String::from_utf8_lossy(&buffer));
                                while let Some(position) = carry.find('\n') {
                                    let line =
                                        carry[..position].trim_end_matches('\r').to_string();
                                    carry.drain(..=position);
                                    if !line.trim().is_empty()
                                        && !game_log_is_noise(&line)
                                        && seen.insert(game_log_key(&line))
                                    {
                                        emit_log(&app, GAME_ACTION, line, None);
                                    }
                                }
                            }
                        }
                    }
                }
                if pid_alive(pid) {
                    dead_since = None;
                } else {
                    let since = *dead_since.get_or_insert_with(Instant::now);
                    if since.elapsed() > PID_DEAD_GRACE {
                        break;
                    }
                }
                if Instant::now() > deadline {
                    break;
                }
                thread::sleep(Duration::from_millis(250));
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn launching_clears_when_process_is_running() {
        let mut session = GameSession::default();
        let now = Instant::now();
        session.begin_launch(now);
        assert!(session.status().launching);
        let outcome = session.poll(true, now + Duration::from_secs(1));
        assert!(outcome.changed);
        assert!(session.status().running);
        assert!(!session.status().launching);
    }

    #[test]
    fn launching_times_out_without_process() {
        let mut session = GameSession::default();
        let now = Instant::now();
        session.begin_launch(now);
        let outcome = session.poll(false, now + Duration::from_secs(24));
        assert!(!outcome.launch_timeout);
        assert!(session.status().launching);
        let outcome = session.poll(false, now + Duration::from_secs(26));
        assert!(outcome.launch_timeout);
        assert!(!session.status().launching);
    }

    #[test]
    fn natural_exit_allows_restart_lock() {
        let mut session = GameSession::default();
        let now = Instant::now();
        session.poll(true, now);
        let outcome = session.poll(false, now + Duration::from_secs(1));
        assert!(!session.status().running);
        assert!(outcome.restart_eligible);
    }

    #[test]
    fn active_stop_and_launch_block_restart_lock() {
        let mut stopping = GameSession::default();
        let now = Instant::now();
        stopping.poll(true, now);
        stopping.begin_stop();
        let outcome = stopping.poll(false, now + Duration::from_secs(1));
        assert!(!outcome.restart_eligible);
        stopping.finish_stop(true);
        assert!(!stopping.status().stopping);
        assert!(!stopping.status().running);

        let mut launching = GameSession::default();
        launching.begin_launch(now);
        launching.poll(true, now + Duration::from_secs(1));
        launching.begin_launch(now + Duration::from_secs(2));
        let outcome = launching.poll(false, now + Duration::from_secs(3));
        assert!(!outcome.restart_eligible);
    }
}

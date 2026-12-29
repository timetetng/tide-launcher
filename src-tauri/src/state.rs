use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use crate::download::DownloadRuntime;

/// Why the active helper process was stopped. Closing the window keeps
/// priority; pausing is the explicit "I want to enter the game now" gesture,
/// Cancel is the person pressing a cancel button in the UI.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CancelReason {
    Close,
    Pause,
    Cancel,
}

/// Mutating ww operations are serialized, while a cached status read stays
/// available. Closing the launcher is special: it never waits for a task, it
/// requests cancellation and kills the tracked child process tree immediately.
#[derive(Clone, Default)]
pub struct AppState {
    active: Arc<AtomicBool>,
    active_kind: Arc<Mutex<String>>,
    cancel_reason: Arc<Mutex<Option<CancelReason>>>,
    active_pid: Arc<Mutex<Option<u32>>>,
    last_server: Arc<Mutex<String>>,
    cached_tool_version: Arc<Mutex<String>>,
    game: Arc<Mutex<crate::game::GameSession>>,
    last_launch_request: Arc<Mutex<Option<crate::ww::LaunchRequest>>>,
    pub download: Arc<Mutex<DownloadRuntime>>,
}

impl AppState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn try_acquire(&self) -> Result<RunGuard, String> {
        self.try_acquire_kind("")
    }

    pub fn try_acquire_kind(&self, kind: &str) -> Result<RunGuard, String> {
        self.active
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .map(|_| {
                *self.active_kind.lock().unwrap_or_else(|e| e.into_inner()) = kind.to_string();
                RunGuard {
                    active: self.active.clone(),
                    active_kind: self.active_kind.clone(),
                }
            })
            .map_err(|_| "另一个任务正在进行，请等它结束后再试。".to_string())
    }

    pub fn active_kind(&self) -> String {
        self.active_kind
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn request_cancel(&self) {
        *self
            .cancel_reason
            .lock()
            .unwrap_or_else(|e| e.into_inner()) = Some(CancelReason::Close);
    }

    /// The person pressed a cancel button in the UI. A pending close or
    /// resume-pause request is never downgraded.
    pub fn request_user_cancel(&self) {
        let mut reason = self
            .cancel_reason
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        if reason.is_none() {
            *reason = Some(CancelReason::Cancel);
        }
    }

    /// Request a resumable pause. A pending close request is never downgraded.
    pub fn request_pause(&self) {
        let mut reason = self
            .cancel_reason
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        if reason.is_none() {
            *reason = Some(CancelReason::Pause);
        }
    }

    pub fn clear_cancel(&self) {
        *self
            .cancel_reason
            .lock()
            .unwrap_or_else(|e| e.into_inner()) = None;
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancel_reason
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .is_some()
    }

    pub fn cancel_reason(&self) -> Option<CancelReason> {
        *self
            .cancel_reason
            .lock()
            .unwrap_or_else(|e| e.into_inner())
    }

    /// True while a guarded (mutating) job is running.
    pub fn has_active_job(&self) -> bool {
        self.active.load(Ordering::SeqCst)
    }

    /// Publish the pid of the current child. Returns false when cancellation
    /// was already requested, so callers can kill a just-spawned process.
    pub fn register_child(&self, pid: u32) -> bool {
        *self.active_pid.lock().unwrap_or_else(|e| e.into_inner()) = Some(pid);
        !self.is_cancelled()
    }

    pub fn clear_child(&self, pid: u32) {
        let mut guard = self.active_pid.lock().unwrap_or_else(|e| e.into_inner());
        if *guard == Some(pid) {
            *guard = None;
        }
    }

    pub fn active_pid(&self) -> Option<u32> {
        *self.active_pid.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn remember_status(&self, status: &crate::ww::StatusInfo) {
        if status.ok && !status.server.is_empty() {
            *self.last_server.lock().unwrap_or_else(|e| e.into_inner()) = status.server.clone();
        }
        if !status.tool_version.is_empty() && status.tool_version != "—" {
            *self
                .cached_tool_version
                .lock()
                .unwrap_or_else(|e| e.into_inner()) = status.tool_version.clone();
        }
    }

    pub fn last_server(&self) -> String {
        self.last_server
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn cached_tool_version(&self) -> String {
        self.cached_tool_version
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn game_status(&self) -> crate::game::GameStatus {
        self.game
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .status()
    }

    pub fn game_begin_launch(&self) {
        self.game
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .begin_launch(std::time::Instant::now());
    }

    pub fn game_launch_failed(&self) {
        self.game
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .launch_failed();
    }

    pub fn game_begin_stop(&self) {
        self.game
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .begin_stop();
    }

    pub fn game_finish_stop(&self, success: bool) {
        self.game
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .finish_stop(success);
    }

    pub fn game_finish_force_kill(&self) {
        self.game
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .finish_force_kill();
    }

    pub fn game_poll(&self, running: bool) -> crate::game::PollOutcome {
        self.game
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .poll(running, std::time::Instant::now())
    }

    pub fn remember_launch_request(&self, request: &crate::ww::LaunchRequest) {
        *self
            .last_launch_request
            .lock()
            .unwrap_or_else(|e| e.into_inner()) = Some(request.clone());
    }

    pub fn last_launch_request(&self) -> Option<crate::ww::LaunchRequest> {
        self.last_launch_request
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }
}

pub struct RunGuard {
    active: Arc<AtomicBool>,
    active_kind: Arc<Mutex<String>>,
}

impl Drop for RunGuard {
    fn drop(&mut self) {
        self.active_kind
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clear();
        self.active.store(false, Ordering::SeqCst);
    }
}

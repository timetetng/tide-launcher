use std::ffi::OsString;
use std::fs;
use std::path::PathBuf;
use std::process::Stdio;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::config;
use crate::process;
use crate::state::AppState;

const BRIDGE_SOURCE: &str = include_str!("../resources/ww_clean_bridge.py");
const SUMMARY_TIMEOUT: Duration = Duration::from_secs(120);
const DELETE_TIMEOUT: Duration = Duration::from_secs(600);

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct CleanupUsage {
    #[serde(default)]
    pub files: u64,
    #[serde(default)]
    pub logical: u64,
    #[serde(default)]
    pub exclusive: u64,
    #[serde(default)]
    pub shared: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct CleanupTarget {
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub cleanup: String,
    #[serde(default)]
    pub active: bool,
    #[serde(default)]
    pub tier: String,
    #[serde(default)]
    pub server: String,
    #[serde(default)]
    pub empty: bool,
    #[serde(default)]
    pub usage: CleanupUsage,
    #[serde(default)]
    pub path_count: u32,
    #[serde(default)]
    pub default_tier: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct CleanupCategory {
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub targets: Vec<CleanupTarget>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct CleanupSummary {
    #[serde(default)]
    pub ok: bool,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub action: String,
    #[serde(default)]
    pub game_dir: String,
    #[serde(default)]
    pub active_server: String,
    #[serde(default)]
    pub active_tier: String,
    #[serde(default)]
    pub tiers: Vec<String>,
    #[serde(default)]
    pub categories: Vec<CleanupCategory>,
    #[serde(default)]
    pub game_running: bool,
    #[serde(default)]
    pub game_processes: Vec<String>,
}

impl CleanupSummary {
    fn error(message: impl Into<String>) -> Self {
        Self {
            ok: false,
            error: Some(message.into()),
            ..Self::default()
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CleanupDeleteRequest {
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub confirmed: bool,
    #[serde(default)]
    pub confirm_server: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct CleanupDeleteResult {
    #[serde(default)]
    pub ok: bool,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub action: String,
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub cleanup: String,
    #[serde(default)]
    pub tier: String,
    #[serde(default)]
    pub server: String,
    #[serde(default)]
    pub usage_before: CleanupUsage,
    #[serde(default)]
    pub freed: CleanupUsage,
    #[serde(default)]
    pub free_delta: Option<i64>,
}

impl CleanupDeleteResult {
    fn error(message: impl Into<String>) -> Self {
        Self {
            ok: false,
            error: Some(message.into()),
            ..Self::default()
        }
    }
}

fn bridge_path() -> Result<PathBuf, String> {
    let dir = std::env::temp_dir().join("ww-launcher-tauri");
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建临时目录：{e}"))?;
    let path = dir.join("ww_clean_bridge.py");
    let needs_write = fs::read_to_string(&path)
        .map(|existing| existing != BRIDGE_SOURCE)
        .unwrap_or(true);
    if needs_write {
        fs::write(&path, BRIDGE_SOURCE).map_err(|e| format!("无法释放清理桥接脚本：{e}"))?;
    }
    Ok(path)
}

fn stamp() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{}_{}", std::process::id(), nanos)
}

/// Invoke the bundled bridge through the ww-manager Python environment. The
/// bridge is the only cleanup engine: it calls upstream ww_manager functions
/// and carries the Windows compatibility shims already verified in this repo.
fn invoke_bridge(
    action: &str,
    game_dir: &std::path::Path,
    extra: &[OsString],
    timeout: Duration,
) -> Result<String, String> {
    let python = config::find_ww_python().ok_or_else(|| {
        "找不到 ww-manager 的 Python 运行环境（uv tool 安装目录）。请确认 ww 是通过 uv tool 安装的。"
            .to_string()
    })?;
    if !python.is_file() {
        return Err(format!("找不到清理服务解释器：{}", python.display()));
    }
    let bridge = bridge_path()?;
    let out_file = std::env::temp_dir()
        .join("ww-launcher-tauri")
        .join(format!("clean_{}.json", stamp()));
    let mut cmd = process::hidden_command(&python);
    cmd.arg(&bridge)
        .arg(action)
        .arg("--game-dir")
        .arg(game_dir)
        .arg("--out")
        .arg(&out_file)
        .args(extra)
        .current_dir(std::env::temp_dir())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let mut child = cmd.spawn().map_err(|e| format!("无法启动清理服务：{e}"))?;
    let deadline = Instant::now() + timeout;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    let _ = fs::remove_file(&out_file);
                    return Err("清理服务响应超时，请稍后重试。".to_string());
                }
                thread::sleep(Duration::from_millis(40));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = fs::remove_file(&out_file);
                return Err(format!("等待清理服务失败：{e}"));
            }
        }
    };
    let bytes = fs::read(&out_file);
    let _ = fs::remove_file(&out_file);
    match bytes {
        Ok(bytes) => String::from_utf8(bytes).map_err(|e| format!("清理服务返回的数据不是 UTF-8：{e}")),
        Err(_) => Err(format!(
            "清理服务没有返回结果（退出码 {}）。",
            status.code().unwrap_or(-1)
        )),
    }
}

pub fn summary() -> CleanupSummary {
    let cfg = config::load();
    let Some(game_dir) = cfg.game_dir.as_ref().filter(|p| p.is_dir()) else {
        return CleanupSummary::error(match cfg.game_dir.as_ref() {
            Some(path) => format!("找不到游戏目录：{}", path.display()),
            None => "找不到游戏目录，请检查 config.ini 的 GameDir。".to_string(),
        });
    };
    let raw = match invoke_bridge("summary", game_dir, &[], SUMMARY_TIMEOUT) {
        Ok(text) => text,
        Err(error) => return CleanupSummary::error(error),
    };
    let mut parsed: CleanupSummary = match serde_json::from_str(&raw) {
        Ok(value) => value,
        Err(e) => return CleanupSummary::error(format!("清理摘要无法解析：{e}")),
    };
    if !parsed.ok {
        if parsed.error.as_deref().unwrap_or("").trim().is_empty() {
            parsed.error = Some("清理服务未能读取摘要。".to_string());
        }
        return parsed;
    }
    let running = process::running_game_processes();
    parsed.game_running = !running.is_empty();
    parsed.game_processes = running
        .into_iter()
        .map(|p| format!("{} (PID {})", p.name, p.pid))
        .collect();
    let active_tier = parsed.active_tier.to_ascii_lowercase();
    for category in &mut parsed.categories {
        for target in &mut category.targets {
            target.default_tier = target.cleanup == "tier"
                && !target.tier.is_empty()
                && target.tier.to_ascii_lowercase() == active_tier;
        }
    }
    parsed
}

fn safe_identifier(value: &str) -> bool {
    !value.is_empty()
        && !value.starts_with('-')
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b':' || b == b'_' || b == b'-' || b == b'.')
}

pub fn delete(state: &AppState, request: CleanupDeleteRequest) -> CleanupDeleteResult {
    if !request.confirmed {
        return CleanupDeleteResult::error("缺少确认标记，未执行清理。");
    }
    if !safe_identifier(request.category.trim()) || !safe_identifier(request.key.trim()) {
        return CleanupDeleteResult::error("清理项标识不合法，未执行清理。");
    }
    if let Some(server) = request.confirm_server.as_deref() {
        if !server.is_empty()
            && !(server
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
                && !server.starts_with('-'))
        {
            return CleanupDeleteResult::error("确认用的服务器名不合法，未执行清理。");
        }
    }
    let _guard = match state.try_acquire() {
        Ok(guard) => guard,
        Err(message) => return CleanupDeleteResult::error(message),
    };
    let cfg = config::load();
    let Some(game_dir) = cfg.game_dir.as_ref().filter(|p| p.is_dir()) else {
        return CleanupDeleteResult::error(match cfg.game_dir.as_ref() {
            Some(path) => format!("找不到游戏目录：{}", path.display()),
            None => "找不到游戏目录，请检查 config.ini 的 GameDir。".to_string(),
        });
    };
    let running = process::running_game_processes();
    if !running.is_empty() {
        let names = running
            .iter()
            .map(|p| format!("{} (PID {})", p.name, p.pid))
            .collect::<Vec<_>>()
            .join("、");
        return CleanupDeleteResult::error(format!(
            "游戏正在运行（{names}），磁盘清理已锁定。请先关闭游戏再清理。"
        ));
    }
    let mut extra: Vec<OsString> = vec![
        "--category".into(),
        request.category.trim().into(),
        "--key".into(),
        request.key.trim().into(),
        "--confirmed".into(),
    ];
    if let Some(server) = request.confirm_server.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        extra.push("--confirm-server".into());
        extra.push(server.into());
    }
    let raw = match invoke_bridge("delete", game_dir, &extra, DELETE_TIMEOUT) {
        Ok(text) => text,
        Err(error) => return CleanupDeleteResult::error(error),
    };
    match serde_json::from_str::<CleanupDeleteResult>(&raw) {
        Ok(mut parsed) => {
            if !parsed.ok && parsed.error.as_deref().unwrap_or("").trim().is_empty() {
                parsed.error = Some("清理服务返回失败，但没有提供原因。".to_string());
            }
            parsed
        }
        Err(e) => {
            let detail: String = raw.chars().take(200).collect();
            CleanupDeleteResult::error(format!("清理结果无法解析：{e}（{detail}）"))
        }
    }
}

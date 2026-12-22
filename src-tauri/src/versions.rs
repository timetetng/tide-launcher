//! Read-only official latest-version lookup for the three game channels.
//!
//! Uses the installed ww-manager Python package's own URL/proxy helpers in a
//! short-lived child process. Nothing is downloaded or written into the game
//! directory; only the small public launcher metadata JSON is requested.

use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::config;
use crate::process;

const PROBE_SOURCE: &str = include_str!("../resources/ww_version_probe.py");
const PROBE_TIMEOUT: Duration = Duration::from_secs(12);

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct VersionEntry {
    pub ok: bool,
    pub version: String,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct LatestVersions {
    pub ok: bool,
    pub error: Option<String>,
    pub cn: VersionEntry,
    pub bilibili: VersionEntry,
    pub global: VersionEntry,
}

impl LatestVersions {
    fn failed(message: impl Into<String>) -> Self {
        let message = message.into();
        let entry = VersionEntry {
            ok: false,
            version: String::new(),
            error: Some(message.clone()),
        };
        Self {
            ok: false,
            error: Some(message),
            cn: entry.clone(),
            bilibili: entry.clone(),
            global: entry,
        }
    }
}

fn probe_path() -> Result<PathBuf, String> {
    let dir = std::env::temp_dir().join("ww-launcher-tauri");
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建版本检查临时目录：{e}"))?;
    let path = dir.join("ww_version_probe.py");
    let needs_write = fs::read_to_string(&path)
        .map(|existing| existing != PROBE_SOURCE)
        .unwrap_or(true);
    if needs_write {
        fs::write(&path, PROBE_SOURCE).map_err(|e| format!("无法释放版本检查脚本：{e}"))?;
    }
    Ok(path)
}

pub fn latest() -> LatestVersions {
    let Some(python) = config::find_ww_python() else {
        return LatestVersions::failed("找不到 ww-manager 的 Python 环境。");
    };
    if !python.is_file() {
        return LatestVersions::failed(format!("找不到版本检查解释器：{}", python.display()));
    }
    let script = match probe_path() {
        Ok(path) => path,
        Err(error) => return LatestVersions::failed(error),
    };
    let mut cmd = process::hidden_command(&python);
    cmd.arg(&script)
        .current_dir(std::env::temp_dir());
    let captured = match process::capture(cmd, PROBE_TIMEOUT) {
        Ok(value) => value,
        Err(error) => return LatestVersions::failed(format!("官方版本检查失败：{error}")),
    };
    if captured.exit_code != 0 {
        let detail = captured.stderr.trim();
        return LatestVersions::failed(if detail.is_empty() {
            format!("官方版本检查异常退出（退出码 {}）。", captured.exit_code)
        } else {
            format!("官方版本检查失败：{detail}")
        });
    }
    match serde_json::from_str::<LatestVersions>(captured.stdout.trim()) {
        Ok(mut parsed) => {
            if !parsed.ok && parsed.error.as_deref().unwrap_or("").trim().is_empty() {
                parsed.error = Some("部分服务器的官方版本暂时无法读取。".to_string());
            }
            parsed
        }
        Err(error) => LatestVersions::failed(format!("官方版本检查结果无法解析：{error}")),
    }
}

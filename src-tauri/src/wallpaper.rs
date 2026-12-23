//! Optional official wallpaper pack, fetched at runtime on explicit request.
//!
//! The open-source bundle ships three original scenes; this mirrors
//! `scripts/fetch_wallpapers.py` inside the desktop app. Artwork is written to
//! `%LOCALAPPDATA%\WwLauncher\wallpapers`, checked against the catalogue's
//! byte size and SHA-256, and never bundled or redistributed.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

use crate::config;
use crate::process::{self, emit_log};
use crate::state::AppState;

const CATALOG_JSON: &str = include_str!("../resources/wallpaper-pack.catalog.json");
const ACTION: &str = "wallpaper";
const USER_AGENT: &str = "tide-launcher-personal-wallpaper-fetch/0.7";
const FILE_TIMEOUT: Duration = Duration::from_secs(180);
pub const WALLPAPER_EVENT: &str = "launcher://wallpaper-event";

static FETCHING: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CatalogItem {
    order: u32,
    id: String,
    title: String,
    tab: String,
    file: String,
    source_url: String,
    width: u32,
    height: u32,
    bytes: u64,
    sha256: String,
    position: String,
    theme: Value,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperItem {
    pub order: u32,
    pub id: String,
    pub title: String,
    pub tab: String,
    pub file: String,
    pub source_url: String,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
    pub sha256: String,
    pub position: String,
    pub theme: Value,
    pub path: String,
    pub installed: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperStatus {
    pub ok: bool,
    pub dir: String,
    pub items: Vec<WallpaperItem>,
    pub installed_count: usize,
    pub total_count: usize,
    pub complete: bool,
    pub total_bytes: u64,
    pub installed_bytes: u64,
    pub busy: bool,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperProgress {
    pub action: String,
    pub phase: String,
    pub file: String,
    pub index: usize,
    pub count: usize,
    pub completed_bytes: u64,
    pub total_bytes: u64,
    pub percent: f64,
}

pub fn pack_dir() -> PathBuf {
    config::config_dir().join("wallpapers")
}

fn catalog() -> Vec<CatalogItem> {
    serde_json::from_str(CATALOG_JSON).unwrap_or_default()
}

fn sha256_file(path: &Path) -> Option<String> {
    let mut file = fs::File::open(path).ok()?;
    let mut digest = Sha256::new();
    let mut buffer = [0u8; 1024 * 1024];
    loop {
        let read = file.read(&mut buffer).ok()?;
        if read == 0 {
            break;
        }
        digest.update(&buffer[..read]);
    }
    let out = digest.finalize();
    let mut text = String::with_capacity(out.len() * 2);
    for byte in out.iter() {
        text.push_str(&format!("{byte:02x}"));
    }
    Some(text)
}

/// Size and SHA-256 must both match the catalogue entry.
fn is_valid(path: &Path, item: &CatalogItem) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() || meta.len() != item.bytes {
        return false;
    }
    sha256_file(path)
        .map(|digest| digest.eq_ignore_ascii_case(&item.sha256))
        .unwrap_or(false)
}

pub fn status() -> WallpaperStatus {
    let items = catalog();
    let dir = pack_dir();
    let mut rows = Vec::with_capacity(items.len());
    let mut installed_count = 0usize;
    let mut total_bytes = 0u64;
    let mut installed_bytes = 0u64;
    for item in &items {
        let path = dir.join(&item.file);
        let installed = is_valid(&path, item);
        total_bytes += item.bytes;
        if installed {
            installed_count += 1;
            installed_bytes += item.bytes;
        }
        rows.push(WallpaperItem {
            order: item.order,
            id: item.id.clone(),
            title: item.title.clone(),
            tab: item.tab.clone(),
            file: item.file.clone(),
            source_url: item.source_url.clone(),
            width: item.width,
            height: item.height,
            bytes: item.bytes,
            sha256: item.sha256.clone(),
            position: item.position.clone(),
            theme: item.theme.clone(),
            path: path.to_string_lossy().into_owned(),
            installed,
        });
    }
    WallpaperStatus {
        ok: true,
        dir: dir.to_string_lossy().into_owned(),
        total_count: rows.len(),
        installed_count,
        complete: !rows.is_empty() && installed_count == rows.len(),
        total_bytes,
        installed_bytes,
        busy: FETCHING.load(Ordering::SeqCst),
        items: rows,
        error: None,
    }
}

fn emit_progress(
    app: &AppHandle,
    phase: &str,
    file: &str,
    index: usize,
    count: usize,
    completed_bytes: u64,
    total_bytes: u64,
) {
    let percent = if total_bytes > 0 {
        ((completed_bytes as f64 / total_bytes as f64) * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };
    let _ = app.emit(
        WALLPAPER_EVENT,
        WallpaperProgress {
            action: ACTION.to_string(),
            phase: phase.to_string(),
            file: file.to_string(),
            index,
            count,
            completed_bytes,
            total_bytes,
            percent,
        },
    );
}

fn curl_program() -> PathBuf {
    if cfg!(windows) {
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
        PathBuf::from(root)
            .join("System32")
            .join("curl.exe")
    } else {
        PathBuf::from("curl")
    }
}

fn download_one(
    app: &AppHandle,
    state: &AppState,
    item: &CatalogItem,
    target: &Path,
    base_bytes: u64,
    total_bytes: u64,
    index: usize,
    count: usize,
) -> Result<(), String> {
    let part = target.with_file_name(format!("{}.part", item.file));
    let _ = fs::remove_file(&part);
    let mut cmd = process::hidden_command(curl_program());
    cmd.args([
        "-L",
        "--fail",
        "--silent",
        "--show-error",
        "--connect-timeout",
        "20",
        "--max-time",
        "180",
        "-A",
        USER_AGENT,
        "-o",
    ])
    .arg(&part)
    .arg(&item.source_url)
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|error| format!("无法启动下载程序：{error}"))?;
    let pid = child.id();
    if !state.register_child(pid) {
        let _ = child.kill();
        let _ = child.wait();
        let _ = fs::remove_file(&part);
        return Err("已取消".to_string());
    }
    let started = Instant::now();
    let exit = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) => {}
            Err(_) => break None,
        }
        if state.is_cancelled() {
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_file(&part);
            state.clear_child(pid);
            return Err("已取消".to_string());
        }
        if started.elapsed() > FILE_TIMEOUT {
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_file(&part);
            state.clear_child(pid);
            return Err("下载超时".to_string());
        }
        let partial = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
        emit_progress(
            app,
            "download",
            &item.file,
            index,
            count,
            base_bytes.saturating_add(partial),
            total_bytes,
        );
        thread::sleep(Duration::from_millis(200));
    };
    state.clear_child(pid);
    if state.is_cancelled() {
        let _ = fs::remove_file(&part);
        return Err("已取消".to_string());
    }
    let status = exit.ok_or_else(|| "无法读取下载进程状态".to_string())?;
    if !status.success() {
        let mut detail = String::new();
        if let Some(mut stderr) = child.stderr.take() {
            let _ = stderr.read_to_string(&mut detail);
        }
        let _ = fs::remove_file(&part);
        let detail = process::strip_ansi(detail.trim());
        let detail = if detail.is_empty() {
            format!("退出码 {}", status.code().unwrap_or(-1))
        } else {
            detail
        };
        return Err(format!("{}：{}", item.file, detail));
    }
    if !is_valid(&part, item) {
        let _ = fs::remove_file(&part);
        return Err(format!("{} 大小或 SHA-256 与清单不符", item.file));
    }
    fs::rename(&part, target).map_err(|error| format!("无法保存 {}：{error}", item.file))?;
    Ok(())
}

/// Download every missing or invalid wallpaper from its original URL.
pub fn fetch(app: &AppHandle, state: &AppState) -> Result<WallpaperStatus, String> {
    if FETCHING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("官方壁纸包正在下载，请稍候。".to_string());
    }
    // Wallpaper downloads share the tracked child pid and cancel flag with
    // ww-manager jobs. Take the same exclusive job guard so another task
    // cannot run (or clear the cancel flag) underneath the fetcher.
    let _guard = match state.try_acquire_kind(ACTION) {
        Ok(guard) => guard,
        Err(message) => {
            FETCHING.store(false, Ordering::SeqCst);
            return Err(message);
        }
    };
    state.clear_cancel();
    let result = fetch_inner(app, state);
    state.clear_cancel();
    FETCHING.store(false, Ordering::SeqCst);
    result?;
    Ok(status())
}

/// True while the wallpaper fetcher is running.
pub fn is_fetching() -> bool {
    FETCHING.load(Ordering::SeqCst)
}

/// Stop the running wallpaper fetch (kills the active curl child too).
pub fn cancel_fetch(state: &AppState) -> bool {
    if !is_fetching() {
        return false;
    }
    state.request_user_cancel();
    if let Some(pid) = state.active_pid() {
        crate::process::terminate_process_tree(pid);
    }
    true
}

fn fetch_inner(app: &AppHandle, state: &AppState) -> Result<WallpaperStatus, String> {
    let items = catalog();
    if items.is_empty() {
        return Err("壁纸清单为空。".to_string());
    }
    let dir = pack_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建壁纸目录：{e}"))?;
    let total_bytes: u64 = items.iter().map(|item| item.bytes).sum();
    let count = items.len();
    let mut completed_bytes = 0u64;
    emit_log(
        app,
        ACTION,
        "[开始] 正在拉取官方壁纸包（仅本机个人使用）…",
        None,
    );
    for (index, item) in items.iter().enumerate() {
        if state.is_cancelled() {
            emit_log(app, ACTION, "[提示] 已取消拉取官方壁纸包。", Some("warn"));
            return Err("已取消".to_string());
        }
        let target = dir.join(&item.file);
        let position = index + 1;
        if is_valid(&target, item) {
            completed_bytes += item.bytes;
            continue;
        }
        emit_log(
            app,
            ACTION,
            format!("[提示] 下载壁纸 {position}/{count}：{}", item.title),
            None,
        );
        emit_progress(
            app,
            "verify",
            &item.file,
            position,
            count,
            completed_bytes,
            total_bytes,
        );
        if let Err(error) = download_one(
            app,
            state,
            item,
            &target,
            completed_bytes,
            total_bytes,
            position,
            count,
        ) {
            if error == "已取消" || state.is_cancelled() {
                emit_log(app, ACTION, "[提示] 已取消拉取官方壁纸包。", Some("warn"));
                return Err("已取消".to_string());
            }
            emit_log(
                app,
                ACTION,
                format!("[错误] 下载 {} 失败：{error}", item.file),
                Some("error"),
            );
            return Err(format!("下载 {} 失败：{error}", item.file));
        }
        completed_bytes += item.bytes;
        emit_progress(
            app,
            "download",
            &item.file,
            position,
            count,
            completed_bytes,
            total_bytes,
        );
    }
    emit_progress(app, "done", "", count, count, total_bytes, total_bytes);
    emit_log(
        app,
        ACTION,
        format!("[完成] 官方壁纸包已就绪（{count} 张，校验通过）。"),
        Some("success"),
    );
    Ok(status())
}

/// Delete the locally fetched wallpaper pack.
pub fn remove() -> Result<WallpaperStatus, String> {
    if FETCHING.load(Ordering::SeqCst) {
        return Err("官方壁纸包正在下载，请稍候再删除。".to_string());
    }
    let dir = pack_dir();
    let mut first_error: Option<String> = None;
    if dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Err(error) = fs::remove_file(&path) {
                        first_error.get_or_insert_with(|| format!("{error}"));
                    }
                }
            }
        }
    }
    if let Some(error) = first_error {
        return Err(format!("删除壁纸文件失败：{error}"));
    }
    Ok(status())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_parses_and_is_ordered() {
        let items = catalog();
        assert_eq!(items.len(), 23);
        assert!(items.iter().all(|item| item.bytes > 0 && item.sha256.len() == 64));
        let mut orders: Vec<u32> = items.iter().map(|item| item.order).collect();
        orders.sort_unstable();
        assert_eq!(orders, (1..=23).collect::<Vec<u32>>());
    }

    #[test]
    fn sha256_matches_a_known_value() {
        let path = std::env::temp_dir().join(format!("ww-sha-test-{}.txt", std::process::id()));
        fs::write(&path, b"abc").unwrap();
        assert_eq!(
            sha256_file(&path).as_deref(),
            Some("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        );
        let _ = fs::remove_file(&path);
    }
}

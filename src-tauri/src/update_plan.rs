//! Read-only view of ww-manager's downloaded incremental plan.
//!
//! The plan itself is owned and written by upstream at
//! `<GameDir>/.ww_manager/download/packs/plan.json`. The launcher only reads it
//! so the tide deck can surface an already-ready bundle (and offer a guarded
//! apply through the existing `run_incremental` command). No directory is
//! created, no plan is repaired, and no cache file is modified here.

use std::fs;
use std::path::PathBuf;

use serde::Serialize;
use serde_json::Value;

use crate::config;

const PLAN_MAX_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Clone, Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePlanPack {
    pub name: String,
    pub from_version: String,
    pub to_version: String,
}

#[derive(Clone, Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePlan {
    /// A readable schema-1 plan exists in this game directory.
    pub available: bool,
    /// All packs have finished downloading; upstream may now apply the plan.
    pub ready: bool,
    pub predownload: bool,
    pub release_kind: String,
    pub apply_policy: String,
    pub server: String,
    pub tier: String,
    pub target_version: String,
    pub from_version: String,
    pub to_version: String,
    pub packs: Vec<UpdatePlanPack>,
    pub error: Option<String>,
}

fn invalid(reason: impl Into<String>) -> UpdatePlan {
    UpdatePlan {
        error: Some(reason.into()),
        ..UpdatePlan::default()
    }
}

fn read_plan(path: &PathBuf) -> UpdatePlan {
    let metadata = match fs::metadata(path) {
        Ok(value) => value,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return UpdatePlan::default(),
        Err(error) => return invalid(format!("无法读取更新计划：{error}")),
    };
    if !metadata.is_file() {
        return invalid("更新计划路径不是文件。");
    }
    if metadata.len() > PLAN_MAX_BYTES {
        return invalid("更新计划文件异常偏大，已拒绝读取。");
    }
    let bytes = match fs::read(path) {
        Ok(value) => value,
        Err(error) => return invalid(format!("无法读取更新计划：{error}")),
    };
    let value: Value = match serde_json::from_slice(&bytes) {
        Ok(value) => value,
        Err(error) => return invalid(format!("更新计划不是有效 JSON：{error}")),
    };
    let object = match value.as_object() {
        Some(value) => value,
        None => return invalid("更新计划格式无法识别。"),
    };
    if object.get("schema").and_then(Value::as_u64) != Some(1) {
        return invalid("不支持的更新计划版本。");
    }
    let Some(packs) = object.get("packs").and_then(Value::as_object) else {
        return invalid("更新计划缺少分包信息。");
    };
    let text = |value: Option<&Value>| -> String {
        value.and_then(Value::as_str).unwrap_or_default().to_string()
    };
    let parsed_packs: Vec<UpdatePlanPack> = packs
        .iter()
        .map(|(name, entry)| UpdatePlanPack {
            name: name.clone(),
            from_version: text(entry.get("from_version")),
            to_version: text(entry.get("to_version")),
        })
        .collect();
    let Some(common) = parsed_packs.iter().find(|entry| entry.name == "common") else {
        return invalid("更新计划缺少 common 分包。");
    };
    if common.to_version.trim().is_empty() || common.from_version.trim().is_empty() {
        return invalid("更新计划缺少版本信息。");
    }
    UpdatePlan {
        available: true,
        ready: object.get("ready").and_then(Value::as_bool).unwrap_or(false),
        predownload: object
            .get("predownload")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        release_kind: text(object.get("release_kind")),
        apply_policy: text(object.get("apply_policy")),
        server: text(object.get("server")),
        tier: text(object.get("tier")),
        target_version: common.to_version.clone(),
        from_version: common.from_version.clone(),
        to_version: common.to_version.clone(),
        packs: parsed_packs,
        error: None,
    }
}

/// Always returns a plain value; a missing game directory or plan means no
/// update is staged. This function never creates or writes anything.
pub fn latest() -> UpdatePlan {
    let cfg = config::load();
    let Some(game_dir) = cfg.game_dir.as_ref().filter(|path| path.is_dir()) else {
        return UpdatePlan::default();
    };
    let path = game_dir
        .join(".ww_manager")
        .join("download")
        .join("packs")
        .join("plan.json");
    read_plan(&path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_plan_is_silent() {
        let plan = read_plan(&PathBuf::from("Z:\\definitely-missing\\plan.json"));
        assert!(!plan.available);
        assert!(plan.error.is_none());
    }

    #[test]
    fn parses_common_target_and_pack_versions() {
        let dir = std::env::temp_dir().join("ww-launcher-plan-unit");
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("plan.json");
        fs::write(
            &path,
            r#"{"schema":1,"server":"cn","tier":"sd","ready":true,"predownload":true,
              "release_kind":"major","apply_policy":"wait_until_maintenance",
              "packs":{"common":{"from_version":"3.8.0","to_version":"4.0.0"},
                       "sd":{"from_version":"3.8.0","to_version":"4.0.0"}}}"#,
        )
        .unwrap();
        let plan = read_plan(&path);
        assert!(plan.available && plan.ready && plan.predownload);
        assert_eq!(plan.release_kind, "major");
        assert_eq!(plan.apply_policy, "wait_until_maintenance");
        assert_eq!(plan.target_version, "4.0.0");
        assert_eq!(plan.packs.len(), 2);
        let _ = fs::remove_file(path);
    }
}

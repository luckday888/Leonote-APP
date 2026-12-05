// 回收站 IPC：对象类型、PID 与还原目标校验

use serde::Deserialize;
use tauri::State;

use crate::api::trash::{TrashEmptyResult, TrashListResult, TrashPurgeResult, TrashRestoreResult};
use crate::error::SerializableError;
use crate::state::AppState;

/// 回收站列表请求
#[derive(Debug, Deserialize)]
pub struct TrashListRequest {
    /// 类型过滤，支持逗号分隔多值（与服务端 /trash 的 type 参数一致）
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default = "default_page")]
    pub page: i64,
    /// 每页条数，0 表示不分页
    #[serde(default)]
    pub page_size: i64,
}

fn default_page() -> i64 {
    1
}

/// 回收站对象请求
#[derive(Debug, Deserialize)]
pub struct TrashObjectRequest {
    pub kind: String,
    pub pid: String,
}

/// 回收站还原请求
#[derive(Debug, Deserialize)]
pub struct TrashRestoreRequest {
    pub kind: String,
    pub pid: String,
    #[serde(default)]
    pub target_notebook_pid: Option<String>,
}

/// 获取回收站列表
#[tauri::command]
pub async fn trash_list(
    state: State<'_, AppState>,
    req: TrashListRequest,
) -> Result<TrashListResult, SerializableError> {
    if let Some(kind) = req.kind.as_deref() {
        validate_kinds(kind)?;
    }
    if req.page < 1 {
        return Err(SerializableError::new("VALIDATION_FAILED", "页码无效"));
    }
    if !(0..=200).contains(&req.page_size) {
        return Err(SerializableError::new("VALIDATION_FAILED", "每页条数无效"));
    }
    state
        .api
        .trash_list(req.kind.as_deref(), req.q.as_deref(), req.page, req.page_size)
        .await
        .map_err(|e| e.to_serializable())
}

/// 还原回收站对象
#[tauri::command]
pub async fn trash_restore(
    state: State<'_, AppState>,
    req: TrashRestoreRequest,
) -> Result<TrashRestoreResult, SerializableError> {
    validate_kind(&req.kind)?;
    validate_pid(&req.pid)?;
    if let Some(pid) = &req.target_notebook_pid {
        validate_pid(pid)?;
    }
    state
        .api
        .trash_restore(&req.kind, &req.pid, req.target_notebook_pid.as_deref())
        .await
        .map_err(|e| e.to_serializable())
}

/// 彻底删除回收站对象
#[tauri::command]
pub async fn trash_purge(
    state: State<'_, AppState>,
    req: TrashObjectRequest,
) -> Result<TrashPurgeResult, SerializableError> {
    validate_kind(&req.kind)?;
    validate_pid(&req.pid)?;
    state
        .api
        .trash_purge(&req.kind, &req.pid)
        .await
        .map_err(|e| e.to_serializable())
}

/// 清空当前账号回收站
#[tauri::command]
pub async fn trash_empty(
    state: State<'_, AppState>,
) -> Result<TrashEmptyResult, SerializableError> {
    state
        .api
        .trash_empty()
        .await
        .map_err(|e| e.to_serializable())
}

fn validate_kinds(kinds: &str) -> Result<(), SerializableError> {
    for kind in kinds.split(',') {
        validate_kind(kind)?;
    }
    Ok(())
}

fn validate_kind(kind: &str) -> Result<(), SerializableError> {
    if matches!(
        kind,
        "all" | "note" | "notebook" | "todo" | "folder" | "mindmap" | "mindmap_folder"
    ) {
        return Ok(());
    }
    Err(SerializableError::new(
        "VALIDATION_FAILED",
        "回收站对象类型无效",
    ))
}

fn validate_pid(pid: &str) -> Result<(), SerializableError> {
    if pid.len() == 26 && pid.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(());
    }
    Err(SerializableError::new("VALIDATION_FAILED", "对象标识无效"))
}

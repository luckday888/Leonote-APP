// 标签 IPC：列表与维护操作的参数校验

use serde::Deserialize;
use tauri::State;

use crate::api::tags::{DeleteTagResult, Tag};
use crate::error::SerializableError;
use crate::state::AppState;

/// 创建标签请求
#[derive(Debug, Deserialize)]
pub struct CreateTagRequest {
    pub name: String,
}

/// 标签改名请求
#[derive(Debug, Deserialize)]
pub struct RenameTagRequest {
    pub pid: String,
    pub name: String,
}

/// 标签 PID 请求
#[derive(Debug, Deserialize)]
pub struct TagPidRequest {
    pub pid: String,
}

/// 获取当前用户全部标签
#[tauri::command]
pub async fn tags_list(state: State<'_, AppState>) -> Result<Vec<Tag>, SerializableError> {
    state.api.tags_list().await.map_err(|e| e.to_serializable())
}

/// 创建标签，对应 POST /tags
#[tauri::command]
pub async fn tag_create(
    state: State<'_, AppState>,
    req: CreateTagRequest,
) -> Result<Tag, SerializableError> {
    let name = validate_name(&req.name)?;
    state
        .api
        .tag_create(name)
        .await
        .map_err(|e| e.to_serializable())
}

/// 重命名标签，对应 PUT /tags/{pid}
#[tauri::command]
pub async fn tag_rename(
    state: State<'_, AppState>,
    req: RenameTagRequest,
) -> Result<Tag, SerializableError> {
    validate_pid(&req.pid)?;
    let name = validate_name(&req.name)?;
    state
        .api
        .tag_rename(&req.pid, name)
        .await
        .map_err(|e| e.to_serializable())
}

/// 删除标签但不删除笔记，对应 DELETE /tags/{pid}
#[tauri::command]
pub async fn tag_delete(
    state: State<'_, AppState>,
    req: TagPidRequest,
) -> Result<DeleteTagResult, SerializableError> {
    validate_pid(&req.pid)?;
    state
        .api
        .tag_delete(&req.pid)
        .await
        .map_err(|e| e.to_serializable())
}

fn validate_name(raw: &str) -> Result<&str, SerializableError> {
    let name = raw.trim();
    if name.is_empty() || name.chars().count() > 64 {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "标签名长度必须在 1 到 64 个字符之间",
        ));
    }
    Ok(name)
}

fn validate_pid(pid: &str) -> Result<(), SerializableError> {
    if pid.len() == 26 && pid.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(());
    }
    Err(SerializableError::new("VALIDATION_FAILED", "标签标识无效"))
}

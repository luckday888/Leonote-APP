// 笔记本 IPC：参数校验与错误映射，业务请求由 api::notebooks 完成

use serde::Deserialize;
use tauri::State;

use crate::api::notebooks::{DeleteResult, Notebook, NotebookTree};
use crate::error::SerializableError;
use crate::state::AppState;

/// 新建笔记本请求
#[derive(Debug, Deserialize)]
pub struct CreateNotebookRequest {
    pub title: String,
    #[serde(default)]
    pub parent_pid: Option<String>,
}

/// 笔记本改名请求
#[derive(Debug, Deserialize)]
pub struct RenameNotebookRequest {
    pub pid: String,
    pub title: String,
}

/// 移动笔记本请求，空父级表示移动到顶级
#[derive(Debug, Deserialize)]
pub struct MoveNotebookRequest {
    pub pid: String,
    #[serde(default)]
    pub parent_pid: Option<String>,
}

/// 笔记本 PID 请求
#[derive(Debug, Deserialize)]
pub struct NotebookPidRequest {
    pub pid: String,
}

/// 获取本人及共享笔记本树
#[tauri::command]
pub async fn notebook_tree(state: State<'_, AppState>) -> Result<NotebookTree, SerializableError> {
    state
        .api
        .notebook_tree()
        .await
        .map_err(|e| e.to_serializable())
}

/// 新建笔记本，对应 POST /notebooks
#[tauri::command]
pub async fn notebook_create(
    state: State<'_, AppState>,
    req: CreateNotebookRequest,
) -> Result<Notebook, SerializableError> {
    let title = validate_title(&req.title)?;
    let parent_pid = validate_optional_pid(req.parent_pid.as_deref())?;
    state
        .api
        .notebook_create(title, parent_pid.as_deref())
        .await
        .map_err(|e| e.to_serializable())
}

/// 笔记本改名，对应 PUT /notebooks/{pid}
#[tauri::command]
pub async fn notebook_rename(
    state: State<'_, AppState>,
    req: RenameNotebookRequest,
) -> Result<Notebook, SerializableError> {
    validate_pid(&req.pid)?;
    let title = validate_title(&req.title)?;
    state
        .api
        .notebook_rename(&req.pid, title)
        .await
        .map_err(|e| e.to_serializable())
}

/// 移动笔记本，对应 POST /notebooks/{pid}/move；环检测由服务端执行
#[tauri::command]
pub async fn notebook_move(
    state: State<'_, AppState>,
    req: MoveNotebookRequest,
) -> Result<Notebook, SerializableError> {
    validate_pid(&req.pid)?;
    let parent_pid = validate_optional_pid(req.parent_pid.as_deref())?;
    state
        .api
        .notebook_move(&req.pid, parent_pid.as_deref())
        .await
        .map_err(|e| e.to_serializable())
}

/// 软删除笔记本，对应 DELETE /notebooks/{pid}
#[tauri::command]
pub async fn notebook_delete(
    state: State<'_, AppState>,
    req: NotebookPidRequest,
) -> Result<DeleteResult, SerializableError> {
    validate_pid(&req.pid)?;
    state
        .api
        .notebook_delete(&req.pid)
        .await
        .map_err(|e| e.to_serializable())
}

fn validate_title(raw: &str) -> Result<&str, SerializableError> {
    let title = raw.trim();
    if title.is_empty() {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "笔记本名称不能为空",
        ));
    }
    if title.chars().count() > 200 {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "笔记本名称不能超过 200 个字符",
        ));
    }
    Ok(title)
}

fn validate_optional_pid(raw: Option<&str>) -> Result<Option<String>, SerializableError> {
    match raw.map(str::trim).filter(|pid| !pid.is_empty()) {
        Some(pid) => {
            validate_pid(pid)?;
            Ok(Some(pid.to_string()))
        }
        None => Ok(None),
    }
}

fn validate_pid(pid: &str) -> Result<(), SerializableError> {
    if pid.len() == 26 && pid.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(());
    }
    Err(SerializableError::new(
        "VALIDATION_FAILED",
        "笔记本标识无效",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_is_trimmed_and_validated() {
        assert_eq!(validate_title("  工作笔记  ").unwrap(), "工作笔记");
        assert!(validate_title("   ").is_err());
        assert!(validate_title(&"超".repeat(201)).is_err());
    }

    #[test]
    fn pid_rejects_path_and_empty_values() {
        assert!(validate_pid("01HF7Y3M4Q9N2P8R5T6V7W8X9Y").is_ok());
        assert!(validate_pid("../../etc/passwd").is_err());
        assert!(validate_optional_pid(Some("  ")).unwrap().is_none());
    }
}

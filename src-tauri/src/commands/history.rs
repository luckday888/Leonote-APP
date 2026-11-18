// 历史版本 IPC：PID 与版本号校验

use serde::Deserialize;
use tauri::State;

use crate::api::history::{HistoryDetail, HistorySummary};
use crate::api::notes::Note;
use crate::error::SerializableError;
use crate::state::AppState;

/// 历史列表请求
#[derive(Debug, Deserialize)]
pub struct HistoryPidRequest {
    pub pid: String,
}

/// 历史版本请求
#[derive(Debug, Deserialize)]
pub struct HistoryVersionRequest {
    pub pid: String,
    pub version: i64,
}

/// 获取历史版本列表
#[tauri::command]
pub async fn history_list(
    state: State<'_, AppState>,
    req: HistoryPidRequest,
) -> Result<Vec<HistorySummary>, SerializableError> {
    validate_pid(&req.pid)?;
    state
        .api
        .history_list(&req.pid)
        .await
        .map_err(|e| e.to_serializable())
}

/// 查看历史版本完整内容
#[tauri::command]
pub async fn history_get(
    state: State<'_, AppState>,
    req: HistoryVersionRequest,
) -> Result<HistoryDetail, SerializableError> {
    validate(&req)?;
    state
        .api
        .history_get(&req.pid, req.version)
        .await
        .map_err(|e| e.to_serializable())
}

/// 回滚到历史版本并生成新版本
#[tauri::command]
pub async fn history_rollback(
    state: State<'_, AppState>,
    req: HistoryVersionRequest,
) -> Result<Note, SerializableError> {
    validate(&req)?;
    state
        .api
        .history_rollback(&req.pid, req.version)
        .await
        .map_err(|e| e.to_serializable())
}

fn validate(req: &HistoryVersionRequest) -> Result<(), SerializableError> {
    validate_pid(&req.pid)?;
    if req.version < 1 {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "历史版本号无效",
        ));
    }
    Ok(())
}

fn validate_pid(pid: &str) -> Result<(), SerializableError> {
    if pid.len() == 26 && pid.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(());
    }
    Err(SerializableError::new("VALIDATION_FAILED", "笔记标识无效"))
}

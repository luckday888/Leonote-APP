// 在线搜索 IPC：关键词、范围与游标校验

use serde::Deserialize;
use tauri::State;

use crate::api::search::SearchPage;
use crate::error::SerializableError;
use crate::state::AppState;

/// 在线搜索请求
#[derive(Debug, Deserialize)]
pub struct SearchRequest {
    pub query: String,
    #[serde(default = "default_scope")]
    pub scope: String,
    #[serde(default)]
    pub notebook_pid: Option<String>,
    #[serde(default)]
    pub tag_pid: Option<String>,
    #[serde(default)]
    pub cursor: Option<String>,
}

fn default_scope() -> String {
    "all".to_string()
}

/// 在线全文搜索，对应 GET /search
#[tauri::command]
pub async fn search_online(
    state: State<'_, AppState>,
    req: SearchRequest,
) -> Result<SearchPage, SerializableError> {
    let query = req.query.trim();
    if query.is_empty() {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "搜索关键词不能为空",
        ));
    }
    if !matches!(req.scope.as_str(), "all" | "notebook" | "tag") {
        return Err(SerializableError::new("VALIDATION_FAILED", "搜索范围无效"));
    }
    if req.scope == "notebook" {
        validate_pid(req.notebook_pid.as_deref().unwrap_or(""))?;
    }
    if req.scope == "tag" {
        validate_pid(req.tag_pid.as_deref().unwrap_or(""))?;
    }
    state
        .api
        .search_online(
            query,
            &req.scope,
            req.notebook_pid.as_deref(),
            req.tag_pid.as_deref(),
            req.cursor.as_deref(),
        )
        .await
        .map_err(|e| e.to_serializable())
}

fn validate_pid(pid: &str) -> Result<(), SerializableError> {
    if pid.len() == 26 && pid.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(());
    }
    Err(SerializableError::new(
        "VALIDATION_FAILED",
        "搜索范围标识无效",
    ))
}

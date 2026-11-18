// 笔记 IPC：分页列表与创建的参数校验，业务请求由 api::notes 完成

use serde::Deserialize;
use tauri::State;

use crate::api::notes::{
    MoveNoteResult, Note, NoteContent, NoteList, NoteListQuery, PinNoteResult, TrashNoteResult,
};
use crate::error::SerializableError;
use crate::state::AppState;

/// 笔记列表请求
#[derive(Debug, Deserialize)]
pub struct NoteListRequest {
    #[serde(default)]
    pub notebook_pid: Option<String>,
    #[serde(default)]
    pub tag_pid: Option<String>,
    #[serde(default)]
    pub cursor: Option<String>,
    #[serde(default = "default_limit")]
    pub limit: u32,
    #[serde(default = "default_sort")]
    pub sort: String,
    #[serde(default = "default_direction")]
    pub direction: String,
    #[serde(default = "default_include_sub")]
    pub include_sub: bool,
}

/// 新建笔记请求
#[derive(Debug, Deserialize)]
pub struct CreateNoteRequest {
    pub notebook_pid: String,
    pub content_type: String,
}

/// 笔记 PID 请求
#[derive(Debug, Deserialize)]
pub struct NotePidRequest {
    pub pid: String,
}

/// 正文保存请求，base_version 是乐观锁依据
#[derive(Debug, Deserialize)]
pub struct SaveNoteContentRequest {
    pub pid: String,
    pub base_version: i64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub content: String,
    pub content_type: String,
}

/// 笔记移动请求
#[derive(Debug, Deserialize)]
pub struct MoveNoteRequest {
    pub pid: String,
    pub notebook_pid: String,
}

/// 笔记置顶请求
#[derive(Debug, Deserialize)]
pub struct PinNoteRequest {
    pub pid: String,
    pub pinned: bool,
}

/// 笔记标签全量覆盖请求
#[derive(Debug, Deserialize)]
pub struct SetNoteTagsRequest {
    pub pid: String,
    pub tag_pids: Vec<String>,
}

fn default_limit() -> u32 {
    50
}

fn default_sort() -> String {
    "updated_at".to_string()
}

fn default_direction() -> String {
    "desc".to_string()
}

fn default_include_sub() -> bool {
    true
}

/// 获取笔记游标列表，对应 GET /notes
#[tauri::command]
pub async fn notes_list(
    state: State<'_, AppState>,
    req: NoteListRequest,
) -> Result<NoteList, SerializableError> {
    validate_optional_pid(req.notebook_pid.as_deref())?;
    validate_optional_pid(req.tag_pid.as_deref())?;
    if !(10..=100).contains(&req.limit) {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "每页条数必须在 10 到 100 之间",
        ));
    }
    if !matches!(req.sort.as_str(), "updated_at" | "created_at" | "title") {
        return Err(SerializableError::new("VALIDATION_FAILED", "排序字段无效"));
    }
    if !matches!(req.direction.as_str(), "asc" | "desc") {
        return Err(SerializableError::new("VALIDATION_FAILED", "排序方向无效"));
    }
    let cursor = req
        .cursor
        .map(|value| value.trim().to_string())
        .filter(|v| !v.is_empty());
    let result = state
        .api
        .notes_list(&NoteListQuery {
            notebook_pid: req.notebook_pid,
            tag_pid: req.tag_pid,
            cursor,
            limit: req.limit,
            sort: req.sort,
            direction: req.direction,
            include_sub: req.include_sub,
        })
        .await;
    match &result {
        Ok(page) => log::info!("笔记列表返回 {} 条", page.notes.len()),
        Err(err) => log::warn!("笔记列表请求失败：{err}"),
    }
    result.map_err(|e| e.to_serializable())
}

/// 新建空白笔记，对应 POST /notes
#[tauri::command]
pub async fn note_create(
    state: State<'_, AppState>,
    req: CreateNoteRequest,
) -> Result<Note, SerializableError> {
    validate_pid(&req.notebook_pid)?;
    if !matches!(req.content_type.as_str(), "html" | "markdown") {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "编辑器类型无效",
        ));
    }
    state
        .api
        .note_create(&req.notebook_pid, &req.content_type)
        .await
        .map_err(|e| e.to_serializable())
}

/// 读取笔记正文，对应 GET /notes/{pid}/content
#[tauri::command]
pub async fn note_content_get(
    state: State<'_, AppState>,
    req: NotePidRequest,
) -> Result<NoteContent, SerializableError> {
    validate_pid(&req.pid)?;
    let mut content = state
        .api
        .note_content_get(&req.pid)
        .await
        .map_err(|e| e.to_serializable())?;
    content.content = crate::files::files_to_local(&content.content, &state.api.base_url().await);
    Ok(content)
}

/// 保存笔记标题与正文，对应 PUT /notes/{pid}/content
#[tauri::command]
pub async fn note_save_content(
    state: State<'_, AppState>,
    req: SaveNoteContentRequest,
) -> Result<Note, SerializableError> {
    validate_pid(&req.pid)?;
    if req.base_version < 1 {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "正文版本号无效",
        ));
    }
    if !matches!(req.content_type.as_str(), "html" | "markdown") {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "编辑器类型无效",
        ));
    }
    state
        .api
        .note_save_content(
            &req.pid,
            req.base_version,
            &req.title,
            &crate::files::files_to_server(&req.content),
            &req.content_type,
        )
        .await
        .map_err(|e| e.to_serializable())
}

/// 移动笔记，对应 POST /notes/{pid}/move
#[tauri::command]
pub async fn note_move(
    state: State<'_, AppState>,
    req: MoveNoteRequest,
) -> Result<MoveNoteResult, SerializableError> {
    validate_pid(&req.pid)?;
    validate_pid(&req.notebook_pid)?;
    state
        .api
        .note_move(&req.pid, &req.notebook_pid)
        .await
        .map_err(|e| e.to_serializable())
}

/// 置顶或取消置顶，对应 POST /notes/{pid}/pin
#[tauri::command]
pub async fn note_pin(
    state: State<'_, AppState>,
    req: PinNoteRequest,
) -> Result<PinNoteResult, SerializableError> {
    validate_pid(&req.pid)?;
    state
        .api
        .note_pin(&req.pid, req.pinned)
        .await
        .map_err(|e| e.to_serializable())
}

/// 软删除笔记，对应 DELETE /notes/{pid}
#[tauri::command]
pub async fn note_trash(
    state: State<'_, AppState>,
    req: NotePidRequest,
) -> Result<TrashNoteResult, SerializableError> {
    validate_pid(&req.pid)?;
    state
        .api
        .note_trash(&req.pid)
        .await
        .map_err(|e| e.to_serializable())
}

/// 全量设置笔记标签，对应 PUT /notes/{pid}
#[tauri::command]
pub async fn note_set_tags(
    state: State<'_, AppState>,
    req: SetNoteTagsRequest,
) -> Result<Note, SerializableError> {
    validate_pid(&req.pid)?;
    for pid in &req.tag_pids {
        validate_pid(pid)?;
    }
    state
        .api
        .note_set_tags(&req.pid, &req.tag_pids)
        .await
        .map_err(|e| e.to_serializable())
}

fn validate_optional_pid(raw: Option<&str>) -> Result<(), SerializableError> {
    if let Some(pid) = raw.map(str::trim).filter(|pid| !pid.is_empty()) {
        validate_pid(pid)?;
    }
    Ok(())
}

fn validate_pid(pid: &str) -> Result<(), SerializableError> {
    if pid.len() == 26 && pid.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(());
    }
    Err(SerializableError::new(
        "VALIDATION_FAILED",
        "笔记或笔记本标识无效",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_notebook_identifier() {
        assert!(validate_pid("01HF7Y3M4Q9N2P8R5T6V7W8X9Y").is_ok());
        assert!(validate_pid("../notes").is_err());
    }
}

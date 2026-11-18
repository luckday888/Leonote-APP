// 应用内公开分享 IPC：按服务器与链接令牌隔离匿名客户端和访客 Cookie

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use serde::Deserialize;
use tauri::State;

use crate::api::share_view::{
    ShareViewClient, ShareViewMeta, ShareViewNoteContent, ShareViewNotebookTree,
};
use crate::error::{ClientError, SerializableError};
use crate::state::AppState;

const MAX_SHARE_SESSIONS: usize = 32;

static SHARE_CLIENTS: OnceLock<Mutex<HashMap<String, ShareViewClient>>> = OnceLock::new();

#[derive(Debug, Deserialize)]
pub struct ShareViewTokenRequest {
    pub token: String,
}

#[derive(Debug, Deserialize)]
pub struct ShareViewVerifyRequest {
    pub token: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct ShareViewLinkedNoteRequest {
    pub token: String,
    pub note_pid: String,
}

/// 只读取已配置服务器基址，供前端解析站内相对图片；不触发登录态请求。
#[tauri::command]
pub async fn share_view_server_url(
    state: State<'_, AppState>,
) -> Result<String, SerializableError> {
    let base_url = state.api.base_url().await;
    if base_url.trim().is_empty() {
        return Err(ClientError::ServerNotConfigured.to_serializable());
    }
    Ok(base_url)
}

#[tauri::command]
pub async fn share_view_meta(
    state: State<'_, AppState>,
    req: ShareViewTokenRequest,
) -> Result<ShareViewMeta, SerializableError> {
    let client = client_for(&state, &req.token).await?;
    client
        .meta(&req.token)
        .await
        .map_err(|error| error.to_serializable())
}

#[tauri::command]
pub async fn share_view_verify(
    state: State<'_, AppState>,
    req: ShareViewVerifyRequest,
) -> Result<ShareViewMeta, SerializableError> {
    if req.password.is_empty() {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "访问密码不能为空",
        ));
    }
    let client = client_for(&state, &req.token).await?;
    client
        .verify(&req.token, &req.password)
        .await
        .map_err(|error| error.to_serializable())
}

#[tauri::command]
pub async fn share_view_note_content(
    state: State<'_, AppState>,
    req: ShareViewTokenRequest,
) -> Result<ShareViewNoteContent, SerializableError> {
    let client = client_for(&state, &req.token).await?;
    client
        .note_content(&req.token)
        .await
        .map_err(|error| error.to_serializable())
}

#[tauri::command]
pub async fn share_view_notebook_tree(
    state: State<'_, AppState>,
    req: ShareViewTokenRequest,
) -> Result<ShareViewNotebookTree, SerializableError> {
    let client = client_for(&state, &req.token).await?;
    client
        .notebook_tree(&req.token)
        .await
        .map_err(|error| error.to_serializable())
}

#[tauri::command]
pub async fn share_view_linked_note_content(
    state: State<'_, AppState>,
    req: ShareViewLinkedNoteRequest,
) -> Result<ShareViewNoteContent, SerializableError> {
    validate_note_pid(&req.note_pid)?;
    let client = client_for(&state, &req.token).await?;
    client
        .linked_note_content(&req.token, &req.note_pid)
        .await
        .map_err(|error| error.to_serializable())
}

async fn client_for(
    state: &AppState,
    token: &str,
) -> Result<ShareViewClient, SerializableError> {
    validate_token(token)?;
    let base_url = state.api.base_url().await;
    if base_url.trim().is_empty() {
        return Err(ClientError::ServerNotConfigured.to_serializable());
    }
    let key = format!("{base_url}\n{token}");
    let clients = SHARE_CLIENTS.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(client) = clients
        .lock()
        .map_err(|_| SerializableError::new("STORAGE", "匿名分享会话不可用"))?
        .get(&key)
        .cloned()
    {
        return Ok(client);
    }
    let client = ShareViewClient::new(base_url).map_err(|error| error.to_serializable())?;
    let mut guard = clients
        .lock()
        .map_err(|_| SerializableError::new("STORAGE", "匿名分享会话不可用"))?;
    // 有界缓存避免无效链接令牌造成进程内会话无限增长；逐出只影响需重新验密的旧页面。
    if guard.len() >= MAX_SHARE_SESSIONS && !guard.contains_key(&key) {
        if let Some(oldest) = guard.keys().next().cloned() {
            guard.remove(&oldest);
        }
    }
    Ok(guard.entry(key).or_insert(client).clone())
}

fn validate_token(token: &str) -> Result<(), SerializableError> {
    if !token.is_empty()
        && token.len() <= 256
        && token
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Ok(());
    }
    Err(SerializableError::new(
        "VALIDATION_FAILED",
        "分享链接令牌无效",
    ))
}

fn validate_note_pid(pid: &str) -> Result<(), SerializableError> {
    if pid.len() == 26 && pid.chars().all(|character| character.is_ascii_alphanumeric()) {
        return Ok(());
    }
    Err(SerializableError::new(
        "VALIDATION_FAILED",
        "分享笔记标识无效",
    ))
}

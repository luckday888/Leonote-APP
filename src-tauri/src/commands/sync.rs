// 离线同步、冲突中心与本地全文搜索 IPC

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::{self, LocalNoteSearchRecord};
use crate::error::{ClientError, SerializableError};
use crate::state::AppState;
use crate::sync::outbound;
use crate::sync::{SyncError, SyncState};

#[derive(Debug, Clone, Serialize)]
pub struct SyncStatus {
    pub state: String,
    pub last_sync_at: Option<String>,
    pub pending_outbound: i64,
    pub last_error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ConflictView {
    pub id: i64,
    pub note_pid: String,
    pub note_title: Option<String>,
    pub server_version: i64,
    pub server_content: Option<String>,
    pub local_content: String,
    pub state: String,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
pub struct ConflictResolveResult {
    pub id: i64,
    pub state: String,
}

#[derive(Debug, Deserialize)]
pub struct ConflictResolveRequest {
    pub id: i64,
    pub resolution: String,
}

#[derive(Debug, Deserialize)]
pub struct SearchLocalRequest {
    pub query: String,
    pub scope: String,
    #[serde(default)]
    pub notebook_pid: Option<String>,
    #[serde(default)]
    pub tag_pid: Option<String>,
    #[serde(default)]
    pub cursor: Option<String>,
    #[serde(default)]
    pub limit: Option<usize>,
}

#[derive(Debug, Serialize)]
pub struct LocalSearchResult {
    pub pid: String,
    pub title: String,
    pub snippet: String,
    pub notebook_pid: String,
    pub updated_at: String,
}

#[derive(Debug, Serialize)]
pub struct LocalSearchPage {
    pub results: Vec<LocalSearchResult>,
    pub has_more: bool,
    pub next_cursor: Option<String>,
}

#[tauri::command]
pub async fn sync_status(state: State<'_, AppState>) -> Result<SyncStatus, SerializableError> {
    read_status(&state).await
}

#[tauri::command]
pub async fn sync_now(app: AppHandle) -> Result<SyncStatus, SerializableError> {
    run_sync(&app).await
}

/// 本地写操作提交后唤醒同步；引擎单锁会合并串行执行，不阻塞 IPC 返回
pub fn wake_sync(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = run_sync(&app).await {
            log::warn!("后台同步失败：{}", error.message);
        }
    });
}

/// 手动同步和后台调度共用的单轮入口；离线是状态而不是需要打断用户的 IPC 异常
pub async fn run_sync(app: &AppHandle) -> Result<SyncStatus, SerializableError> {
    let state = app.state::<AppState>();
    emit_status(app, read_status(&state).await?).ok();
    let uploads_before = state
        .sync
        .store()
        .with_connection(|conn| Ok(db::pending_uploads_list_retryable(conn)?.len()))
        .map_err(|error: ClientError| error.to_serializable())?;

    let result = state.sync.sync_once().await;
    match result {
        Ok(report) => {
            let now = chrono::Utc::now().to_rfc3339();
            state
                .sync
                .store()
                .with_connection(|conn| {
                    if report.outbound.attempted > 0 {
                        db::sync_meta_mark_push(conn, &now)?;
                    }
                    if report.outbound.failed_op.is_none() {
                        db::sync_meta_mark_success(conn, &now)?;
                    } else {
                        db::sync_meta_set_error(conn, report.outbound.last_error.as_deref())?;
                    }
                    Ok(())
                })
                .map_err(|error| error.to_serializable())?;

            let uploads_after = state
                .sync
                .store()
                .with_connection(|conn| Ok(db::pending_uploads_list_retryable(conn)?.len()))
                .map_err(|error: ClientError| error.to_serializable())?;
            if uploads_after < uploads_before {
                crate::shell::desktop::notify(
                    app,
                    "附件上传完成",
                    &format!("已完成 {} 个附件上传", uploads_before - uploads_after),
                );
            }
            if report.initial_pull.applied > 0 {
                crate::shell::desktop::notify(app, "收到同步更新", "其他设备的更改已写入本地");
            }
            if report.outbound.conflicts > 0 {
                crate::shell::desktop::notify(
                    app,
                    "发现同步冲突",
                    "本地内容已保留为冲突副本，请在冲突中心处理",
                );
                let conflicts = state
                    .sync
                    .store()
                    .with_connection(db::conflicts_list_open)
                    .map_err(|error| error.to_serializable())?;
                for conflict in conflicts {
                    app.emit(
                        "sync://conflict",
                        serde_json::json!({
                            "conflict_id": conflict.id,
                            "note_pid": conflict.note_pid,
                        }),
                    )
                    .map_err(|error| ClientError::Storage(error.to_string()).to_serializable())?;
                }
            }
        }
        Err(error) => {
            let retryable = outbound::is_retryable(&error);
            let message = sync_error_text(&error);
            state
                .sync
                .store()
                .with_connection(|conn| db::sync_meta_set_error(conn, Some(&message)))
                .map_err(|storage| storage.to_serializable())?;
            let mut status = read_status(&state).await?;
            if retryable {
                status.state = "offline".to_string();
            } else {
                status.state = "error".to_string();
            }
            status.last_error = Some(message);
            emit_status(app, status.clone()).ok();
            return Ok(status);
        }
    }

    let status = read_status(&state).await?;
    emit_status(app, status.clone()).ok();
    app.emit(
        "sync://event",
        serde_json::json!({
            "object_type": "preference",
            "pid": "workspace",
            "change_type": "upsert",
        }),
    )
    .ok();
    Ok(status)
}

async fn read_status(state: &AppState) -> Result<SyncStatus, SerializableError> {
    let engine_state = state.sync.state().await;
    let (meta, pending, conflicts) = state
        .sync
        .store()
        .with_connection(|conn| {
            Ok((
                db::sync_meta_get(conn)?,
                db::outbound_pending_count(conn)?,
                db::conflicts_list_open(conn)?.len(),
            ))
        })
        .map_err(|error| error.to_serializable())?;
    let mut state_name = match engine_state {
        SyncState::Idle => "idle",
        SyncState::Pulling => "pulling",
        SyncState::Pushing => "pushing",
        SyncState::Offline => "offline",
        SyncState::Conflict => "error",
    };
    let mut last_error = meta.last_error;
    if conflicts > 0 && last_error.is_none() {
        last_error = Some(format!("存在 {conflicts} 条待处理冲突"));
    }
    if engine_state == SyncState::Idle && last_error.is_some() {
        state_name = "error";
    }
    Ok(SyncStatus {
        state: state_name.to_string(),
        last_sync_at: meta.last_success_at,
        pending_outbound: pending,
        last_error,
    })
}

fn emit_status(app: &AppHandle, status: SyncStatus) -> Result<(), SerializableError> {
    app.emit("sync://status", status)
        .map_err(|error| ClientError::Storage(error.to_string()).to_serializable())
}

fn sync_error_text(error: &SyncError) -> String {
    match error {
        SyncError::Client(ClientError::Network(_)) => {
            "网络不可达，本地修改已保留，联网后会继续同步".to_string()
        }
        SyncError::Client(error) => error.to_serializable().message,
        _ => error.to_string(),
    }
}

#[tauri::command]
pub async fn conflicts_list(
    state: State<'_, AppState>,
) -> Result<Vec<ConflictView>, SerializableError> {
    state
        .sync
        .store()
        .with_connection(|conn| {
            let conflicts = db::conflicts_list_open(conn)?;
            Ok(conflicts
                .into_iter()
                .map(|conflict| ConflictView {
                    id: conflict.id,
                    note_title: db::note_get(conn, &conflict.note_pid)
                        .ok()
                        .flatten()
                        .map(|note| note.title),
                    note_pid: conflict.note_pid,
                    server_version: conflict.server_version,
                    server_content: conflict.server_content,
                    local_content: conflict.local_content,
                    state: conflict.state,
                    created_at: conflict.created_at,
                })
                .collect())
        })
        .map_err(|error| error.to_serializable())
}

#[tauri::command]
pub async fn conflict_resolve(
    app: AppHandle,
    state: State<'_, AppState>,
    req: ConflictResolveRequest,
) -> Result<ConflictResolveResult, SerializableError> {
    if req.id <= 0 {
        return Err(SerializableError::new("VALIDATION_FAILED", "冲突标识无效"));
    }
    if !matches!(
        req.resolution.as_str(),
        "keep_copy" | "discard_local" | "copy_local"
    ) {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "冲突处理方式无效",
        ));
    }
    state
        .sync
        .store()
        .resolve_conflict(req.id, &req.resolution)
        .map_err(|error| error.to_serializable())?;
    wake_sync(&app);
    Ok(ConflictResolveResult {
        id: req.id,
        state: match req.resolution.as_str() {
            "keep_copy" => "kept_copy",
            "discard_local" => "discarded",
            _ => "copied",
        }
        .to_string(),
    })
}

#[tauri::command]
pub async fn search_local(
    state: State<'_, AppState>,
    req: SearchLocalRequest,
) -> Result<LocalSearchPage, SerializableError> {
    let query = req.query.trim();
    if query.is_empty() || query.chars().count() > 200 {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "搜索词长度必须为 1 到 200 字",
        ));
    }
    if !matches!(req.scope.as_str(), "all" | "notebook" | "tag") {
        return Err(SerializableError::new("VALIDATION_FAILED", "搜索范围无效"));
    }
    let limit = req.limit.unwrap_or(50).clamp(10, 100);
    let offset = match req.cursor.as_deref() {
        None | Some("") => 0,
        Some(value) => value
            .parse::<usize>()
            .map_err(|_| SerializableError::new("VALIDATION_FAILED", "搜索游标无效"))?,
    };
    let notebook_pid = (req.scope == "notebook")
        .then_some(req.notebook_pid.as_deref())
        .flatten();
    let tag_pid = (req.scope == "tag")
        .then_some(req.tag_pid.as_deref())
        .flatten();
    let matches = state
        .sync
        .store()
        .with_connection(|conn| db::notes_search_local(conn, query, notebook_pid, tag_pid))
        .map_err(|error| error.to_serializable())?;
    let has_more = matches.len().saturating_sub(offset) > limit;
    let results = matches
        .into_iter()
        .skip(offset)
        .take(limit)
        .map(|row: LocalNoteSearchRecord| LocalSearchResult {
            pid: row.pid,
            title: row.title,
            snippet: row.snippet,
            notebook_pid: row.notebook_pid,
            updated_at: row.updated_at,
        })
        .collect::<Vec<_>>();
    Ok(LocalSearchPage {
        results,
        has_more,
        next_cursor: has_more.then(|| (offset + limit).to_string()),
    })
}

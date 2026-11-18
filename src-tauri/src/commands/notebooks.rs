// 笔记本 IPC：在线刷新共享缓存，所有写操作本地优先并进入同步队列

use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, State};

use crate::api::notebooks::{DeleteResult, Notebook, NotebookTree};
use crate::db::{self, NotebookRecord};
use crate::error::{ClientError, SerializableError};
use crate::state::AppState;
use crate::sync::outbound::new_temp_pid;

#[derive(Debug, Deserialize)]
pub struct CreateNotebookRequest {
    pub title: String,
    #[serde(default)]
    pub parent_pid: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct RenameNotebookRequest {
    pub pid: String,
    pub title: String,
}

#[derive(Debug, Deserialize)]
pub struct MoveNotebookRequest {
    pub pid: String,
    #[serde(default)]
    pub parent_pid: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct NotebookPidRequest {
    pub pid: String,
}

#[tauri::command]
pub async fn notebook_tree(state: State<'_, AppState>) -> Result<NotebookTree, SerializableError> {
    // 在线时补齐服务端共享笔记本；断网保留现有缓存，不让共享域拖垮本地树
    match state.api.notebook_tree().await {
        Ok(remote) => state
            .sync
            .store()
            .with_connection(|conn| {
                db::with_transaction(conn, |tx| {
                    for notebook in remote.notebooks {
                        if db::notebook_get(tx, &notebook.pid)?
                            .map(|local| local.dirty)
                            .unwrap_or(false)
                        {
                            continue;
                        }
                        db::notebook_upsert(
                            tx,
                            &NotebookRecord {
                                pid: notebook.pid,
                                parent_pid: notebook.parent_pid,
                                owner_pid: notebook.owner_pid,
                                title: notebook.title,
                                sort_order: notebook.sort_order,
                                shared_role: notebook.shared_role,
                                deleted_at: notebook.deleted_at,
                                updated_at: notebook.updated_at,
                                dirty: false,
                            },
                        )?;
                    }
                    Ok(())
                })
            })
            .map_err(|error: ClientError| error.to_serializable())?,
        Err(ClientError::Network(_)) => {}
        Err(error) => return Err(error.to_serializable()),
    }

    state
        .sync
        .store()
        .with_connection(|conn| {
            let notes = db::notes_list_active(conn)?;
            let notebooks = db::notebooks_list(conn)?
                .into_iter()
                .filter(|notebook| notebook.deleted_at.is_none())
                .map(|notebook| Notebook {
                    note_count: notes
                        .iter()
                        .filter(|note| note.notebook_pid == notebook.pid)
                        .count() as i64,
                    pid: notebook.pid,
                    title: notebook.title,
                    parent_pid: notebook.parent_pid,
                    sort_order: notebook.sort_order,
                    owner_pid: notebook.owner_pid,
                    shared_role: notebook.shared_role,
                    created_at: String::new(),
                    updated_at: notebook.updated_at,
                    deleted_at: notebook.deleted_at,
                })
                .collect();
            Ok(NotebookTree { notebooks })
        })
        .map_err(|error| error.to_serializable())
}

#[tauri::command]
pub async fn notebook_create(
    app: AppHandle,
    state: State<'_, AppState>,
    req: CreateNotebookRequest,
) -> Result<Notebook, SerializableError> {
    let title = validate_title(&req.title)?.to_string();
    let parent_pid = validate_optional_pid(req.parent_pid.as_deref())?;
    let pid = new_temp_pid();
    let created_at = now();
    let notebook = state
        .sync
        .store()
        .with_connection(|conn| {
            db::with_transaction(conn, |tx| {
                let record = NotebookRecord {
                    pid: pid.clone(),
                    parent_pid: parent_pid.clone(),
                    owner_pid: db::meta_get(tx, "current_user_pid")?.unwrap_or_default(),
                    title,
                    sort_order: 0,
                    shared_role: "none".to_string(),
                    deleted_at: None,
                    updated_at: created_at.clone(),
                    dirty: true,
                };
                db::notebook_upsert(tx, &record)?;
                db::outbound_enqueue(
                    tx,
                    &db::NewOutboundOp {
                        op_type: "notebook_create".to_string(),
                        object_type: "notebook".to_string(),
                        temp_pid: Some(pid),
                        ref_pid: parent_pid.clone(),
                        base_version: None,
                        payload: serde_json::json!({
                            "title": record.title,
                            "parent_pid": parent_pid,
                        })
                        .to_string(),
                        created_at,
                    },
                )?;
                notebook_view(record)
            })
        })
        .map_err(|error| error.to_serializable())?;
    super::sync::wake_sync(&app);
    Ok(notebook)
}

#[tauri::command]
pub async fn notebook_rename(
    app: AppHandle,
    state: State<'_, AppState>,
    req: RenameNotebookRequest,
) -> Result<Notebook, SerializableError> {
    validate_pid(&req.pid)?;
    let title = validate_title(&req.title)?.to_string();
    let notebook = state
        .sync
        .store()
        .with_connection(|conn| {
            db::with_transaction(conn, |tx| {
                let pid = db::pid_map_resolve(tx, &req.pid)?;
                let mut notebook = required_notebook(tx, &pid)?;
                notebook.title = title;
                notebook.updated_at = now();
                notebook.dirty = true;
                db::notebook_upsert(tx, &notebook)?;
                let is_create = pid.starts_with("t_");
                let op_type = if is_create {
                    "notebook_create"
                } else {
                    "notebook_rename"
                };
                let payload = if is_create {
                    let create = db::outbound_latest_open_for(tx, op_type, &pid)?
                        .ok_or_else(|| ClientError::Storage("笔记本创建操作不存在".to_string()))?;
                    let mut payload: Value = serde_json::from_str(&create.payload)
                        .map_err(|error| ClientError::Storage(error.to_string()))?;
                    payload["title"] = Value::String(notebook.title.clone());
                    payload.to_string()
                } else {
                    serde_json::json!({"title": notebook.title}).to_string()
                };
                upsert_open_operation(
                    tx,
                    op_type,
                    "notebook",
                    &pid,
                    notebook.parent_pid.as_deref(),
                    &payload,
                )?;
                notebook_view(notebook)
            })
        })
        .map_err(|error| error.to_serializable())?;
    super::sync::wake_sync(&app);
    Ok(notebook)
}

#[tauri::command]
pub async fn notebook_move(
    app: AppHandle,
    state: State<'_, AppState>,
    req: MoveNotebookRequest,
) -> Result<Notebook, SerializableError> {
    validate_pid(&req.pid)?;
    let parent_pid = validate_optional_pid(req.parent_pid.as_deref())?;
    let notebook = state
        .sync
        .store()
        .with_connection(|conn| {
            db::with_transaction(conn, |tx| {
                let pid = db::pid_map_resolve(tx, &req.pid)?;
                let mut notebook = required_notebook(tx, &pid)?;
                validate_parent(tx, &pid, parent_pid.as_deref())?;
                notebook.parent_pid = parent_pid.clone();
                notebook.updated_at = now();
                notebook.dirty = true;
                db::notebook_upsert(tx, &notebook)?;
                let is_create = pid.starts_with("t_");
                let op_type = if is_create {
                    "notebook_create"
                } else {
                    "notebook_move"
                };
                let payload = if is_create {
                    let create = db::outbound_latest_open_for(tx, op_type, &pid)?
                        .ok_or_else(|| ClientError::Storage("笔记本创建操作不存在".to_string()))?;
                    let mut payload: Value = serde_json::from_str(&create.payload)
                        .map_err(|error| ClientError::Storage(error.to_string()))?;
                    payload["parent_pid"] = serde_json::json!(parent_pid);
                    payload.to_string()
                } else {
                    serde_json::json!({"parent_pid": parent_pid}).to_string()
                };
                upsert_open_operation(
                    tx,
                    op_type,
                    "notebook",
                    &pid,
                    parent_pid.as_deref(),
                    &payload,
                )?;
                notebook_view(notebook)
            })
        })
        .map_err(|error| error.to_serializable())?;
    super::sync::wake_sync(&app);
    Ok(notebook)
}

#[tauri::command]
pub async fn notebook_delete(
    app: AppHandle,
    state: State<'_, AppState>,
    req: NotebookPidRequest,
) -> Result<DeleteResult, SerializableError> {
    validate_pid(&req.pid)?;
    state
        .sync
        .store()
        .with_connection(|conn| {
            db::with_transaction(conn, |tx| {
                let pid = db::pid_map_resolve(tx, &req.pid)?;
                let mut notebook = required_notebook(tx, &pid)?;
                let nonempty = db::notes_list_active(tx)?
                    .iter()
                    .any(|note| note.notebook_pid == pid)
                    || db::notebooks_list(tx)?.iter().any(|child| {
                        child.parent_pid.as_deref() == Some(pid.as_str())
                            && child.deleted_at.is_none()
                    });
                if nonempty {
                    return Err(ClientError::Server {
                        code: "NOTEBOOK_NOT_EMPTY".to_string(),
                        message: "请先移走或删除笔记本内的内容".to_string(),
                        fields: None,
                        request_id: None,
                    });
                }
                if pid.starts_with("t_") {
                    db::outbound_delete_open_for(tx, &pid)?;
                    db::notebook_delete(tx, &pid)?;
                } else {
                    notebook.deleted_at = Some(now());
                    notebook.updated_at = now();
                    notebook.dirty = true;
                    db::notebook_upsert(tx, &notebook)?;
                    db::outbound_enqueue(
                        tx,
                        &db::NewOutboundOp {
                            op_type: "notebook_delete".to_string(),
                            object_type: "notebook".to_string(),
                            temp_pid: Some(pid),
                            ref_pid: None,
                            base_version: None,
                            payload: "{}".to_string(),
                            created_at: now(),
                        },
                    )?;
                }
                Ok(())
            })
        })
        .map_err(|error| error.to_serializable())?;
    super::sync::wake_sync(&app);
    Ok(DeleteResult { deleted: true })
}

fn upsert_open_operation(
    conn: &rusqlite::Connection,
    op_type: &str,
    object_type: &str,
    pid: &str,
    ref_pid: Option<&str>,
    payload: &str,
) -> Result<(), ClientError> {
    if let Some(existing) = db::outbound_latest_open_for(conn, op_type, pid)? {
        if !db::outbound_update_open(
            conn,
            existing.id,
            ref_pid,
            payload,
            &now(),
        )? {
            return Err(ClientError::Storage("上一操作正在发送，请稍后重试".to_string()));
        }
    } else {
        db::outbound_enqueue(
            conn,
            &db::NewOutboundOp {
                op_type: op_type.to_string(),
                object_type: object_type.to_string(),
                temp_pid: Some(pid.to_string()),
                ref_pid: ref_pid.map(str::to_string),
                base_version: None,
                payload: payload.to_string(),
                created_at: now(),
            },
        )?;
    }
    Ok(())
}

fn validate_parent(
    conn: &rusqlite::Connection,
    pid: &str,
    parent: Option<&str>,
) -> Result<(), ClientError> {
    let notebooks = db::notebooks_list(conn)?;
    let mut current = parent;
    while let Some(candidate) = current {
        if candidate == pid {
            return Err(ClientError::Server {
                code: "VALIDATION_FAILED".to_string(),
                message: "不能移动到自身或子级笔记本".to_string(),
                fields: None,
                request_id: None,
            });
        }
        current = notebooks
            .iter()
            .find(|notebook| notebook.pid == candidate)
            .and_then(|notebook| notebook.parent_pid.as_deref());
    }
    Ok(())
}

fn required_notebook(
    conn: &rusqlite::Connection,
    pid: &str,
) -> Result<NotebookRecord, ClientError> {
    db::notebook_get(conn, pid)?
        .ok_or_else(|| ClientError::Storage("笔记本不存在或尚未完成本地初始化".to_string()))
}

fn notebook_view(notebook: NotebookRecord) -> Result<Notebook, ClientError> {
    Ok(Notebook {
        pid: notebook.pid,
        title: notebook.title,
        parent_pid: notebook.parent_pid,
        sort_order: notebook.sort_order,
        note_count: 0,
        owner_pid: notebook.owner_pid,
        shared_role: notebook.shared_role,
        created_at: String::new(),
        updated_at: notebook.updated_at,
        deleted_at: notebook.deleted_at,
    })
}

fn now() -> String {
    chrono::Utc::now().to_rfc3339()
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
    let server_pid = pid.len() == 26 && pid.chars().all(|c| c.is_ascii_alphanumeric());
    let temp_pid = pid.starts_with("t_")
        && pid.len() == 28
        && pid[2..].chars().all(|c| c.is_ascii_alphanumeric());
    if server_pid || temp_pid {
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
        assert!(validate_pid("t_01HF7Y3M4Q9N2P8R5T6V7W8X9Y").is_ok());
        assert!(validate_pid("../../etc/passwd").is_err());
        assert!(validate_optional_pid(Some("  ")).unwrap().is_none());
    }
}

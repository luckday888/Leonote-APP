// 本地 SQLite 仓储层：所有 SQL 只允许出现在本模块
// 业务层（sync/api/commands）通过本模块的函数访问数据，不自行拼 SQL
//
// 本层只做「本地表」的读写，不碰网络；服务端对象同步由 sync 模块通过本层落库。

use rusqlite::{params, Connection, OptionalExtension};

use crate::db::models::{NoteContentRecord, NoteRecord, NotebookRecord, TagRecord};
use crate::error::ClientError;

/// 读取 meta 表中的字符串值
pub fn meta_get(conn: &Connection, key: &str) -> Result<Option<String>, ClientError> {
    let mut stmt = conn
        .prepare("SELECT value FROM meta WHERE key = ?1")
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    let mut rows = stmt
        .query_map([key], |row| row.get::<_, String>(0))
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    match rows.next() {
        Some(Ok(v)) => Ok(Some(v)),
        Some(Err(e)) => Err(ClientError::Storage(e.to_string())),
        None => Ok(None),
    }
}

/// 写入或更新 meta 表中的键值
pub fn meta_set(conn: &Connection, key: &str, value: &str) -> Result<(), ClientError> {
    conn.execute(
        "INSERT INTO meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

// ---------------------------------------------------------------------------
// 笔记本 notebooks
// ---------------------------------------------------------------------------

/// 写入或更新笔记本（本地 upsert）
pub fn notebook_upsert(conn: &Connection, nb: &NotebookRecord) -> Result<(), ClientError> {
    conn.execute(
        "INSERT INTO notebooks
            (pid, parent_pid, owner_pid, title, sort_order, shared_role, deleted_at, updated_at, dirty)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(pid) DO UPDATE SET
            parent_pid = excluded.parent_pid,
            owner_pid  = excluded.owner_pid,
            title      = excluded.title,
            sort_order = excluded.sort_order,
            shared_role = excluded.shared_role,
            deleted_at = excluded.deleted_at,
            updated_at = excluded.updated_at,
            dirty      = excluded.dirty",
        params![
            nb.pid,
            nb.parent_pid,
            nb.owner_pid,
            nb.title,
            nb.sort_order,
            nb.shared_role,
            nb.deleted_at,
            nb.updated_at,
            nb.dirty as i64,
        ],
    )
    .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

/// 按 pid 读取单个笔记本（不存在返回 None）
pub fn notebook_get(conn: &Connection, pid: &str) -> Result<Option<NotebookRecord>, ClientError> {
    conn.query_row(
        "SELECT pid, parent_pid, owner_pid, title, sort_order, shared_role, deleted_at, updated_at, dirty
         FROM notebooks WHERE pid = ?1",
        [pid],
        row_to_notebook,
    )
    .optional()
    .map_err(|e| ClientError::Storage(e.to_string()))
}

/// 列出全部笔记本（含软删除的由上层过滤），供内存建树
pub fn notebooks_list(conn: &Connection) -> Result<Vec<NotebookRecord>, ClientError> {
    let mut stmt = conn
        .prepare(
            "SELECT pid, parent_pid, owner_pid, title, sort_order, shared_role, deleted_at, updated_at, dirty
             FROM notebooks ORDER BY sort_order ASC, title ASC",
        )
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    let rows = stmt
        .query_map([], row_to_notebook)
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| ClientError::Storage(e.to_string()))
}

/// 从本地表删除笔记本（彻底删除，回收站语义由服务端软删，本地仅移除缓存行）
pub fn notebook_delete(conn: &Connection, pid: &str) -> Result<(), ClientError> {
    conn.execute("DELETE FROM notebooks WHERE pid = ?1", [pid])
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

// ---------------------------------------------------------------------------
// 笔记 notes
// ---------------------------------------------------------------------------

/// 写入或更新笔记元数据（本地 upsert）
pub fn note_upsert(conn: &Connection, n: &NoteRecord) -> Result<(), ClientError> {
    conn.execute(
        "INSERT INTO notes
            (pid, server_pid, notebook_pid, owner_pid, title, summary, content_type, version,
             is_pinned, is_deleted, deleted_at, content_state, is_conflict_copy, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
         ON CONFLICT(pid) DO UPDATE SET
            server_pid       = excluded.server_pid,
            notebook_pid     = excluded.notebook_pid,
            owner_pid        = excluded.owner_pid,
            title            = excluded.title,
            summary          = excluded.summary,
            content_type     = excluded.content_type,
            version          = excluded.version,
            is_pinned        = excluded.is_pinned,
            is_deleted       = excluded.is_deleted,
            deleted_at       = excluded.deleted_at,
            content_state    = excluded.content_state,
            is_conflict_copy = excluded.is_conflict_copy,
            updated_at       = excluded.updated_at",
        params![
            n.pid,
            n.server_pid,
            n.notebook_pid,
            n.owner_pid,
            n.title,
            n.summary,
            n.content_type,
            n.version,
            n.is_pinned as i64,
            n.is_deleted as i64,
            n.deleted_at,
            n.content_state,
            n.is_conflict_copy as i64,
            n.created_at,
            n.updated_at,
        ],
    )
    .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

/// 按 pid 读取单个笔记（不存在返回 None）
pub fn note_get(conn: &Connection, pid: &str) -> Result<Option<NoteRecord>, ClientError> {
    conn.query_row(
        "SELECT pid, server_pid, notebook_pid, owner_pid, title, summary, content_type, version,
                is_pinned, is_deleted, deleted_at, content_state, is_conflict_copy, created_at, updated_at
         FROM notes WHERE pid = ?1",
        [pid],
        row_to_note,
    )
    .optional()
    .map_err(|e| ClientError::Storage(e.to_string()))
}

/// 列出指定笔记本下的笔记（未删除），按更新时间倒序
pub fn notes_list_by_notebook(
    conn: &Connection,
    notebook_pid: &str,
) -> Result<Vec<NoteRecord>, ClientError> {
    let mut stmt = conn
        .prepare(
            "SELECT pid, server_pid, notebook_pid, owner_pid, title, summary, content_type, version,
                    is_pinned, is_deleted, deleted_at, content_state, is_conflict_copy, created_at, updated_at
             FROM notes WHERE notebook_pid = ?1 AND is_deleted = 0
             ORDER BY is_pinned DESC, updated_at DESC",
        )
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    let rows = stmt
        .query_map([notebook_pid], row_to_note)
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| ClientError::Storage(e.to_string()))
}

/// 从本地表删除笔记（含正文与标签关联）
pub fn note_delete(conn: &Connection, pid: &str) -> Result<(), ClientError> {
    conn.execute("DELETE FROM notes WHERE pid = ?1", [pid])
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    conn.execute("DELETE FROM note_contents WHERE note_pid = ?1", [pid])
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    conn.execute("DELETE FROM note_tags WHERE note_pid = ?1", [pid])
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

// ---------------------------------------------------------------------------
// 笔记正文 note_contents
// ---------------------------------------------------------------------------

/// 写入或更新笔记正文（本地缓存）
pub fn note_content_upsert(conn: &Connection, c: &NoteContentRecord) -> Result<(), ClientError> {
    conn.execute(
        "INSERT INTO note_contents (note_pid, content, rendered_html, fetched_version, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(note_pid) DO UPDATE SET
            content         = excluded.content,
            rendered_html   = excluded.rendered_html,
            fetched_version = excluded.fetched_version,
            updated_at      = excluded.updated_at",
        params![
            c.note_pid,
            c.content,
            c.rendered_html,
            c.fetched_version,
            c.updated_at,
        ],
    )
    .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

/// 读取笔记正文（不存在返回 None）
pub fn note_content_get(
    conn: &Connection,
    note_pid: &str,
) -> Result<Option<NoteContentRecord>, ClientError> {
    conn.query_row(
        "SELECT note_pid, content, rendered_html, fetched_version, updated_at
         FROM note_contents WHERE note_pid = ?1",
        [note_pid],
        |row| {
            Ok(NoteContentRecord {
                note_pid: row.get(0)?,
                content: row.get(1)?,
                rendered_html: row.get(2)?,
                fetched_version: row.get(3)?,
                updated_at: row.get(4)?,
            })
        },
    )
    .optional()
    .map_err(|e| ClientError::Storage(e.to_string()))
}

// ---------------------------------------------------------------------------
// 标签 tags 与 note_tags
// ---------------------------------------------------------------------------

/// 写入或更新标签
pub fn tag_upsert(conn: &Connection, t: &TagRecord) -> Result<(), ClientError> {
    conn.execute(
        "INSERT INTO tags (pid, name, dirty) VALUES (?1, ?2, ?3)
         ON CONFLICT(pid) DO UPDATE SET name = excluded.name, dirty = excluded.dirty",
        params![t.pid, t.name, t.dirty as i64],
    )
    .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

/// 列出全部标签，按名称排序
pub fn tags_list(conn: &Connection) -> Result<Vec<TagRecord>, ClientError> {
    let mut stmt = conn
        .prepare("SELECT pid, name, dirty FROM tags ORDER BY name ASC")
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(TagRecord {
                pid: row.get(0)?,
                name: row.get(1)?,
                dirty: row.get(2)?,
            })
        })
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| ClientError::Storage(e.to_string()))
}

/// 删除标签（并解除所有笔记关联）
pub fn tag_delete(conn: &Connection, pid: &str) -> Result<(), ClientError> {
    conn.execute("DELETE FROM tags WHERE pid = ?1", [pid])
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    conn.execute("DELETE FROM note_tags WHERE tag_pid = ?1", [pid])
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

/// 全量覆盖某笔记的标签关联
pub fn note_tags_set(
    conn: &Connection,
    note_pid: &str,
    tag_pids: &[String],
) -> Result<(), ClientError> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    tx.execute("DELETE FROM note_tags WHERE note_pid = ?1", [note_pid])
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    for tag_pid in tag_pids {
        tx.execute(
            "INSERT OR IGNORE INTO note_tags (note_pid, tag_pid) VALUES (?1, ?2)",
            params![note_pid, tag_pid],
        )
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    }
    tx.commit()
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    Ok(())
}

/// 读取某笔记的标签 pid 列表
pub fn note_tags_get(conn: &Connection, note_pid: &str) -> Result<Vec<String>, ClientError> {
    let mut stmt = conn
        .prepare("SELECT tag_pid FROM note_tags WHERE note_pid = ?1")
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    let rows = stmt
        .query_map([note_pid], |row| row.get::<_, String>(0))
        .map_err(|e| ClientError::Storage(e.to_string()))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| ClientError::Storage(e.to_string()))
}

// ---------------------------------------------------------------------------
// 行映射辅助：rusqlite 行 → 结构体（仅本模块内部使用）
// ---------------------------------------------------------------------------

fn row_to_notebook(row: &rusqlite::Row) -> rusqlite::Result<NotebookRecord> {
    Ok(NotebookRecord {
        pid: row.get(0)?,
        parent_pid: row.get(1)?,
        owner_pid: row.get(2)?,
        title: row.get(3)?,
        sort_order: row.get(4)?,
        shared_role: row.get(5)?,
        deleted_at: row.get(6)?,
        updated_at: row.get(7)?,
        dirty: row.get::<_, i64>(8)? != 0,
    })
}

fn row_to_note(row: &rusqlite::Row) -> rusqlite::Result<NoteRecord> {
    Ok(NoteRecord {
        pid: row.get(0)?,
        server_pid: row.get(1)?,
        notebook_pid: row.get(2)?,
        owner_pid: row.get(3)?,
        title: row.get(4)?,
        summary: row.get(5)?,
        content_type: row.get(6)?,
        version: row.get(7)?,
        is_pinned: row.get::<_, i64>(8)? != 0,
        is_deleted: row.get::<_, i64>(9)? != 0,
        deleted_at: row.get(10)?,
        content_state: row.get(11)?,
        is_conflict_copy: row.get::<_, i64>(12)? != 0,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrate;

    /// 构造一个已迁移的内存库（含全部表），供 repo 测试复用
    fn test_conn() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        conn
    }

    fn sample_notebook(pid: &str, title: &str) -> NotebookRecord {
        NotebookRecord {
            pid: pid.to_string(),
            parent_pid: None,
            owner_pid: "owner".to_string(),
            title: title.to_string(),
            sort_order: 0,
            shared_role: "none".to_string(),
            deleted_at: None,
            updated_at: "2026-01-01T00:00:00Z".to_string(),
            dirty: false,
        }
    }

    fn sample_note(pid: &str, notebook_pid: &str, title: &str) -> NoteRecord {
        NoteRecord {
            pid: pid.to_string(),
            server_pid: None,
            notebook_pid: notebook_pid.to_string(),
            owner_pid: "owner".to_string(),
            title: title.to_string(),
            summary: String::new(),
            content_type: "markdown".to_string(),
            version: 0,
            is_pinned: false,
            is_deleted: false,
            deleted_at: None,
            content_state: "missing".to_string(),
            is_conflict_copy: false,
            created_at: "2026-01-01T00:00:00Z".to_string(),
            updated_at: "2026-01-01T00:00:00Z".to_string(),
        }
    }

    #[test]
    fn meta_set_then_get_roundtrip() {
        let conn = test_conn();
        assert_eq!(meta_get(&conn, "k").unwrap(), None);
        meta_set(&conn, "k", "v1").unwrap();
        assert_eq!(meta_get(&conn, "k").unwrap().as_deref(), Some("v1"));
        meta_set(&conn, "k", "v2").unwrap();
        assert_eq!(meta_get(&conn, "k").unwrap().as_deref(), Some("v2"));
    }

    #[test]
    fn notebook_upsert_get_list_delete_roundtrip() {
        let conn = test_conn();
        let nb = sample_notebook("nb1", "工作");
        notebook_upsert(&conn, &nb).unwrap();

        let got = notebook_get(&conn, "nb1").unwrap().unwrap();
        assert_eq!(got.title, "工作");

        let list = notebooks_list(&conn).unwrap();
        assert_eq!(list.len(), 1);

        notebook_delete(&conn, "nb1").unwrap();
        assert!(notebook_get(&conn, "nb1").unwrap().is_none());
    }

    #[test]
    fn note_upsert_and_list_by_notebook() {
        let conn = test_conn();
        note_upsert(&conn, &sample_note("n1", "nb1", "标题A")).unwrap();
        note_upsert(&conn, &sample_note("n2", "nb1", "标题B")).unwrap();
        // 置顶 n2，验证排序：置顶优先
        let mut pinned = sample_note("n2", "nb1", "标题B");
        pinned.is_pinned = true;
        note_upsert(&conn, &pinned).unwrap();

        let list = notes_list_by_notebook(&conn, "nb1").unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].pid, "n2"); // 置顶在前
        assert_eq!(list[1].pid, "n1");
    }

    #[test]
    fn note_content_roundtrip() {
        let conn = test_conn();
        let c = NoteContentRecord {
            note_pid: "n1".to_string(),
            content: "# 标题\n正文".to_string(),
            rendered_html: Some("<h1>标题</h1>".to_string()),
            fetched_version: Some(3),
            updated_at: "2026-01-01T00:00:00Z".to_string(),
        };
        note_content_upsert(&conn, &c).unwrap();

        let got = note_content_get(&conn, "n1").unwrap().unwrap();
        assert_eq!(got.content, "# 标题\n正文");
        assert_eq!(got.fetched_version, Some(3));
    }

    #[test]
    fn tag_and_note_tags_roundtrip() {
        let conn = test_conn();
        tag_upsert(
            &conn,
            &TagRecord {
                pid: "t1".to_string(),
                name: "读书".to_string(),
                dirty: false,
            },
        )
        .unwrap();
        tag_upsert(
            &conn,
            &TagRecord {
                pid: "t2".to_string(),
                name: "工作".to_string(),
                dirty: false,
            },
        )
        .unwrap();

        assert_eq!(tags_list(&conn).unwrap().len(), 2);

        note_tags_set(&conn, "n1", &["t1".to_string(), "t2".to_string()]).unwrap();
        assert_eq!(note_tags_get(&conn, "n1").unwrap().len(), 2);

        // 覆盖写：只留 t1
        note_tags_set(&conn, "n1", &["t1".to_string()]).unwrap();
        assert_eq!(note_tags_get(&conn, "n1").unwrap(), vec!["t1".to_string()]);

        // 删除标签联动解除关联
        tag_delete(&conn, "t1").unwrap();
        assert!(note_tags_get(&conn, "n1").unwrap().is_empty());
    }
}

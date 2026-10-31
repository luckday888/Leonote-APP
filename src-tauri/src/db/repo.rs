// 本地 SQLite 仓储层：所有 SQL 只允许出现在本模块
// 业务层（sync/api/commands）通过本模块的函数访问数据，不自行拼 SQL

use rusqlite::{params, Connection};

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meta_set_then_get_roundtrip() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);")
            .unwrap();

        assert_eq!(meta_get(&conn, "k").unwrap(), None);
        meta_set(&conn, "k", "v1").unwrap();
        assert_eq!(meta_get(&conn, "k").unwrap().as_deref(), Some("v1"));

        // 覆盖写
        meta_set(&conn, "k", "v2").unwrap();
        assert_eq!(meta_get(&conn, "k").unwrap().as_deref(), Some("v2"));
    }
}

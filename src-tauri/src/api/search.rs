// 在线全文搜索 API：保留服务端高亮片段与分页元数据

use serde::{Deserialize, Serialize};

use super::{query_path, ApiClient};
use crate::error::ClientError;

/// 搜索结果，snippet 已由服务端 HTML 转义后仅添加 mark 标签
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SearchResult {
    pub pid: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub snippet: String,
    pub notebook_pid: String,
    pub updated_at: String,
}

/// 搜索分页结果
#[derive(Debug, Clone, Serialize)]
pub struct SearchPage {
    pub results: Vec<SearchResult>,
    pub has_more: bool,
    pub next_cursor: Option<String>,
}

impl ApiClient {
    /// 搜索当前用户可见笔记
    pub async fn search_online(
        &self,
        query: &str,
        scope: &str,
        notebook_pid: Option<&str>,
        tag_pid: Option<&str>,
        cursor: Option<&str>,
    ) -> Result<SearchPage, ClientError> {
        let mut params = vec![
            ("q".to_string(), query.to_string()),
            ("scope".to_string(), scope.to_string()),
            ("limit".to_string(), "50".to_string()),
        ];
        if let Some(pid) = notebook_pid {
            params.push(("notebook_pid".to_string(), pid.to_string()));
        }
        if let Some(pid) = tag_pid {
            params.push(("tag_pid".to_string(), pid.to_string()));
        }
        if let Some(cursor) = cursor {
            params.push(("cursor".to_string(), cursor.to_string()));
        }
        let path = query_path("/search", &params)?;
        let page = self.get_page::<Vec<SearchResult>>(&path).await?;
        Ok(SearchPage {
            results: page.data,
            has_more: page.has_more.unwrap_or(false),
            next_cursor: page.next_cursor,
        })
    }
}

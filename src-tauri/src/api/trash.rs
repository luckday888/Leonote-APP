// 回收站 API：聚合列表、还原、彻底删除与清空

use serde::{Deserialize, Serialize};

use super::{query_path, ApiClient};
use crate::error::ClientError;

/// 回收站条目
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TrashItem {
    #[serde(rename = "type")]
    pub object_type: String,
    pub pid: String,
    #[serde(default)]
    pub title: String,
    pub deleted_at: String,
    pub expires_at: String,
    #[serde(default)]
    pub notebook_pid: Option<String>,
}

#[derive(Debug, Deserialize)]
struct TrashList {
    items: Vec<TrashItem>,
}

/// 回收站还原结果
#[derive(Debug, Deserialize, Serialize)]
pub struct TrashRestoreResult {
    pub restored: bool,
}

/// 回收站彻底删除结果
#[derive(Debug, Deserialize, Serialize)]
pub struct TrashPurgeResult {
    pub purged: bool,
}

/// 一键清空统计
#[derive(Debug, Deserialize, Serialize)]
pub struct TrashEmptyResult {
    #[serde(default)]
    pub notes_purged: u64,
    #[serde(default)]
    pub todos_purged: u64,
    #[serde(default)]
    pub folders_purged: u64,
    #[serde(default)]
    pub mindmaps_purged: u64,
    #[serde(default)]
    pub mindmap_folders_purged: u64,
    #[serde(default)]
    pub notebooks_purged: u64,
    #[serde(default)]
    pub notebooks_skipped: u64,
}

impl ApiClient {
    /// 获取回收站条目，kind 为空时聚合全部类型
    pub async fn trash_list(&self, kind: Option<&str>) -> Result<Vec<TrashItem>, ClientError> {
        let params = kind
            .filter(|value| !value.is_empty() && *value != "all")
            .map(|value| vec![("type".to_string(), value.to_string())])
            .unwrap_or_default();
        let path = query_path("/trash", &params)?;
        Ok(self.get::<TrashList>(&path).await?.items)
    }

    /// 还原回收站对象，笔记可指定新的目标笔记本
    pub async fn trash_restore(
        &self,
        kind: &str,
        pid: &str,
        target_notebook_pid: Option<&str>,
    ) -> Result<TrashRestoreResult, ClientError> {
        self.post(
            &format!("/trash/{kind}/{pid}/restore"),
            &serde_json::json!({ "target_notebook_pid": target_notebook_pid }),
        )
        .await
    }

    /// 彻底删除单个回收站对象
    pub async fn trash_purge(
        &self,
        kind: &str,
        pid: &str,
    ) -> Result<TrashPurgeResult, ClientError> {
        self.delete(&format!("/trash/{kind}/{pid}")).await
    }

    /// 清空当前账号回收站
    pub async fn trash_empty(&self) -> Result<TrashEmptyResult, ClientError> {
        self.post("/trash/empty", &serde_json::json!({})).await
    }
}

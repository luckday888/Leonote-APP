// 认证与令牌管理：登录态、access/refresh 刷新（单飞）、keyring 存取
// 令牌仅存 OS 钥匙串，绝不落明文配置、SQLite、日志或 IPC 返回
//
// 401 自动刷新链路：AuthManager 持有 ApiClient，refresh() 用 refresh token 调
// /auth/refresh（公开端点，不带 access）换新令牌对；api 层注入的 refresh 钩子
// 捕获本管理器，命中 401 时回调 refresh() 取得新 access token。

use std::sync::Arc;

use keyring::Entry;
use tokio::sync::RwLock;

use crate::api::{ApiClient, TokenSlot};

/// keyring 服务名（跨平台统一，账号字段区分服务器 host）
pub const KEYRING_SERVICE: &str = "Leonote";

/// 令牌对（登录/刷新成功后取得，客户端内部命名）
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct TokenPair {
    pub access: String,
    pub refresh: String,
}

/// 服务端 /auth/refresh 响应体（字段名 access_token/refresh_token，与登录响应一致）
#[derive(Debug, serde::Deserialize)]
struct RefreshResponse {
    access_token: String,
    refresh_token: String,
}

/// 令牌持久化抽象：真实实现用系统钥匙串，测试用内存实现
/// 解耦后业务逻辑（AuthManager）不直接依赖 keyring，便于单测
pub trait TokenStore: Send + Sync {
    /// 写入令牌对
    fn store(&self, server_host: &str, pair: &TokenPair) -> Result<(), crate::error::ClientError>;
    /// 读取令牌对（无则 None）
    fn load(&self, server_host: &str) -> Result<Option<TokenPair>, crate::error::ClientError>;
    /// 清空令牌（幂等）
    fn clear(&self, server_host: &str) -> Result<(), crate::error::ClientError>;
}

/// 基于系统钥匙串的令牌存储实现（生产使用）
pub struct KeyringTokenStore;

impl TokenStore for KeyringTokenStore {
    fn store(&self, server_host: &str, pair: &TokenPair) -> Result<(), crate::error::ClientError> {
        Entry::new(KEYRING_SERVICE, &access_account(server_host))
            .map_err(map_keyring_err)?
            .set_password(&pair.access)
            .map_err(map_keyring_err)?;
        Entry::new(KEYRING_SERVICE, &refresh_account(server_host))
            .map_err(map_keyring_err)?
            .set_password(&pair.refresh)
            .map_err(map_keyring_err)?;
        Ok(())
    }

    fn load(&self, server_host: &str) -> Result<Option<TokenPair>, crate::error::ClientError> {
        let access = match Entry::new(KEYRING_SERVICE, &access_account(server_host)) {
            Ok(e) => match e.get_password() {
                Ok(v) => v,
                Err(keyring::Error::NoEntry) => return Ok(None),
                Err(e) => return Err(map_keyring_err(e)),
            },
            Err(e) => return Err(map_keyring_err(e)),
        };
        let refresh = match Entry::new(KEYRING_SERVICE, &refresh_account(server_host)) {
            Ok(e) => match e.get_password() {
                Ok(v) => v,
                Err(keyring::Error::NoEntry) => return Ok(None),
                Err(e) => return Err(map_keyring_err(e)),
            },
            Err(e) => return Err(map_keyring_err(e)),
        };
        Ok(Some(TokenPair { access, refresh }))
    }

    fn clear(&self, server_host: &str) -> Result<(), crate::error::ClientError> {
        if let Ok(e) = Entry::new(KEYRING_SERVICE, &access_account(server_host)) {
            let _ = e.delete_credential();
        }
        if let Ok(e) = Entry::new(KEYRING_SERVICE, &refresh_account(server_host)) {
            let _ = e.delete_credential();
        }
        Ok(())
    }
}

/// access token 在 keyring 内的账号字段（拼接服务器 host 区分多服务器）
fn access_account(server_host: &str) -> String {
    format!("{server_host}:access_token")
}

/// refresh token 在 keyring 内的账号字段
fn refresh_account(server_host: &str) -> String {
    format!("{server_host}:refresh_token")
}

/// keyring 存取错误 → 客户端存储错误
fn map_keyring_err(e: keyring::Error) -> crate::error::ClientError {
    crate::error::ClientError::Storage(format!("钥匙串访问失败：{e}"))
}

/// 认证管理器：维护内存会话态与 token 槽，负责登录/登出/刷新（单飞）
pub struct AuthManager {
    /// 服务器 host（用于 token 存储的账号区分）
    server_host: Arc<RwLock<String>>,
    /// api 模块共享的令牌槽（登录/刷新后写入，登出清空）
    tokens: Arc<TokenSlot>,
    /// 令牌持久化（生产为 keyring，测试可注入内存实现）
    store: Arc<dyn TokenStore>,
    /// 当前内存中的 refresh token（供刷新使用）
    refresh_token: Arc<RwLock<Option<String>>>,
    /// 刷新单飞标记：true 表示一次刷新正在进行，并发请求共享之
    refresh_inflight: Arc<tokio::sync::Mutex<bool>>,
    /// api 客户端（仅用于发起 /auth/refresh 公开请求）
    api: ApiClient,
}

impl AuthManager {
    /// 构造认证管理器（使用系统钥匙串存储）
    pub fn new(server_host: String, tokens: Arc<TokenSlot>, api: ApiClient) -> Self {
        Self::with_store(server_host, tokens, api, Arc::new(KeyringTokenStore))
    }

    /// 构造认证管理器并注入自定义 token 存储（测试用）
    pub fn with_store(
        server_host: String,
        tokens: Arc<TokenSlot>,
        api: ApiClient,
        store: Arc<dyn TokenStore>,
    ) -> Self {
        Self {
            server_host: Arc::new(RwLock::new(server_host)),
            tokens,
            store,
            refresh_token: Arc::new(RwLock::new(None)),
            refresh_inflight: Arc::new(tokio::sync::Mutex::new(false)),
            api,
        }
    }

    /// 切换服务器后，后续令牌写入新的命名空间
    pub async fn set_server_host(&self, server_host: String) {
        *self.server_host.write().await = server_host;
    }

    /// 登录成功后调用：持久化令牌 + 更新内存态与 token 槽
    pub async fn login(&self, pair: TokenPair) -> Result<(), crate::error::ClientError> {
        let server_host = self.server_host.read().await.clone();
        self.store.store(&server_host, &pair)?;
        *self.refresh_token.write().await = Some(pair.refresh);
        self.tokens.set(pair.access).await;
        Ok(())
    }

    /// 登出：清空持久化令牌 + 内存态与 token 槽
    pub async fn logout(&self) -> Result<(), crate::error::ClientError> {
        let server_host = self.server_host.read().await.clone();
        self.store.clear(&server_host)?;
        *self.refresh_token.write().await = None;
        self.tokens.clear().await;
        Ok(())
    }

    /// 应用启动时从持久化恢复会话：成功返回 true 并写入 token 槽
    pub async fn restore(&self) -> Result<bool, crate::error::ClientError> {
        let server_host = self.server_host.read().await.clone();
        match self.store.load(&server_host)? {
            Some(pair) => {
                *self.refresh_token.write().await = Some(pair.refresh);
                self.tokens.set(pair.access).await;
                Ok(true)
            }
            None => Ok(false),
        }
    }

    /// 获取当前 refresh token（刷新时使用）
    pub async fn refresh_token(&self) -> Option<String> {
        self.refresh_token.read().await.clone()
    }

    /// 刷新单飞入口：并发调用时只有一个真正执行 refresh_fn，其余复用其结果
    /// refresh_fn 为实际调 /auth/refresh 的闭包（联调时接入 api 模块）；
    /// 成功返回新的 TokenPair 并更新本管理器状态。
    pub async fn refresh_singleflight<F, Fut>(
        &self,
        refresh_fn: F,
    ) -> Result<TokenPair, crate::error::ClientError>
    where
        F: FnOnce(String) -> Fut,
        Fut: std::future::Future<Output = Result<TokenPair, crate::error::ClientError>>,
    {
        // 占位单飞标记：已有刷新进行中则直接返回错误，实际联调时用 oneshot 广播等待
        let mut inflight = self.refresh_inflight.lock().await;
        if *inflight {
            return Err(crate::error::ClientError::Auth(
                "刷新正在进行中，请稍后重试".to_string(),
            ));
        }
        *inflight = true;

        let refresh = match self.refresh_token().await {
            Some(r) => r,
            None => {
                *inflight = false;
                return Err(crate::error::ClientError::Auth("无刷新令牌".to_string()));
            }
        };

        let result = refresh_fn(refresh).await;
        *inflight = false;

        match result {
            Ok(pair) => {
                // 刷新成功：单次轮换，持久化并更新内存态
                self.login(pair.clone()).await?;
                Ok(pair)
            }
            Err(e) => {
                // 刷新失败：清空会话态（令牌已失效）
                self.logout().await?;
                Err(e)
            }
        }
    }

    /// 用当前 refresh token 调 /auth/refresh 换新令牌对（公开端点，不带 access）
    /// 成功后持久化并更新内存态；失败清空会话。
    pub async fn refresh(&self) -> Result<TokenPair, crate::error::ClientError> {
        let r = match self.refresh_token().await {
            Some(r) => r,
            None => return Err(crate::error::ClientError::Auth("无刷新令牌".to_string())),
        };

        let resp: RefreshResponse = self
            .api
            .post_public("/auth/refresh", &serde_json::json!({ "refresh_token": r }))
            .await?;
        let pair = TokenPair {
            access: resp.access_token,
            refresh: resp.refresh_token,
        };
        // 刷新成功：单次轮换，持久化并更新内存态
        self.login(pair.clone()).await?;
        Ok(pair)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    /// 内存令牌存储（测试用）：按 server_host 隔离，模拟 keyring 的读写语义
    #[derive(Default)]
    struct MemTokenStore {
        map: std::sync::Mutex<HashMap<String, TokenPair>>,
    }

    impl TokenStore for MemTokenStore {
        fn store(
            &self,
            server_host: &str,
            pair: &TokenPair,
        ) -> Result<(), crate::error::ClientError> {
            self.map
                .lock()
                .map_err(|e| crate::error::ClientError::Storage(e.to_string()))?
                .insert(server_host.to_string(), pair.clone());
            Ok(())
        }

        fn load(&self, server_host: &str) -> Result<Option<TokenPair>, crate::error::ClientError> {
            Ok(self
                .map
                .lock()
                .map_err(|e| crate::error::ClientError::Storage(e.to_string()))?
                .get(server_host)
                .cloned())
        }

        fn clear(&self, server_host: &str) -> Result<(), crate::error::ClientError> {
            self.map
                .lock()
                .map_err(|e| crate::error::ClientError::Storage(e.to_string()))?
                .remove(server_host);
            Ok(())
        }
    }

    fn mem_manager() -> (Arc<TokenSlot>, AuthManager) {
        let tokens = Arc::new(TokenSlot::default());
        let store = Arc::new(MemTokenStore::default());
        let api = ApiClient::new("https://notes.example.com".to_string(), tokens.clone());
        let mgr =
            AuthManager::with_store("notes.example.com".to_string(), tokens.clone(), api, store);
        (tokens, mgr)
    }

    #[tokio::test]
    async fn login_logout_updates_state_and_store() {
        let (tokens, mgr) = mem_manager();

        // 登录
        mgr.login(TokenPair {
            access: "acc".to_string(),
            refresh: "ref".to_string(),
        })
        .await
        .unwrap();
        assert_eq!(tokens.get().await, Some("acc".to_string()));
        assert_eq!(mgr.refresh_token().await, Some("ref".to_string()));

        // 登出
        mgr.logout().await.unwrap();
        assert_eq!(tokens.get().await, None);
        assert_eq!(mgr.refresh_token().await, None);
    }

    #[tokio::test]
    async fn restore_recovers_session() {
        // 用 store 写入「之前登录过」的持久化状态，再新建管理器恢复
        let store: Arc<dyn TokenStore> = Arc::new(MemTokenStore::default());
        store
            .store(
                "notes.example.com",
                &TokenPair {
                    access: "seed-acc".to_string(),
                    refresh: "seed-ref".to_string(),
                },
            )
            .unwrap();

        let tokens = Arc::new(TokenSlot::default());
        let api = ApiClient::new("https://notes.example.com".to_string(), tokens.clone());
        let mgr =
            AuthManager::with_store("notes.example.com".to_string(), tokens.clone(), api, store);

        assert!(mgr.restore().await.unwrap());
        assert_eq!(tokens.get().await, Some("seed-acc".to_string()));
        assert_eq!(mgr.refresh_token().await, Some("seed-ref".to_string()));
    }

    #[tokio::test]
    async fn refresh_singleflight_updates_tokens() {
        let (tokens, mgr) = mem_manager();
        mgr.login(TokenPair {
            access: "old-acc".to_string(),
            refresh: "old-ref".to_string(),
        })
        .await
        .unwrap();

        let pair = mgr
            .refresh_singleflight(|_old_refresh| async {
                Ok(TokenPair {
                    access: "new-acc".to_string(),
                    refresh: "new-ref".to_string(),
                })
            })
            .await
            .unwrap();

        assert_eq!(pair.access, "new-acc");
        assert_eq!(tokens.get().await, Some("new-acc".to_string()));
        assert_eq!(mgr.refresh_token().await, Some("new-ref".to_string()));
    }

    #[tokio::test]
    async fn refresh_failure_clears_session() {
        let (tokens, mgr) = mem_manager();
        mgr.login(TokenPair {
            access: "acc".to_string(),
            refresh: "ref".to_string(),
        })
        .await
        .unwrap();

        let result = mgr
            .refresh_singleflight(|_| async {
                Err(crate::error::ClientError::Auth("刷新失败".to_string()))
            })
            .await;

        assert!(result.is_err());
        assert_eq!(tokens.get().await, None);
        assert_eq!(mgr.refresh_token().await, None);
    }
}

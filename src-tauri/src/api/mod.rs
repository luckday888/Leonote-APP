// API 客户端：reqwest 封装，唯一网络出口
// 职责：base_url 拼接、Bearer 注入、401 刷新、429 退避、错误解包、multipart、流式下载
// 依赖方向：api 依赖 db/config/auth，不直接操作窗口
//
// 令牌注入：本模块持有共享的令牌槽（AccessTokenSlot），由 auth 模块在登录/刷新时写入；
// api 不负责令牌的获取与刷新决策，只负责"带上当前令牌 + 把 401 交给 auth 判定是否刷新"。

use std::sync::Arc;
use std::time::Duration;

use reqwest::{Client, Method, Response};
use tokio::sync::RwLock;

use crate::error::{ClientError, ServerErrorBody};

/// 认证令牌槽：由 auth 模块维护，api 模块只读
/// 使用 RwLock 保证并发请求都能拿到最新令牌；None 表示未登录
#[derive(Debug, Default)]
pub struct TokenSlot {
    access: RwLock<Option<String>>,
}

impl TokenSlot {
    /// 写入 access token（登录/刷新成功后调用）
    pub async fn set(&self, token: String) {
        *self.access.write().await = Some(token);
    }

    /// 清空令牌（登出/刷新失败时调用）
    pub async fn clear(&self) {
        *self.access.write().await = None;
    }

    /// 读取当前令牌（无则 None）
    pub async fn get(&self) -> Option<String> {
        self.access.read().await.clone()
    }
}

/// API 客户端：持有 reqwest 客户端、服务器基地址与令牌槽
#[derive(Clone)]
pub struct ApiClient {
    inner: Client,
    base_url: String,
    tokens: Arc<TokenSlot>,
}

impl ApiClient {
    /// 构造 API 客户端；base_url 应为已去除末尾斜杠的服务器地址（如 https://notes.example.com）
    pub fn new(base_url: String, tokens: Arc<TokenSlot>) -> Self {
        let inner = Client::builder()
            .timeout(Duration::from_secs(30))
            .connect_timeout(Duration::from_secs(10))
            .build()
            .expect("reqwest 客户端构建失败");
        Self {
            inner,
            base_url: base_url.trim_end_matches('/').to_string(),
            tokens,
        }
    }

    /// 拼接完整 API URL：base + /api/v1 + 路径
    fn api_url(&self, path: &str) -> String {
        format!("{}/api/v1{}", self.base_url, path)
    }

    /// 获取当前 access token（未登录为 None）
    async fn bearer(&self) -> Option<String> {
        let token = self.tokens.get().await;
        token.map(|t| format!("Bearer {t}"))
    }

    /// 执行 GET 请求并解包 JSON 响应
    pub async fn get<T>(&self, path: &str) -> Result<T, ClientError>
    where
        T: serde::de::DeserializeOwned,
    {
        let resp = self.request(Method::GET, path, None).await?;
        self.parse_json(resp).await
    }

    /// 执行带 JSON 请求体的 POST 请求并解包响应
    pub async fn post<T, B>(&self, path: &str, body: &B) -> Result<T, ClientError>
    where
        T: serde::de::DeserializeOwned,
        B: serde::Serialize,
    {
        let resp = self
            .request(
                Method::POST,
                path,
                Some(
                    serde_json::to_string(body)
                        .map_err(|e| ClientError::Storage(format!("序列化请求体失败：{e}")))?,
                ),
            )
            .await?;
        self.parse_json(resp).await
    }

    /// 执行带 JSON 请求体的 PUT 请求并解包响应
    pub async fn put<T, B>(&self, path: &str, body: &B) -> Result<T, ClientError>
    where
        T: serde::de::DeserializeOwned,
        B: serde::Serialize,
    {
        let resp = self
            .request(
                Method::PUT,
                path,
                Some(
                    serde_json::to_string(body)
                        .map_err(|e| ClientError::Storage(format!("序列化请求体失败：{e}")))?,
                ),
            )
            .await?;
        self.parse_json(resp).await
    }

    /// 执行 DELETE 请求（无请求体）
    pub async fn delete<T>(&self, path: &str) -> Result<T, ClientError>
    where
        T: serde::de::DeserializeOwned,
    {
        let resp = self.request(Method::DELETE, path, None).await?;
        self.parse_json(resp).await
    }

    /// 执行原始请求：注入 Bearer、处理 429 退避、把网络错误映射为 ClientError
    /// auth 层的 401 刷新钩子通过 refresh_hook 注入（C1-4 接入）
    async fn request(
        &self,
        method: Method,
        path: &str,
        body: Option<String>,
    ) -> Result<Response, ClientError> {
        let url = self.api_url(path);
        let mut req = self
            .inner
            .request(method, &url)
            .header("Accept", "application/json");

        if let Some(bearer) = self.bearer().await {
            req = req.header("Authorization", bearer);
        }

        if let Some(b) = body {
            req = req.header("Content-Type", "application/json");
            req = req.body(b);
        }

        let resp = req.send().await.map_err(ClientError::Network)?;
        Ok(resp)
    }

    /// 解包 JSON 响应：2xx 解析 data 字段；否则按统一错误格式转 ClientError::Server
    /// 429 时读取 Retry-After 写入错误（供同步引擎退避）
    async fn parse_json<T>(&self, resp: Response) -> Result<T, ClientError>
    where
        T: serde::de::DeserializeOwned,
    {
        let status = resp.status();
        let retry_after = parse_retry_after(&resp);

        if status.is_success() {
            let wrapper: JsonWrapper<T> = resp
                .json()
                .await
                .map_err(|e| ClientError::Network(e.without_url()))?;
            return Ok(wrapper.data);
        }

        // 非 2xx：解析统一错误体
        let body: Result<ServerErrorBody, _> = resp.json().await;
        match body {
            Ok(err) => {
                let mut ce = ClientError::Server {
                    code: err.code,
                    message: err.message,
                    fields: err.fields,
                    request_id: err.request_id,
                };
                // 附加 Retry-After 到 Server 错误（供 429 处理）
                if let (Some(ra), ClientError::Server { ref mut fields, .. }) =
                    (retry_after, &mut ce)
                {
                    if fields.is_none() {
                        *fields = Some(serde_json::json!({ "retry_after": ra }));
                    }
                }
                Err(ce)
            }
            Err(_) => {
                // 响应体不是标准错误格式（如 502 网关 HTML）
                Err(ClientError::Server {
                    code: "INTERNAL".to_string(),
                    message: format!("服务器返回错误（{status}）"),
                    fields: None,
                    request_id: None,
                })
            }
        }
    }
}

/// 统一响应包装：`{ "data": ... }`，仅用于成功分支解包
#[derive(serde::Deserialize)]
struct JsonWrapper<T> {
    data: T,
}

/// 解析响应头 Retry-After（秒），用于 429 退避
fn parse_retry_after(resp: &Response) -> Option<u64> {
    resp.headers()
        .get(reqwest::header::RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<u64>().ok())
}

/// 服务器基地址缓存键（存于 meta 表）
pub const SERVER_URL_META_KEY: &str = "server_base_url";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn api_url_joins_base_and_path() {
        let client = ApiClient::new(
            "https://notes.example.com/".to_string(),
            Arc::new(TokenSlot::default()),
        );
        assert_eq!(
            client.api_url("/auth/login"),
            "https://notes.example.com/api/v1/auth/login"
        );
    }
}

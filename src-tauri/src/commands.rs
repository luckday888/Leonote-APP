// IPC 命令注册与参数校验（不写业务逻辑）
// 业务逻辑在 api/auth/db 模块；本文件只做 DTO 定义、参数校验与错误码映射
// 每个命令显式声明入参/出参 DTO，令牌绝不出现在任何返回值中

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::error::ClientError;
use crate::state::AppState;

/// 会话状态 DTO（暴露给前端的最小会话信息，绝不含令牌）
#[derive(Debug, Clone, Serialize)]
pub struct SessionInfo {
    pub logged_in: bool,
    pub server_url: String,
    pub user: Option<UserBrief>,
}

/// 用户最简资料（前端展示用）
#[derive(Debug, Clone, Serialize)]
pub struct UserBrief {
    pub pid: String,
    pub username: String,
    pub email: String,
    pub is_admin: bool,
}

/// 服务器配置请求 DTO
#[derive(Debug, Clone, Deserialize)]
pub struct ConfigureServerRequest {
    pub base_url: String,
}

/// 登录请求 DTO
#[derive(Debug, Clone, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
    pub captcha_id: Option<String>,
    pub captcha_code: Option<String>,
}

/// 注册请求 DTO
#[derive(Debug, Clone, Deserialize)]
pub struct RegisterRequest {
    pub email: String,
    pub username: String,
    pub password: String,
}

/// 找回密码请求 DTO
#[derive(Debug, Clone, Deserialize)]
pub struct ForgotPasswordRequest {
    pub email: String,
}

/// 登录响应中服务端返回的用户资料
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct AuthUser {
    pub pid: String,
    pub email: String,
    pub username: String,
    #[serde(default)]
    pub is_admin: bool,
}

/// 服务端登录/注册响应结构：{ data: { access_token, refresh_token, expires_in, user } }
#[derive(Debug, Clone, Deserialize)]
pub struct AuthResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: i64,
    pub user: AuthUser,
}

/// 验证码 DTO：图片 base64 与 captcha_id
#[derive(Debug, Clone, Serialize)]
pub struct CaptchaData {
    pub captcha_id: String,
    /// PNG 字节的 base64 编码（data URI 前缀由前端拼接）
    pub image_base64: String,
}

// ---------------------------------------------------------------------------
// 基础命令
// ---------------------------------------------------------------------------

/// 应用初始化：返回当前会话状态（服务器地址 + keyring 恢复的登录态）
#[tauri::command]
pub async fn app_init(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<SessionInfo, String> {
    let config = crate::config::load(&app);
    let server_url = config.server.map(|s| s.base_url).unwrap_or_default();

    // 尝试从 keyring 恢复会话（令牌不回传前端，只回传登录态与用户资料）
    let mut logged_in = false;
    if !server_url.is_empty() && state.auth.restore().await.unwrap_or(false) {
        logged_in = true;
        // C1 阶段无 /me 联调，user 资料在 C2 联调后填充
    }

    Ok(SessionInfo {
        logged_in,
        server_url,
        user: None,
    })
}

/// 配置服务器地址：写入本地配置并更新 API 客户端基址
/// 纯本地写入，连通性校验由 check_server 独立执行（向导中分步调用）
#[tauri::command]
pub async fn configure_server(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    req: TauriConfigureServerRequest,
) -> Result<SessionInfo, String> {
    let base_url = validate_server_url(&req.base_url).map_err(|e| e.to_serializable().message)?;

    let mut config = crate::config::load(&app);
    config.server = Some(crate::config::ServerConfig {
        base_url: base_url.clone(),
    });
    crate::config::save(&app, &config).map_err(|e| e.to_serializable().message)?;

    // 更新 API 客户端与认证管理器的服务器地址
    state.api.set_base_url(&base_url).await;

    Ok(SessionInfo {
        logged_in: false,
        server_url: base_url,
        user: None,
    })
}

/// 服务器配置请求 DTO（避免与 state 模块命名冲突的内部别名）
#[derive(Debug, Clone, Deserialize)]
pub struct TauriConfigureServerRequest {
    pub base_url: weird_alias::BaseUrl,
}

mod weird_alias {
    pub type BaseUrl = String;
}

// ---------------------------------------------------------------------------
// 服务器连通性检查
// ---------------------------------------------------------------------------

/// 检查服务器连通性：调 /readyz，成功返回服务器可达
#[tauri::command]
pub async fn check_server(state: State<'_, AppState>) -> Result<bool, String> {
    state
        .api
        .readyz()
        .await
        .map(|_| true)
        .map_err(|e| e.to_serializable().message)
}

// ---------------------------------------------------------------------------
// 认证命令
// ---------------------------------------------------------------------------

/// 登录：调 /auth/login，成功后令牌入 keyring（绝不回传前端）
#[tauri::command]
pub async fn login(state: State<'_, AppState>, req: LoginRequest) -> Result<SessionInfo, String> {
    let email = req.email.trim().to_string();
    if email.is_empty() {
        return Err("邮箱不能为空".to_string());
    }
    if req.password.is_empty() {
        return Err("密码不能为空".to_string());
    }

    let body = serde_json::json!({
        "email": email,
        "password": req.password,
        "captcha_id": req.captcha_id,
        "captcha_code": req.captcha_code,
    });

    let resp: AuthResponse = state
        .api
        .post_public("/auth/login", &body)
        .await
        .map_err(err_to_string)?;

    // 令牌入 keyring 与内存槽；前端只拿到会话信息
    state
        .auth
        .login(crate::auth::TokenPair {
            access: resp.access_token,
            refresh: resp.refresh_token,
        })
        .await
        .map_err(err_to_string)?;

    Ok(SessionInfo {
        logged_in: true,
        server_url: state.api.base_url().await,
        user: Some(UserBrief {
            pid: resp.user.pid,
            username: resp.user.username,
            email: resp.user.email,
            is_admin: resp.user.is_admin,
        }),
    })
}

/// 注册：调 /auth/register（注册成功即建立会话，服务端返回令牌）
#[tauri::command]
pub async fn register(
    state: State<'_, AppState>,
    req: RegisterRequest,
) -> Result<SessionInfo, String> {
    let email = req.email.trim().to_string();
    let username = req.username.trim().to_string();
    if email.is_empty() {
        return Err("邮箱不能为空".to_string());
    }
    if username.is_empty() {
        return Err("用户名不能为空".to_string());
    }
    if req.password.len() < 8 {
        return Err("密码至少 8 位".to_string());
    }

    let body = serde_json::json!({
        "email": email,
        "username": username,
        "password": req.password,
    });

    // 注册按 ASD 可带 ?grant_type=token；post_public 拼查询串由 URL 构造
    let resp: AuthResponse = state
        .api
        .post_public("/auth/register?grant_type=token", &body)
        .await
        .map_err(err_to_string)?;

    state
        .auth
        .login(crate::auth::TokenPair {
            access: resp.access_token,
            refresh: resp.refresh_token,
        })
        .await
        .map_err(err_to_string)?;

    Ok(SessionInfo {
        logged_in: true,
        server_url: state.api.base_url().await,
        user: Some(UserBrief {
            pid: resp.user.pid,
            username: resp.user.username,
            email: resp.user.email,
            is_admin: resp.user.is_admin,
        }),
    })
}

/// 登出：吊销当前设备令牌并清空本地会话
#[tauri::command]
pub async fn logout(state: State<'_, AppState>) -> Result<SessionInfo, String> {
    // 尽力通知服务端吊销（网络失败不阻断本地登出）
    let _ = state
        .api
        .post::<serde_json::Value, _>("/auth/logout", &serde_json::json!({}))
        .await;
    state.auth.logout().await.map_err(err_to_string)?;

    Ok(SessionInfo {
        logged_in: false,
        server_url: state.api.base_url().await,
        user: None,
    })
}

/// 找回密码：调 /auth/forgot-password（无论邮箱是否存在都返回统一成功文案）
#[tauri::command]
pub async fn forgot_password(
    state: State<'_, AppState>,
    req: ForgotPasswordRequest,
) -> Result<(), String> {
    let email = req.email.trim().to_string();
    if email.is_empty() {
        return Err("邮箱不能为空".to_string());
    }

    state
        .api
        .post_public::<serde_json::Value, _>(
            "/auth/forgot-password",
            &serde_json::json!({ "email": email }),
        )
        .await
        .map_err(err_to_string)?;
    Ok(())
}

/// 获取图形验证码：透传图片字节（base64）与 captcha_id；UI 只显示不存储
#[tauri::command]
pub async fn get_captcha(state: State<'_, AppState>) -> Result<CaptchaData, String> {
    let (bytes, headers) = state
        .api
        .get_public_bytes_with_headers("/auth/captcha")
        .await
        .map_err(err_to_string)?;

    // captcha_id 约定在响应头 X-Captcha-Id；若服务端放在 JSON 中则联调时调整
    let captcha_id = headers
        .get("x-captcha-id")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    Ok(CaptchaData {
        captcha_id,
        image_base64: base64_encode(&bytes),
    })
}

// ---------------------------------------------------------------------------
// 校验辅助与错误映射
// ---------------------------------------------------------------------------

/// 服务器地址校验：默认要求 https；http 仅允许 localhost / 私网段（编码规范 3.6）
fn validate_server_url(raw: &str) -> Result<String, ClientError> {
    let url = raw.trim().trim_end_matches('/').to_string();
    if url.is_empty() {
        return Err(ClientError::Auth("服务器地址不能为空".to_string()));
    }

    if url.starts_with("https://") {
        return Ok(url);
    }

    if let Some(rest) = url.strip_prefix("http://") {
        let host = rest.split('/').next().unwrap_or("");
        let host_part = host.split(':').next().unwrap_or("");
        if host_part == "localhost" || is_private_ipv4(host_part) {
            return Ok(url);
        }
        return Err(ClientError::Auth(
            "HTTP 仅允许 localhost 或局域网地址；公网地址请使用 HTTPS".to_string(),
        ));
    }

    Err(ClientError::Auth(
        "地址必须以 https:// 或 http:// 开头".to_string(),
    ))
}

/// 判断是否私网 IPv4（10.x / 172.16-31.x / 192.168.x / 127.x）
fn is_private_ipv4(host: &str) -> bool {
    let parts: Vec<&str> = host.split('.').collect();
    if parts.len() != 4 {
        return false;
    }
    let octets: Option<Vec<u8>> = parts.iter().map(|p| p.parse::<u8>().ok()).collect();
    match octets {
        Some(o) if o.len() == 4 => {
            matches!(
                (o[0], o[1]),
                (10, _) | (127, _) | (192, 168) | (172, 16..=31) | (169, 254)
            )
        }
        _ => false,
    }
}

/// 错误转字符串（IPC 边界统一序列化文案）
fn err_to_string(e: ClientError) -> String {
    e.to_serializable().message
}

/// 极简 base64 标准编码（验证码图片转 data URI 用；避免为此引入额外依赖）
fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b = [
            chunk[0],
            chunk.get(1).copied().unwrap_or(0),
            chunk.get(2).copied().unwrap_or(0),
        ];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | (b[2] as u32);
        out.push(TABLE[(n >> 18) as usize & 63] as char);
        out.push(TABLE[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 {
            TABLE[(n >> 6) as usize & 63] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[n as usize & 63] as char
        } else {
            '='
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_url_requires_https_for_public() {
        assert!(validate_server_url("https://notes.example.com").is_ok());
        assert!(validate_server_url("http://evil.com").is_err());
        assert!(validate_server_url("ftp://x").is_err());
        assert!(validate_server_url("").is_err());
    }

    #[test]
    fn server_url_allows_http_on_private_net() {
        assert!(validate_server_url("http://localhost:8080").is_ok());
        assert!(validate_server_url("http://192.168.2.210").is_ok());
        assert!(validate_server_url("http://10.0.0.1").is_ok());
        assert!(validate_server_url("http://172.16.5.4").is_ok());
        // 非私网 http 拒绝
        assert!(validate_server_url("http://8.8.8.8").is_err());
    }

    #[test]
    fn base64_encoding_matches_known_vectors() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foob"), "Zm9vYg==");
        assert_eq!(base64_encode(b"fooba"), "Zm9vYmE=");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn private_ip_detection() {
        assert!(is_private_ipv4("192.168.1.1"));
        assert!(is_private_ipv4("10.0.0.1"));
        assert!(is_private_ipv4("172.16.0.1"));
        assert!(is_private_ipv4("172.31.255.255"));
        assert!(!is_private_ipv4("172.32.0.1"));
        assert!(!is_private_ipv4("11.0.0.1"));
        assert!(!is_private_ipv4("abc"));
    }
}

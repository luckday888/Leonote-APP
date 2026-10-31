// IPC 命令注册与参数校验（不写业务逻辑）
// 业务逻辑在 api/db/sync 模块；本文件只做 DTO 定义、参数校验与错误码映射

use serde::{Deserialize, Serialize};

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

/// 应用初始化：返回当前会话状态（是否存在已登录账号、服务器地址）
/// 对应服务端端点：无（纯本地）
#[tauri::command]
pub async fn app_init(app: tauri::AppHandle) -> Result<SessionInfo, String> {
    let config = crate::config::load(&app);
    let server_url = config.server.map(|s| s.base_url).unwrap_or_default();

    // C1 阶段无登录态；后续里程碑从 keyring 恢复会话后填充 user
    Ok(SessionInfo {
        logged_in: false,
        server_url,
        user: None,
    })
}

/// 配置服务器地址：写入本地配置（连通性校验在后续里程碑 /readyz 对接后进行）
#[tauri::command]
pub async fn configure_server(
    app: tauri::AppHandle,
    req: ConfigureServerRequest,
) -> Result<(), String> {
    // 基础校验：非空
    let base_url = req.base_url.trim().to_string();
    if base_url.is_empty() {
        return Err("服务器地址不能为空".to_string());
    }

    let mut config = crate::config::load(&app);
    if let Some(server) = config.server.as_mut() {
        server.base_url = base_url;
    } else {
        config.server = Some(crate::config::ServerConfig { base_url });
    }
    crate::config::save(&app, &config).map_err(|e| e.to_serializable().message)
}

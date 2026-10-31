// 认证与令牌管理：登录态、access/refresh 刷新（单飞）、keyring 存取
// 令牌仅存 OS 钥匙串，绝不落明文配置、SQLite、日志或 IPC 返回；本文件为 C1 骨架

// 占位：keyring 存取与刷新单飞逻辑在 C1 服务端联调（C1-4）实现。
// 本模块暂仅声明公共常量，避免 dead_code。

/// keyring 服务名（跨平台统一）
pub const KEYRING_SERVICE: &str = "Leonote";

/// access token 在 keyring 内的账号字段
pub const KEYRING_ACCOUNT_ACCESS: &str = "access_token";

/// refresh token 在 keyring 内的账号字段
pub const KEYRING_ACCOUNT_REFRESH: &str = "refresh_token";

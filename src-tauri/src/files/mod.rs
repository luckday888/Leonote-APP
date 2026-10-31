// 文件通道：附件缓存目录、pending 目录、文件协议解析、导出落盘
// 自定义 URI scheme leonote-file:// 只认 pid、限缓存目录；本文件为 C1 骨架，实现在 C3 里程碑

// 占位：缓存目录管理、pending 目录、文件协议注册、导出落盘在 C3 实现

/// 附件缓存目录名（相对 app_data_dir）
pub const CACHE_DIR: &str = "cache/files";

/// 待上传目录名（相对 app_data_dir）
pub const PENDING_DIR: &str = "pending";

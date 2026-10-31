// API 客户端：reqwest 封装，唯一网络出口
// 职责：base_url 拼接、Bearer 注入、401 刷新、429 退避、错误解包、multipart、流式下载
// 依赖方向：api 依赖 db/config/auth，不直接操作窗口；本文件为 C1 骨架，网络调用在后续里程碑接入

// 占位：reqwest 客户端与实际请求封装在 C1 服务端联调/后续里程碑实现。
// 本模块暂仅声明公共类型，避免 dead_code。

/// 服务器基地址缓存键（存于 meta 表）
pub const SERVER_URL_META_KEY: &str = "server_base_url";

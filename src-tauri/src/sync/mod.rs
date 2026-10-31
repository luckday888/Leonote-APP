// 同步引擎：状态机、bootstrap/pull 入站、出站回放、冲突处理
// 单一同步锁（tokio Mutex），pull/push 全局串行；本文件为 C1 骨架，实现在 C4 里程碑

// 占位：同步状态机与三通道（bootstrap/pull/outbound）在 C4 实现

/// 同步状态枚举（供 UI 顶栏徽标展示）
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SyncState {
    /// 空闲
    Idle,
    /// 拉取中
    Pulling,
    /// 推送中
    Pushing,
    /// 离线
    Offline,
    /// 冲突发生
    Conflict,
}

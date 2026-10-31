// 本地数据库行结构定义（纯结构体，无 SQL）
// 对应设计方案第 4 章本地数据模型；字段命名与服务端对象对齐

/// 本地缓存的用户最简资料
#[derive(Debug, Clone)]
pub struct UserRecord {
    pub pid: String,
    pub username: String,
    pub email: String,
    pub avatar_url: Option<String>,
    pub is_admin: bool,
    pub is_self: bool,
}

/// 本地缓存的笔记本
#[derive(Debug, Clone)]
pub struct NotebookRecord {
    pub pid: String,
    pub parent_pid: Option<String>,
    pub owner_pid: String,
    pub title: String,
    pub sort_order: i64,
    pub shared_role: String,
    pub deleted_at: Option<String>,
    pub updated_at: String,
    pub dirty: bool,
}

/// 本地缓存的笔记元数据（正文单独存 note_contents，配对使用）
#[derive(Debug, Clone)]
pub struct NoteRecord {
    pub pid: String,
    pub server_pid: Option<String>,
    pub notebook_pid: String,
    pub owner_pid: String,
    pub title: String,
    pub summary: String,
    pub content_type: String,
    pub version: i64,
    pub is_pinned: bool,
    pub is_deleted: bool,
    pub deleted_at: Option<String>,
    pub content_state: String,
    pub is_conflict_copy: bool,
    pub created_at: String,
    pub updated_at: String,
}

/// 笔记正文（净化 HTML 或 markdown 原文，及 markdown 的渲染结果）
#[derive(Debug, Clone)]
pub struct NoteContentRecord {
    pub note_pid: String,
    pub content: String,
    pub rendered_html: Option<String>,
    pub fetched_version: Option<i64>,
    pub updated_at: String,
}

/// 标签（每用户独立集合，同名按用户唯一）
#[derive(Debug, Clone)]
pub struct TagRecord {
    pub pid: String,
    pub name: String,
    pub dirty: bool,
}

/// 文件元数据缓存
#[derive(Debug, Clone)]
pub struct FileRecord {
    pub pid: String,
    pub kind: String,
    pub note_pid: Option<String>,
    pub original_name: String,
    pub mime: String,
    pub size_bytes: i64,
    pub local_path: Option<String>,
    pub cached_at: Option<String>,
}

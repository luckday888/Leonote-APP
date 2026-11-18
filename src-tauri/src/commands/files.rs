// 文件 IPC：自定义协议地址与图片上传，附件和导出在此模块扩展

use serde::Deserialize;
use tauri::State;

use crate::error::SerializableError;
use crate::files::FileMetadata;
use crate::state::AppState;

const IMAGE_MAX_BYTES: usize = 10 * 1024 * 1024;
const ATTACHMENT_MAX_BYTES: usize = 100 * 1024 * 1024;
const AVATAR_MAX_BYTES: usize = 2 * 1024 * 1024;

/// 文件 PID 请求
#[derive(Debug, Deserialize)]
pub struct FilePidRequest {
    pub pid: String,
}

/// 图片上传请求，正文粘贴图片经前端转为字节数组
#[derive(Debug, Deserialize)]
pub struct UploadImageRequest {
    pub file_name: String,
    pub mime: String,
    pub bytes: Vec<u8>,
    #[serde(default)]
    pub note_pid: Option<String>,
}

/// 普通附件上传请求
#[derive(Debug, Deserialize)]
pub struct UploadAttachmentRequest {
    pub file_name: String,
    pub mime: String,
    pub bytes: Vec<u8>,
    pub note_pid: String,
}

/// 头像上传请求
#[derive(Debug, Deserialize)]
pub struct UploadAvatarRequest {
    pub file_name: String,
    pub mime: String,
    pub bytes: Vec<u8>,
}

/// 下载保存请求，目标路径来自系统保存对话框
#[derive(Debug, Deserialize)]
pub struct DownloadFileRequest {
    pub pid: String,
    pub destination: String,
}

/// 下载结果
#[derive(Debug, serde::Serialize)]
pub struct DownloadFileResult {
    pub bytes: u64,
    pub destination: String,
}

/// 返回仅限 pid 的本地文件协议地址
#[tauri::command]
pub fn file_url(req: FilePidRequest) -> Result<String, SerializableError> {
    crate::files::file_protocol_url(&req.pid).map_err(|e| e.to_serializable())
}

/// 上传内嵌图片，对应 POST /files/images
#[tauri::command]
pub async fn upload_image(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    req: UploadImageRequest,
) -> Result<FileMetadata, SerializableError> {
    if req.bytes.is_empty() {
        return Err(SerializableError::new("VALIDATION_FAILED", "图片内容为空"));
    }
    if req.bytes.len() > IMAGE_MAX_BYTES {
        return Err(SerializableError::new(
            "FILE_TOO_LARGE",
            "图片不能超过 10MB",
        ));
    }
    if !matches!(
        req.mime.as_str(),
        "image/jpeg" | "image/png" | "image/gif" | "image/webp"
    ) {
        return Err(SerializableError::new(
            "FILE_TYPE_REJECTED",
            "图片类型不被允许",
        ));
    }
    if let Some(pid) = &req.note_pid {
        crate::files::validate_pid(pid).map_err(|e| e.to_serializable())?;
    }
    let pending = crate::files::write_pending(&app, &req.file_name, &req.bytes)
        .map_err(|e| e.to_serializable())?;
    let extra = req
        .note_pid
        .as_ref()
        .map(|pid| vec![("note_pid".to_string(), pid.clone())])
        .unwrap_or_default();
    let result = state
        .api
        .upload_multipart::<FileMetadata>(
            "/files/images",
            "file",
            &req.file_name,
            req.bytes,
            &req.mime,
            &extra,
        )
        .await;
    let mut metadata = result.map_err(|e| e.to_serializable())?;
    metadata.note_pid = req.note_pid;
    crate::files::cache_upload_metadata(&app, &metadata).map_err(|e| e.to_serializable())?;
    let _ = std::fs::remove_file(pending);
    Ok(metadata)
}

/// 上传普通附件，对应 POST /files/attachments
#[tauri::command]
pub async fn upload_attachment(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    req: UploadAttachmentRequest,
) -> Result<FileMetadata, SerializableError> {
    crate::files::validate_pid(&req.note_pid).map_err(|e| e.to_serializable())?;
    if req.bytes.is_empty() {
        return Err(SerializableError::new("VALIDATION_FAILED", "附件内容为空"));
    }
    if req.bytes.len() > ATTACHMENT_MAX_BYTES {
        return Err(SerializableError::new(
            "FILE_TOO_LARGE",
            "附件不能超过 100MB",
        ));
    }
    let mime = if req.mime.is_empty() {
        "application/octet-stream"
    } else {
        &req.mime
    };
    let pending = crate::files::write_pending(&app, &req.file_name, &req.bytes)
        .map_err(|e| e.to_serializable())?;
    let result = state
        .api
        .upload_multipart::<FileMetadata>(
            "/files/attachments",
            "file",
            &req.file_name,
            req.bytes,
            mime,
            &[("note_pid".to_string(), req.note_pid.clone())],
        )
        .await;
    let mut metadata = result.map_err(|e| e.to_serializable())?;
    metadata.note_pid = Some(req.note_pid);
    crate::files::cache_upload_metadata(&app, &metadata).map_err(|e| e.to_serializable())?;
    let _ = std::fs::remove_file(pending);
    Ok(metadata)
}

/// 上传头像，对应 POST /me/avatar，独立 2MB 限额
#[tauri::command]
pub async fn upload_avatar(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    req: UploadAvatarRequest,
) -> Result<FileMetadata, SerializableError> {
    if req.bytes.is_empty() || req.bytes.len() > AVATAR_MAX_BYTES {
        return Err(SerializableError::new("FILE_TOO_LARGE", "头像不能超过 2MB"));
    }
    if !matches!(
        req.mime.as_str(),
        "image/jpeg" | "image/png" | "image/gif" | "image/webp"
    ) {
        return Err(SerializableError::new(
            "FILE_TYPE_REJECTED",
            "头像图片类型不被允许",
        ));
    }
    let pending = crate::files::write_pending(&app, &req.file_name, &req.bytes)
        .map_err(|e| e.to_serializable())?;
    let result = state
        .api
        .upload_multipart::<FileMetadata>(
            "/me/avatar",
            "file",
            &req.file_name,
            req.bytes,
            &req.mime,
            &[],
        )
        .await;
    let metadata = result.map_err(|e| e.to_serializable())?;
    crate::files::cache_upload_metadata(&app, &metadata).map_err(|e| e.to_serializable())?;
    let _ = std::fs::remove_file(pending);
    Ok(metadata)
}

/// 流式下载文件到用户选择的目标路径
#[tauri::command]
pub async fn download_file(
    state: State<'_, AppState>,
    req: DownloadFileRequest,
) -> Result<DownloadFileResult, SerializableError> {
    crate::files::validate_pid(&req.pid).map_err(|e| e.to_serializable())?;
    if req.destination.trim().is_empty() {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "保存路径不能为空",
        ));
    }
    let destination = std::path::PathBuf::from(&req.destination);
    if destination.is_dir() {
        return Err(SerializableError::new(
            "VALIDATION_FAILED",
            "保存目标是目录",
        ));
    }
    let bytes = state
        .api
        .download_to_file(&format!("/files/{}?download=1", req.pid), &destination)
        .await
        .map_err(|e| e.to_serializable())?;
    Ok(DownloadFileResult {
        bytes,
        destination: req.destination,
    })
}

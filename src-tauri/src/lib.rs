// Leonote 桌面客户端核心库：组装应用各模块并启动 Tauri
// 依赖方向（强制）：commands → sync/files → api → db/config/auth

pub mod api;
pub mod auth;
pub mod commands;
pub mod config;
pub mod db;
pub mod error;
pub mod files;
pub mod shell;
pub mod sync;

/// 应用启动入口：初始化各模块、注册命令、启动窗口与托盘
pub fn run() {
    // 以 Builder 方式组装，后续按模块逐步接入插件与命令
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            commands::app_init,
            commands::configure_server,
        ])
        .setup(|_app| {
            // 应用级初始化（服务器地址读取、数据库连接、钥匙串等）在后续里程碑接入
            Ok(())
        });

    app.run(tauri::generate_context!())
        .expect("Tauri 应用启动失败");
}

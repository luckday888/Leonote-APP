// Leonote 桌面客户端核心库：组装应用各模块并启动 Tauri
// 依赖方向（强制）：commands → sync/files → api → db/config/auth

use tauri::Manager;

pub mod api;
pub mod auth;
pub mod commands;
pub mod config;
pub mod db;
pub mod error;
pub mod files;
pub mod shell;
pub mod state;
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
            commands::check_server,
            commands::login,
            commands::register,
            commands::logout,
            commands::forgot_password,
            commands::reset_password,
            commands::get_captcha,
            commands::totp_probe,
            commands::totp_status,
            commands::totp_enable,
            commands::totp_confirm,
            commands::totp_disable,
        ])
        .setup(|app| {
            // 按已保存配置构建共享状态（API 客户端 + 认证 + 本地库）
            let config = crate::config::load(app.handle());
            let base_url = config.server.map(|s| s.base_url).unwrap_or_default();
            let db_path = app
                .path()
                .app_data_dir()
                .expect("获取应用数据目录失败")
                .join("leonote.db");
            let state =
                crate::state::AppState::new(base_url, &db_path).expect("初始化应用状态失败");
            app.manage(state);
            Ok(())
        });

    app.run(tauri::generate_context!())
        .expect("Tauri 应用启动失败");
}

# Leonote 桌面客户端

Leonote 自托管云笔记服务的跨平台桌面客户端，基于 Tauri 2.x + Rust + TypeScript。

- 同时支持 **Windows / macOS / Linux** 三端
- **轻量化**：复用系统 WebView（WebView2 / WKWebView / webkit2gtk），不捆绑浏览器内核
- UI 与 Web 端一致（见 `docs/设计文档/原型/`）
- 完整离线编辑与多端同步能力

## 技术栈

| 层 | 选型 |
|---|---|
| 桌面框架 | Tauri 2.x |
| 核心语言 | Rust |
| 本地数据库 | SQLite（rusqlite + FTS5） |
| 前端 | Vite + TypeScript（strict），无 UI 框架 |
| 富文本 | TinyMCE 7（本地打包自托管） |
| 密钥存储 | keyring（系统钥匙串） |

## 目录结构

```
src-tauri/          Rust 核心（Tauri 主进程）
  src/
    commands.rs     IPC 命令注册与参数校验
    error.rs        错误定义与错误码映射
    config.rs       非敏感配置（服务器地址）
    auth/           登录态、token 刷新、keyring
    api/            reqwest 网络封装（唯一网络出口）
    db/             SQLite 连接、迁移、repo
    sync/           同步状态机
    files/          文件缓存与协议
    shell/          托盘、快捷键、单实例
  migrations/       版本化 SQL 迁移
  capabilities/     Tauri 最小授权
src/                前端（WebView 层）
  ipc/              每域一个 IPC 调用模块（唯一 invoke 出口）
  core/             store / dom / messages / time / theme
  views/            页面级视图
  components/       组件
  styles/           设计 token 与样式
docs/               项目文档（PRD / API / 设计 / 计划）
```

## 开发

```bash
# 安装依赖（Node 依赖装在项目 node_modules，Rust 工具链装在项目 .toolchain）
npm install

# 启动开发（前端 Vite + Tauri 窗口）
npm run tauri dev
```

## Linux 安装包

Ubuntu 22.04+ 可运行 deb 与轻量 AppImage。两者均复用系统 WebKitGTK，不重复捆绑浏览器内核；轻量 AppImage 启动时会检查缺失的动态库。

```bash
sudo apt install libfuse2 libwebkit2gtk-4.1-0 libgtk-3-0 libayatana-appindicator3-1
```

在项目的 Ubuntu 22.04 构建容器中执行 `bash deploy/docker/package-linux.sh`，产物与 SHA256 校验文件输出到 `tmp/linux-packages/`。Tauri 原始自包含 AppImage 保留在 `tmp/target-ubuntu/release/bundle/appimage/`，不作为默认交付包。

## 文档

- 产品需求：[docs/开发文档/产品需求文档.md](docs/开发文档/产品需求文档.md)
- API 契约：[docs/开发文档/API接口文档.md](docs/开发文档/API接口文档.md)
- 客户端设计：[docs/设计文档/桌面客户端设计方案.md](docs/设计文档/桌面客户端设计方案.md)
- 编码规范：[docs/设计文档/桌面客户端编码规范.md](docs/设计文档/桌面客户端编码规范.md)
- 开发计划：[docs/计划文档/桌面客户端项目开发计划.md](docs/计划文档/桌面客户端项目开发计划.md)
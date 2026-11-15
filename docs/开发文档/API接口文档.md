# 云笔记系统 · API 接口文档

> 版本：v1.1　日期：2026-11-15
> 依据：《云笔记系统初始方案》v1.3（服务端 11-13 核定）
> 适用：Web 端与桌面/移动端共用同一套接口。v1.1 依据服务端最终核定方案订正：注销改为立即物理删除、管理员重置密码与创建/删除用户语义、补 TOTP 与跨属主标签管理端点。

---

## 1. 通用约定

### 1.1 基础

- 基路径：`/api/v1`（页面路由为 `/`、`/login`、`/s/{token}`、`/admin` 等，服务端渲染，不在本文档展开）
- 请求/响应：`application/json; charset=utf-8`；文件上传为 `multipart/form-data`
- 时间：ISO 8601 UTC，如 `2026-10-30T09:00:00.123Z`
- 对象 ID：对外一律使用 26 位 ULID 字符串（下文 `{pid}`）；自增数字 ID 不出现在接口中
- 空值：未设置字段返回 `null`，不返回空串占位（展示名字段除外）

### 1.2 认证方式

| 方式 | 头/Cookie | 适用 |
|---|---|---|
| 不透明令牌 Bearer | `Authorization: Bearer <access_token>` | 客户端 |
| 会话 Cookie | 登录成功自动 Set-Cookie（HttpOnly; Secure; SameSite=Lax） | Web 浏览器 |

- 写请求若以 Cookie 会话认证，必须带 CSRF：请求头 `X-CSRF-Token` 的值等于 `csrf_token` Cookie（双重提交），且 Origin/Referer 同源。
- Bearer 请求不使用 Cookie，不需要 CSRF 令牌。
- 公开端点：注册、登录、刷新、找回/重置密码、分享落地与访问、健康检查；其余均需认证。

### 1.3 分页

- 游标分页：`?limit=50&cursor=<opaque>`；`limit` 范围 1–100，默认 50。
- 响应包络：

```json
{ "data": [ ... ], "next_cursor": "eyJvZmZzZXQiOjUwfQ", "has_more": true }
```

- 排序由服务端固定或在白名单内（个人偏好可选项），不接受任意排序字段。

### 1.4 统一错误格式

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "参数校验失败",
    "fields": { "email": "邮箱格式不正确" },
    "request_id": "01HBF..."
  }
}
```

### 1.5 状态码

| 码 | 含义 |
|---|---|
| 200 / 201 | 成功 / 创建成功 |
| 400 | 参数错误（含字段级错误） |
| 401 | 未认证或令牌失效 |
| 403 | 已认证但无权限（管理员端点 / 写权限不足） |
| 404 | 不存在或无权访问（不泄露存在性） |
| 409 | 版本冲突 / 唯一冲突 |
| 413 | 文件超大小限制 |
| 429 | 触发限速，带 `Retry-After` |
| 500 | 服务端错误（不含堆栈） |
| 501 | 功能未实现（一期仅 `format=pdf` 导出） |

### 1.6 错误码枚举（全局）

`VALIDATION_FAILED`、`UNAUTHORIZED`、`FORBIDDEN`、`NOT_FOUND`、`CONFLICT_VERSION`、`NOTEBOOK_NOT_EMPTY`、`EMAIL_TAKEN`、`USERNAME_TAKEN`、`RATE_LIMITED`、`CAPTCHA_REQUIRED`、`REGISTER_DISABLED`、`SHARE_EXPIRED`、`SHARE_PASSWORD_REQUIRED`、`SHARE_PASSWORD_WRONG`、`QUOTA_EXCEEDED`、`FILE_TOO_LARGE`、`FILE_TYPE_REJECTED`、`MAIL_NOT_CONFIGURED`、`MAIL_SEND_FAILED`、`NOT_IMPLEMENTED`、`INTERNAL`。

---

## 2. 认证 `/auth`

### 2.1 注册

`POST /auth/register`（公开；注册关闭返回 403 `REGISTER_DISABLED`）

请求：
```json
{ "email": "a@b.com", "username": "alice", "password": "S3cret!pass" }
```
响应 201：
```json
{ "data": { "user": { "pid": "01H...", "email": "a@b.com", "username": "alice", "is_admin": false } } }
```
注册成功同时建立会话（Set-Cookie）或返回令牌（客户端传 `?grant_type=token` 时）。

### 2.2 登录

`POST /auth/login`（公开，IP + 账号双维度限速，失败累计需验证码）

请求：
```json
{ "email": "a@b.com", "password": "...", "captcha_id": "可选", "captcha_code": "可选" }
```
响应 200：
```json
{ "data": { "access_token": "...", "refresh_token": "...", "expires_in": 7200,
            "user": { "pid": "01H...", "email": "a@b.com", "username": "alice", "is_admin": false } } }
```
达到阈值但未带验证码：429/400 `CAPTCHA_REQUIRED`，并带 `captcha_id` 获取图形验证码（验证码接口 `GET /auth/captcha`，公开，受限速）。

### 2.3 刷新令牌

`POST /auth/refresh`：`{ "refresh_token": "..." }`。返回新的 access 与 refresh（旧 refresh 立即失效；重放已轮换令牌则吊销整条设备链）。

### 2.4 登出 / 全部退出

- `POST /auth/logout`：吊销当前设备。
- `POST /auth/logout-all`：吊销当前用户全部设备。

### 2.5 找回与重置密码（公开）

- `POST /auth/forgot-password`：`{ "email": "..." }`，无论邮箱是否存在均返回相同成功响应；SMTP 未启用时错误码 `MAIL_NOT_CONFIGURED`，客户端提示联系管理员。
- `POST /auth/reset-password`：`{ "token": "...", "password": "新密码" }`。令牌一次性、2 小时、类型专用；成功吊销该用户全部会话。

### 2.6 已登录改密

`PUT /auth/password`：`{ "old_password": "...", "new_password": "..." }`。成功吊销除当前设备外全部会话。

### 2.7 设备管理

`GET /auth/devices`：当前有效设备列表：
```json
{ "data": [ { "device_id": "uuid", "device_name": "Chrome on macOS", "ip": "1.2.3.4",
              "last_used_at": "2026-10-30T09:00:00Z", "current": true } ] }
```
`DELETE /auth/devices/{device_id}`：吊销指定设备。

### 2.8 邮箱验证

- `POST /auth/verify-email/resend`：重新发送验证邮件（令牌 24 小时有效；同用户每小时 ≤3 封，超限 429）。
- `POST /auth/verify-email`：`{ "token": "..." }`，验证成功置位 `email_verified`；令牌一次性、类型专用。
- 验证邮件中的链接也支持直接打开 Web 确认页（页面拿 token 调本接口）。

### 2.9 修改邮箱

- `PUT /me/email`：`{ "new_email": "...", "password": "当前密码" }`。新邮箱须通过格式、唯一（含他人 `pending_email`）校验；通过后向新邮箱发送 change_email 确认邮件（2 小时有效），旧邮箱在确认前保持有效。
- `POST /me/email/confirm`：`{ "token": "..." }`，确认后正式变更邮箱，吊销该用户全部会话。
- 重复提交时旧令牌作废。

### 2.10 注销账号

- `DELETE /me`：请求体 `{ "password": "当前密码" }`。校验通过后**立即物理删除**该用户全部数据（笔记/正文/历史、文件物理文件、标签、分享授权、偏好、令牌），不可恢复、无冷静期；邮箱 / 用户名立即释放可重新注册，该用户分享给他人的内容同步失效。

### 2.11 TOTP 双重验证

- `GET /auth/totp-status`：返回当前用户 TOTP 启用状态（不返回密钥密文）。
- `POST /auth/totp-probe`：登录前按登录标识预探该账号是否需要二次验证；对账号不存在 / 已停用 / 未启用一律返回 `totp_required=false`，不泄露账号存在性，按来源 IP 限速（每分钟 30 次）。
- `POST /auth/totp/setup`：已登录用户发起启用，生成 secret，返回 Base32 密钥与 otpauth URI（用于前端生成二维码）。
- `POST /auth/totp/confirm`：`{ "code": "123456" }`，录入动态码验证通过后启用，一次性返回 8 个恢复码（`ABCD-EFGH` 形态，仅此一次）。
- `POST /auth/totp/disable`：禁用（需二次验证当前密码或动态码）。
- 登录 `POST /auth/login` 在密码通过后若需 TOTP，返回 `totp_required`，客户端携 `totp_code` / `recovery_code` 完成登录；管理员强制模式下未启用用户密码通过仅获 15 分钟 `totp_setup` 受限令牌，普通业务端点拒绝，仅放行 TOTP 状态/启用/确认。

---

## 3. 用户资料与偏好

### 3.1 资料

- `GET /me`：返回 pid、email、email_verified、pending_email（改邮箱确认中时非空）、username、avatar_url、storage_quota、storage_used、is_admin、偏好简档。
- `PUT /me`：白名单字段 `{ "username"? , "avatar_file_pid"? , "avatar_file_id?" }`（以 pid 引用；用户名修改受唯一性约束）。**不接受** is_admin、storage_quota 等字段。

### 3.2 个人偏好

- `GET /me/preferences` →
```json
{ "data": { "default_editor": "html", "theme": "system", "notes_sort": "updated_desc",
            "page_size": 50, "default_notebook_pid": null, "markdown_live_preview": true } }
```
- `PUT /me/preferences`：局部更新；键必须在白名单内，取值合法（page_size 10–100；default_notebook_pid 必须是本人笔记本）。非法键或非法值整单 400。
- 保存成功产生 `preference` 同步事件。

---

## 4. 笔记本 `/notebooks`

| 方法 | 路径 | 说明 | 权限 |
|---|---|---|---|
| GET | /notebooks | 返回笔记本树（含分组层级、排序、共享给我的笔记本标记） | 登录 |
| POST | /notebooks | `{title, parent_pid?}` | 登录 |
| GET | /notebooks/{pid} | 详情 | ≥READ |
| PUT | /notebooks/{pid} | `{title?, parent_pid?, sort_order?}`（移动时服务端做环检测） | ≥WRITE（改名/移动） |
| DELETE | /notebooks/{pid} | 软删除进入回收站；**存在未删除笔记或子笔记本时返回 409 `NOTEBOOK_NOT_EMPTY`**，须先移走/删除内容 | OWNER |
| POST | /notebooks/{pid}/move | `{ "parent_pid": "..." \| null }` | OWNER |

笔记本对象：
```json
{ "pid": "01H...", "title": "工作", "parent_pid": null, "sort_order": 0,
  "owner_pid": "01HA...", "shared_role": "none|read|write",
  "created_at": "...", "updated_at": "...", "deleted_at": null }
```

---

## 5. 笔记与正文 `/notes`

### 5.1 列表与详情

- `GET /notes?notebook_pid=&tag_pid=&q=&pinned=&limit=&cursor=`：按可见范围列出笔记元数据（不含正文），支持笔记本、标签、关键词过滤。
- `GET /notes/{pid}`：元数据。
- `GET /notes/{pid}/content`：返回正文：
```json
{ "data": { "pid": "01H...", "content_type": "markdown", "version": 7,
            "content": "# 标题\n...", "rendered_html": "<h1>标题</h1>..." } }
```
`html` 类型 `content` 为已净化 HTML，`rendered_html` 为 null。

### 5.2 创建 / 修改

- `POST /notes`：`{ "title"?, "content_type": "html|markdown", "notebook_pid": "...", "content"?, "tag_pids"? }` → 201。
- `PUT /notes/{pid}`：元数据局部更新（title、notebook_pid、is_pinned、tag_pids）。
- `PUT /notes/{pid}/content`：保存正文（乐观锁核心端点）：
```json
{ "version": 7, "content": "# 新内容", "rendered_html": "忽略，服务端自行渲染" }
```
成功 200：`{ "data": { "version": 8, "updated_at": "..." } }`
版本不一致 409：
```json
{ "error": { "code": "CONFLICT_VERSION", "message": "内容已被其他设备修改",
             "current_version": 8, "server_content": "可选回传当前正文供合并" } }
```
- `POST /notes/{pid}/move`：`{ "notebook_pid": "..." }`。
- `POST /notes/{pid}/pin`：`{ "pinned": true|false }`。
- `PUT /notes/{pid}/trash`：软删除（写 delete 同步事件）。
- `POST /notes/{pid}/restore`：从回收站还原。

写操作权限要求 ≥WRITE；删除/移动属主关系变更要求 OWNER。

### 5.3 历史版本

- `GET /notes/{pid}/histories?limit=&cursor=`：版本列表（version、title、created_by、created_at）。
- `GET /notes/{pid}/histories/{version}`：该版本完整内容。
- `POST /notes/{pid}/rollback/{version}`：以目标版本内容生成**新版本**（version 继续递增），要求 ≥WRITE。

---

## 6. 标签 `/tags`

- `GET /tags`：当前用户全部标签（含使用计数）。
- `POST /tags`：`{ "name": "读书" }`，同名返回 409。
- `PUT /tags/{pid}`：`{ "name" }`（用户内唯一）。
- `DELETE /tags/{pid}`：删除标签，笔记不删除，仅解除关联。
- `PUT /notes/{pid}/tags`：`{ "tag_pids": ["...", "..."] }` 全量覆盖该笔记标签（≥WRITE）。

---

## 7. 回收站 `/trash`

- `GET /trash?type=note|notebook&limit=&cursor=`：列出已软删对象及剩余保留天数（取站点设置）。
- `POST /trash/{type}/{pid}/restore`：还原（父笔记本已删除时需在请求中指定 `target_notebook_pid`）。
- `DELETE /trash/{type}/{pid}`：彻底删除（OWNER），级联正文、历史、标签关联，附件进入物理删除队列。

---

## 8. 搜索 `/search`

`GET /search?q=关键词&scope=all&notebook_pid=&tag_pid=&limit=&cursor=`

- `scope`：`all`（默认）/ `notebook` / `tag`。
- 只返回有权限的结果；命中片段以高亮标记返回（服务端做 HTML 转义后用 `<mark>`，前端可安全渲染该字段）：
```json
{ "data": [ { "pid": "01H...", "title": "会议记录", "snippet": "...<mark>关键词</mark>...",
              "notebook_pid": "01H..", "updated_at": "..." } ], "next_cursor": null, "has_more": false }
```

---

## 9. 文件 `/files`

### 9.1 上传

允许类型由站点设置 `upload.allowed_extensions` 控制（一期默认 jpg/jpeg/png/gif/webp，仅图片）；服务端硬黑名单（可执行/脚本/html/svg 等）即使在白名单中也拒绝。

- `POST /files/images`（multipart，字段 `file`，可带 `note_pid`）：内嵌图片。服务端执行完整安全链：扩展名 + magic bytes + 全帧解码 + 解压炸弹像素阈值 + 按原格式重编码剥离附加数据 + 落盘前复检与双 sha256。
- `POST /files/attachments`（multipart，字段 `file`，必带 `note_pid`）：其他白名单内文件，仅做扩展名 + magic bytes 双校验，下载一律强制 attachment。
- `POST /me/avatar`（multipart，字段 `file`）：头像；走与图片相同的完整安全链；上限取 `upload.avatar_max_bytes`（默认 2MB），不占用笔记存储配额。

响应 201：
```json
{ "data": { "pid": "01H...", "kind": "image", "original_name": "a.png",
            "url": "/api/v1/files/01H...", "mime": "image/png",
            "size_bytes": 12345, "width_px": 800, "height_px": 600 } }
```
错误：`FILE_TYPE_REJECTED`（扩展名不在白名单/命中硬黑名单/magic bytes 不一致/解码失败/像素超阈）、`FILE_TOO_LARGE`（413）、`QUOTA_EXCEEDED`（头像不产生该错误）。

### 9.2 下载与删除

- `GET /files/{pid}`：鉴权后输出。图片 `Content-Disposition: inline` 且 mime 限 `image/*`；附件 `attachment; filename*=UTF-8''...`；均带 `X-Content-Type-Options: nosniff`。支持 `?download=1` 强制附件方式。
- `DELETE /files/{pid}`：软删并释放配额（OWNER）。

---

## 10. 分享 `/shares` 与公开访问 `/s`

### 10.1 分享管理（属主）

- `POST /shares`：
```json
// 链接分享
{ "target_type": "note", "target_pid": "01H...", "share_type": "link",
  "password": "可选", "expires_at": "可选" }
// 指定用户/笔记本授权
{ "target_type": "notebook", "target_pid": "01H...", "share_type": "user",
  "to_email": "bob@x.com", "permission": "read|write" }
```
链接分享响应中一次性返回明文访问 URL（服务端此后不再保存明文令牌）：
```json
{ "data": { "pid": "01H...", "url": "https://site/s/AbCd...随机令牌",
            "password_protected": true, "expires_at": "..." } }
```
- `GET /shares`：我发起的分享列表。
- `GET /shares/received`：共享给我的笔记/笔记本。
- `DELETE /shares/{pid}`：吊销（链接失效 / 用户授权收回）。
- `PUT /shares/{pid}`：修改权限、过期时间、密码（OWNER）。

### 10.2 公开访问（无需登录）

页面（服务端渲染，匿名可访问）：

- `GET /s/{token}`：分享只读页骨架（HTML），正文是否有效/是否需要密码由前端运行时调用下面的 JSON 接口判定，页面本身不泄露目标信息。

JSON 接口（均在 `/api/v1` 前缀下，匿名可访问；唯一写操作 `verify` 已豁免 CSRF，安全由链接令牌 + Argon2id 访问密码 + SameSite=Lax 访客 Cookie 保证）：

- `GET /api/v1/s/{token}/meta`：恒返回 200，按三态区分，不区分过期/吊销/查无以防枚举：
  - 正常：`{ "data": { "status": "ok", "target_type": "note|notebook", "target_pid": "...", "title": "...", "requires_password": false, "permission": "read" } }`
  - 需密码：`{ "data": { "status": "password_required", "requires_password": true } }`（不回标题）
  - 失效：`{ "data": { "status": "invalid", "requires_password": false } }`
- `POST /api/v1/s/{token}/verify`：`{ "password": "..." }`；密码正确下发 HMAC 签名的短期访客 Cookie（HttpOnly、Path=/、SameSite=Lax、Secure 随 TLS），返回开门 meta；密码错误 `401 SHARE_PASSWORD_WRONG`。
- 只读内容（须先开门：无密码链接凭令牌、有密码链接凭与该令牌 ShareID 配对的访客 Cookie；跨分享 Cookie 不串用）：
  - 笔记：`GET /api/v1/s/{token}/note/content` → `{ data: { pid, title, content_type, rendered_html, updated_at } }`
  - 笔记本目录：`GET /api/v1/s/{token}/notebook/tree` → `{ data: { notebook_pid, notes: [{ pid, title, updated_at }] } }`
  - 笔记本内单篇：`GET /api/v1/s/{token}/notes/{notePid}/content`
- 未开门取内容返回 `403 SHARE_PASSWORD_REQUIRED`；链接过期/吊销/伪造后取内容统一 `410 SHARE_EXPIRED`。
- 共享笔记本内笔记权限实时继承，访客只读，无需逐篇授权；吊销/过期在 Resolve 时按分享行实时判定，立即生效。

---

## 11. 多端同步 `/sync`

- `GET /sync/state`：`{ "data": { "seq": 12345, "server_time": "..." } }`。
- `GET /sync/pull?after_seq=12300&limit=200`：
```json
{ "data": [
  { "seq": 12301, "object_type": "note", "object_pid": "01H...", "change_type": "upsert", "created_at": "..." },
  { "seq": 12302, "object_type": "preference", "object_pid": "01H用户自身", "change_type": "upsert", "created_at": "..." }
], "next_cursor": null, "has_more": false }
```
客户端随后按对象类型调对应 GET 端点取快照（自动受权限约束）。
- `POST /sync/push`：
```json
{ "changes": [
  { "object_type": "note", "object_pid": "01H...", "change_type": "upsert", "base_version": 8, "data": { "...": "笔记保存体同 PUT content" } }
] }
```
逐项结果（不互相连坐）：
```json
{ "data": [ { "object_pid": "01H...", "status": "ok", "version": 9 },
            { "object_pid": "01H...", "status": "conflict", "current_version": 10 } ] }
```
- `GET /sync/bootstrap`：新设备全量初始化（笔记本树 + 笔记元数据 + 标签 + 偏好），分页返回。

对象枚举：`notebook / note / tag / file / share / preference`；变更枚举：`upsert / delete`。

---

## 12. 导出 `/export`

`POST /export/notes`：
```json
{ "format": "markdown", "note_pids": ["01H...", "..."] }
```

- `format=markdown|html`：单篇直接返回文件；`format=zip`：批量打包，**zip 内含笔记引用的全部图片与附件**（`assets/` 目录，正文引用改写为包内相对路径），Content-Disposition attachment；仅打包导出者有权访问的文件。
- `format=pdf`：一期返回 501：
```json
{ "error": { "code": "NOT_IMPLEMENTED", "message": "PDF 导出将在二期提供" } }
```
- 仅能导出自己有权限的笔记；大导出走同步流式下载，一期不做后台任务系统。

---

## 13. 管理端 `/admin`（要求 is_admin，全部审计）

### 13.1 用户管理

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /admin/users | 分页、按邮箱/用户名搜索 |
| GET | /admin/users/{pid} | 详情、用量、状态 |
| POST | /admin/users | 管理员创建用户：`{ email, username, password, is_admin?, storage_quota? }`，用户建完即可用该密码登录 |
| POST | /admin/users/{pid}/disable · /enable | 禁用即时吊销全部令牌 |
| POST | /admin/users/{pid}/reset-password | 重置：管理员直接为目标用户设置新密码 `{ password }`，保存后该用户全部登录会话立即失效 |
| PUT | /admin/users/{pid}/quota | `{ "storage_quota": 字节 }`（受系统上下限校验） |
| PUT | /admin/users/{pid}/role | `{ "is_admin": true|false }`；禁止取消最后一个管理员 |
| DELETE | /admin/users/{pid} | 物理删除用户：立即永久清除其全部数据与分享授权，不可恢复；前端需输入用户邮箱二次确认；禁止删除自己与最后一个启用中的管理员 |

### 13.2 站点设置

`GET /admin/settings` 返回当前全部设置（敏感值只回是否已设置）：
```json
{ "data": {
  "site": { "url": "https://notes.example.com" },
  "account": { "allow_register": true },
  "mail": { "enabled": false, "host": "smtp.x.com", "port": 587, "username": "n",
            "from": "n@x.com", "encryption": "STARTTLS", "has_password": true,
            "test_per_hour": 5 },
  "quota": { "default_bytes": 5368709120 },
  "upload": { "allowed_extensions": ["jpg","jpeg","png","gif","webp"],
              "image_max_bytes": 10485760, "attachment_max_bytes": 104857600,
              "avatar_max_bytes": 2097152 },
  "note": { "content_max_bytes": 2097152 },
  "auth": { "access_ttl_minutes": 120, "refresh_ttl_days": 30 },
  "ratelimit": { "global_per_min": 300, "login_per_min": 5, "anon_per_hour": 3 },
  "trash": { "retention_days": 30 },
  "history": { "max_versions": 50 },
  "file": { "deleted_retention_days": 30 },
  "sync": { "event_retention_days": 180 }
} }
```
`PUT /admin/settings`：按组局部更新，例如：
```json
{ "account": { "allow_register": false },
  "mail": { "enabled": true, "host": "smtp.x.com", "port": 465, "username": "n",
            "password": "留空/null 表示不修改", "from": "n@x.com", "encryption": "SSL" } }
```
- 任一字段越界/非法整单 400，带字段级错误。
- 成功即时生效（刷新设置缓存）并写审计。

### 13.3 SMTP 测试

`POST /admin/settings/mail/test`：`{ "to": "you@example.com" }`。使用**当前已保存**配置发送：
- 成功 200：`{ "data": { "sent": true } }`
- 失败 200/200 外错误码 `MAIL_SEND_FAILED`，message 给出分类（DNS / 认证失败 / 超时），不回显底层网络细节；写审计。

### 13.4 审计日志

`GET /admin/audit-logs?user_pid=&action=&from=&to=&limit=&cursor=`（只读、分页）：
```json
{ "data": [ { "pid": "...", "user_pid": "01H...", "action": "admin_setting_update",
              "target": "account.allow_register", "ip": "1.2.3.4",
              "detail": "true -> false", "created_at": "..." } ] }
```

### 13.5 跨属主标签管理

- `GET /admin/tags?name=&user_pid=&limit=&cursor=`：跨属主标签列表，返回标签名、所属用户邮箱/用户名、使用次数（关联未删除笔记数）、创建时间。
- `POST /admin/tags`：为指定用户新增标签 `{ name, user_pid }`。
- `PUT /admin/tags/{pid}`：重命名 `{ name }`。
- `DELETE /admin/tags/{pid}`：删除单个标签（物理删除，笔记不受影响）。
- `POST /admin/tags/batch-delete`：批量删除 `{ tag_pids: [...] }`。
- 全部写操作写审计（`admin_tag_create` / `admin_tag_rename` / `admin_tag_delete`）；普通用户访问返回 403、匿名 401。

---

## 14. 系统端点

- `GET /healthz`：存活探针，恒 200。
- `GET /readyz`：检查数据库连通（可选 Redis），失败返回 503 与各依赖状态。

---

## 15. 速率限制

| 桶 | 默认 | 维度 | 说明 |
|---|---|---|---|
| 全局 | 300 次/分 | 每用户 / 每 IP | 所有已认证请求 |
| 登录 | 5 次/分 | 同账号 + 同 IP | 超限要求图形验证码 |
| 注册 / 找回密码 | 3 次/时 | 同 IP | 匿名端 |
| 验证邮件重发 | 3 次/时 | 每用户 | 登录后重发 |
| 分享公开访问 | 60 次/分 | 同 IP | 防刷公开链接 |
| 文件上传 | 30 次/分 | 每用户 | 额外独立桶 |

所有阈值均为站点设置（有服务端硬上下限）；触发时响应 429 并带 `Retry-After`（秒）。有外部 Redis 时限流全局生效，无 Redis 时单实例内存生效。

---

## 16. 修订与待定

- 一期定稿项：以上全部端点；PDF 返回 501。
- 2026-10-30 决策冻结：ULID 对外 ID；笔记本无限层级、非空禁止删除；邮箱验证/改邮箱/账号注销入一期；zip 导出含附件；管理员重置密码双通道；图片保原格式重编码；上传白名单默认仅图片且后台可配（硬黑名单不可开放）；头像独立上限、不占配额；正文上限、令牌有效期、同步事件保留期、SMTP 测试限次、已删文件保留期均为站点设置。
- 二期新增：PDF 导出真实实现；OAuth 登录；可能的设备码登录。

/* 静态高保真页面模板；仅渲染内置演示数据，不读取或提交任何真实业务数据 */
(function () {
  const icon = window.icon;

  const routeGroups = [
    {
      title: '原型概览',
      routes: [
        { path: '/index', title: '设计说明与页面目录', description: '设计原则、页面地图与审阅入口', icon: 'grid' }
      ]
    },
    {
      title: '首启与认证',
      routes: [
        { path: '/server', title: '服务器配置', description: '首启连接、安全提示与校验反馈', icon: 'server' },
        { path: '/login', title: '登录', description: '密码、TOTP、验证码与服务器信息', icon: 'lock' },
        { path: '/register', title: '注册', description: '账号创建与密码策略提示', icon: 'user' },
        { path: '/forgot', title: '找回与重置密码', description: '统一反馈的两步重置流程', icon: 'key' }
      ]
    },
    {
      title: '笔记工作区',
      routes: [
        { path: '/workspace', title: '笔记工作台 · 富文本', description: '35 项工具、目录、写作模式、列表操作与同步状态', icon: 'notes' },
        { path: '/markdown', title: '笔记工作台 · Markdown', description: '双向格式转换、三种视图与可调分栏', icon: 'code' },
        { path: '/search', title: '全局搜索', description: '范围筛选、关键词高亮与离线来源', icon: 'search' },
        { path: '/shared', title: '共享给我', description: '共享笔记与权限识别', icon: 'users' },
        { path: '/trash', title: '回收站', description: '类型筛选、保留期、还原与彻底删除', icon: 'trash' }
      ]
    },
    {
      title: '独立模块',
      routes: [
        { path: '/todos', title: 'Todo 清单', description: '文件夹复制、JSON 导入导出与完整事项管理', icon: 'todo' },
        { path: '/mindmaps', title: '思维导图库', description: '文件夹导航与导图缩略图', icon: 'mindmap' },
        { path: '/mindmap-editor', title: '思维导图编辑器', description: '完整布局、主题、节点样式、大纲、演示与导入导出', icon: 'nodePlus' },
        { path: '/import', title: '导入笔记', description: '三步导入、文件清单与失败报告', icon: 'import' }
      ]
    },
    {
      title: '个人设置',
      routes: [
        { path: '/preferences', title: '通用偏好', description: '主题、列表排序、分页与默认笔记本', icon: 'settings' },
        { path: '/preferences-editor', title: '编辑器偏好', description: '默认编辑器、Markdown 与工具栏配置', icon: 'edit' },
        { path: '/desktop', title: '桌面与同步', description: '托盘、自启、快捷键、同步与更新', icon: 'monitor' },
        { path: '/account', title: '账号与安全', description: '资料、邮箱、密码、TOTP、设备与注销', icon: 'shield' }
      ]
    },
    {
      title: '管理后台',
      routes: [
        { path: '/admin/users', title: '用户管理', description: '筛选、配额、角色、启停与账号操作', icon: 'users' },
        { path: '/admin/settings', title: '站点设置', description: '分组设置、SMTP 与上传策略', icon: 'settings' },
        { path: '/admin/tags', title: '跨属主标签', description: '搜索、批量选择、重命名与删除', icon: 'tag' },
        { path: '/admin/audit', title: '审计日志', description: '组合筛选、动作标识与脱敏详情', icon: 'history' }
      ]
    },
    {
      title: '分享只读',
      routes: [
        { path: '/share', title: '单篇笔记分享', description: '只读正文、打印与长文排版', icon: 'book' },
        { path: '/share-notebook', title: '共享笔记本', description: '目录导航与只读阅读区', icon: 'folder' },
        { path: '/share-password', title: '分享密码门', description: '访问密码与错误恢复', icon: 'lock' },
        { path: '/share-invalid', title: '分享失效页', description: '不泄露具体原因的统一失效反馈', icon: 'alert' }
      ]
    }
  ];

  const routes = routeGroups.flatMap((group) => group.routes.map((route) => ({ ...route, group: group.title })));

  const notes = [
    {
      id: 'product', title: 'Leonote 2.0 产品体验走查', notebook: '产品 / 桌面客户端',
      summary: '本轮聚焦记录、检索与同步三条主路径，减少页面跳转，让内容始终处于视觉中心。',
      time: '10:42', tags: ['产品', '桌面端'], type: 'html', pinned: true, words: '1,284'
    },
    {
      id: 'release', title: '11 月版本发布清单', notebook: '工作 / 版本发布',
      summary: '安装包复核、离线编辑回归、托盘行为、全局快捷键和发布说明。',
      time: '09:18', tags: ['发布'], type: 'markdown', pinned: true, words: '642'
    },
    {
      id: 'architecture', title: '自托管知识库的信息架构', notebook: '研究 / 知识管理',
      summary: '笔记本用于稳定归属，标签用于跨集合检索，共享权限与内容组织保持解耦。',
      time: '昨天', tags: ['研究', '知识管理'], type: 'html', words: '2,106'
    },
    {
      id: 'meeting', title: '桌面端重构评审纪要', notebook: '工作 / 会议',
      summary: '确认使用统一模块导航，工作台保留三栏结构，设置和后台采用相同二级导航。',
      time: '昨天', tags: ['会议'], type: 'markdown', words: '896'
    },
    {
      id: 'ideas', title: '碎片灵感：更快记录', notebook: '收集箱',
      summary: '全局快捷键唤起后直接输入，默认落入收集箱，稍后再整理。',
      time: '11 月 16 日', tags: ['灵感'], type: 'html', words: '328'
    },
    {
      id: 'untitled', title: '', notebook: '收集箱',
      summary: '记录一个尚未命名的想法，标题允许留空，列表统一显示“无标题”。',
      time: '11 月 15 日', tags: [], type: 'html', words: '126'
    }
  ];

  const sharedNotes = [
    {
      id: 'team-guide', title: '团队知识库使用约定', notebook: '产品团队 / 团队共享',
      summary: '由 Chen 共享，可编辑。这里沉淀团队共同维护的工作约定与写作规范。',
      time: '11:06', tags: ['团队', '可编辑'], type: 'html', words: '1,520', shared: '可编辑'
    },
    {
      id: 'brand-guide', title: 'Leonote 内容设计规范', notebook: '设计资源 / 品牌',
      summary: '由 Li 共享，只读。统一功能命名、操作反馈和错误恢复文案。',
      time: '昨天', tags: ['设计', '只读'], type: 'markdown', words: '1,028', shared: '只读'
    },
    {
      id: 'api-notes', title: '同步协议接入说明', notebook: '研发资料 / 同步',
      summary: '由 Wang 共享，只读。包含增量拉取、出站队列和冲突副本说明。',
      time: '11 月 16 日', tags: ['研发', '只读'], type: 'markdown', words: '2,410', shared: '只读'
    }
  ];

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  }

  function themeButton() {
    return `<button class="icon-button" type="button" data-action="toggle-theme" aria-label="切换浅色或深色主题" title="切换主题">${icon('sun', 18)}</button>`;
  }

  function appRail(active) {
    const item = (id, path, label, iconName) => `
      <a class="rail-link ${active === id ? 'active' : ''}" href="#${path}" data-nav ${active === id ? 'aria-current="page"' : ''} title="${label}">
        ${icon(iconName, 20)}<span>${label}</span>
      </a>`;
    return `
      <aside class="module-rail" aria-label="主导航">
        <a class="rail-brand" href="#/workspace" data-nav aria-label="Leonote 笔记工作台"><span class="brand-mark" aria-hidden="true">L</span></a>
        <nav class="rail-nav">
          ${item('notes', '/workspace', '笔记', 'notes')}
          ${item('todos', '/todos', 'Todo', 'todo')}
          ${item('mindmaps', '/mindmaps', '导图', 'mindmap')}
          ${item('import', '/import', '导入', 'import')}
          ${item('admin', '/admin/users', '管理', 'shield')}
        </nav>
        <nav class="rail-nav rail-nav-bottom" aria-label="个人设置">
          ${item('preferences', '/preferences', '偏好', 'settings')}
          <a class="rail-link ${active === 'account' ? 'active' : ''}" href="#/account" data-nav title="账号与安全" ${active === 'account' ? 'aria-current="page"' : ''}>
            <span class="rail-avatar" aria-hidden="true">LY</span><span>账号</span>
          </a>
        </nav>
      </aside>`;
  }

  function appShell(options) {
    const search = options.search === false ? '' : `
      <div class="global-search">
        ${icon('search', 17)}
        <input type="search" data-action="global-search" aria-label="全局搜索笔记" placeholder="搜索标题与正文" value="${escapeHtml(options.searchValue || '')}">
        <span class="kbd">Ctrl K</span>
      </div>`;
    const defaultActions = options.defaultActions === false ? '' : `
      <button class="sync-status" type="button" data-action="sync-now" aria-label="立即同步，当前已同步">
        ${icon('cloud', 17)}<span class="sync-label">已同步 · 刚刚</span>
      </button>
      <button class="icon-button" type="button" data-action="open-conflict" aria-label="同步冲突，1 项待处理" title="同步冲突">${icon('alert', 18)}</button>`;
    return `
      <div class="app-shell" data-app-shell>
        ${appRail(options.active)}
        <div class="app-stage">
          <header class="app-topbar">
            <button class="icon-button mobile-nav-toggle" type="button" data-action="toggle-nav" aria-label="打开或关闭栏目导航" aria-expanded="false">${icon('menu', 19)}</button>
            <div class="app-topbar-title"><h1>${options.title}</h1>${options.subtitle ? `<p>${options.subtitle}</p>` : ''}</div>
            ${search}
            <div class="topbar-actions">
              ${defaultActions}
              ${options.actions || ''}
              ${themeButton()}
            </div>
          </header>
          <div class="app-body">
            ${options.nav || ''}
            <main id="prototype-main" class="app-main ${options.mainClass || ''}" tabindex="-1">${options.content}</main>
          </div>
        </div>
      </div>`;
  }

  function notesNav(active) {
    const treeItem = (label, count, nested) => `
      <div class="nav-tree-row">
        <a class="nav-item ${nested ? 'nested' : ''}" href="#/workspace" data-nav data-notebook="${label}">
          ${icon('folder', 16)}<span class="nav-item-label">${label}</span><span class="nav-item-count">${count}</span>
        </a>
        <button class="icon-button small nav-item-more" type="button" data-action="notebook-menu" data-notebook="${label}" aria-label="${label}笔记本操作" aria-expanded="false">${icon('more', 14)}</button>
      </div>`;
    return `
      <aside class="app-secondary-nav" aria-label="笔记导航">
        <section class="nav-section">
          <a class="nav-item ${active === 'notes' ? 'active' : ''}" href="#/workspace" data-nav>${icon('notes', 17)}<span class="nav-item-label">全部笔记</span><span class="nav-item-count">128</span></a>
          <a class="nav-item ${active === 'shared' ? 'active' : ''}" href="#/shared" data-nav>${icon('users', 17)}<span class="nav-item-label">共享给我</span><span class="nav-item-count">8</span></a>
          <a class="nav-item ${active === 'trash' ? 'active' : ''}" href="#/trash" data-nav>${icon('trash', 17)}<span class="nav-item-label">回收站</span></a>
          <button class="nav-item" type="button" data-action="open-share-link">${icon('external', 17)}<span class="nav-item-label">打开分享链接</span></button>
        </section>
        <section class="nav-section">
          <div class="nav-section-head"><span class="nav-section-title">笔记本</span><button class="icon-button small" type="button" data-action="new-notebook" aria-label="新建笔记本" title="新建笔记本">${icon('plus', 15)}</button></div>
          ${treeItem('收集箱', 12)}
          ${treeItem('工作', 36)}
          <div class="nav-tree-children">
            ${treeItem('版本发布', 8, true)}
            ${treeItem('会议', 14, true)}
          </div>
          ${treeItem('产品', 24)}
          <div class="nav-tree-children">${treeItem('桌面客户端', 9, true)}</div>
          ${treeItem('研究', 18)}
        </section>
        <section class="nav-section">
          <div class="nav-section-head"><span class="nav-section-title">标签</span><button class="icon-button small" type="button" data-action="manage-tags" aria-label="管理标签" title="管理标签">${icon('settings', 14)}</button></div>
          <div class="nav-tags">
            <button class="tag-chip" type="button" data-action="filter-tag">产品 <span>24</span></button>
            <button class="tag-chip" type="button" data-action="filter-tag">桌面端 <span>9</span></button>
            <button class="tag-chip" type="button" data-action="filter-tag">研究 <span>18</span></button>
            <button class="tag-chip" type="button" data-action="filter-tag">发布 <span>6</span></button>
          </div>
        </section>
      </aside>`;
  }

  function settingsNav(active) {
    const item = (id, path, label, iconName) => `<a class="nav-item ${active === id ? 'active' : ''}" href="#${path}" data-nav ${active === id ? 'aria-current="page"' : ''}>${icon(iconName, 17)}<span class="nav-item-label">${label}</span>${active === id ? icon('chevronRight', 14) : ''}</a>`;
    return `
      <aside class="app-secondary-nav" aria-label="设置导航">
        <section class="nav-section">
          <div class="nav-section-head"><span class="nav-section-title">个人偏好</span></div>
          ${item('preferences', '/preferences', '通用偏好', 'settings')}
          ${item('preferences-editor', '/preferences-editor', '编辑器', 'edit')}
          ${item('desktop', '/desktop', '桌面与同步', 'monitor')}
        </section>
        <section class="nav-section">
          <div class="nav-section-head"><span class="nav-section-title">账号</span></div>
          ${item('account', '/account', '账号与安全', 'shield')}
          <button class="nav-item" type="button" data-action="logout">${icon('logout', 17)}<span class="nav-item-label">退出登录</span></button>
        </section>
      </aside>`;
  }

  function adminNav(active) {
    const item = (id, label, iconName) => `<a class="nav-item ${active === id ? 'active' : ''}" href="#/admin/${id}" data-nav ${active === id ? 'aria-current="page"' : ''}>${icon(iconName, 17)}<span class="nav-item-label">${label}</span></a>`;
    return `
      <aside class="app-secondary-nav" aria-label="管理后台导航">
        <section class="nav-section">
          <div class="nav-section-head"><span class="nav-section-title">管理后台</span></div>
          ${item('users', '用户管理', 'users')}
          ${item('settings', '站点设置', 'settings')}
          ${item('tags', '标签管理', 'tag')}
          ${item('audit', '审计日志', 'history')}
        </section>
        <section class="nav-section">
          <div class="nav-section-head"><span class="nav-section-title">当前站点</span></div>
          <div style="padding:8px 9px">
            <div class="row" style="align-items:flex-start">${icon('server', 17)}<div class="truncate"><strong style="display:block;font-size:12px">团队私有云</strong><span class="muted mono" style="font-size:10px">notes.team.local</span></div></div>
          </div>
        </section>
      </aside>`;
  }

  function todoNav() {
    const folderRow = (label, count, nested) => `<div class="nav-tree-row ${nested ? 'nested' : ''}"><button class="nav-item" type="button" data-action="todo-filter">${icon('folder', 16)}<span class="nav-item-label">${label}</span><span class="nav-item-count">${count}</span></button><button class="icon-button small nav-item-more" type="button" data-action="todo-folder-menu" data-folder="${label}" aria-label="${label}文件夹操作" aria-expanded="false">${icon('more', 14)}</button></div>`;
    return `
      <aside class="app-secondary-nav" aria-label="Todo 文件夹导航">
        <section class="nav-section">
          <a class="nav-item active" href="#/todos" data-nav aria-current="page">${icon('inbox', 17)}<span class="nav-item-label">全部事项</span><span class="nav-item-count">7/12</span></a>
          <button class="nav-item" type="button" data-action="todo-filter">${icon('calendar', 17)}<span class="nav-item-label">今天</span><span class="nav-item-count">4</span></button>
          <button class="nav-item" type="button" data-action="todo-filter">${icon('check', 17)}<span class="nav-item-label">已完成</span><span class="nav-item-count">5</span></button>
        </section>
        <section class="nav-section">
          <div class="nav-section-head"><span class="nav-section-title">文件夹</span><button class="icon-button small" type="button" data-action="new-folder" aria-label="新建 Todo 文件夹">${icon('plus', 15)}</button></div>
          ${folderRow('工作', '3/5')}
          <div class="nav-tree-children">${folderRow('桌面客户端', '2/3', true)}</div>
          ${folderRow('个人', '2/4')}
          <button class="nav-item" type="button" data-action="todo-filter">${icon('folder', 16)}<span class="nav-item-label">未分类</span><span class="nav-item-count">2/3</span></button>
        </section>
      </aside>`;
  }

  function mindmapNav(active) {
    const folderRow = (label, count, nested) => `<div class="nav-tree-row ${nested ? 'nested' : ''}"><button class="nav-item" type="button" data-action="mindmap-filter">${icon('folder', 16)}<span class="nav-item-label">${label}</span><span class="nav-item-count">${count}</span></button><button class="icon-button small nav-item-more" type="button" data-action="mindmap-folder-menu" data-folder="${label}" aria-label="${label}文件夹操作" aria-expanded="false">${icon('more', 14)}</button></div>`;
    return `
      <aside class="app-secondary-nav" aria-label="思维导图文件夹导航">
        <section class="nav-section">
          <a class="nav-item ${active === 'gallery' ? 'active' : ''}" href="#/mindmaps" data-nav>${icon('grid', 17)}<span class="nav-item-label">全部导图</span><span class="nav-item-count">12</span></a>
          <button class="nav-item" type="button" data-action="mindmap-filter">${icon('folder', 16)}<span class="nav-item-label">未分类</span><span class="nav-item-count">2</span></button>
        </section>
        <section class="nav-section">
          <div class="nav-section-head"><span class="nav-section-title">文件夹</span><button class="icon-button small" type="button" data-action="new-folder" aria-label="新建导图文件夹">${icon('plus', 15)}</button></div>
          ${folderRow('产品规划', '4')}
          <div class="nav-tree-children">${folderRow('桌面客户端', '3', true)}</div>
          ${folderRow('学习笔记', '5')}
          ${folderRow('会议 brainstorm', '1')}
        </section>
      </aside>`;
  }

  function authLayout(content) {
    return `
      <div class="auth-page">
        <aside class="auth-brand-pane">
          <a class="auth-brand" href="#/index" data-nav><span class="brand-mark" aria-hidden="true">L</span><span>Leonote</span></a>
          <div class="auth-brand-copy">
            <span class="badge">自托管 · 多端同步</span>
            <h1>把想法留下，<br>把干扰放下。</h1>
            <p>你的笔记、Todo 与思维导图，都保存在自己掌握的服务器中。离线也能持续记录。</p>
            <ul class="auth-feature-list">
              <li>${icon('shield', 18)}数据由你的私有服务器承载</li>
              <li>${icon('offline', 18)}离线可读、可写，联网自动合并</li>
              <li>${icon('sync', 18)}Windows、macOS 与 Linux 同步</li>
            </ul>
          </div>
          <div class="auth-brand-footer">Leonote Desktop · 安静、可靠的知识工具</div>
          <div class="auth-decoration" aria-hidden="true"></div>
        </aside>
        <main id="prototype-main" class="auth-form-pane" tabindex="-1">
          <div class="auth-theme">${themeButton()}</div>
          ${content}
        </main>
      </div>`;
  }

  function passwordField(id, label, placeholder, autocomplete) {
    return `
      <div class="field">
        <label class="field-label" for="${id}">${label}<span class="required" aria-hidden="true">*</span></label>
        <div class="input-with-action">
          <input class="input" id="${id}" type="password" placeholder="${placeholder}" autocomplete="${autocomplete || 'current-password'}">
          <button class="icon-button button-secondary" type="button" data-action="toggle-password" data-target="${id}" aria-label="显示或隐藏${label}">${icon('eye', 17)}</button>
        </div>
      </div>`;
  }

  function renderServer() {
    return authLayout(`
      <div class="auth-box">
        <div class="auth-box-header">
          <div class="auth-step">首次使用 · 步骤 1 / 2</div>
          <h2>连接你的 Leonote</h2>
          <p>输入已部署的 Leonote 服务器地址。客户端只连接你指定的服务。</p>
        </div>
        <form class="auth-form" data-form="server">
          <div class="field">
            <label class="field-label" for="server-url">服务器地址<span class="required" aria-hidden="true">*</span></label>
            <div class="input-with-icon">${icon('globe', 18)}<input class="input" id="server-url" type="url" value="https://notes.example.com" placeholder="https://notes.example.com" autocomplete="url" required></div>
            <p class="field-hint">通常不需要填写 /api/v1，客户端会自动识别。</p>
          </div>
          <div class="auth-security-note">${icon('shield', 18)}<span>正式服务器建议使用 HTTPS。HTTP 仅允许 localhost 或局域网地址，并会显示明确风险提示。</span></div>
          <button class="button button-primary button-wide" type="submit">验证并继续 ${icon('arrowRight', 17)}</button>
        </form>
        <p class="auth-switch">还没有服务器？<a class="link-button" href="#/login" data-nav>查看已有账号登录</a></p>
      </div>`);
  }

  function renderLogin(state) {
    return authLayout(`
      <div class="auth-box">
        <div class="auth-box-header">
          <div class="auth-step">欢迎回来</div>
          <h2>登录 Leonote</h2>
          <p>继续整理你的笔记、Todo 与思维导图。</p>
        </div>
        <form class="auth-form" data-form="login">
          <div class="field">
            <label class="field-label" for="login-account">邮箱或用户名<span class="required" aria-hidden="true">*</span></label>
            <input class="input" id="login-account" type="text" value="liyang@example.com" autocomplete="username" required>
          </div>
          ${passwordField('login-password', '密码', '输入密码', 'current-password')}
          <div class="totp-box field">
            <label class="field-label" for="login-totp">双重验证动态码</label>
            <input class="input" id="login-totp" type="text" inputmode="numeric" maxlength="9" placeholder="6 位动态码或 ABCD-EFGH 恢复码" autocomplete="one-time-code">
            <p class="field-hint">该账号已启用 TOTP，也可使用一次性恢复码。</p>
          </div>
          <div class="field" id="captcha-field" ${state.showCaptcha ? '' : 'hidden'}>
            <label class="field-label" for="login-captcha">图形验证码</label>
            <div class="input-with-action"><input class="input" id="login-captcha" type="text" placeholder="输入右侧字符" autocomplete="off"><span class="badge badge-accent" style="min-width:92px;justify-content:center;font:16px var(--font-mono);letter-spacing:.16em">7K9M</span></div>
          </div>
          <div class="auth-form-footer"><a class="link-button" href="#/forgot" data-nav>忘记密码？</a><button class="link-button" type="button" data-action="show-captcha">${state.showCaptcha ? '隐藏验证码演示' : '演示验证码状态'}</button></div>
          <button class="button button-primary button-wide" type="submit">安全登录 ${icon('arrowRight', 17)}</button>
        </form>
        <p class="auth-switch">还没有账号？<a class="link-button" href="#/register" data-nav>创建账号</a></p>
        <div class="auth-server">${icon('server', 14)}<span class="truncate">notes.example.com</span><a href="#/server" data-nav>更换 ${icon('chevronRight', 12)}</a></div>
      </div>`);
  }

  function renderRegister() {
    return authLayout(`
      <div class="auth-box">
        <div class="auth-box-header"><div class="auth-step">创建个人空间</div><h2>注册账号</h2><p>注册将在当前连接的 Leonote 服务器上创建账号。</p></div>
        <form class="auth-form" data-form="register">
          <div class="field"><label class="field-label" for="register-email">邮箱<span class="required" aria-hidden="true">*</span></label><input class="input" id="register-email" type="email" placeholder="you@example.com" autocomplete="email" required></div>
          <div class="field"><label class="field-label" for="register-name">用户名<span class="required" aria-hidden="true">*</span></label><input class="input" id="register-name" type="text" placeholder="用于显示与登录" autocomplete="username" required></div>
          ${passwordField('register-password', '密码', '至少 8 位，避免常见弱口令', 'new-password')}
          <p class="field-hint">密码由服务器安全存储。注册成功后自动登录，并可能要求验证邮箱。</p>
          <button class="button button-primary button-wide" type="submit">注册并进入工作台 ${icon('arrowRight', 17)}</button>
        </form>
        <p class="auth-switch">已有账号？<a class="link-button" href="#/login" data-nav>返回登录</a></p>
        <div class="auth-server">${icon('server', 14)}<span>notes.example.com</span></div>
      </div>`);
  }

  function renderForgot(state) {
    const second = state.forgotStep === 2;
    return authLayout(`
      <div class="auth-box">
        <div class="auth-box-header"><div class="auth-step">账号恢复 · 步骤 ${second ? '2' : '1'} / 2</div><h2>${second ? '设置新密码' : '找回密码'}</h2><p>${second ? '填写邮件中的一次性重置令牌，并设置新密码。' : '提交注册邮箱。如果邮箱已注册，服务器会发送重置链接。'}</p></div>
        <form class="auth-form" data-form="forgot">
          ${second ? `
            <div class="auth-inline-status">如果该邮箱已注册，重置链接已发送。链接 2 小时内有效且只能使用一次。</div>
            <div class="field"><label class="field-label" for="reset-token">重置令牌</label><input class="input mono" id="reset-token" type="text" placeholder="粘贴邮件中的重置令牌" autocomplete="off" required></div>
            ${passwordField('reset-password', '新密码', '至少 8 位', 'new-password')}
            <button class="button button-primary button-wide" type="submit">重置密码并返回登录</button>
          ` : `
            <div class="field"><label class="field-label" for="forgot-email">注册邮箱<span class="required" aria-hidden="true">*</span></label><input class="input" id="forgot-email" type="email" value="liyang@example.com" autocomplete="email" required></div>
            <p class="field-hint">无论邮箱是否存在，页面都会显示相同结果，避免泄露账号信息。</p>
            <button class="button button-primary button-wide" type="submit">发送重置链接 ${icon('mail', 17)}</button>
          `}
        </form>
        <p class="auth-switch"><a class="link-button" href="#/login" data-nav>${icon('arrowLeft', 13)} 返回登录</a></p>
      </div>`);
  }

  function noteCard(note, active) {
    return `
      <div class="note-card-wrap">
        <button class="note-card ${active ? 'active' : ''}" type="button" data-action="select-note" data-note-id="${note.id}" aria-pressed="${active}">
          <div class="note-card-head"><span class="note-card-title">${escapeHtml(note.title || '无标题')}</span>${note.pinned ? `<span class="note-card-pin">${icon('pin', 13)}</span>` : ''}</div>
          <span class="note-card-summary">${note.summary}</span>
          <span class="note-card-meta"><span class="note-type-dot ${note.type === 'markdown' ? 'markdown' : ''}"></span><span>${note.type === 'markdown' ? 'Markdown' : '富文本'}</span>${note.shared ? `<span class="badge ${note.shared === '只读' ? '' : 'badge-success'}" style="min-height:19px;padding:0 5px;font-size:10px">${note.shared}</span>` : `<span># ${note.tags[0] || '未标记'}</span>`}<time>${note.time}</time></span>
        </button>
        <button class="icon-button small note-card-more" type="button" data-action="note-list-menu" data-note-id="${note.id}" aria-label="${escapeHtml(note.title || '无标题')}更多操作" aria-expanded="false">${icon('more', 14)}</button>
      </div>`;
  }

  function richNoteBody(note) {
    if (note.id === 'product' || note.id === 'team-guide') {
      return `
        <p>这次重设计的目标不是增加视觉元素，而是让每一条主路径更短、更明确。记录、查找、继续编辑，都应该在没有思考成本的情况下完成。</p>
        <blockquote>内容始终是主角。导航负责定位，状态负责建立信任，其余装饰让位于阅读与输入。</blockquote>
        <h2>本轮设计重点</h2>
        <ul><li><strong>统一模块导航：</strong>笔记、Todo、思维导图和导入固定在左侧，不再藏进用户菜单。</li><li><strong>保留三栏肌肉记忆：</strong>笔记本树、笔记列表与编辑器的层级不变，减少学习成本。</li><li><strong>状态可见：</strong>保存、同步、离线与冲突都有明确反馈和下一步操作。</li></ul>
        <h2>工作台走查</h2>
        <p>顶部保留全局搜索、新建、导出、同步与写作模式。历史、分享、目录与笔记信息归入当前笔记操作区，避免跨上下文按钮挤在一起。</p>
        <table><thead><tr><th>路径</th><th>目标</th><th>反馈</th></tr></thead><tbody><tr><td>新建笔记</td><td>两步内开始输入</td><td>立即定位标题</td></tr><tr><td>离线编辑</td><td>不阻断写作</td><td>本地已保存</td></tr><tr><td>同步冲突</td><td>任何内容不丢失</td><td>双版本可比较</td></tr></tbody></table>
        <h3>待确认</h3>
        <ol><li>模块侧栏是否在 1024px 窗口下默认收起。</li><li>Markdown 双栏预览是否记住每篇笔记的显示状态。</li><li>冲突中心是否保留全局未处理数量。</li></ol>
        <div class="attachment-card">${icon('paperclip', 20)}<div class="attachment-info"><strong>桌面端体验走查清单.pdf</strong><small>PDF · 1.8 MB</small></div><button class="button button-small button-secondary" type="button" data-action="download-demo">${icon('download', 14)}下载</button></div>
        <p>下一步将按相同设计 token 覆盖 Todo、思维导图、个人设置和管理后台，确保跨模块操作仍然一致。</p>`;
    }
    return `
      <p>${note.summary}</p>
      <h2>记录正文</h2>
      <p>这里展示“${escapeHtml(note.title || '无标题')}”的正文排版。段落宽度控制在适合长时间阅读的范围内，标题、列表、引用与附件使用统一的内容样式。</p>
      <h3>下一步</h3>
      <ul><li>补充需要持续跟踪的细节。</li><li>通过标签建立跨笔记本的关联。</li><li>保存后由后台同步到其他设备。</li></ul>
      <blockquote>本地内容优先保存，网络状态不会阻断记录。</blockquote>`;
  }

  function markdownSource(note) {
    return `# ${note.title || '无标题'}\n\n${note.summary}\n\n## 设计原则\n\n- 内容优先，减少无意义的装饰\n- 操作反馈清晰，错误可以恢复\n- 离线可编辑，联网后安全同步\n\n> 任何冲突都不应静默覆盖用户内容。\n\n## 待办\n\n1. 确认页面结构\n2. 核对亮暗主题\n3. 评审键盘操作\n\n\`\`\`ts\nconst savedLocally = true;\nconst syncWhenOnline = true;\n\`\`\`\n`;
  }

  function editor(note, state) {
    const markdown = state.editorMode === 'markdown';
    return `
      <section class="editor-panel" aria-label="笔记编辑器">
        <div class="editor-top">
          <button class="icon-button compact-list-back" type="button" data-action="show-note-list" aria-label="返回笔记列表">${icon('arrowLeft', 18)}</button>
          <div class="editor-breadcrumb">${icon('folder', 14)}<span>${note.notebook}</span>${note.shared ? `<span class="badge">${note.shared}</span>` : ''}</div>
          <div class="editor-actions">
            ${window.WebParity.noteTypeTabs(state)}
            <button class="icon-button" type="button" data-action="open-note-toc" aria-label="笔记目录" title="笔记目录">${icon('toc', 17)}</button>
            <button class="icon-button" type="button" data-action="open-note-info" aria-label="笔记信息" title="笔记信息">${icon('info', 17)}</button>
            <button class="icon-button" type="button" data-action="save-note" aria-label="保存笔记（Ctrl/⌘+S）" title="保存">${icon('check', 17)}</button>
            <button class="icon-button" type="button" data-action="open-history" aria-label="查看历史版本" title="历史版本">${icon('history', 17)}</button>
            <button class="icon-button" type="button" data-action="open-share" aria-label="分享当前笔记" title="分享">${icon('share', 17)}</button>
            <button class="icon-button" type="button" data-action="open-note-menu" aria-label="笔记更多操作" aria-expanded="false">${icon('more', 18)}</button>
          </div>
        </div>
        <div class="editor-title-block">
          <input class="editor-title" type="text" value="${escapeHtml(note.title)}" placeholder="无标题" aria-label="笔记标题" data-editor-input>
          <div class="editor-meta"><span>更新于今天 ${note.time}</span><span aria-hidden="true">·</span>${note.tags.map((tag) => `<button class="tag-chip" type="button" data-action="edit-tags"># ${tag}</button>`).join('')}<button class="icon-button small" type="button" data-action="edit-tags" aria-label="编辑笔记标签">${icon('plus', 13)}</button></div>
        </div>
        ${markdown ? `
          ${window.WebParity.markdownToolbar(state)}
          <div class="${window.WebParity.markdownWorkspaceClass(state)}">
            <div class="markdown-source"><div class="pane-label">${icon('edit', 14)}Markdown 原文</div><textarea class="markdown-input" aria-label="Markdown 原文" data-editor-input spellcheck="false">${escapeHtml(markdownSource(note))}</textarea></div><div class="markdown-divider" role="separator" aria-orientation="vertical" aria-label="调整编辑与预览宽度" aria-valuenow="50" tabindex="0" data-md-divider></div><div class="markdown-preview"><div class="pane-label">${icon('eye', 14)}实时预览</div><div class="editor-content"><h2>${escapeHtml(note.title || '无标题')}</h2><p>${note.summary}</p><h3>设计原则</h3><ul><li>内容优先，减少无意义的装饰</li><li>操作反馈清晰，错误可以恢复</li><li>离线可编辑，联网后安全同步</li></ul><blockquote>任何冲突都不应静默覆盖用户内容。</blockquote><h3>待办</h3><ol><li>确认页面结构</li><li>核对亮暗主题</li><li>评审键盘操作</li></ol><pre><code>const savedLocally = true;\nconst syncWhenOnline = true;</code></pre></div></div>
          </div>
        ` : `
          ${window.WebParity.richToolbar()}
          <div class="editor-scroll"><div class="editor-content" contenteditable="true" role="textbox" aria-multiline="true" aria-label="笔记正文" data-editor-input spellcheck="true">${richNoteBody(note)}</div></div>
        `}
        <footer class="editor-statusbar"><span class="save-state" id="save-state" role="status">${icon('check', 13)}已保存到本地 · 刚刚</span><button class="badge badge-success badge-button" type="button" data-action="toggle-offline" data-offline="false" title="演示在线 / 离线状态">${icon('cloud', 12)}云端已同步</button><span class="word-count">${note.words} 字 · 版本 18</span></footer>
      </section>`;
  }

  function renderWorkspace(state, shared) {
    const collection = shared ? sharedNotes : notes;
    const selected = collection.find((note) => note.id === state.selectedNoteId) || collection[0];
    if (!shared) state.selectedNoteId = selected.id;
    const pinned = collection.filter((note) => note.pinned);
    const rest = collection.filter((note) => !note.pinned);
    const list = `
      <section class="note-list-panel" aria-label="笔记列表">
        <div class="note-list-head">
          <div class="note-list-title-row"><h2>${shared ? '共享给我' : '全部笔记'}</h2><span>${collection.length} 篇</span><button class="icon-button small" type="button" data-action="new-note" aria-label="新建笔记">${icon('plus', 16)}</button></div>
          <div class="note-list-toolbar"><select class="select" aria-label="笔记排序"><option>最近更新（降序）</option><option>最早更新（升序）</option><option>最近创建（降序）</option><option>最早创建（升序）</option><option>标题 A→Z</option><option>标题 Z→A</option></select><div class="segmented" aria-label="笔记列表视图"><button class="${(state.noteListView || 'summary') === 'summary' ? 'active' : ''}" type="button" data-action="set-note-list-view" data-view="summary" aria-pressed="${(state.noteListView || 'summary') === 'summary'}" title="摘要视图">${icon('list', 14)}</button><button class="${state.noteListView === 'list' ? 'active' : ''}" type="button" data-action="set-note-list-view" data-view="list" aria-pressed="${state.noteListView === 'list'}" title="紧凑列表视图">${icon('grid', 14)}</button></div></div>
        </div>
        <div class="note-list-scroll ${state.noteListView === 'list' ? 'is-compact' : ''}" aria-label="${shared ? '共享笔记' : '全部笔记'}">
          ${pinned.length ? `<div class="note-group-label">${icon('pin', 12)}已置顶</div>${pinned.map((note) => noteCard(note, note.id === selected.id)).join('')}<div class="note-group-label">其他笔记</div>` : ''}
          ${rest.map((note) => noteCard(note, note.id === selected.id)).join('')}
        </div>
        <div class="note-list-footer">本地缓存可用 · 滚动加载更多</div>
      </section>`;
    return appShell({
      active: 'notes', title: '笔记', subtitle: shared ? '他人共享给你的内容' : '所有内容均已缓存到本机', nav: notesNav(shared ? 'shared' : 'notes'),
      actions: `<button class="icon-button" type="button" data-action="toggle-writing" aria-pressed="false" aria-label="写作模式" title="写作模式">${icon('writing', 17)}</button>${shared ? '' : `<button class="button button-secondary" type="button" data-action="open-export" aria-label="批量导出当前笔记本">${icon('download', 16)}<span class="button-label-optional">导出</span></button>`}<button class="button button-primary" type="button" data-action="new-note">${icon('plus', 16)}<span class="button-label-optional">新建笔记</span></button>`,
      mainClass: 'full-bleed', content: `<div class="workspace-layout" data-workspace>${list}${editor(selected, state)}</div>`
    });
  }

  function renderSearch() {
    const results = [notes[0], notes[2], notes[3]];
    return appShell({
      active: 'notes', title: '搜索', subtitle: '搜索所有你有权查看的内容', nav: notesNav('search'), searchValue: '同步',
      actions: `<button class="button button-primary" type="button" data-action="new-note">${icon('plus', 16)}<span class="button-label-optional">新建笔记</span></button>`,
      mainClass: 'app-main-subtle',
      content: `<div class="page-container narrow">
        <div class="search-summary"><h2>“同步”的搜索结果</h2><span class="badge badge-success">${icon('cloud', 13)}在线全文检索</span></div>
        <div class="filter-bar">
          <div class="field" style="flex:1"><label class="field-label" for="search-keyword">关键词</label><input class="input" id="search-keyword" type="search" value="同步"></div>
          <div class="field"><label class="field-label" for="search-scope">搜索范围</label><select class="select" id="search-scope"><option>全部可见内容</option><option>当前笔记本</option><option>当前标签</option></select></div>
          <div class="field"><label class="field-label" for="search-type">笔记类型</label><select class="select" id="search-type"><option>全部类型</option><option>富文本</option><option>Markdown</option></select></div>
          <button class="button button-primary" type="button" data-action="search-demo" style="align-self:flex-end">搜索</button>
        </div>
        <p class="muted" style="margin-bottom:12px">找到 18 篇笔记 · 按相关度与更新时间排序</p>
        <div class="search-results">
          ${results.map((note) => `<a class="search-result" href="#/workspace" data-nav data-note-id="${note.id}"><div class="search-result-head"><h3>${note.title}</h3><span class="badge">${note.type === 'markdown' ? 'Markdown' : '富文本'}</span></div><p>${note.summary.replace('同步', '<mark>同步</mark>')} <mark>同步</mark>状态与保存状态分开表达，离线时明确说明数据仅保存在本机。</p><div class="search-result-meta"><span>${note.notebook}</span><span>${note.time}</span><span>版本 18</span></div></a>`).join('')}
        </div>
      </div>`
    });
  }

  function renderTrash() {
    const rows = [
      ['fileText', '旧版发布计划', '笔记 · 工作 / 版本发布', '剩余 26 天'],
      ['folder', '2025 年临时资料', '笔记本 · 空笔记本', '剩余 18 天'],
      ['todo', '整理旧版 Todo', 'Todo 事项 · 工作', '剩余 21 天'],
      ['folder', '个人归档', 'Todo 文件夹 · 空文件夹', '剩余 16 天'],
      ['mindmap', '旧版同步架构图', '思维导图 · 研发资料', '剩余 12 天'],
      ['folder', '头脑风暴归档', '思维导图文件夹 · 空文件夹', '剩余 9 天'],
      ['fileText', '未命名会议记录', '笔记 · 原笔记本已删除', '剩余 2 天']
    ];
    return appShell({
      active: 'notes', title: '回收站', subtitle: '还原内容或永久清除', nav: notesNav('trash'), search: false,
      mainClass: 'app-main-subtle',
      content: `<div class="page-container narrow">
        <div class="page-heading"><div class="page-heading-text"><h2>回收站</h2><p>删除的内容在保留期内可以还原。到期或彻底删除后不可恢复。</p></div><div class="page-actions"><button class="button button-danger" type="button" data-action="empty-trash">${icon('trash', 16)}清空回收站</button></div></div>
        <div class="filter-bar"><div class="field" style="flex:1"><label class="field-label" for="trash-search">搜索已删除内容</label><div class="input-with-icon">${icon('search', 16)}<input class="input" id="trash-search" type="search" placeholder="输入标题"></div></div><div class="field"><label class="field-label" for="trash-kind">内容类型</label><select class="select" id="trash-kind"><option>全部类型</option><option>笔记</option><option>笔记本</option><option>Todo 事项</option><option>Todo 文件夹</option><option>思维导图</option><option>思维导图文件夹</option></select></div></div>
        <div class="retention-note">${icon('info', 17)}<span>当前站点保留策略为 30 天。原笔记本已删除的笔记，还原时会要求选择新的目标笔记本。</span></div>
        <div class="data-list">${rows.map((row, index) => `<div class="data-list-row"><div class="data-list-icon">${icon(row[0], 19)}</div><div class="data-list-main"><strong>${row[1]}</strong><p>${row[2]}</p></div><span class="badge ${index === rows.length - 1 ? 'badge-danger' : ''}">${row[3]}</span><div class="data-list-actions"><button class="button button-small button-secondary" type="button" data-action="restore-item" data-title="${row[1]}">${icon('undo', 14)}还原</button><button class="icon-button small" type="button" data-action="purge-item" data-title="${row[1]}" aria-label="彻底删除${row[1]}" title="彻底删除">${icon('trash', 15)}</button></div></div>`).join('')}</div>
      </div>`
    });
  }

  function todoItem(id, title, note, due, priority, folder, done) {
    return `<div class="todo-item ${done ? 'done' : ''}" data-todo-item="${id}"><label class="todo-check"><input type="checkbox" data-action="toggle-todo" data-todo-id="${id}" ${done ? 'checked' : ''} aria-label="${done ? '恢复' : '完成'}事项：${title}"><span class="todo-check-visual">${icon('check', 13)}</span></label><div class="todo-main"><button class="todo-title" type="button" data-action="edit-todo" data-title="${title}">${title}</button>${note ? `<p class="todo-note">${note}</p>` : ''}<div class="todo-meta"><span>${icon('calendar', 13)}${due}</span><span>${icon('folder', 13)}${folder}</span><span>更新于今天 10:20</span></div></div><span class="todo-priority ${priority === '高优先级' ? 'danger-text' : 'muted'}">${priority}</span><div class="row" style="gap:2px"><button class="icon-button small" type="button" data-action="edit-todo" data-title="${title}" aria-label="编辑事项：${title}">${icon('edit', 15)}</button><button class="icon-button small" type="button" data-action="delete-todo" data-title="${title}" aria-label="删除事项：${title}">${icon('trash', 15)}</button></div></div>`;
  }

  function renderTodos(state) {
    const completed = state.completedTodos || [];
    return appShell({
      active: 'todos', title: 'Todo 清单', subtitle: '本地优先保存 · 随账号同步', nav: todoNav(), search: false,
      actions: `<button class="button button-primary" type="button" data-action="new-todo">${icon('plus', 16)}<span class="button-label-optional">新建事项</span></button>`,
      mainClass: 'app-main-subtle',
      content: `<div class="todo-content">
        <div class="todo-heading"><div><h2>全部事项</h2><p>7 项待完成 · 2 项今天到期</p></div><div class="row"><select class="select" aria-label="完成状态筛选" style="width:126px"><option>待完成</option><option>已完成</option><option>全部事项</option></select><select class="select" aria-label="事项排序" style="width:142px"><option>截止时间升序</option><option>截止时间降序</option><option>最近更新</option></select></div></div>
        <form class="todo-quick-add" data-form="quick-todo">${icon('plus', 19)}<input type="text" aria-label="快速新建事项" placeholder="记录要做的事，按 Enter 快速创建"><button class="button button-primary button-small" type="submit">添加</button></form>
        <section class="todo-section"><h3 class="todo-section-title">已逾期 <span>1 项</span></h3><div class="todo-list">
          ${todoItem('overdue', '整理迁移验证记录', '需要补充离线场景', '昨天 18:00', '高优先级', '工作 / 桌面客户端', completed.includes('overdue'))}
        </div></section>
        <section class="todo-section"><h3 class="todo-section-title">今天 <span>3 项</span></h3><div class="todo-list">
          ${todoItem('review', '评审客户端重设计原型', '确认所有页面与关键状态', '今天 14:00', '高优先级', '工作 / 桌面客户端', completed.includes('review'))}
          ${todoItem('release', '复核发布说明', '', '今天 17:30', '中优先级', '工作', completed.includes('release'))}
          ${todoItem('mail', '回复服务器迁移邮件', '', '今天', '无优先级', '个人', completed.includes('mail'))}
        </div></section>
        <section class="todo-section"><h3 class="todo-section-title">稍后 <span>3 项</span></h3><div class="todo-list">
          ${todoItem('icons', '统一安装包图标资源', '', '11 月 22 日', '低优先级', '工作', completed.includes('icons'))}
          ${todoItem('books', '整理知识管理书单', '', '11 月 25 日', '无优先级', '个人', completed.includes('books'))}
          ${todoItem('backup', '检查个人备份策略', '', '无截止时间', '中优先级', '未分类', completed.includes('backup'))}
        </div></section>
        <div style="display:flex;justify-content:center;margin-top:22px"><button class="button button-secondary" type="button" data-action="next-page">加载更多</button></div>
      </div>`
    });
  }

  function mindmapThumb(title, variant) {
    const accent = variant % 2 === 0 ? 'var(--accent)' : 'var(--info)';
    return `<svg viewBox="0 0 320 180" role="img" aria-label="${title}缩略图"><g fill="none" stroke="var(--border-strong)" stroke-width="2"><path d="M160 90 75 50M160 90 75 135M160 90l90-45M160 90l90 45"/></g><g stroke="${accent}" fill="var(--bg-surface)"><rect x="125" y="72" width="70" height="36" rx="7"/><rect x="30" y="35" width="90" height="30" rx="6"/><rect x="30" y="120" width="90" height="30" rx="6"/><rect x="205" y="30" width="90" height="30" rx="6"/><rect x="205" y="120" width="90" height="30" rx="6"/></g><g fill="var(--text-secondary)" font-family="sans-serif" font-size="11" text-anchor="middle"><text x="160" y="95">${title.slice(0,6)}</text><text x="75" y="54">目标</text><text x="75" y="139">计划</text><text x="250" y="49">模块</text><text x="250" y="139">验收</text></g></svg>`;
  }

  function renderMindmaps() {
    const cards = ['桌面客户端 2.0', '知识库信息架构', '版本发布计划', '离线同步机制', '产品体验走查', '学习路径整理'];
    return appShell({
      active: 'mindmaps', title: '思维导图', subtitle: '结构化整理想法与计划', nav: mindmapNav('gallery'), search: false,
      actions: `<button class="button button-secondary" type="button" data-action="new-folder">${icon('folderPlus', 16)}<span class="button-label-optional">新建文件夹</span></button><button class="button button-primary" type="button" data-action="new-mindmap">${icon('plus', 16)}<span class="button-label-optional">新建导图</span></button>`,
      mainClass: 'app-main-subtle',
      content: `<div class="mindmap-gallery"><div class="page-heading"><div class="page-heading-text"><h2>全部导图</h2><p>12 张导图 · 最近更新优先</p></div><div class="page-actions"><select class="select" aria-label="导图排序" style="width:140px"><option>最近更新</option><option>最近创建</option><option>标题升序</option></select></div></div><div class="mindmap-grid">${cards.map((title, index) => `<article class="mindmap-card"><a class="mindmap-thumbnail" href="#/mindmap-editor" data-nav data-mindmap-title="${title}">${mindmapThumb(title, index)}</a><div class="mindmap-card-body"><h3><a href="#/mindmap-editor" data-nav data-mindmap-title="${title}">${title}</a></h3><div class="mindmap-card-meta"><span>${index < 2 ? '产品规划' : '学习笔记'}</span><span>·</span><time>${index < 2 ? '今天' : '11 月 16 日'}</time><button class="icon-button small" type="button" data-action="mindmap-menu" aria-label="${title}更多操作">${icon('more', 16)}</button></div></div></article>`).join('')}</div></div>`
    });
  }

  function renderMindmapEditor(state) {
    return appShell({
      active: 'mindmaps', title: '思维导图', subtitle: '完整编辑器 · 本地优先保存', nav: mindmapNav('editor'), search: false, defaultActions: false,
      actions: `<a class="button button-secondary" href="#/mindmaps" data-nav>${icon('grid', 16)}<span class="button-label-optional">导图库</span></a><button class="button button-primary" type="button" data-action="save-mindmap">${icon('save', 16)}<span class="button-label-optional">保存</span></button>`,
      mainClass: 'full-bleed',
      content: window.WebParity.mindmapEditorContent(state)
    });
  }

  function importStepper(step) {
    const item = (number, label) => `<div class="step ${step === number ? 'active' : ''} ${step > number ? 'done' : ''}"><span class="step-number">${step > number ? icon('check', 13) : number}</span><span>${label}</span></div>`;
    return `<div class="stepper" aria-label="导入进度">${item(1, '选择文档')}${item(2, '确认选项')}${item(3, '查看结果')}</div>`;
  }

  function renderImport(state) {
    const step = state.importStep || 1;
    let body = '';
    if (step === 1) {
      body = `<div class="content-card"><div class="card-body"><div class="dropzone"><div class="dropzone-icon">${icon('upload', 25)}</div><h3>选择 Markdown / HTML 文档</h3><p>可一次选择多个文件，或选择整个文件夹保留图片相对路径。</p><div class="dropzone-actions"><button class="button button-primary" type="button" data-action="choose-files">${icon('fileText', 16)}选择文档</button><button class="button button-secondary" type="button" data-action="choose-folder">${icon('folder', 16)}选择文件夹</button></div><p class="field-hint" style="margin:14px 0 0">最多 50 个文档、200 张图片，总大小不超过 64 MB</p></div><div class="import-selection"><div class="row" style="margin-bottom:8px"><strong style="flex:1">已选择 3 个文档、4 张图片</strong><button class="link-button" type="button" data-action="clear-import">清空选择</button></div><div class="content-card"><div class="file-row">${icon('fileText', 18)}<div class="file-row-main"><strong>产品体验走查.md</strong><small>24 KB · docs/product/</small></div><span class="badge badge-success">可导入</span></div><div class="file-row">${icon('fileText', 18)}<div class="file-row-main"><strong>离线同步机制.md</strong><small>42 KB · docs/architecture/</small></div><span class="badge badge-success">可导入</span></div><div class="file-row">${icon('fileText', 18)}<div class="file-row-main"><strong>旧版说明.html</strong><small>18 KB · docs/archive/</small></div><span class="badge badge-warning">含 1 张缺失图片</span></div></div></div></div><div class="card-footer"><span class="muted" style="margin-right:auto;font-size:12px">选择仅用于原型演示，不会读取本机文件</span><button class="button button-primary" type="button" data-action="import-next">下一步 ${icon('arrowRight', 15)}</button></div></div>`;
    } else if (step === 2) {
      body = `<div class="content-card"><div class="card-head"><div class="card-head-text"><h3>确认导入选项</h3><p>所有文档将导入同一个目标笔记本。</p></div><span class="badge">3 个文档</span></div><div class="card-body stack"><div class="field"><label class="field-label" for="import-target">目标笔记本<span class="required" aria-hidden="true">*</span></label><select class="select" id="import-target"><option>收集箱</option><option>工作 / 版本发布</option><option>研究 / 知识管理</option></select></div><label class="checkbox-row"><input type="checkbox" checked><span><strong style="display:block;color:var(--text-primary)">导入文档引用的本地图片</strong><small class="muted">按相对路径匹配同批图片；未找到的图片会列入失败报告，不阻断其他文档。</small></span></label><div class="retention-note" style="margin:0">${icon('info', 17)}<span>支持 .md、.markdown、.html、.htm；图片支持 PNG、JPEG、GIF、WebP。文档须使用 UTF-8 编码。</span></div><div class="content-card"><div class="file-row">${icon('folder', 18)}<div class="file-row-main"><strong>导入到：收集箱</strong><small>3 个文档 · 4 张图片 · 共 184 KB</small></div></div></div></div><div class="card-footer"><button class="button button-secondary" type="button" data-action="import-back">${icon('arrowLeft', 15)}上一步</button><button class="button button-primary" type="button" data-action="import-start">开始导入 ${icon('import', 15)}</button></div></div>`;
    } else {
      body = `<div class="import-result-hero">${icon('check', 30)}<h3>导入完成</h3><p>成功 2 篇，跳过 1 个文档，1 张图片未能导入。已导入内容可在“收集箱”中查看。</p></div><div class="content-card"><div class="card-head"><div class="card-head-text"><h3>导入结果</h3><p>失败项不会被静默忽略，你可以复制报告后修正文件。</p></div><button class="button button-small button-secondary" type="button" data-action="copy-import-report">${icon('copy', 14)}复制失败列表</button></div><div class="card-body"><div class="data-list"><div class="data-list-row"><div class="data-list-icon">${icon('check', 18)}</div><div class="data-list-main"><strong>产品体验走查.md</strong><p>已导入为 Markdown 笔记 · 4 张图片已处理</p></div><span class="badge badge-success">成功</span></div><div class="data-list-row"><div class="data-list-icon">${icon('check', 18)}</div><div class="data-list-main"><strong>离线同步机制.md</strong><p>已导入为 Markdown 笔记</p></div><span class="badge badge-success">成功</span></div><div class="data-list-row"><div class="data-list-icon">${icon('alert', 18)}</div><div class="data-list-main"><strong>旧版说明.html</strong><p>文档已跳过：不是合法 UTF-8 编码</p></div><span class="badge badge-danger">已跳过</span></div><div class="data-list-row"><div class="data-list-icon">${icon('image', 18)}</div><div class="data-list-main"><strong>assets/overview.png</strong><p>图片未导入：未找到同批图片或路径越出导入目录</p></div><span class="badge badge-warning">图片失败</span></div></div></div><div class="card-footer"><button class="button button-secondary" type="button" data-action="import-restart">继续导入</button><a class="button button-primary" href="#/workspace" data-nav>查看已导入笔记 ${icon('arrowRight', 15)}</a></div></div>`;
    }
    return appShell({
      active: 'import', title: '导入笔记', subtitle: 'Markdown / HTML 批量导入', search: false, defaultActions: false,
      mainClass: 'app-main-subtle', content: `<div class="page-container narrow"><div class="page-heading"><div class="page-heading-text"><h2>把现有内容带进 Leonote</h2><p>导入过程保留文档格式与图片相对路径，并提供完整的部分失败报告。</p></div></div>${importStepper(step)}${body}</div>`
    });
  }

  function renderPreferences() {
    return appShell({
      active: 'preferences', title: '设置', subtitle: '偏好保存在本机并跨设备同步', nav: settingsNav('preferences'), search: false, defaultActions: false,
      mainClass: 'app-main-subtle', content: `<div class="page-container narrow"><div class="page-heading"><div class="page-heading-text"><h2>通用偏好</h2><p>修改立即在本机生效，并通过后台同步到其他设备。</p></div><span class="badge badge-success" id="preference-status">${icon('check', 12)}所有更改已保存</span></div>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>外观</h3><p>选择适合你工作环境的界面主题。</p></div></div><div class="card-body"><div class="theme-options"><button class="theme-option" type="button" data-action="set-theme" data-theme-value="light" aria-pressed="false"><span class="theme-preview"></span><strong>浅色</strong></button><button class="theme-option" type="button" data-action="set-theme" data-theme-value="dark" aria-pressed="false"><span class="theme-preview dark"></span><strong>深色</strong></button><button class="theme-option active" type="button" data-action="set-theme" data-theme-value="system" aria-pressed="true"><span class="theme-preview system"></span><strong>跟随系统</strong></button></div></div></section>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>笔记列表</h3><p>控制默认排列、分页和新建笔记的位置。</p></div></div><div class="card-body">
          <div class="setting-row"><div class="setting-row-main"><label for="pref-sort">默认排序</label><p>应用到全部笔记与笔记本列表。</p></div><div class="setting-row-control"><select class="select" id="pref-sort" data-preference><option>最近更新优先</option><option>最早更新优先</option><option>最近创建优先</option><option>标题升序</option></select></div></div>
          <div class="setting-row"><div class="setting-row-main"><label for="pref-page-size">每页笔记数</label><p>10–100 篇，默认 50 篇。</p></div><div class="setting-row-control"><input class="input" id="pref-page-size" type="number" min="10" max="100" value="50" data-preference></div></div>
          <div class="setting-row"><div class="setting-row-main"><label for="pref-notebook">默认笔记本</label><p>没有最近浏览位置时，新建笔记优先放入此笔记本。</p></div><div class="setting-row-control"><select class="select" id="pref-notebook" data-preference><option>收集箱</option><option>工作</option><option>产品</option><option>不指定</option></select></div></div>
        </div></section>
        <section class="content-card"><div class="card-body"><div class="setting-row"><div class="setting-row-main"><strong>从服务器刷新偏好</strong><p>本机修改始终优先保存；刷新用于确认其他设备的最新设置。</p></div><button class="button button-secondary" type="button" data-action="refresh-preferences">${icon('sync', 16)}刷新偏好</button></div></div></section>
      </div>`
    });
  }

  function renderEditorPreferences() {
    return appShell({
      active: 'preferences', title: '设置', subtitle: '编辑器行为与工具栏', nav: settingsNav('preferences-editor'), search: false, defaultActions: false,
      mainClass: 'app-main-subtle', content: `<div class="page-container narrow"><div class="page-heading"><div class="page-heading-text"><h2>编辑器偏好</h2><p>设置新建笔记的默认编辑方式，以及富文本工具栏的显示内容。</p></div><span class="badge badge-success">${icon('check', 12)}自动保存</span></div>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>编辑行为</h3><p>这些设置会跨设备跟随你的账号。</p></div></div><div class="card-body">
          <div class="setting-row"><div class="setting-row-main"><label for="pref-editor">默认编辑器</label><p>新建笔记时优先使用，已有笔记仍保留原类型。</p></div><div class="setting-row-control"><select class="select" id="pref-editor" data-preference><option>富文本</option><option>Markdown</option></select></div></div>
          <div class="setting-row"><div class="setting-row-main"><strong>Markdown 实时预览</strong><p>开启后使用原文与预览双栏布局。</p></div><div class="setting-row-control toggle-control"><label class="switch"><input type="checkbox" checked data-preference aria-label="Markdown 实时预览"><span class="switch-track"></span></label></div></div>
        </div></section>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>富文本工具栏</h3><p>调整图标大小与有序按钮清单，常用功能放在前面。</p></div><button class="button button-small button-secondary" type="button" data-action="reset-toolbar">恢复默认</button></div><div class="card-body stack"><div class="setting-row" style="padding-top:0"><div class="setting-row-main"><label for="toolbar-size">图标大小</label><p>8–24 px，当前 14 px。</p></div><div class="setting-row-control"><input id="toolbar-size" type="range" min="8" max="24" value="14" style="width:100%" data-preference></div></div>${window.WebParity.richToolbarConfig()}</div></section>
      </div>`
    });
  }

  function renderDesktopSettings() {
    return appShell({
      active: 'preferences', title: '设置', subtitle: '桌面行为与同步', nav: settingsNav('desktop'), search: false, defaultActions: false,
      mainClass: 'app-main-subtle', content: `<div class="page-container narrow"><div class="page-heading"><div class="page-heading-text"><h2>桌面与同步</h2><p>管理窗口行为、快速记录入口和本机数据同步。</p></div><span class="badge badge-success">${icon('cloud', 12)}云端已同步</span></div>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>桌面行为</h3><p>设置立即生效，仅影响当前设备。</p></div></div><div class="card-body">
          <div class="setting-row"><div class="setting-row-main"><strong>关闭窗口时最小化到托盘</strong><p>关闭后保持后台同步，可从托盘重新打开。</p></div><label class="switch"><input type="checkbox" checked data-preference aria-label="关闭窗口时最小化到托盘"><span class="switch-track"></span></label></div>
          <div class="setting-row"><div class="setting-row-main"><strong>开机自动启动</strong><p>默认关闭，启动后最小化到系统托盘。</p></div><label class="switch"><input type="checkbox" data-preference aria-label="开机自动启动"><span class="switch-track"></span></label></div>
          <div class="setting-row"><div class="setting-row-main"><strong>全局快速新建快捷键</strong><p>在其他应用中也能唤起 Leonote 并创建笔记。</p></div><label class="switch"><input type="checkbox" checked data-preference aria-label="启用全局快速新建快捷键"><span class="switch-track"></span></label></div>
          <div class="setting-row"><div class="setting-row-main"><label for="global-shortcut">快捷键组合</label><p>使用 + 连接修饰键，修改后立即注册。</p></div><div class="setting-row-control"><input class="input mono" id="global-shortcut" value="CommandOrControl+Shift+L" data-preference></div></div>
        </div></section>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>同步状态</h3><p>本地保存与云端同步分别反馈，离线时不会阻断编辑。</p></div><button class="button button-small button-secondary" type="button" data-action="sync-now">${icon('sync', 14)}立即同步</button></div><div class="card-body"><div class="data-list" style="border:0"><div class="data-list-row" style="padding-left:0;padding-right:0"><div class="data-list-icon">${icon('database', 18)}</div><div class="data-list-main"><strong>本地数据库正常</strong><p>128 篇笔记已缓存 · 0 项等待上传</p></div><span class="badge badge-success">可用</span></div><div class="data-list-row" style="padding-left:0;padding-right:0"><div class="data-list-icon">${icon('cloud', 18)}</div><div class="data-list-main"><strong>上次同步：今天 10:42</strong><p>下次自动同步：5 分钟后 · 1 个冲突待处理</p></div><button class="button button-small" type="button" data-action="open-conflict">查看冲突</button></div></div></div></section>
        <section class="content-card"><div class="card-body"><div class="setting-row"><div class="setting-row-main"><strong>检查更新</strong><p>当前版本 0.1.0 · 一期不执行静默自动更新。</p></div><button class="button button-secondary" type="button" data-action="check-updates">${icon('external', 16)}检查更新</button></div></div></section>
      </div>`
    });
  }

  function renderAccount() {
    return appShell({
      active: 'account', title: '账号与安全', subtitle: '个人资料、登录设备与数据管理', nav: settingsNav('account'), search: false, defaultActions: false,
      mainClass: 'app-main-subtle', content: `<div class="page-container narrow"><div class="page-heading"><div class="page-heading-text"><h2>账号与安全</h2><p>管理你的个人资料、登录保护、有效设备和账号数据。</p></div></div>
        <section class="content-card"><div class="card-body"><div class="profile-header"><div class="profile-avatar" aria-label="当前头像：LY">LY</div><div class="profile-info"><h3>Li Yang</h3><p>liyang@example.com · 管理员</p><div class="row" style="margin-top:10px"><button class="button button-small button-secondary" type="button" data-action="upload-avatar">更换头像</button><button class="button button-small" type="button" data-action="remove-avatar">移除头像</button><button class="button button-small" type="button" data-action="edit-profile">编辑昵称</button></div></div></div><div style="margin-top:22px"><div class="usage-meter"><span></span></div><div class="usage-label"><span>已使用 1.72 GB</span><span>共 5 GB</span></div></div></div></section>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>邮箱与登录密码</h3><p>邮箱变更需在新邮箱中确认；修改密码会吊销其他设备会话。</p></div></div><div class="card-body"><div class="setting-row"><div class="setting-row-main"><strong>liyang@example.com</strong><p>邮箱已验证，可用于登录和找回密码。</p></div><span class="badge badge-success">${icon('check', 12)}已验证</span><button class="button button-small button-secondary" type="button" data-action="change-email">更换邮箱</button></div><div class="setting-row"><div class="setting-row-main"><strong>登录密码</strong><p>上次修改于 2026 年 10 月 21 日。</p></div><button class="button button-small button-secondary" type="button" data-action="change-password">修改密码</button></div></div></section>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>双重验证（TOTP）</h3><p>登录时除密码外，还需验证器生成的 6 位动态码。</p></div><span class="badge badge-success">已启用</span></div><div class="card-body"><div class="setting-row"><div class="setting-row-main"><strong>验证器已绑定</strong><p>剩余 7 个恢复码。恢复码只显示一次，每个只能使用一次。</p></div><button class="button button-small button-secondary" type="button" data-action="show-recovery">查看绑定说明</button><button class="button button-small button-danger" type="button" data-action="disable-totp">关闭</button></div></div></section>
        <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>登录设备</h3><p>吊销不再使用的设备，或退出全部设备。</p></div><button class="button button-small button-danger" type="button" data-action="logout-all">退出全部设备</button></div><div class="card-body"><div class="device-list"><div class="device-row"><div class="device-icon">${icon('monitor', 19)}</div><div class="device-info"><strong>Windows 11 · 当前设备 <span class="badge badge-success">当前</span></strong><p>192.168.2.36 · 最近活动：刚刚 · Leonote Desktop 0.1.0</p></div><button class="button button-small" type="button" disabled title="当前设备请使用退出登录">吊销</button></div><div class="device-row"><div class="device-icon">${icon('monitor', 19)}</div><div class="device-info"><strong>Ubuntu 22.04</strong><p>192.168.2.190 · 最近活动：今天 09:28 · X11</p></div><button class="button button-small button-danger" type="button" data-action="revoke-device">吊销</button></div><div class="device-row"><div class="device-icon">${icon('smartphone', 19)}</div><div class="device-info"><strong>iPhone</strong><p>最近活动：11 月 17 日 22:16 · Mobile Safari</p></div><button class="button button-small button-danger" type="button" data-action="revoke-device">吊销</button></div></div></div></section>
        <section class="content-card danger-zone"><div class="card-head"><div class="card-head-text"><h3>永久注销账号</h3><p>立即物理删除账号及全部数据，无冷静期，不可恢复。</p></div></div><div class="card-body"><div class="setting-row"><div class="setting-row-main"><strong>删除所有笔记、附件、标签、Todo、导图与分享</strong><p>此操作不是移入回收站。你分享给他人的内容也会立即失效。</p></div><button class="button button-danger" type="button" data-action="delete-account">永久注销账号</button></div></div></section>
      </div>`
    });
  }

  function adminShell(tab, content, actions) {
    return appShell({ active: 'admin', title: '管理后台', subtitle: 'Li Yang · 站点管理员', nav: adminNav(tab), search: false, defaultActions: false, actions: actions || '', mainClass: 'app-main-subtle', content });
  }

  function renderAdminUsers() {
    const users = [
      ['LY', 'Li Yang', 'liyang@example.com', '管理员', '启用', '1.72 GB / 5 GB', '刚刚'],
      ['CH', 'Chen', 'chen@example.com', '普通用户', '启用', '860 MB / 5 GB', '今天 09:42'],
      ['WA', 'Wang', 'wang@example.com', '普通用户', '启用', '2.41 GB / 10 GB', '昨天 18:20'],
      ['ZH', 'Zhao', 'zhao@example.com', '普通用户', '禁用', '124 MB / 5 GB', '11 月 12 日']
    ];
    return adminShell('users', `<div class="admin-content"><div class="admin-heading"><div><h2>用户管理</h2><p>管理账号状态、角色、存储配额和登录凭据。管理员不能读取他人笔记正文。</p></div><button class="button button-primary" type="button" data-action="create-user">${icon('plus', 16)}创建用户</button></div>
      <form class="admin-filter" data-form="admin-filter"><div class="field"><label class="field-label" for="admin-user-search">搜索邮箱或用户名</label><div class="input-with-icon">${icon('search', 15)}<input class="input" id="admin-user-search" type="search" placeholder="输入关键词"></div></div><div class="field"><label class="field-label" for="admin-user-status">账号状态</label><select class="select" id="admin-user-status"><option>全部状态</option><option>已启用</option><option>已禁用</option></select></div><div class="field"><label class="field-label" for="admin-user-role">账号角色</label><select class="select" id="admin-user-role"><option>全部角色</option><option>管理员</option><option>普通用户</option></select></div><div class="admin-filter-actions"><button class="button button-primary" type="submit">查询</button><button class="button" type="reset">重置</button></div></form>
      <div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">用户</th><th scope="col">角色</th><th scope="col">状态</th><th scope="col">存储用量 / 配额</th><th scope="col">最近登录</th><th scope="col" style="text-align:right">操作</th></tr></thead><tbody>${users.map((user, index) => `<tr><td><div class="table-user"><span class="table-avatar">${user[0]}</span><div><strong>${user[1]}${index === 0 ? ' <span class="muted">（我）</span>' : ''}</strong><small>${user[2]}</small></div></div></td><td><span class="badge ${index === 0 ? 'badge-accent' : ''}">${user[3]}</span></td><td><span class="badge ${user[4] === '启用' ? 'badge-success' : 'badge-danger'} badge-dot">${user[4]}</span></td><td><div class="table-usage"><span>${user[5]}</span><div class="usage-meter"><span style="width:${[34,17,24,4][index]}%"></span></div></div></td><td>${user[6]}</td><td><div class="table-actions"><button class="button button-small" type="button" data-action="user-quota" data-user="${user[2]}">配额</button><button class="button button-small" type="button" data-action="user-menu" data-user="${user[2]}" aria-label="${user[2]}更多操作">${icon('more', 16)}</button></div></td></tr>`).join('')}</tbody></table></div><div class="table-footer"><span>共 24 个用户 · 当前第 1 页</span><div class="row"><button class="button button-small" type="button" disabled>${icon('arrowLeft', 13)}上一页</button><button class="button button-small button-secondary" type="button" data-action="next-page">下一页${icon('arrowRight', 13)}</button></div></div></div>`);
  }

  function renderAdminSettings() {
    return adminShell('settings', `<div class="admin-content" style="max-width:1120px;margin:auto"><div class="admin-heading"><div><h2>站点设置</h2><p>按服务端 schema 分组展示，保存后立即生效。敏感值留空表示不修改。</p></div><span class="badge badge-success">${icon('check', 12)}配置已加载</span></div><nav class="settings-group-nav" aria-label="设置分组">${['站点信息','账号','邮件 SMTP','存储','上传','笔记','会话','限速','回收站','历史版本','同步'].map((name,index) => `<button class="button button-small ${index === 2 ? 'active' : ''}" type="button" data-action="settings-group">${name}</button>`).join('')}</nav>
      <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>邮件 SMTP</h3><p>用于邮箱验证、找回密码和换绑确认。测试发信只使用已保存的配置。</p></div><label class="switch"><input type="checkbox" checked data-preference aria-label="启用 SMTP"><span class="switch-track"></span></label></div><div class="card-body">
        <div class="setting-row"><div class="setting-row-main"><label for="smtp-host">SMTP 主机</label><p>邮件服务器域名或 IP 地址。</p></div><div class="setting-row-control"><input class="input" id="smtp-host" value="smtp.example.com" data-preference></div></div>
        <div class="setting-row"><div class="setting-row-main"><label for="smtp-port">端口与加密</label><p>端口范围 1–65535。</p></div><div class="setting-row-control"><div class="row"><input class="input" id="smtp-port" type="number" value="465" style="width:100px" data-preference><select class="select" aria-label="SMTP 加密方式" data-preference><option>SSL / TLS</option><option>STARTTLS</option><option>不加密</option></select></div></div></div>
        <div class="setting-row"><div class="setting-row-main"><label for="smtp-user">用户名</label><p>SMTP 认证账号。</p></div><div class="setting-row-control"><input class="input" id="smtp-user" value="noreply@example.com" data-preference></div></div>
        <div class="setting-row"><div class="setting-row-main"><label for="smtp-password">密码</label><p>已设置，留空不修改。密码不会回显或写入审计详情。</p></div><div class="setting-row-control"><input class="input" id="smtp-password" type="password" placeholder="已设置（留空不修改）" autocomplete="new-password" data-preference></div></div>
        <div class="setting-row"><div class="setting-row-main"><label for="smtp-from">发件人</label><p>显示在邮件 From 字段中的地址。</p></div><div class="setting-row-control"><input class="input" id="smtp-from" value="Leonote <noreply@example.com>" data-preference></div></div>
        <div class="setting-row"><div class="setting-row-main"><label for="smtp-limit">测试发信限次</label><p>每位管理员每小时 1–20 次。</p></div><div class="setting-row-control"><input class="input" id="smtp-limit" type="number" min="1" max="20" value="5" data-preference></div></div>
      </div><div class="card-footer"><button class="button button-secondary" type="button" data-action="test-smtp">${icon('mail', 15)}发送测试邮件</button><button class="button button-primary" type="button" data-action="save-settings">保存本组</button></div></section>
      <section class="content-card"><div class="card-head"><div class="card-head-text"><h3>上传扩展名白名单</h3><p>示例：命中硬黑名单的扩展名会标红并由服务端强制剔除。</p></div></div><div class="card-body"><div class="toolbar-config"><span class="tag-chip">jpg <button class="link-button" aria-label="移除 jpg" type="button">×</button></span><span class="tag-chip">jpeg <button class="link-button" aria-label="移除 jpeg" type="button">×</button></span><span class="tag-chip">png <button class="link-button" aria-label="移除 png" type="button">×</button></span><span class="tag-chip">webp <button class="link-button" aria-label="移除 webp" type="button">×</button></span><span class="tag-chip badge-danger">exe · 安全风险，禁止开放</span><input class="input" style="width:150px;min-height:30px" placeholder="回车添加扩展名" aria-label="新增允许扩展名"></div><p class="field-error" style="margin-top:10px">exe 属于服务端硬黑名单，无法通过站点设置开放。</p></div></section>
    </div>`);
  }

  function renderAdminTags() {
    const tags = [['产品','liyang@example.com','Li Yang',24],['桌面端','liyang@example.com','Li Yang',9],['研发','wang@example.com','Wang',18],['发布','chen@example.com','Chen',6]];
    return adminShell('tags', `<div class="admin-content"><div class="admin-heading"><div><h2>跨属主标签管理</h2><p>搜索和维护全站标签。删除标签只解除笔记关联，不删除笔记。</p></div><button class="button button-primary" type="button" data-action="create-tag">${icon('plus', 16)}新增标签</button></div><form class="admin-filter" style="grid-template-columns:minmax(180px,1fr) minmax(180px,1fr) auto" data-form="admin-filter"><div class="field"><label class="field-label" for="tag-search">搜索标签名</label><input class="input" id="tag-search" type="search" placeholder="标签名模糊搜索"></div><div class="field"><label class="field-label" for="tag-owner">所属用户</label><input class="input" id="tag-owner" placeholder="邮箱或用户 PID"></div><div class="admin-filter-actions"><button class="button button-primary" type="submit">查询</button><button class="button" type="reset">重置</button></div></form><div class="selection-bar"><span>已选 2 个标签</span><button class="button button-small" type="button" data-action="clear-tag-selection">取消选择</button><button class="button button-small button-danger" type="button" data-action="bulk-delete-tags">批量删除</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th scope="col" style="width:42px"><input class="table-check" type="checkbox" checked aria-label="全选本页标签"></th><th scope="col">标签名</th><th scope="col">所属用户</th><th scope="col">使用次数</th><th scope="col">创建时间</th><th scope="col" style="text-align:right">操作</th></tr></thead><tbody>${tags.map((tag,index) => `<tr><td><input class="table-check" type="checkbox" ${index < 2 ? 'checked' : ''} aria-label="选择标签${tag[0]}"></td><td><span class="tag-chip"># ${tag[0]}</span></td><td><div class="table-user"><span class="table-avatar">${tag[2].slice(0,1)}</span><div><strong>${tag[2]}</strong><small>${tag[1]}</small></div></div></td><td>${tag[3]} 篇笔记</td><td>2026-11-${12 + index}</td><td><div class="table-actions"><button class="button button-small" type="button" data-action="rename-tag" data-tag="${tag[0]}">重命名</button><button class="icon-button small" type="button" data-action="delete-tag" data-tag="${tag[0]}" aria-label="删除标签${tag[0]}">${icon('trash', 15)}</button></div></td></tr>`).join('')}</tbody></table></div><div class="table-footer"><span>共 46 个标签 · 游标分页</span><div class="row"><button class="button button-small" disabled>上一页</button><button class="button button-small button-secondary" type="button" data-action="next-page">下一页</button></div></div></div>`);
  }

  function renderAdminAudit() {
    const logs = [
      ['2026-11-19 10:42:18','Li Yang','后台更新设置','admin_setting_update','mail','192.168.2.36','password=***; smtp.host=smtp.example.com'],
      ['2026-11-19 10:36:02','Chen','登录成功','login_success','—','192.168.2.58','client=desktop; platform=linux'],
      ['2026-11-19 09:58:44','Li Yang','后台调整配额','admin_user_quota_change','wang@example.com','192.168.2.36','quota=10737418240'],
      ['2026-11-19 09:42:11','匿名','分享密码校验失败','share_password_verify_fail','share=01J…','192.168.2.71','detail=***']
    ];
    return adminShell('audit', `<div class="admin-content"><div class="admin-heading"><div><h2>审计日志</h2><p>日志只读、不可删除。口令、令牌、密钥等敏感值在服务端与客户端双重脱敏。</p></div><span class="badge">只读</span></div><form class="admin-filter audit-filter" data-form="admin-filter"><div class="field"><label class="field-label" for="audit-user">操作人 PID</label><input class="input mono" id="audit-user" placeholder="用户 public_id"></div><div class="field"><label class="field-label" for="audit-action">动作</label><select class="select" id="audit-action"><option>全部动作</option><option>登录成功</option><option>后台更新设置</option><option>后台调整配额</option><option>SMTP 测试发信</option></select></div><div class="field"><label class="field-label" for="audit-from">起始时间（含）</label><input class="input" id="audit-from" type="datetime-local" value="2026-11-19T00:00"></div><div class="field"><label class="field-label" for="audit-to">结束时间（不含）</label><input class="input" id="audit-to" type="datetime-local" value="2026-11-20T00:00"></div><div class="admin-filter-actions"><button class="button button-primary" type="submit">查询</button><button class="button" type="reset">重置</button></div></form><div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">时间</th><th scope="col">操作人</th><th scope="col">动作</th><th scope="col">目标</th><th scope="col">来源 IP</th><th scope="col">详情（已脱敏）</th></tr></thead><tbody>${logs.map((log) => `<tr><td style="white-space:nowrap;font-variant-numeric:tabular-nums">${log[0]}</td><td>${log[1]}</td><td><span class="audit-action">${log[2]}<small>${log[3]}</small></span></td><td>${log[4]}</td><td class="mono">${log[5]}</td><td><div class="audit-detail">${log[6]}</div></td></tr>`).join('')}</tbody></table></div><div class="table-footer"><span>当前显示 4 条 · 游标分页</span><div class="row"><button class="button button-small" disabled>上一页</button><button class="button button-small button-secondary" type="button" data-action="next-page">下一页</button></div></div></div>`);
  }

  function shareTopbar() {
    return `<header class="share-topbar"><a class="share-brand" href="#/index" data-nav><span class="brand-mark" aria-hidden="true">L</span><span>Leonote</span></a><span class="badge badge-info">${icon('eye', 13)}链接分享 · 只读</span><div class="share-topbar-actions">${themeButton()}<button class="button button-secondary" type="button" data-action="print-share">${icon('print', 16)}打印 / 另存 PDF</button></div></header>`;
  }

  function shareArticle() {
    return `<article class="share-article single"><header class="share-article-header"><h1>自托管知识库的信息架构</h1><p>更新于 2026 年 11 月 19 日 10:36 · 由 Li Yang 分享</p></header><div class="share-note-content"><p>好的信息架构不是把内容分得更细，而是让每一份内容都有稳定的位置，同时保留跨主题重新发现的可能。</p><h2>笔记本：稳定的归属</h2><p>笔记本用于表达内容的主要上下文，例如工作、研究或个人项目。层级可以按需扩展，但日常使用中不宜让层级本身成为查找内容的唯一方式。</p><blockquote>组织是为了减少未来的查找成本，而不是为了展示分类能力。</blockquote><h2>标签：跨集合的关联</h2><p>标签用于连接不同笔记本中的相关内容。同一篇笔记可以同时属于“桌面端”“发布”和“待复核”等语义集合。</p><ul><li>使用少量、稳定、可复用的标签。</li><li>避免让标签重复笔记本已经表达的归属。</li><li>定期合并含义相同或长期未使用的标签。</li></ul><h2>搜索：最后也是最快的一层</h2><p>当标题与正文都可检索时，用户不必记住每篇笔记的精确位置。在线全文检索与离线本地搜索共同保证内容始终可发现。</p><pre><code>notebook = stable_context\ntag = cross_collection_relation\nsearch = direct_retrieval</code></pre><p>这三种方式相互补充，而不是互相替代。稳定的结构、克制的标签和可靠的搜索，共同构成长期可维护的知识系统。</p></div></article>`;
  }

  function renderShare() {
    return `<div class="share-page">${shareTopbar()}<main id="prototype-main" tabindex="-1">${shareArticle()}</main></div>`;
  }

  function renderShareNotebook() {
    return `<div class="share-page">${shareTopbar()}<main id="prototype-main" class="share-layout" tabindex="-1"><nav class="share-toc" aria-label="共享笔记本目录"><h2>团队知识库</h2><a class="active" href="#/share-notebook" data-nav>知识库使用约定</a><a href="#/share" data-nav>内容设计规范</a><a href="#/share" data-nav>写作与标签指南</a><a href="#/share" data-nav>同步与离线说明</a><a href="#/share" data-nav>分享与权限</a></nav><article class="share-article"><header class="share-article-header"><h1>知识库使用约定</h1><p>更新于 2026 年 11 月 18 日 16:20 · 只读共享</p></header><div class="share-note-content"><p>这份共享笔记本用于沉淀团队共同维护的工作约定。你可以通过左侧目录切换内容，页面不提供任何编辑控件。</p><h2>内容归属</h2><p>稳定、长期有效的文档放在对应主题笔记本中；临时讨论与会议记录进入收集箱，评审后再归档。</p><h2>命名与更新</h2><ul><li>标题应说明内容，而不是只写日期或“文档”。</li><li>重大修改在正文开头记录更新原因。</li><li>需要团队确认的内容使用“待评审”标签。</li></ul><h2>分享边界</h2><p>只读链接用于对外传阅，指定成员授权用于团队协作。收回共享笔记本授权后，单篇笔记已有的独立授权仍按自身记录生效。</p></div></article></main></div>`;
  }

  function renderShareGate(invalid) {
    return `<main id="prototype-main" class="share-gate" tabindex="-1"><section class="share-gate-card"><div class="share-gate-icon">${icon(invalid ? 'alert' : 'lock', 27)}</div><h1>${invalid ? '链接已失效' : '访问受保护的内容'}</h1><p>${invalid ? '该分享可能已过期、被收回或不存在。请联系分享者获取新的链接。' : '分享者为该链接设置了访问密码。验证通过后，本次访客会话可以查看只读内容。'}</p>${invalid ? `<a class="button button-primary button-wide" href="#/share-password" data-nav>返回密码门演示</a>` : `<form class="stack" data-form="share-password"><div class="field"><label class="field-label" for="share-password">访问密码</label><input class="input" id="share-password" type="password" placeholder="请输入访问密码" autocomplete="current-password" required><p class="field-hint">密码由分享者单独提供，不要使用你的 Leonote 登录密码。原型演示密码：leonote</p><p class="field-error" id="share-password-error" role="alert"></p></div><button class="button button-primary button-wide" type="submit">验证并查看 ${icon('arrowRight', 16)}</button></form>`}<div class="share-gate-footer"><a class="link-button" href="#/index" data-nav>Leonote · 自托管云笔记</a></div></section></main>`;
  }

  function renderHome() {
    const pageCards = routes.filter((route) => route.path !== '/index');
    return `<div class="prototype-home"><header class="home-header"><a class="home-brand" href="#/index"><span class="brand-mark" aria-hidden="true">L</span><span>Leonote</span></a><div class="home-header-actions"><button class="button button-secondary" type="button" data-action="open-directory">${icon('grid', 16)}全部 ${routes.length} 页</button>${themeButton()}</div></header><main id="prototype-main" tabindex="-1"><section class="home-hero"><div class="home-eyebrow">DESKTOP CLIENT · UI / UX REDESIGN</div><h1>让内容更近，<br>让工具退后一步。</h1><p>一套面向长期记录与知识整理的桌面客户端设计。统一导航、安静视觉、明确状态，保留完整离线能力与所有既有功能。</p><div class="home-hero-actions"><a class="button button-primary" href="#/workspace" data-nav>进入笔记工作台 ${icon('arrowRight', 16)}</a><button class="button button-secondary" type="button" data-action="open-directory">逐页审阅原型</button></div></section><section class="home-principles" aria-label="设计原则"><article class="principle"><span>01 / CONTENT FIRST</span><h3>内容优先</h3><p>暖纸白背景、紧凑层级与克制色彩，把视觉注意力留给正文和当前任务。</p></article><article class="principle"><span>02 / CLEAR STATE</span><h3>状态可信</h3><p>本地保存、云端同步、离线和冲突分别表达，每种异常都有明确恢复路径。</p></article><article class="principle"><span>03 / ONE SYSTEM</span><h3>跨模块一致</h3><p>笔记、Todo、导图、设置与后台共享导航、组件、图标和亮暗主题。</p></article></section><section class="home-pages"><div class="row" style="margin-bottom:18px"><h2 style="margin:0;flex:1">页面地图</h2><span class="muted">${pageCards.length} 个页面与关键状态</span></div><div class="home-page-grid">${pageCards.map((route) => `<a class="home-page-card" href="#${route.path}" data-nav>${icon(route.icon, 20)}<div><strong>${route.title}</strong><small>${route.description}</small></div></a>`).join('')}</div></section></main></div>`;
  }

  function render(path, state) {
    switch (path) {
      case '/server': return renderServer();
      case '/login': return renderLogin(state);
      case '/register': return renderRegister();
      case '/forgot': return renderForgot(state);
      case '/workspace': return renderWorkspace(state, false);
      case '/markdown': state.editorMode = 'markdown'; return renderWorkspace(state, false);
      case '/shared': return renderWorkspace(state, true);
      case '/search': return renderSearch();
      case '/trash': return renderTrash();
      case '/todos': return renderTodos(state);
      case '/mindmaps': return renderMindmaps();
      case '/mindmap-editor': return renderMindmapEditor(state);
      case '/import': return renderImport(state);
      case '/preferences': return renderPreferences();
      case '/preferences-editor': return renderEditorPreferences();
      case '/desktop': return renderDesktopSettings();
      case '/account': return renderAccount();
      case '/admin/users': return renderAdminUsers();
      case '/admin/settings': return renderAdminSettings();
      case '/admin/tags': return renderAdminTags();
      case '/admin/audit': return renderAdminAudit();
      case '/share': return renderShare();
      case '/share-notebook': return renderShareNotebook();
      case '/share-password': return renderShareGate(false);
      case '/share-invalid': return renderShareGate(true);
      case '/index':
      default: return renderHome();
    }
  }

  window.PrototypePages = { render, routeGroups, routes, notes, sharedNotes };
})();

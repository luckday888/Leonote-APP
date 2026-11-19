/* 原型交互：hash 导航、主题、弹窗、菜单和演示状态；不包含业务 IPC、网络请求或真实持久化 */
(function () {
  const icon = window.icon;
  const pages = window.PrototypePages;
  const app = document.getElementById('app');
  const overlayRoot = document.getElementById('overlay-root');
  const toastRoot = document.getElementById('toast-root');
  const directory = document.getElementById('prototype-directory');
  const directoryContent = document.getElementById('directory-content');

  const state = {
    selectedNoteId: 'product',
    editorMode: 'rich',
    completedTodos: [],
    importStep: 1,
    selectedMindNode: '',
    mindmapTitle: '桌面客户端 2.0',
    showCaptcha: false,
    forgotStep: 1,
    themePreference: 'light',
    zoom: 100,
    mdViewMode: 'split',
    mdSplit: 50,
    noteListView: 'summary',
    writingMode: false,
    mindmapPanelOpen: true,
    mindmapPanelTab: 'nodeStyle',
    mindmapView: 'canvas',
    showMinimap: false,
    showMindmapSearch: false,
    demonstrate: false,
    painterActive: false,
    mindmapReadonly: false
  };

  let currentPath = '';
  let activeDropdown = null;
  let saveTimer = 0;

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  }

  function getPath() {
    const raw = window.location.hash.slice(1) || '/index';
    return raw.split('?')[0] || '/index';
  }

  function navigate(path) {
    closeDropdown();
    if (getPath() === path) {
      renderPage(true);
    } else {
      window.location.hash = path;
    }
  }

  function renderPage(focusMain) {
    const path = getPath();
    if (path === '/workspace' && currentPath !== '/workspace' && currentPath !== '/markdown') {
      state.editorMode = 'rich';
      if (!pages.notes.some((note) => note.id === state.selectedNoteId)) state.selectedNoteId = 'product';
    }
    if (path === '/shared' && !pages.sharedNotes.some((note) => note.id === state.selectedNoteId)) {
      state.selectedNoteId = pages.sharedNotes[0].id;
    }
    closeOverlays();
    app.innerHTML = pages.render(path, state);
    currentPath = path;
    document.title = `${pages.routes.find((route) => route.path === path)?.title || '客户端重设计原型'} · Leonote`;
    renderDirectory();
    syncThemeControls();
    syncWritingMode();
    syncMarkdownSplit();
    if (focusMain) {
      const main = document.getElementById('prototype-main');
      if (main) main.focus({ preventScroll: true });
    }
  }

  function renderDirectory() {
    directoryContent.innerHTML = pages.routeGroups.map((group) => `
      <section class="directory-group">
        <h3>${group.title}</h3>
        ${group.routes.map((route) => `
          <a class="directory-link ${currentPath === route.path ? 'active' : ''}" href="#${route.path}" data-nav ${currentPath === route.path ? 'aria-current="page"' : ''}>
            <span class="directory-link-icon">${icon(route.icon, 17)}</span>
            <span class="directory-link-text"><strong>${route.title}</strong><small>${route.description}</small></span>
            ${icon('chevronRight', 14)}
          </a>`).join('')}
      </section>`).join('');
  }

  function openDirectory() {
    closeDropdown();
    renderDirectory();
    if (!directory.open) directory.showModal();
  }

  function closeOverlays() {
    closeDropdown();
    overlayRoot.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
    if (directory.open) directory.close();
  }

  function applyTheme(preference) {
    state.themePreference = preference;
    const resolved = preference === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : preference;
    document.documentElement.dataset.theme = resolved;
    syncThemeControls();
  }

  function syncThemeControls() {
    const dark = document.documentElement.dataset.theme === 'dark';
    document.querySelectorAll('[data-action="toggle-theme"].icon-button').forEach((button) => {
      button.innerHTML = icon(dark ? 'moon' : 'sun', 18);
      button.setAttribute('aria-label', dark ? '切换到浅色主题' : '切换到深色主题');
    });
    document.querySelectorAll('[data-theme-value]').forEach((button) => {
      const active = button.dataset.themeValue === state.themePreference;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function setMarkdownSplit(container, percent) {
    const pct = Math.max(20, Math.min(80, Math.round(percent)));
    state.mdSplit = pct;
    container.style.gridTemplateColumns = `minmax(0,${pct}fr) 5px minmax(0,${100 - pct}fr)`;
    const divider = container.querySelector('[data-md-divider]');
    if (divider) divider.setAttribute('aria-valuenow', String(pct));
  }

  function syncMarkdownSplit() {
    const workspace = document.querySelector('.markdown-workspace.mode-split');
    if (workspace && state.mdSplit !== 50) setMarkdownSplit(workspace, state.mdSplit);
  }

  function syncWritingMode() {
    const shell = document.querySelector('[data-app-shell]');
    if (!shell) return;
    const active = state.writingMode && ['/workspace', '/markdown', '/shared'].includes(currentPath);
    shell.classList.toggle('writing-mode', active);
    const button = shell.querySelector('[data-action="toggle-writing"]');
    if (button) {
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', active ? '退出写作模式' : '写作模式');
      button.title = active ? '退出写作模式' : '写作模式';
    }
    if (!active) return;
    let hotzone = shell.querySelector('.writing-hotzone');
    if (!hotzone) {
      hotzone = document.createElement('div');
      hotzone.className = 'writing-hotzone';
      hotzone.setAttribute('aria-hidden', 'true');
      shell.appendChild(hotzone);
      hotzone.addEventListener('mouseenter', () => shell.classList.add('writing-peek'));
      hotzone.addEventListener('mouseleave', () => window.setTimeout(() => {
        const list = shell.querySelector('.note-list-panel');
        if (!list || !list.matches(':hover')) shell.classList.remove('writing-peek');
      }, 180));
      const list = shell.querySelector('.note-list-panel');
      if (list) list.addEventListener('mouseleave', () => shell.classList.remove('writing-peek'));
    }
  }

  function toast(message, type) {
    const element = document.createElement('div');
    element.className = `toast ${type === 'error' ? 'error' : ''}`;
    element.setAttribute('role', 'status');
    element.innerHTML = `${icon(type === 'error' ? 'alert' : 'check', 17)}<span></span>`;
    element.querySelector('span').textContent = message;
    toastRoot.appendChild(element);
    window.setTimeout(() => element.remove(), 4000);
  }

  function openModal(options) {
    closeDropdown();
    const previousFocus = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = `modal ${options.wide ? 'modal-wide' : ''} ${options.sheet ? 'modal-sheet' : ''}`;
    dialog.setAttribute('aria-labelledby', `modal-title-${Date.now()}`);
    const titleId = dialog.getAttribute('aria-labelledby');
    dialog.innerHTML = `
      <div class="modal-head">
        <div class="modal-head-text"><h2 id="${titleId}">${options.title}</h2>${options.subtitle ? `<p>${options.subtitle}</p>` : ''}</div>
        <button class="icon-button" type="button" data-close-dialog aria-label="关闭对话框">${icon('close', 18)}</button>
      </div>
      <div class="modal-body">${options.body || ''}</div>
      ${options.footer === null ? '' : `<div class="modal-footer">${options.footer || '<button class="button button-primary" type="button" data-close-dialog>完成</button>'}</div>`}`;
    const close = () => {
      if (dialog.open) dialog.close();
    };
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      if (!inside) close();
    });
    overlayRoot.appendChild(dialog);
    dialog.showModal();
    const autofocus = dialog.querySelector('[autofocus], input:not([type="hidden"]), textarea, select');
    if (autofocus) autofocus.focus();
    return { dialog, close };
  }

  function formModal(options) {
    const formId = `prototype-form-${Date.now()}`;
    const modal = openModal({
      title: options.title,
      subtitle: options.subtitle,
      wide: options.wide,
      body: `<form class="modal-form" id="${formId}">${options.body}</form>`,
      footer: `<button class="button" type="button" data-close-dialog>取消</button><button class="button ${options.danger ? 'button-danger-solid' : 'button-primary'}" type="submit" form="${formId}">${options.confirmText || '保存'}</button>`
    });
    const form = modal.dialog.querySelector('form');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      options.onSubmit(form, modal.close, modal.dialog);
    });
    return modal;
  }

  function confirmDialog(options) {
    return formModal({
      title: options.title,
      subtitle: options.subtitle,
      body: `<div class="modal-warning ${options.danger ? 'modal-danger' : ''}">${icon('alert', 18)}<span>${options.message}</span></div>${options.body || ''}<input type="hidden" aria-hidden="true">`,
      confirmText: options.confirmText || '确认',
      danger: options.danger,
      onSubmit: (form, close) => {
        close();
        if (options.onConfirm) options.onConfirm(form);
      }
    });
  }

  function closeDropdown(restoreFocus) {
    if (!activeDropdown) return;
    const current = activeDropdown;
    activeDropdown = null;
    current.element.remove();
    current.trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus && current.trigger.isConnected) current.trigger.focus();
  }

  function openDropdown(trigger, items) {
    closeDropdown();
    const element = document.createElement('div');
    element.className = 'dropdown';
    element.setAttribute('aria-label', trigger.getAttribute('aria-label') || '操作菜单');
    items.forEach((item) => {
      if (item.separator) {
        const separator = document.createElement('div');
        separator.className = 'dropdown-separator';
        element.appendChild(separator);
        return;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `dropdown-item ${item.danger ? 'danger' : ''}`;
      button.innerHTML = `${item.icon ? icon(item.icon, 16) : ''}<span>${item.label}</span>`;
      if (item.disabled) button.disabled = true;
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        closeDropdown(true);
        item.onSelect();
      });
      element.appendChild(button);
    });
    document.body.appendChild(element);
    const rect = trigger.getBoundingClientRect();
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
    const top = rect.bottom + height + 8 > window.innerHeight ? Math.max(8, rect.top - height - 6) : rect.bottom + 6;
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    trigger.setAttribute('aria-expanded', 'true');
    activeDropdown = { element, trigger };
    element.querySelector('button:not(:disabled)')?.focus();
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch (ignored) { copied = false; }
      textarea.remove();
      return copied;
    }
  }

  function openNewNote() {
    formModal({
      title: '新建笔记', subtitle: '创建后立即进入编辑器，内容优先保存到本机。',
      body: `<div class="field"><label class="field-label" for="new-note-title">标题（可留空）</label><input class="input" id="new-note-title" placeholder="无标题" autofocus></div><div class="field"><label class="field-label" for="new-note-book">目标笔记本</label><select class="select" id="new-note-book"><option>收集箱</option><option>工作</option><option>产品 / 桌面客户端</option></select></div><div class="field"><label class="field-label" for="new-note-type">编辑器</label><select class="select" id="new-note-type"><option value="rich">富文本</option><option value="markdown">Markdown</option></select></div>`,
      confirmText: '创建并编辑',
      onSubmit: (form, close) => {
        state.editorMode = form.querySelector('#new-note-type').value;
        close();
        navigate(state.editorMode === 'markdown' ? '/markdown' : '/workspace');
        toast('笔记已创建，标题可留空');
      }
    });
  }

  function openNewTodo(title) {
    formModal({
      title: title ? '编辑 Todo 事项' : '新建 Todo 事项', subtitle: '待办事项离线也可创建和编辑。',
      body: `<div class="field"><label class="field-label" for="todo-title">标题<span class="required">*</span></label><input class="input" id="todo-title" value="${title || ''}" placeholder="输入事项标题" required autofocus></div><div class="field"><label class="field-label" for="todo-note">备注</label><textarea class="textarea" id="todo-note" placeholder="补充说明（可选）">${title ? '确认所有页面、关键状态与交互路径。' : ''}</textarea></div><div class="field"><label class="field-label" for="todo-folder">所属文件夹</label><select class="select" id="todo-folder"><option>工作 / 桌面客户端</option><option>工作</option><option>个人</option><option>未分类</option></select></div><div class="row"><div class="field" style="flex:1"><label class="field-label" for="todo-due">截止时间</label><input class="input" id="todo-due" type="datetime-local" value="2026-11-19T14:00"></div><div class="field" style="flex:1"><label class="field-label" for="todo-priority">优先级</label><select class="select" id="todo-priority"><option>高优先级</option><option>中优先级</option><option>低优先级</option><option>无优先级</option></select></div></div><div class="field"><label class="field-label" for="todo-sort">排序值（相同时越小越靠前）</label><input class="input" id="todo-sort" type="number" value="0" step="1"></div><label class="checkbox-row"><input type="checkbox" id="todo-done"><span>已完成</span></label>`,
      confirmText: title ? '保存事项' : '创建事项',
      onSubmit: (form, close) => { close(); toast(title ? '事项已保存到本地' : '事项已创建并加入待办'); }
    });
  }

  function noteById(id) {
    return [...pages.notes, ...pages.sharedNotes].find((note) => note.id === id) || pages.notes[0];
  }

  function openNoteToc() {
    openModal({
      title: '笔记目录', subtitle: '标题随编辑实时更新，点击可跳转到对应位置。',
      body: `<nav class="stack" aria-label="笔记标题目录"><button class="nav-item" type="button" data-action="note-toc-jump">Leonote 2.0 产品体验走查</button><button class="nav-item" style="padding-left:24px" type="button" data-action="note-toc-jump">本轮设计重点</button><button class="nav-item" style="padding-left:24px" type="button" data-action="note-toc-jump">工作台走查</button><button class="nav-item" style="padding-left:36px" type="button" data-action="note-toc-jump">待确认</button></nav>`
    });
  }

  function openNoteInfo(noteId) {
    const note = noteById(noteId || state.selectedNoteId);
    openModal({
      title: '笔记信息', subtitle: note.title || '无标题',
      body: `<div class="data-list"><div class="data-list-row"><div class="data-list-main"><strong>创建时间</strong><p>2026-11-12 09:24:18（本地时区）</p></div></div><div class="data-list-row"><div class="data-list-main"><strong>更新时间</strong><p>2026-11-19 ${note.time}（本地时区）</p></div></div><div class="data-list-row"><div class="data-list-main"><strong>内容类型</strong><p>${state.editorMode === 'markdown' ? 'Markdown' : '富文本 HTML'} · 当前版本 18</p></div></div><div class="data-list-row"><div class="data-list-main"><strong>所属笔记本</strong><p>${note.notebook}</p></div></div><div class="data-list-row"><div class="data-list-main"><strong>统计</strong><p>${note.words} 字 · 本地缓存可用 · 云端已同步</p></div></div></div>`
    });
  }

  function openNoteDestination(mode, note) {
    formModal({
      title: `${mode === 'copy' ? '复制' : '移动'}笔记到笔记本`, subtitle: note.title || '无标题',
      body: `<div class="field"><label class="field-label" for="note-destination">目标笔记本</label><select class="select" id="note-destination"><option>收集箱</option><option>工作 / 版本发布</option><option>产品 / 桌面客户端</option><option>研究 / 知识管理</option></select><p class="field-hint">${mode === 'copy' ? '副本保留正文、原始类型和全部标签，标题自动追加“副本”。' : '移动后源笔记本与目标笔记本计数会立即更新。'}</p></div>`,
      confirmText: mode === 'copy' ? '创建副本' : '移动',
      onSubmit: (form, close) => { close(); toast(mode === 'copy' ? '已复制到目标笔记本' : '已移动到目标笔记本'); }
    });
  }

  function openSingleNoteExport(note) {
    formModal({
      title: `导出「${note.title || '无标题'}」`,
      body: `<div class="field"><span class="field-label">选择导出格式</span><label class="radio-row"><input type="radio" name="single-export" checked><span>Markdown (.md)</span></label><label class="radio-row"><input type="radio" name="single-export"><span>HTML (.html)</span></label><label class="radio-row"><input type="radio" name="single-export"><span>PDF (.pdf)</span></label></div>`,
      confirmText: '选择保存位置',
      onSubmit: (form, close) => { close(); toast('单篇笔记导出已准备'); }
    });
  }

  function openNoteListMenu(trigger, noteId) {
    const note = noteById(noteId);
    openDropdown(trigger, [
      { label: '打开笔记', icon: 'notes', onSelect: () => { state.selectedNoteId = note.id; renderPage(false); } },
      { label: '移动到笔记本…', icon: 'folder', onSelect: () => openNoteDestination('move', note) },
      { label: '复制到笔记本…', icon: 'copy', onSelect: () => openNoteDestination('copy', note) },
      { separator: true },
      { label: '导出 Markdown / HTML / PDF', icon: 'download', onSelect: () => openSingleNoteExport(note) },
      { label: '分享…', icon: 'share', onSelect: () => openShareDialog('note', note.title || '无标题') },
      { separator: true },
      { label: '移入回收站', icon: 'trash', danger: true, onSelect: () => confirmDialog({ title: '移入回收站', message: `确定将「${note.title || '无标题'}」移入回收站吗？可在回收站中还原。`, confirmText: '移入回收站', danger: true, onConfirm: () => toast('笔记已移入回收站') }) }
    ]);
  }

  function openRichTool(tool, label) {
    if (tool === 'searchreplace') {
      formModal({
        title: '查找替换',
        body: `<div class="field"><label class="field-label" for="rich-find">查找内容</label><input class="input" id="rich-find" value="同步" autofocus></div><div class="field"><label class="field-label" for="rich-replace">替换为</label><input class="input" id="rich-replace" placeholder="输入替换内容"></div><div class="row wrap"><label class="checkbox-row"><input type="checkbox"><span>区分大小写</span></label><label class="checkbox-row"><input type="checkbox"><span>全字匹配</span></label></div>`,
        confirmText: '查找下一个',
        onSubmit: (form, close) => { close(); toast('已定位第 1 / 3 个匹配项，可继续替换或全部替换'); }
      });
      return;
    }
    if (tool === 'help') {
      openModal({
        title: '编辑器帮助', subtitle: '快捷键与键盘导航',
        body: `<div class="table-wrap"><table class="data-table" style="min-width:0"><tbody>${[['保存','Ctrl / ⌘ + S'],['撤销','Ctrl / ⌘ + Z'],['重做','Ctrl / ⌘ + Y'],['加粗','Ctrl / ⌘ + B'],['斜体','Ctrl / ⌘ + I'],['下划线','Ctrl / ⌘ + U'],['插入链接','Ctrl / ⌘ + K'],['工具栏导航','Tab / Shift + Tab'],['关闭浮层','Esc']].map((row) => `<tr><td>${row[0]}</td><td><span class="kbd">${row[1]}</span></td></tr>`).join('')}</tbody></table></div>`
      });
      return;
    }
    if (tool === 'charmap') {
      openModal({
        title: '插入特殊字符',
        body: `<div class="toolbar-config">${['©','®','™','±','×','÷','≈','≠','≤','≥','∞','→','←','↔','★','☆','✓','✗','§','¶','•','…','—','–','α','β','γ','π','Ω','µ'].map((char) => `<button class="button button-secondary" style="min-width:42px" type="button" data-action="insert-special-char" data-char="${char}" aria-label="插入${char}">${char}</button>`).join('')}</div>`
      });
      return;
    }
    if (tool === 'preview') {
      openModal({ title: '笔记预览', wide: true, body: `<article class="share-note-content"><h2>${escapeHtml(noteById(state.selectedNoteId).title || '无标题')}</h2><p>这里使用与分享只读页一致的正文排版，预览当前编辑内容。</p><blockquote>预览不会修改笔记，也不会绕过正文安全净化。</blockquote></article>` });
      return;
    }
    toast(`${label}已执行`);
  }

  function openShareDialog(target, name) {
    const notebook = target === 'notebook';
    openModal({
      title: notebook ? '分享笔记本' : '分享笔记', subtitle: name || 'Leonote 2.0 产品体验走查', wide: true,
      body: `<section class="share-dialog-section"><div class="row"><div style="flex:1"><h3>链接分享</h3><p>任何获得链接的人都可按设置访问只读内容。</p></div><label class="switch"><input type="checkbox" checked data-share-toggle aria-label="启用链接分享"><span class="switch-track"></span></label></div><div class="input-with-action"><input class="input mono" id="share-url" readonly value="https://notes.example.com/s/01JBR8K4M7FQ3N6P9X2TD5H8VA" aria-label="分享链接"><button class="button button-secondary" type="button" data-action="copy-share">${icon('copy', 15)}复制</button></div><div class="row" style="margin-top:12px"><div class="field" style="flex:1"><label class="field-label" for="share-expire">过期时间</label><select class="select" id="share-expire"><option>7 天后</option><option>24 小时后</option><option>30 天后</option><option>永不过期</option></select></div><div class="field" style="flex:1"><label class="field-label" for="share-password-setting">访问密码</label><input class="input" id="share-password-setting" type="password" placeholder="可选，留空不设置" autocomplete="new-password"></div></div><div class="row" style="margin-top:12px"><button class="link-button" type="button" data-action="regenerate-share">重新生成链接</button><span class="muted">重新生成后旧链接立即失效</span><button class="link-button danger-text" type="button" data-action="revoke-share" style="margin-left:auto">吊销分享</button></div></section><section class="share-dialog-section"><h3>指定成员</h3><p>按账号授权，只读或可编辑。笔记本权限与单篇权限并存时取较高权限。</p><div class="input-with-action"><input class="input" type="email" placeholder="成员邮箱" aria-label="成员邮箱"><select class="select" aria-label="成员权限" style="width:112px"><option>只读</option><option>可编辑</option></select><button class="button button-secondary" type="button" data-action="add-share-member">添加</button></div><div style="margin-top:10px"><div class="share-member"><span class="table-avatar">CH</span><div class="share-member-info"><strong>Chen</strong><small>chen@example.com</small></div><span class="badge badge-success">可编辑</span><button class="icon-button small" type="button" data-action="remove-share-member" aria-label="收回 Chen 的分享权限">${icon('close', 14)}</button></div><div class="share-member"><span class="table-avatar">WA</span><div class="share-member-info"><strong>Wang</strong><small>wang@example.com</small></div><span class="badge">只读</span><button class="icon-button small" type="button" data-action="remove-share-member" aria-label="收回 Wang 的分享权限">${icon('close', 14)}</button></div></div></section>`,
      footer: `<span class="muted" style="margin-right:auto;font-size:12px">变更将立即同步到其他设备</span><button class="button button-primary" type="button" data-close-dialog>完成</button>`
    });
  }

  function openHistory() {
    openModal({
      title: '历史版本', subtitle: '每次正文保存都会生成版本；回滚也会保留为新版本。', sheet: true,
      body: `<div class="history-layout"><div class="history-list"><button class="history-item active" type="button"><strong>版本 18 · 当前</strong><small>今天 10:42 · Li Yang</small></button><button class="history-item" type="button" data-action="history-version"><strong>版本 17</strong><small>今天 09:18 · Li Yang</small></button><button class="history-item" type="button" data-action="history-version"><strong>版本 16</strong><small>昨天 16:32 · Chen</small></button><button class="history-item" type="button" data-action="history-version"><strong>版本 15</strong><small>11 月 16 日 · Li Yang</small></button></div><div class="history-preview"><span class="badge badge-accent">版本 18 · 当前版本</span><h3 style="margin-top:16px">Leonote 2.0 产品体验走查</h3><p>这次重设计的目标不是增加视觉元素，而是让每一条主路径更短、更明确。</p><div class="divider"></div><h3>本轮设计重点</h3><p>统一模块导航，保留三栏工作区，让保存、同步、离线与冲突都有明确反馈。</p></div></div>`,
      footer: `<button class="button button-secondary" type="button" data-close-dialog>关闭</button><button class="button button-primary" type="button" data-action="rollback-history">${icon('undo', 15)}回滚到此版本</button>`
    });
  }

  function openConflict() {
    openModal({
      title: '解决同步冲突', subtitle: '本地与服务器基于同一版本产生了不同修改，系统不会静默覆盖任何一方。', wide: true,
      body: `<div class="modal-warning">${icon('alert', 18)}<span>当前笔记：Leonote 2.0 产品体验走查。默认建议保留本地副本，再手动合并。</span></div><div class="conflict-grid" style="margin-top:16px"><section class="conflict-version"><h3>服务器版本 · 版本 19</h3><p>更新于今天 10:45 · Chen</p><div class="divider"></div><p>这次重设计聚焦统一导航、清晰状态和内容优先。新增“跨模块一致性”走查项。</p></section><section class="conflict-version"><h3>我的本地版本 · 基于版本 18</h3><p>本地修改于今天 10:46 · 尚未上传</p><div class="divider"></div><p>这次重设计的目标不是增加视觉元素，而是让每一条主路径更短、更明确。补充了 Markdown 双栏预览说明。</p></section></div>`,
      footer: `<button class="button" type="button" data-action="discard-conflict">放弃本地修改</button><button class="button button-secondary" type="button" data-action="copy-conflict">${icon('copy', 14)}复制本地内容</button><button class="button button-primary" type="button" data-action="keep-conflict-copy">保留冲突副本</button>`
    });
  }

  function openExport(notebookName) {
    formModal({
      title: '批量导出当前笔记本', subtitle: `${notebookName || '产品 / 桌面客户端'} · 9 篇笔记`,
      body: `<div class="field"><span class="field-label">导出格式</span><label class="radio-row"><input type="radio" name="export-format" checked><span><strong style="display:block;color:var(--text-primary)">Markdown ZIP</strong><small class="muted">包含笔记、元数据与 assets/ 附件目录</small></span></label><label class="radio-row"><input type="radio" name="export-format"><span><strong style="display:block;color:var(--text-primary)">HTML ZIP</strong><small class="muted">保留正文排版，引用改写为包内相对路径</small></span></label><label class="radio-row"><input type="radio" name="export-format"><span><strong style="display:block;color:var(--text-primary)">PDF ZIP</strong><small class="muted">由后台任务生成，完成后自动保存</small></span></label></div><div class="retention-note" style="margin:0">${icon('info', 17)}<span>仅包含你有权访问的文件。大批量导出受站点导出上限约束。</span></div>`,
      confirmText: '选择保存位置',
      onSubmit: (form, close) => { close(); toast('导出任务已创建，将在完成后提示保存'); }
    });
  }

  function openTags() {
    formModal({
      title: '编辑笔记标签', subtitle: '标签用于跨笔记本筛选，删除标签不会删除笔记。',
      body: `<div class="field"><span class="field-label">选择标签</span>${['产品','桌面端','研究','发布','待评审'].map((tag,index) => `<label class="checkbox-row"><input type="checkbox" ${index < 2 ? 'checked' : ''}><span># ${tag}</span></label>`).join('')}</div><div class="field"><label class="field-label" for="new-tag">新建标签</label><div class="input-with-action"><input class="input" id="new-tag" placeholder="输入新标签名"><button class="button button-secondary" type="button" data-action="create-inline-tag">添加</button></div></div>`,
      confirmText: '保存标签',
      onSubmit: (form, close) => { close(); toast('笔记标签已更新'); }
    });
  }

  function openMindmapNodeEditor() {
    const current = state.selectedMindNode || '桌面客户端 2.0';
    formModal({
      title: '编辑节点',
      body: `<div class="field"><label class="field-label" for="edit-node-text">节点文本</label><input class="input" id="edit-node-text" value="${escapeHtml(current)}" required autofocus></div><div class="field"><label class="field-label" for="edit-node-note">节点备注</label><textarea class="textarea" id="edit-node-note" placeholder="补充说明"></textarea></div>`,
      onSubmit: (form, close) => {
        const value = form.querySelector('#edit-node-text').value.trim();
        const selected = document.querySelector('.mindmap-node.selected');
        if (selected && value) selected.textContent = value;
        const inspector = document.getElementById('node-text');
        if (inspector) inspector.value = value;
        state.selectedMindNode = value;
        close();
        toast('节点已更新，等待保存');
      }
    });
  }

  function openAccountDelete() {
    const modal = formModal({
      title: '永久注销账号', subtitle: '这是最高风险操作，请确认你理解其后果。', danger: true, confirmText: '继续永久注销',
      body: `<div class="modal-warning modal-danger">${icon('alert', 18)}<span>账号、全部笔记、附件、标签、Todo、思维导图和分享将立即物理删除，无法恢复。此操作不是移入回收站。</span></div><div class="field"><label class="field-label" for="delete-password">当前密码</label><input class="input" id="delete-password" type="password" autocomplete="current-password" required></div><div class="field"><label class="field-label" for="delete-confirm">输入“注销账号”以确认</label><input class="input" id="delete-confirm" autocomplete="off" required></div>`,
      onSubmit: (form, close) => {
        if (form.querySelector('#delete-confirm').value !== '注销账号') {
          toast('请输入“注销账号”完成确认', 'error');
          return;
        }
        close();
        confirmDialog({ title: '最后确认：永久删除全部数据', message: '删除后账号无法登录，数据不可通过任何接口恢复，分享给他人的内容同步失效。', confirmText: '永久删除全部数据', danger: true, onConfirm: () => toast('原型仅演示确认流程，未删除任何数据') });
      }
    });
    const submit = modal.dialog.querySelector('[type="submit"]');
    const confirmation = modal.dialog.querySelector('#delete-confirm');
    submit.disabled = true;
    confirmation.addEventListener('input', () => { submit.disabled = confirmation.value !== '注销账号'; });
  }

  function openUserDelete(email) {
    const modal = formModal({
      title: '物理删除用户', subtitle: email, danger: true, confirmText: '永久删除用户',
      body: `<div class="modal-warning modal-danger">${icon('alert', 18)}<span>将立即永久删除该用户的笔记、笔记本、标签、附件、分享授权与登录会话，操作不可撤销。</span></div><div class="field"><label class="field-label" for="delete-user-email">请输入完整邮箱 ${email} 以确认</label><input class="input mono" id="delete-user-email" autocomplete="off" required></div>`,
      onSubmit: (form, close) => { close(); toast('原型仅演示删除确认，未修改用户数据'); }
    });
    const submit = modal.dialog.querySelector('[type="submit"]');
    const input = modal.dialog.querySelector('#delete-user-email');
    submit.disabled = true;
    input.addEventListener('input', () => { submit.disabled = input.value.trim() !== email; });
  }

  function openTotpDemo() {
    openModal({
      title: '双重验证与恢复码', subtitle: '原型展示首次启用时的确认与恢复码步骤。',
      body: `<div class="stack"><div class="auth-inline-status">当前账号已启用 TOTP。真实密钥和已有恢复码不会再次回显。</div><div><h3 style="margin-bottom:8px">1. 使用验证器扫描二维码</h3><p class="muted">也可复制手动密钥，再输入验证器生成的 6 位动态码完成绑定。</p></div><div><h3 style="margin-bottom:8px">2. 一次性保存恢复码</h3><div class="modal-warning">${icon('alert', 17)}<span>以下仅为原型示例。恢复码只在首次确认启用时展示，每个只能使用一次。</span></div><div class="recovery-grid" style="margin-top:12px">${['ABCD-EFGH','JKLM-NPQR','STUV-WXYZ','2ABC-3DEF','4GHI-5JKL','6MNO-7PQR','8STU-9VWX','A2B3-C4D5'].map((code) => `<code>${code}</code>`).join('')}</div></div></div>`,
      footer: `<button class="button button-secondary" type="button" data-action="copy-recovery">${icon('copy', 14)}复制示例恢复码</button><button class="button button-primary" type="button" data-close-dialog>保存完成</button>`
    });
  }

  function openManageTags() {
    openModal({
      title: '管理标签', subtitle: '重命名会同步到所有关联笔记；删除标签不会删除笔记。',
      body: `<div class="input-with-action" style="margin-bottom:16px"><input class="input" id="workspace-new-tag" placeholder="新建标签名" aria-label="新建标签名"><button class="button button-secondary" type="button" data-action="create-inline-tag">${icon('plus', 14)}新建</button></div><div class="data-list">${[['产品',24],['桌面端',9],['研究',18],['发布',6]].map((tag) => `<div class="data-list-row"><div class="data-list-icon">${icon('tag', 17)}</div><div class="data-list-main"><strong># ${tag[0]}</strong><p>${tag[1]} 篇笔记</p></div><div class="data-list-actions"><button class="button button-small" type="button" data-action="rename-workspace-tag" data-tag="${tag[0]}">重命名</button><button class="icon-button small" type="button" data-action="delete-workspace-tag" data-tag="${tag[0]}" aria-label="删除标签${tag[0]}">${icon('trash', 14)}</button></div></div>`).join('')}</div>`,
      footer: `<button class="button button-primary" type="button" data-close-dialog>完成</button>`
    });
  }

  function openShareLink() {
    formModal({
      title: '打开分享链接', subtitle: '粘贴当前服务器下的 Leonote 笔记或笔记本分享链接。',
      body: `<div class="field"><label class="field-label" for="share-link-input">分享链接</label><input class="input mono" id="share-link-input" type="url" value="https://notes.example.com/s/01JBR8K4M7FQ3N6P9X2TD5H8VA" required autofocus></div><p class="field-hint">匿名分享视图与账号会话隔离，不会把登录凭据用于访客访问。</p>`,
      confirmText: '打开只读视图',
      onSubmit: (form, close) => { close(); navigate('/share'); }
    });
  }

  function openSmtpTest() {
    formModal({
      title: 'SMTP 测试发信', subtitle: '使用当前已保存的配置发送真实测试邮件，不包含未保存修改。',
      body: `<div class="field"><label class="field-label" for="smtp-test-address">收件邮箱</label><input class="input" id="smtp-test-address" type="email" value="liyang@example.com" required autofocus></div><p class="field-hint">测试发信每位管理员每小时最多 5 次。失败会区分 DNS、认证与超时原因。</p>`,
      confirmText: '发送测试邮件',
      onSubmit: (form, close) => { close(); toast('原型演示：测试邮件请求已提交'); }
    });
  }

  function openMindmapShortcuts() {
    const rows = [
      ['插入下级节点','Tab / Insert'],['插入同级节点','Enter'],['插入父节点','Shift + Tab'],
      ['上移节点','Ctrl + ↑'],['下移节点','Ctrl + ↓'],['插入概要','Ctrl + G'],
      ['展开 / 收起节点','/'],['删除节点','Delete / Backspace'],['仅删除当前节点','Shift + Backspace'],
      ['复制节点','Ctrl + C'],['剪切节点','Ctrl + X'],['粘贴节点','Ctrl + V'],['编辑节点','F2'],
      ['文本换行','Shift + Enter'],['撤销','Ctrl + Z'],['重做','Ctrl + Y'],['全选','Ctrl + A'],
      ['一键整理布局','Ctrl + L'],['搜索和替换','Ctrl + F'],['放大 / 缩小','Ctrl + + / Ctrl + -'],
      ['回到根节点','Ctrl + Enter'],['适应画布','Ctrl + I'],['保存','Ctrl + S'],
      ['多选：加选 / 取消节点','Ctrl / ⌘ + 单击'],['多选：框选节点','Ctrl / ⌘ + 左键拖拽或右键拖拽']
    ];
    openModal({
      title: '思维导图快捷键', subtitle: 'Ctrl = ⌘，macOS 下同', wide: true,
      body: `<div class="table-wrap"><table class="data-table" style="min-width:0"><thead><tr><th>功能</th><th>快捷键</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${row[0]}</td><td><span class="kbd">${row[1]}</span></td></tr>`).join('')}</tbody></table></div>`
    });
  }

  function openMindmapContent(kind) {
    const definitions = {
      image: ['插入节点图片', `<div class="field"><label class="field-label" for="mindmap-image-file">图片文件</label><input class="input" id="mindmap-image-file" type="file" accept="image/*" required><p class="field-hint">单张不超过 5 MiB；读取自然尺寸后按全局图片上限等比缩放。</p></div><div class="field"><label class="field-label" for="mindmap-image-title">图片标题（可选）</label><input class="input" id="mindmap-image-title"></div>`, '插入图片', '图片已插入当前节点'],
      hyperlink: ['设置节点超链接', `<div class="field"><label class="field-label" for="mindmap-link-url">链接地址</label><input class="input" id="mindmap-link-url" type="url" value="https://example.com" placeholder="https://example.com"><p class="field-hint">仅允许 http:// 或 https://；清空可移除链接。</p></div><div class="field"><label class="field-label" for="mindmap-link-title">链接标题（可选）</label><input class="input" id="mindmap-link-title"></div>`, '保存链接', '节点超链接已更新'],
      note: ['编辑节点备注', `<div class="field"><label class="field-label" for="mindmap-note-text">备注内容（纯文本）</label><textarea class="textarea" id="mindmap-note-text" rows="6">需要在下一轮评审中确认离线冲突的合并行为。</textarea><p class="field-hint">节点备注角标支持点击查看全文。</p></div>`, '保存备注', '节点备注已保存'],
      tag: ['编辑节点标签', `<div class="field"><label class="field-label" for="mindmap-tag-text">标签（每行一个）</label><textarea class="textarea" id="mindmap-tag-text" rows="5">核心功能\n离线\n待验收</textarea><p class="field-hint">清空全部内容即可移除标签。</p></div>`, '保存标签', '节点标签已更新'],
      attachment: ['节点附件', `<div class="segmented" style="margin-bottom:14px"><button class="active" type="button">上传文件</button><button type="button">引用外链</button></div><div class="field"><label class="field-label" for="mindmap-attachment-file">上传文件</label><input class="input" id="mindmap-attachment-file" type="file"><p class="field-hint">类型、大小与配额受站点设置限制。</p></div><div class="field"><label class="field-label" for="mindmap-attachment-url">或附件外链</label><input class="input" id="mindmap-attachment-url" type="url" placeholder="https://example.com/file.pdf"></div><div class="field"><label class="field-label" for="mindmap-attachment-name">附件名称（可选）</label><input class="input" id="mindmap-attachment-name"></div>`, '保存附件', '节点附件已更新，可点击角标下载或打开']
    };
    const definition = definitions[kind];
    if (!definition) return;
    formModal({
      title: definition[0], subtitle: `当前节点：${state.selectedMindNode || '桌面客户端 2.0'}`,
      body: definition[1], confirmText: definition[2],
      onSubmit: (form, close) => { close(); toast(definition[3]); }
    });
  }

  function openMindmapImport() {
    formModal({
      title: '导入思维导图', subtitle: '支持 SMM、JSON、XMind 与 Markdown，解析在本机完成。',
      body: `<div class="field"><label class="field-label" for="mindmap-import-file">选择文件</label><input class="input" id="mindmap-import-file" type="file" accept=".smm,.json,.xmind,.md" required><p class="field-hint">单文件上限默认 20 MiB，以站点设置为准；XMind 含多个画布时会让你选择其中一个。</p></div><div class="modal-warning">${icon('alert', 17)}<span>导入将覆盖当前画布。SMM / JSON 可包含布局、主题和视图配置；XMind / Markdown 导入节点树。</span></div>`,
      confirmText: '解析并导入',
      onSubmit: (form, close) => {
        close();
        confirmDialog({ title: '覆盖当前画布', message: '导入将覆盖当前画布内容，确定继续？导入成功后会重置视图并立即保存。', confirmText: '覆盖并导入', onConfirm: () => toast('导图导入成功，视图已重置并保存') });
      }
    });
  }

  function openMindmapExport() {
    const formats = [['png','PNG 图片'],['jpg','JPG 图片'],['svg','SVG 矢量图'],['pdf','PDF 文档'],['json','JSON 整包'],['smm','SMM 专有格式'],['md','Markdown 大纲'],['txt','纯文本缩进大纲'],['xmind','XMind 文件']];
    formModal({
      title: '导出思维导图', subtitle: '导出内容与当前界面外观一致。',
      body: `<div class="field"><label class="field-label" for="mindmap-export-format">导出格式</label><select class="select" id="mindmap-export-format">${formats.map(([value,label]) => `<option value="${value}">${label}</option>`).join('')}</select><p class="field-hint">PNG / JPG / SVG / PDF 用于分享与归档；JSON / SMM 保留完整配置；MD / TXT 为大纲；XMind 可继续编辑。</p></div><label class="checkbox-row"><input type="checkbox" checked><span>导出时使用当前画布实际显示配色</span></label>`,
      confirmText: '选择保存位置',
      onSubmit: (form, close) => { close(); toast('导图导出已准备'); }
    });
  }

  function openMindmapDemonstrate() {
    openModal({
      title: '进入演示模式', subtitle: '演示时画布只读，点击画布或方向键翻页，Esc 退出。',
      body: `<div class="modal-warning">${icon('info', 17)}<span>填空模式会将带下划线的文本隐藏，按回车依次揭示。也可以选择普通演示。</span></div>`,
      footer: `<button class="button button-secondary" type="button" data-action="start-demonstrate" data-blank="false">普通演示</button><button class="button button-primary" type="button" data-action="start-demonstrate" data-blank="true">开启填空并演示</button>`
    });
  }

  function openFolderMenu(trigger, folder, kind) {
    const todo = kind === 'todo';
    const nameDialog = (title, initial, confirmText, done) => formModal({
      title,
      body: `<div class="field"><label class="field-label" for="folder-action-name">文件夹名称</label><input class="input" id="folder-action-name" value="${escapeHtml(initial || '')}" required autofocus></div>`,
      confirmText,
      onSubmit: (form, close) => { close(); done(); }
    });
    const targetDialog = (title, description, confirmText, done) => formModal({
      title, subtitle: description,
      body: `<div class="field"><label class="field-label" for="folder-action-target">目标位置</label><select class="select" id="folder-action-target"><option>顶级 / 未分类</option><option>工作</option><option>个人</option><option>产品规划</option></select><p class="field-hint">自身及其全部子孙文件夹不可选，避免形成循环。</p></div>`,
      confirmText,
      onSubmit: (form, close) => { close(); done(); }
    });
    const items = [
      { label: '新建子文件夹', icon: 'folderPlus', onSelect: () => nameDialog(`新建子文件夹 · ${folder}`, '', '创建', () => toast('子文件夹已创建')) },
      { label: '重命名', icon: 'edit', onSelect: () => nameDialog(`重命名文件夹 · ${folder}`, folder, '保存', () => toast('文件夹已重命名')) },
      { label: '移动到…', icon: 'move', onSelect: () => targetDialog(`移动“${folder}”到…`, '移动整个文件夹及其层级。', '移动', () => toast('文件夹已移动')) }
    ];
    if (todo) {
      items.push({ label: '复制到…', icon: 'copy', onSelect: () => targetDialog(`复制“${folder}”到…`, '递归复制全部子孙文件夹和事项，保留完成状态、优先级、截止时间与排序。', '创建完整副本', () => toast('已复制文件夹及全部事项')) });
      items.push({ separator: true });
      items.push({ label: '导入 Todo JSON…', icon: 'import', onSelect: () => formModal({ title: `导入事项到 ${folder}`, body: `<div class="field"><label class="field-label" for="todo-json-file">Todo 导出 JSON 文件</label><input class="input" id="todo-json-file" type="file" accept=".json,application/json"><p class="field-hint">逐条创建事项，保留标题、备注、完成状态、优先级、截止时间和排序值。</p></div>`, confirmText: '开始导入', onSubmit: (form, close) => { close(); toast('Todo 事项导入完成'); } }) });
      items.push({ label: '导出全部事项（JSON）', icon: 'download', onSelect: () => toast('已导出当前文件夹及全部子孙事项') });
    }
    items.push({ separator: true });
    items.push({ label: '移入回收站', icon: 'trash', danger: true, onSelect: () => confirmDialog({ title: '删除文件夹', message: `确定删除文件夹「${folder}」吗？文件夹必须为空（无内容、无子文件夹）才能删除，删除后进入回收站。`, confirmText: '删除', danger: true, onConfirm: () => toast('文件夹已移入回收站') }) });
    openDropdown(trigger, items);
  }

  function handleAction(action, element, event) {
    switch (action) {
      case 'open-directory': openDirectory(); break;
      case 'toggle-theme': applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); break;
      case 'set-theme': applyTheme(element.dataset.themeValue); toast('主题偏好已保存'); break;
      case 'toggle-nav': {
        const shell = element.closest('[data-app-shell]');
        const open = shell.classList.toggle('nav-open');
        element.setAttribute('aria-expanded', String(open));
        break;
      }
      case 'sync-now': {
        if (element.disabled) break;
        const label = element.querySelector('.sync-label');
        element.classList.add('syncing');
        element.disabled = true;
        if (label) label.textContent = '正在同步…';
        window.setTimeout(() => {
          element.classList.remove('syncing');
          element.disabled = false;
          if (label) label.textContent = '已同步 · 刚刚';
          toast('同步完成，所有本地修改已上传');
        }, 700);
        break;
      }
      case 'new-note': openNewNote(); break;
      case 'toggle-writing':
        state.writingMode = !state.writingMode;
        syncWritingMode();
        toast(state.writingMode ? '已进入写作模式，鼠标移向左缘可唤出笔记列表' : '已退出写作模式');
        break;
      case 'open-note-toc': openNoteToc(); break;
      case 'open-note-info': openNoteInfo(); break;
      case 'note-toc-jump': closeOverlays(); toast('已跳转到目标标题'); break;
      case 'save-note': toast('正文、标题、类型与标签已保存到本地'); break;
      case 'rich-tool': openRichTool(element.dataset.tool, element.getAttribute('aria-label')); break;
      case 'insert-special-char': closeOverlays(); toast(`已插入特殊字符 ${element.dataset.char}`); break;
      case 'upload-note-image': toast('原型演示：支持选择、粘贴和拖拽图片，失败后可在占位处重试'); break;
      case 'upload-note-attachment': toast('原型演示：附件上传完成后插入下载链接'); break;
      case 'set-md-view-mode': state.mdViewMode = element.dataset.mode; renderPage(false); break;
      case 'set-note-list-view': state.noteListView = element.dataset.view; renderPage(false); break;
      case 'note-list-menu': openNoteListMenu(element, element.dataset.noteId); break;
      case 'select-note': state.selectedNoteId = element.dataset.noteId; renderPage(false); break;
      case 'switch-note-type': {
        const nextType = element.dataset.type;
        const nextMode = nextType === 'markdown' ? 'markdown' : 'rich';
        if (state.editorMode === nextMode) break;
        confirmDialog({
          title: '切换编辑器类型',
          message: '富文本与 Markdown 的格式互不兼容，切换后当前内容的排版可能变化，确定切换吗？',
          confirmText: '切换并转换正文',
          onConfirm: () => {
            state.editorMode = nextMode;
            if (currentPath === '/shared') renderPage(false);
            else navigate(nextMode === 'markdown' ? '/markdown' : '/workspace');
            toast(nextMode === 'markdown' ? '已将 HTML 转换为 Markdown，等待保存' : '已将 Markdown 转换为富文本，等待保存');
          }
        });
        break;
      }
      case 'show-note-list': element.closest('[data-workspace]').classList.add('show-list'); break;
      case 'open-share': openShareDialog(); break;
      case 'open-history': openHistory(); break;
      case 'open-conflict': openConflict(); break;
      case 'toggle-offline': {
        const offline = element.dataset.offline !== 'true';
        element.dataset.offline = String(offline);
        element.classList.toggle('badge-success', !offline);
        element.classList.toggle('badge-warning', offline);
        element.innerHTML = `${icon(offline ? 'offline' : 'cloud', 12)}${offline ? '离线 · 3 项待同步' : '云端已同步'}`;
        const syncLabel = document.querySelector('.sync-label');
        if (syncLabel) syncLabel.textContent = offline ? '离线 · 修改已存本机' : '已同步 · 刚刚';
        toast(offline ? '已进入离线演示，编辑仍会保存到本机' : '网络已恢复，待同步修改已上传');
        break;
      }
      case 'open-export': openExport(); break;
      case 'open-note-menu':
        openDropdown(element, [
          { label: '移动到笔记本…', icon: 'folder', onSelect: () => toast('请选择新的目标笔记本') },
          { label: '置顶当前笔记', icon: 'pin', onSelect: () => toast('笔记已置顶') },
          { separator: true },
          { label: '导出 Markdown', icon: 'download', onSelect: () => toast('Markdown 导出已准备') },
          { label: '导出 HTML', icon: 'download', onSelect: () => toast('HTML 导出已准备') },
          { label: '导出 PDF', icon: 'download', onSelect: () => toast('PDF 导出已准备') },
          { separator: true },
          { label: '移入回收站', icon: 'trash', danger: true, onSelect: () => confirmDialog({ title: '移入回收站', message: '笔记将进入回收站，并在站点保留期内可还原。', confirmText: '移入回收站', danger: true, onConfirm: () => toast('笔记已移入回收站') }) }
        ]);
        break;
      case 'edit-tags': openTags(); break;
      case 'create-inline-tag': toast('新标签已添加到候选列表'); break;
      case 'list-options':
        openDropdown(element, [
          { label: '最近更新优先', icon: 'sort', onSelect: () => toast('已按最近更新排序') },
          { label: '最近创建优先', icon: 'sort', onSelect: () => toast('已按最近创建排序') },
          { label: '标题升序', icon: 'sort', onSelect: () => toast('已按标题排序') },
          { separator: true },
          { label: '显示笔记摘要', icon: 'notes', onSelect: () => toast('列表显示偏好已保存') }
        ]);
        break;
      case 'new-notebook':
      case 'new-folder':
        formModal({ title: action === 'new-notebook' ? '新建笔记本' : '新建文件夹', body: `<div class="field"><label class="field-label" for="folder-name">名称</label><input class="input" id="folder-name" required autofocus></div><div class="field"><label class="field-label" for="folder-parent">上级位置</label><select class="select" id="folder-parent"><option>顶级</option><option>工作</option><option>产品</option></select></div>`, confirmText: '创建', onSubmit: (form, close) => { close(); toast('文件夹已创建'); } });
        break;
      case 'notebook-menu': {
        const name = element.dataset.notebook;
        openDropdown(element, [
          { label: '新建子笔记本', icon: 'folderPlus', onSelect: () => formModal({ title: `新建子笔记本 · ${name}`, body: `<div class="field"><label class="field-label" for="child-notebook-name">名称</label><input class="input" id="child-notebook-name" required autofocus></div>`, confirmText: '创建', onSubmit: (form, close) => { close(); toast('子笔记本已创建'); } }) },
          { label: '重命名', icon: 'edit', onSelect: () => formModal({ title: `重命名笔记本 · ${name}`, body: `<div class="field"><label class="field-label" for="rename-notebook-name">名称</label><input class="input" id="rename-notebook-name" value="${escapeHtml(name)}" required autofocus></div>`, onSubmit: (form, close) => { close(); toast('笔记本已重命名'); } }) },
          { label: '移动到…', icon: 'folder', onSelect: () => formModal({ title: `移动笔记本 · ${name}`, body: `<div class="field"><label class="field-label" for="move-notebook-target">目标父笔记本</label><select class="select" id="move-notebook-target"><option>顶级</option><option>工作</option><option>研究</option></select><p class="field-hint">服务端会阻止移动到自身或自己的后代节点。</p></div>`, confirmText: '移动', onSubmit: (form, close) => { close(); toast('笔记本已移动'); } }) },
          { label: '分享笔记本', icon: 'share', onSelect: () => openShareDialog('notebook', name) },
          { label: '导入 Markdown / HTML…', icon: 'import', onSelect: () => { state.importStep = 1; navigate('/import'); } },
          { label: '批量导出 Markdown / HTML / PDF', icon: 'download', onSelect: () => openExport(name) },
          { label: '移动全部内容并删除…', icon: 'move', onSelect: () => formModal({ title: `移动“${name}”中的全部内容`, subtitle: '笔记与子笔记本将按原层级迁移，随后原笔记本进入回收站。', danger: true, confirmText: '移动内容并删除原笔记本', body: `<div class="modal-warning">${icon('alert', 17)}<span>适用于非空笔记本。目标笔记本不能是自身或其后代，操作由服务端事务保证一致性。</span></div><div class="field"><label class="field-label" for="cascade-target">目标笔记本</label><select class="select" id="cascade-target"><option>收集箱</option><option>工作</option><option>研究</option></select></div>`, onSubmit: (form, close) => { close(); toast('内容已迁移，原笔记本已移入回收站'); } }) },
          { separator: true },
          { label: '删除笔记本', icon: 'trash', danger: true, onSelect: () => confirmDialog({ title: '删除笔记本', message: '仅空笔记本可以删除。若其中仍有笔记或子笔记本，服务端会拒绝操作，不会级联删除内容。', confirmText: '删除空笔记本', danger: true, onConfirm: () => toast('笔记本已移入回收站') }) }
        ]);
        break;
      }
      case 'manage-tags': openManageTags(); break;
      case 'rename-workspace-tag':
        formModal({ title: '重命名标签', body: `<div class="field"><label class="field-label" for="workspace-tag-name">标签名</label><input class="input" id="workspace-tag-name" value="${escapeHtml(element.dataset.tag)}" maxlength="64" required autofocus></div>`, onSubmit: (form, close) => { close(); toast('标签已重命名'); } });
        break;
      case 'delete-workspace-tag':
        confirmDialog({ title: '删除标签', message: `删除“${element.dataset.tag}”只会解除笔记关联，不会删除笔记。`, confirmText: '删除标签', danger: true, onConfirm: () => toast('标签已删除') });
        break;
      case 'open-share-link': openShareLink(); break;
      case 'filter-tag': navigate('/workspace'); toast('已按标签筛选笔记'); break;
      case 'search-demo': toast('搜索结果已更新'); break;
      case 'restore-item':
        formModal({ title: '还原内容', subtitle: element.dataset.title, body: `<div class="field"><label class="field-label" for="restore-target">目标笔记本</label><select class="select" id="restore-target"><option>原笔记本（可用时）</option><option>收集箱</option><option>工作</option></select><p class="field-hint">原笔记本已删除时，必须选择新的目标。</p></div>`, confirmText: '还原', onSubmit: (form, close) => { close(); toast('内容已还原'); } });
        break;
      case 'purge-item':
        confirmDialog({ title: '彻底删除', message: `“${element.dataset.title}”将被永久删除，无法恢复。`, confirmText: '彻底删除', danger: true, onConfirm: () => toast('原型演示：内容已彻底删除') });
        break;
      case 'empty-trash':
        confirmDialog({ title: '清空回收站', message: '回收站内可删除的对象将被永久清除，此操作无法撤销。非空笔记本会按规则跳过。', confirmText: '清空回收站', danger: true, onConfirm: () => toast('回收站已清空') });
        break;
      case 'new-todo': openNewTodo(); break;
      case 'edit-todo': openNewTodo(element.dataset.title); break;
      case 'todo-filter': toast('事项筛选与排序状态已保留'); break;
      case 'todo-folder-menu': openFolderMenu(element, element.dataset.folder, 'todo'); break;
      case 'delete-todo': confirmDialog({ title: '删除 Todo 事项', message: `确定删除「${element.dataset.title}」吗？删除后将移入回收站。`, confirmText: '删除', danger: true, onConfirm: () => toast('事项已移入回收站') }); break;
      case 'new-mindmap':
        formModal({ title: '新建思维导图', body: `<div class="field"><label class="field-label" for="new-map-title">导图标题</label><input class="input" id="new-map-title" value="无标题" required autofocus></div><div class="field"><label class="field-label" for="new-map-folder">所属文件夹</label><select class="select" id="new-map-folder"><option>产品规划 / 桌面客户端</option><option>未分类</option><option>学习笔记</option></select></div>`, confirmText: '创建并编辑', onSubmit: (form, close) => { state.mindmapTitle = form.querySelector('#new-map-title').value; close(); navigate('/mindmap-editor'); } });
        break;
      case 'mindmap-filter': toast('导图列表已按文件夹筛选'); break;
      case 'mindmap-folder-menu': openFolderMenu(element, element.dataset.folder, 'mindmap'); break;
      case 'mindmap-menu':
        openDropdown(element, [
          { label: '重命名', icon: 'edit', onSelect: () => toast('可编辑导图标题') },
          { label: '移动到文件夹', icon: 'folder', onSelect: () => toast('请选择目标文件夹') },
          { separator: true },
          { label: '移入回收站', icon: 'trash', danger: true, onSelect: () => toast('导图已移入回收站') }
        ]);
        break;
      case 'save-mindmap':
        element.disabled = true;
        window.setTimeout(() => { element.disabled = false; toast('导图与缩略图已保存到本地'); }, 500);
        break;
      case 'delete-mindmap':
        confirmDialog({ title: '删除思维导图', message: '导图将移入回收站，附件按站点策略处理。', confirmText: '删除导图', danger: true, onConfirm: () => navigate('/mindmaps') });
        break;
      case 'select-mindnode': {
        state.selectedMindNode = element.dataset.node;
        document.querySelectorAll('.mindmap-node').forEach((node) => node.classList.remove('selected'));
        element.classList.add('selected');
        const input = document.getElementById('node-text');
        if (input) input.value = state.selectedMindNode;
        const status = document.querySelector('.mindmap-status span:nth-child(2)');
        if (status) status.textContent = `选中：${state.selectedMindNode}`;
        break;
      }
      case 'add-child-node': toast('已为当前节点新增子节点'); break;
      case 'mindmap-simple-command': toast(`${element.dataset.command || '节点命令'}已执行`); break;
      case 'edit-node': openMindmapNodeEditor(); break;
      case 'delete-node':
        confirmDialog({ title: '删除当前节点', message: '当前节点及其全部子节点将被删除；根节点不可删除。', confirmText: '删除节点', danger: true, onConfirm: () => toast('所选节点已删除') });
        break;
      case 'mindmap-search': state.showMindmapSearch = true; renderPage(false); break;
      case 'close-mindmap-search': state.showMindmapSearch = false; renderPage(false); break;
      case 'mindmap-search-run': toast('已定位匹配节点，支持上一个、下一个、替换与全部替换'); break;
      case 'mindmap-minimap': state.showMinimap = !state.showMinimap; renderPage(false); break;
      case 'mindmap-image': openMindmapContent('image'); break;
      case 'mindmap-hyperlink': openMindmapContent('hyperlink'); break;
      case 'mindmap-note': openMindmapContent('note'); break;
      case 'mindmap-tag': openMindmapContent('tag'); break;
      case 'mindmap-attachment': openMindmapContent('attachment'); break;
      case 'mindmap-generalization': toast('已为当前节点插入概要，可拖动调整范围'); break;
      case 'mindmap-associative': toast('关联线模式已开启，请选择目标节点并填写关联文字'); break;
      case 'mindmap-outer-frame': toast('外框已添加；多选节点时按所有选中节点计算边界'); break;
      case 'mindmap-batch-insert':
        formModal({
          title: '批量插入节点', subtitle: '每行一个节点，行首两个空格表示下一级。',
          body: `<div class="segmented" style="margin-bottom:12px"><button class="active" type="button">同级节点</button><button type="button">子节点</button></div><div class="field"><label class="field-label" for="batch-node-text">节点清单</label><textarea class="textarea mono" id="batch-node-text" rows="9">体验目标\n  更少跳转\n  明确反馈\n功能模块\n  富文本与 Markdown 转换\n  完整思维导图</textarea></div>`,
          confirmText: '批量插入',
          onSubmit: (form, close) => { close(); toast('已按缩进层级批量插入节点'); }
        });
        break;
      case 'mindmap-painter': state.painterActive = !state.painterActive; renderPage(false); toast(state.painterActive ? '格式刷已开启，请点击目标节点' : '已退出格式刷'); break;
      case 'mindmap-move-to':
        formModal({
          title: '移动到指定节点', subtitle: '不能移动到自身或自己的子孙节点。',
          body: `<div class="field"><span class="field-label">选择新的父节点</span>${['桌面客户端 2.0','体验目标','功能模块','设计系统','离线同步','验收标准'].map((name,index) => `<label class="radio-row"><input type="radio" name="mindmap-target" ${index === 2 ? 'checked' : ''}><span>${name}</span></label>`).join('')}</div>`,
          confirmText: '移动节点',
          onSubmit: (form, close) => { close(); toast('节点已移动到目标父节点'); }
        });
        break;
      case 'mindmap-fullscreen': {
        const canvas = document.querySelector('.mindmap-canvas-wrap');
        if (canvas && canvas.requestFullscreen) canvas.requestFullscreen().catch(() => toast('当前窗口无法进入全屏', 'error'));
        else toast('当前窗口不支持全屏 API', 'error');
        break;
      }
      case 'mindmap-readonly': state.mindmapReadonly = !state.mindmapReadonly; renderPage(false); toast(state.mindmapReadonly ? '已切换为只读模式' : '已恢复编辑模式'); break;
      case 'mindmap-mouse-action': toast('已切换左键框选 / 右键拖拽的鼠标动作配置'); break;
      case 'mindmap-shortcuts': openMindmapShortcuts(); break;
      case 'mindmap-node-panel': state.mindmapPanelOpen = true; state.mindmapPanelTab = 'icons'; renderPage(false); break;
      case 'mindmap-close-panel': state.mindmapPanelOpen = false; renderPage(false); break;
      case 'mindmap-panel-tab': state.mindmapPanelTab = element.dataset.tab; renderPage(false); break;
      case 'mindmap-panel-action': {
        const pressed = element.getAttribute('aria-pressed') !== 'true';
        element.setAttribute('aria-pressed', String(pressed));
        element.classList.toggle('active', pressed);
        toast('节点样式已更新');
        break;
      }
      case 'mindmap-node-icon': toast(`已切换节点图标：${element.dataset.icon}`); break;
      case 'mindmap-clear-icons': toast('已清除当前节点全部图标'); break;
      case 'mindmap-clear-node-style': toast('已清除当前节点自定义样式'); break;
      case 'mindmap-clear-all-styles': confirmDialog({ title: '清除全部节点样式', message: '将移除整张导图的节点自定义样式，主题与布局保持不变。', confirmText: '清除全部样式', onConfirm: () => toast('已清除全部节点自定义样式') }); break;
      case 'mindmap-background-image': toast('原型演示：选择不超过 5 MiB 的背景图片'); break;
      case 'mindmap-background-clear': toast('画布背景图片已清除'); break;
      case 'mindmap-import': openMindmapImport(); break;
      case 'mindmap-export': openMindmapExport(); break;
      case 'mindmap-outline': state.mindmapView = state.mindmapView === 'outline' ? 'canvas' : 'outline'; renderPage(false); break;
      case 'mindmap-demonstrate': openMindmapDemonstrate(); break;
      case 'start-demonstrate': state.demonstrate = true; state.mindmapReadonly = true; closeOverlays(); renderPage(false); toast(element.dataset.blank === 'true' ? '已进入填空演示' : '已进入普通演示'); break;
      case 'exit-demonstrate': state.demonstrate = false; state.mindmapReadonly = false; renderPage(false); break;
      case 'outline-delete': confirmDialog({ title: '删除大纲节点', message: '删除该节点会同时删除其全部下级，并同步更新画布。', confirmText: '删除节点', danger: true, onConfirm: () => toast('大纲节点已删除并同步到画布') }); break;
      case 'attach-node': toast('原型演示：打开系统附件选择器'); break;
      case 'download-node-attachment': toast('当前节点没有可下载附件', 'error'); break;
      case 'zoom-in': case 'zoom-out': {
        state.zoom = Math.max(50, Math.min(160, state.zoom + (action === 'zoom-in' ? 10 : -10)));
        const value = document.getElementById('zoom-value');
        if (value) value.textContent = `${state.zoom}%`;
        const canvas = document.querySelector('.mindmap-canvas');
        if (canvas) canvas.style.transform = `scale(${state.zoom / 100})`;
        break;
      }
      case 'zoom-fit': {
        state.zoom = 100;
        const value = document.getElementById('zoom-value');
        if (value) value.textContent = '100%';
        const canvas = document.querySelector('.mindmap-canvas');
        if (canvas) canvas.style.transform = 'scale(1)';
        break;
      }
      case 'choose-files': case 'choose-folder': toast('原型使用内置示例文件，不读取本机内容'); break;
      case 'clear-import': toast('已清空演示选择，可点击下一步恢复示例'); break;
      case 'import-next': state.importStep = 2; renderPage(false); break;
      case 'import-back': state.importStep = 1; renderPage(false); break;
      case 'import-start': state.importStep = 3; renderPage(false); toast('导入完成：2 篇成功，1 个文档跳过'); break;
      case 'import-restart': state.importStep = 1; renderPage(false); break;
      case 'copy-import-report': copyText('文档 旧版说明.html：不是合法 UTF-8 编码\n图片 assets/overview.png：未找到同批图片').then((copied) => toast(copied ? '失败列表已复制' : '请手动选择并复制失败列表', copied ? '' : 'error')); break;
      case 'refresh-preferences': toast('已从服务器刷新偏好并立即应用'); break;
      case 'reset-toolbar': toast('富文本工具栏已恢复默认'); break;
      case 'configure-toolbar': toast('可通过按钮或键盘调整工具顺序'); break;
      case 'check-updates': toast('当前已是最新版本'); break;
      case 'upload-avatar': toast('原型演示：选择 JPG、PNG、GIF 或 WebP 头像'); break;
      case 'remove-avatar': toast('头像已移除'); break;
      case 'edit-profile':
        formModal({ title: '编辑个人资料', body: `<div class="field"><label class="field-label" for="profile-name">昵称</label><input class="input" id="profile-name" value="Li Yang" required autofocus></div>`, onSubmit: (form, close) => { close(); toast('昵称已更新'); } });
        break;
      case 'change-email':
        formModal({ title: '更换邮箱', subtitle: '确认前原邮箱持续有效；换绑成功后将要求重新登录。', body: `<div class="field"><label class="field-label" for="new-email">新邮箱</label><input class="input" id="new-email" type="email" required autofocus></div><div class="field"><label class="field-label" for="email-password">当前密码</label><input class="input" id="email-password" type="password" autocomplete="current-password" required></div>`, confirmText: '发送换绑确认邮件', onSubmit: (form, close) => { close(); toast('确认邮件已发送，新邮箱尚未生效'); } });
        break;
      case 'change-password':
        formModal({ title: '修改登录密码', subtitle: '成功后除当前设备外，其他设备全部退出。', body: `<div class="field"><label class="field-label" for="old-password">当前密码</label><input class="input" id="old-password" type="password" autocomplete="current-password" required></div><div class="field"><label class="field-label" for="new-password">新密码</label><input class="input" id="new-password" type="password" autocomplete="new-password" minlength="8" required></div><div class="field"><label class="field-label" for="repeat-password">确认新密码</label><input class="input" id="repeat-password" type="password" autocomplete="new-password" minlength="8" required></div>`, confirmText: '修改密码', onSubmit: (form, close) => { close(); toast('密码已修改，其他设备会话已失效'); } });
        break;
      case 'show-recovery': openTotpDemo(); break;
      case 'copy-recovery': copyText('ABCD-EFGH\nJKLM-NPQR\nSTUV-WXYZ\n2ABC-3DEF').then(() => toast('示例恢复码已复制')); break;
      case 'disable-totp':
        formModal({ title: '关闭双重验证', subtitle: '可使用当前密码或 6 位动态码确认。', danger: true, confirmText: '关闭双重验证', body: `<div class="field"><label class="field-label" for="totp-password">当前密码（二选一）</label><input class="input" id="totp-password" type="password" autocomplete="current-password"></div><div class="field"><label class="field-label" for="totp-code">或 6 位动态码</label><input class="input" id="totp-code" inputmode="numeric" maxlength="6"></div>`, onSubmit: (form, close) => { close(); toast('双重验证已关闭'); } });
        break;
      case 'revoke-device': confirmDialog({ title: '吊销设备', message: '该设备的登录令牌将立即失效，本地离线数据按设备策略处理。', confirmText: '吊销设备', danger: true, onConfirm: () => toast('设备登录已吊销') }); break;
      case 'logout-all': confirmDialog({ title: '退出全部设备', message: '将吊销当前账号所有设备的登录令牌，需要重新登录。', confirmText: '全部退出', danger: true, onConfirm: () => navigate('/login') }); break;
      case 'logout': confirmDialog({ title: '退出登录', message: '退出当前设备前会确认所有笔记已安全保存。', confirmText: '退出登录', onConfirm: () => navigate('/login') }); break;
      case 'delete-account': openAccountDelete(); break;
      case 'create-user':
        formModal({ title: '创建用户', subtitle: '创建后用户即可使用初始密码登录。', body: `<div class="field"><label class="field-label" for="create-email">邮箱</label><input class="input" id="create-email" type="email" required autofocus></div><div class="field"><label class="field-label" for="create-name">用户名</label><input class="input" id="create-name" required></div><div class="field"><label class="field-label" for="create-password">初始密码</label><input class="input" id="create-password" type="password" autocomplete="new-password" required></div><label class="checkbox-row"><input type="checkbox"><span>设为管理员</span></label>`, confirmText: '创建用户', onSubmit: (form, close) => { close(); toast('用户已创建'); } });
        break;
      case 'user-quota':
        formModal({ title: '调整存储配额', subtitle: element.dataset.user, body: `<div class="field"><label class="field-label" for="user-quota">新配额（GB）</label><input class="input" id="user-quota" type="number" min="0" step="1" value="5" required><p class="field-hint">0 表示不限。实际保存时由服务端转换为字节并校验安全整数。</p></div>`, onSubmit: (form, close) => { close(); toast('用户存储配额已更新'); } });
        break;
      case 'user-menu': {
        const email = element.dataset.user;
        openDropdown(element, [
          { label: '禁用 / 启用账号', icon: 'shield', onSelect: () => confirmDialog({ title: '变更账号状态', message: `将变更 ${email} 的账号状态；禁用后全部会话立即失效。`, confirmText: '确认变更', danger: true, onConfirm: () => toast('账号状态已更新') }) },
          { label: '设为 / 取消管理员', icon: 'users', onSelect: () => toast('角色变更会阻止取消末位启用管理员') },
          { label: '重置密码', icon: 'key', onSelect: () => formModal({ title: '重置用户密码', subtitle: `${email} · 保存后全部会话失效`, body: `<div class="field"><label class="field-label" for="admin-new-password">新密码</label><input class="input" id="admin-new-password" type="password" autocomplete="new-password" required></div><div class="field"><label class="field-label" for="admin-repeat-password">再次输入新密码</label><input class="input" id="admin-repeat-password" type="password" autocomplete="new-password" required></div>`, confirmText: '保存新密码', onSubmit: (form, close) => { close(); toast('密码已重置，用户会话已失效'); } }) },
          { separator: true },
          { label: '物理删除用户', icon: 'trash', danger: true, onSelect: () => openUserDelete(email) }
        ]);
        break;
      }
      case 'settings-group':
        element.parentElement.querySelectorAll('.button').forEach((button) => button.classList.remove('active'));
        element.classList.add('active');
        toast(`已定位到“${element.textContent}”设置分组`);
        break;
      case 'save-settings': toast('邮件 SMTP 设置已保存并即时生效'); break;
      case 'test-smtp': openSmtpTest(); break;
      case 'create-tag':
        formModal({ title: '为指定用户新增标签', body: `<div class="field"><label class="field-label" for="admin-tag-owner">所属用户邮箱</label><input class="input" id="admin-tag-owner" type="email" required autofocus></div><div class="field"><label class="field-label" for="admin-tag-name">标签名</label><input class="input" id="admin-tag-name" maxlength="64" required></div>`, confirmText: '新增标签', onSubmit: (form, close) => { close(); toast('标签已创建'); } });
        break;
      case 'rename-tag':
        formModal({ title: '重命名跨属主标签', body: `<div class="field"><label class="field-label" for="rename-tag">新标签名</label><input class="input" id="rename-tag" value="${element.dataset.tag}" maxlength="64" required autofocus></div>`, onSubmit: (form, close) => { close(); toast('标签已重命名并写入审计日志'); } });
        break;
      case 'delete-tag': confirmDialog({ title: '删除标签', message: `永久删除“${element.dataset.tag}”只会解除笔记关联，不会删除笔记。`, confirmText: '删除标签', danger: true, onConfirm: () => toast('标签已删除') }); break;
      case 'bulk-delete-tags': confirmDialog({ title: '批量删除标签', message: '选中的 2 个标签将从所有关联笔记上移除，操作不可恢复。', confirmText: '删除 2 个标签', danger: true, onConfirm: () => toast('已删除 2 个标签') }); break;
      case 'clear-tag-selection': document.querySelector('.selection-bar')?.remove(); toast('已取消选择'); break;
      case 'next-page': toast('已加载下一页演示数据'); break;
      case 'copy-share': copyText(document.getElementById('share-url').value).then((copied) => toast(copied ? '分享链接已复制' : '请手动选择链接并复制', copied ? '' : 'error')); break;
      case 'regenerate-share': confirmDialog({ title: '重新生成分享链接', message: '新链接生成后，旧链接立即失效。', confirmText: '重新生成', onConfirm: () => toast('新链接已生成') }); break;
      case 'revoke-share': confirmDialog({ title: '吊销链接分享', message: '吊销后访客将无法再通过该链接查看内容。', confirmText: '吊销分享', danger: true, onConfirm: () => toast('链接分享已吊销') }); break;
      case 'add-share-member': toast('成员授权已添加'); break;
      case 'remove-share-member': confirmDialog({ title: '收回成员权限', message: '该成员将立即失去此笔记的访问权限，笔记本继承授权另行计算。', confirmText: '收回授权', danger: true, onConfirm: () => toast('成员权限已收回') }); break;
      case 'history-version': toast('已切换历史版本预览'); break;
      case 'rollback-history': confirmDialog({ title: '回滚到此版本', message: '当前内容会先保存为历史版本，回滚本身也会生成新版本。', confirmText: '确认回滚', onConfirm: () => { closeOverlays(); toast('已回滚并生成新版本'); } }); break;
      case 'discard-conflict': confirmDialog({ title: '放弃本地修改', message: '本地未上传内容将被服务器版本替代。建议先复制或保留冲突副本。', confirmText: '放弃本地修改', danger: true, onConfirm: () => { closeOverlays(); toast('已加载服务器版本'); } }); break;
      case 'copy-conflict': copyText('我的本地版本：补充了 Markdown 双栏预览说明。').then(() => toast('本地内容已复制')); break;
      case 'keep-conflict-copy': closeOverlays(); toast('本地内容已另存为冲突副本，服务器版本已保留'); break;
      case 'download-demo': toast('附件下载已开始'); break;
      case 'show-captcha': state.showCaptcha = !state.showCaptcha; renderPage(false); break;
      case 'toggle-password': {
        const input = document.getElementById(element.dataset.target);
        if (input) input.type = input.type === 'password' ? 'text' : 'password';
        break;
      }
      case 'print-share': window.print(); break;
      default: break;
    }
  }

  document.addEventListener('click', (event) => {
    const closeButton = event.target.closest('[data-close-dialog]');
    if (closeButton) {
      const dialog = closeButton.closest('dialog');
      if (dialog) dialog.close();
      return;
    }

    const navLink = event.target.closest('[data-nav]');
    if (navLink) {
      if (navLink.dataset.noteId) state.selectedNoteId = navLink.dataset.noteId;
      if (navLink.dataset.mindmapTitle) state.mindmapTitle = navLink.dataset.mindmapTitle;
      if (navLink.getAttribute('href') === '#/workspace' && currentPath === '/markdown') state.editorMode = 'rich';
      closeDropdown();
      if (directory.open) directory.close();
      if (navLink.hash === window.location.hash) {
        event.preventDefault();
        renderPage(true);
      }
      return;
    }

    if (activeDropdown && !activeDropdown.element.contains(event.target) && !activeDropdown.trigger.contains(event.target)) {
      closeDropdown();
    }

    const actionElement = event.target.closest('[data-action]');
    if (actionElement) {
      if (actionElement.tagName === 'A') event.preventDefault();
      handleAction(actionElement.dataset.action, actionElement, event);
    }
  });

  let mdDividerDrag = null;
  document.addEventListener('pointerdown', (event) => {
    const divider = event.target.closest('[data-md-divider]');
    if (!divider) return;
    event.preventDefault();
    mdDividerDrag = { divider, container: divider.closest('.markdown-workspace') };
    divider.setPointerCapture(event.pointerId);
  });
  document.addEventListener('pointermove', (event) => {
    if (!mdDividerDrag) return;
    const rect = mdDividerDrag.container.getBoundingClientRect();
    setMarkdownSplit(mdDividerDrag.container, ((event.clientX - rect.left) / rect.width) * 100);
  });
  document.addEventListener('pointerup', () => { mdDividerDrag = null; });

  document.addEventListener('dblclick', (event) => {
    const node = event.target.closest('.mindmap-node');
    if (!node) return;
    state.selectedMindNode = node.dataset.node;
    openMindmapNodeEditor();
  });

  document.addEventListener('contextmenu', (event) => {
    const node = event.target.closest('.mindmap-node');
    if (node) {
      event.preventDefault();
      state.selectedMindNode = node.dataset.node;
      const command = (label) => toast(`${label}已执行`);
      openDropdown(node, [
        { label: '插入同级节点', icon: 'plus', onSelect: () => command('插入同级节点') },
        { label: '插入子节点', icon: 'nodePlus', onSelect: () => command('插入子节点') },
        { label: '插入父节点（根节点禁用）', icon: 'nodePlus', onSelect: () => command('插入父节点') },
        { separator: true },
        { label: '插入概要', icon: 'generalization', onSelect: () => command('插入概要') },
        { label: '上移节点', icon: 'arrowLeft', onSelect: () => command('上移节点') },
        { label: '下移节点', icon: 'arrowRight', onSelect: () => command('下移节点') },
        { label: '上移一层', icon: 'upload', onSelect: () => command('上移一层') },
        { label: '删除节点及其下级', icon: 'trash', danger: true, onSelect: () => command('删除节点') },
        { label: '仅删除当前节点，子级上提', icon: 'trash', danger: true, onSelect: () => command('仅删除当前节点') },
        { label: '移动到指定节点', icon: 'move', onSelect: () => command('移动到指定节点') },
        { separator: true },
        { label: '展开所有下级', icon: 'chevronDown', onSelect: () => command('展开所有下级') },
        { label: '收起所有下级', icon: 'chevronRight', onSelect: () => command('收起所有下级') },
        { separator: true },
        { label: '移除图片', icon: 'image', onSelect: () => command('移除图片') },
        { label: '移除超链接', icon: 'unlink', onSelect: () => command('移除超链接') },
        { label: '移除备注', icon: 'note', onSelect: () => command('移除备注') },
        { label: '移除附件', icon: 'paperclip', onSelect: () => command('移除附件') },
        { label: '移除标签', icon: 'tag', onSelect: () => command('移除标签') },
        { separator: true },
        { label: '导出当前节点为 PNG', icon: 'download', onSelect: () => command('导出节点 PNG') }
      ]);
      return;
    }
    const canvas = event.target.closest('[data-mindmap-canvas]');
    if (canvas) {
      event.preventDefault();
      const command = (label) => toast(`${label}已执行`);
      const copyAs = (format) => copyText(`{\n  "format": "${format}",\n  "root": "桌面客户端 2.0"\n}`).then(() => toast(`已复制为 ${format}`));
      openDropdown(canvas, [
        { label: '回到根节点', icon: 'home', onSelect: () => command('回到根节点') },
        { label: '适应画布', icon: 'maximize', onSelect: () => command('适应画布') },
        { label: '一键整理布局', icon: 'grid', onSelect: () => command('一键整理布局') },
        { separator: true },
        { label: '展开所有', icon: 'chevronDown', onSelect: () => command('展开所有') },
        { label: '收起所有', icon: 'chevronRight', onSelect: () => command('收起所有') },
        ...[1,2,3,4,5,6].map((level) => ({ label: `展开到 ${level} 级`, icon: 'outline', onSelect: () => command(`展开到 ${level} 级`) })),
        { separator: true },
        { label: '复制为 SMM', icon: 'copy', onSelect: () => copyAs('SMM') },
        { label: '复制为 JSON', icon: 'copy', onSelect: () => copyAs('JSON') },
        { label: '复制为 Markdown', icon: 'copy', onSelect: () => copyAs('Markdown') },
        { label: '复制为 TXT', icon: 'copy', onSelect: () => copyAs('TXT') }
      ]);
    }
  });

  document.addEventListener('submit', (event) => {
    const form = event.target;
    const kind = form.dataset.form;
    if (!kind) return;
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    window.setTimeout(() => {
      if (submit) submit.disabled = false;
      if (kind === 'server') navigate('/login');
      else if (kind === 'login' || kind === 'register') navigate('/workspace');
      else if (kind === 'forgot') {
        if (state.forgotStep === 1) { state.forgotStep = 2; renderPage(false); }
        else { state.forgotStep = 1; navigate('/login'); toast('密码已重置，请使用新密码登录'); }
      } else if (kind === 'quick-todo') {
        const input = form.querySelector('input');
        if (input && input.value.trim()) { toast(`已创建事项：${input.value.trim()}`); input.value = ''; }
      } else if (kind === 'share-password') {
        const input = form.querySelector('#share-password');
        const error = form.querySelector('#share-password-error');
        if (input.value !== 'leonote') {
          error.textContent = '密码错误，请重试（原型密码：leonote）';
          input.focus();
          input.select();
        } else {
          navigate('/share');
        }
      } else if (kind === 'admin-filter') toast('筛选结果已更新');
    }, 350);
  });

  document.addEventListener('input', (event) => {
    if (event.target.matches('[data-editor-input]')) {
      const status = document.getElementById('save-state');
      if (status) status.innerHTML = `${icon('sync', 13)}正在保存到本地…`;
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        const current = document.getElementById('save-state');
        if (current) current.innerHTML = `${icon('check', 13)}已保存到本地 · 刚刚`;
      }, 650);
    }
  });

  document.addEventListener('change', (event) => {
    if (event.target.matches('[data-preference]')) {
      toast('设置已保存在本机，后台同步中');
    }
    if (event.target.matches('[data-action="toggle-todo"]')) {
      const id = event.target.dataset.todoId;
      const done = event.target.checked;
      state.completedTodos = done ? [...new Set([...state.completedTodos, id])] : state.completedTodos.filter((item) => item !== id);
      const item = event.target.closest('[data-todo-item]');
      if (item) item.classList.toggle('done', done);
      toast(done ? '事项已完成' : '事项已恢复为待完成');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.target.matches('[data-md-divider]')) {
      let next = state.mdSplit;
      if (event.key === 'ArrowLeft') next -= 5;
      else if (event.key === 'ArrowRight') next += 5;
      else if (event.key === 'Home') next = 20;
      else if (event.key === 'End') next = 80;
      else return;
      event.preventDefault();
      setMarkdownSplit(event.target.closest('.markdown-workspace'), next);
      return;
    }
    if (currentPath === '/mindmap-editor' && event.key === 'F2') {
      event.preventDefault();
      openMindmapNodeEditor();
      return;
    }
    if (currentPath === '/mindmap-editor' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      state.showMindmapSearch = true;
      renderPage(false);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      const search = document.querySelector('.global-search input');
      if (search) { search.focus(); search.select(); }
      else navigate('/search');
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      toast('当前内容已保存到本地');
    }
    if (event.key === 'Escape' && activeDropdown) {
      event.preventDefault();
      closeDropdown(true);
    }
    if (event.key === 'Enter' && event.target.matches('[data-action="global-search"]') && !event.isComposing) {
      event.preventDefault();
      navigate('/search');
    }
  });

  directory.addEventListener('click', (event) => {
    if (event.target !== directory) return;
    const rect = directory.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) directory.close();
  });

  window.addEventListener('hashchange', () => renderPage(true));
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.themePreference === 'system') applyTheme('system');
  });

  applyTheme('light');
  renderPage(false);
})();

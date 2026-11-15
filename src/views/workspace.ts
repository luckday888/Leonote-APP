// 工作台三栏骨架：笔记本树 | 笔记列表 | 编辑器区
// C1 阶段为空壳：结构、样式与登录态接入；数据加载在 C2 接入

import type { SessionInfo } from '../ipc/session';
import { logout } from '../ipc/auth';
import { setSession } from '../router';
import { el, clear } from '../core/dom';
import { attachDropdown, type Dropdown } from '../components/dropdown';
import { toast } from '../components/toast';
import { getStoredTheme, setTheme, type Theme } from '../core/theme';

/** 主题切换菜单（亮/暗/跟随系统） */
function themeMenu(): HTMLElement {
  const btn = el('button', { class: 'topbar-icon-btn', 'aria-label': '切换主题' });
  btn.textContent = '主题';

  let dd: Dropdown | null = null;
  dd = attachDropdown(btn, () => {
    const current = getStoredTheme();
    const mark = (t: Theme) => (t === current ? ' ✓' : '');
    return [
      { key: 'light', label: `浅色${mark('light')}`, onSelect: () => setTheme('light') },
      { key: 'dark', label: `深色${mark('dark')}`, onSelect: () => setTheme('dark') },
      { key: 'system', label: `跟随系统${mark('system')}`, onSelect: () => setTheme('system') },
    ];
  });

  // 组件销毁纪律：视图重渲染时移除菜单监听
  void dd;
  return btn;
}

/** 三栏顶栏高度内的用户菜单（登出入口） */
function userMenu(session: SessionInfo): HTMLElement {
  const btn = el('button', { class: 'user-menu-btn', 'aria-label': '用户菜单' });
  const name = session.user?.username || '未登录';
  btn.textContent = name;

  let dd: Dropdown | null = null;
  dd = attachDropdown(btn, () => [
    {
      key: 'logout',
      label: '退出登录',
      danger: true,
      onSelect: () => {
        void logout().then((s) => {
          setSession(s);
          toast('已退出登录', 'success');
        });
      },
    },
  ]);

  // 组件销毁纪律：视图重渲染时移除监听（工作台整体重建时 GC 即可，菜单随 DOM 移除）
  void dd;
  return btn;
}

/** 渲染空工作台到 root */
export function renderWorkspace(root: HTMLElement, session: SessionInfo): void {
  clear(root);

  const page = el('div', { class: 'workspace' });

  // 顶栏：Logo | 搜索框（占位）| 新建笔记（占位）| 用户菜单
  const topbar = el('div', { class: 'topbar' });
  const logo = el('div', { class: 'topbar-logo' }, 'Leonote');

  const search = el('input', {
    class: 'topbar-search',
    type: 'text',
    placeholder: '搜索（C2 提供）',
    disabled: 'true',
  });

  const newBtn = el('button', { class: 'primary', disabled: 'true' }, '新建笔记');

  topbar.append(logo, search, newBtn, themeMenu(), userMenu(session));
  page.appendChild(topbar);

  // 三栏主体
  const main = el('div', { class: 'workspace-main' });

  const treePane = el('div', { class: 'pane pane-tree' });
  treePane.appendChild(el('div', { class: 'pane-title' }, '笔记本'));
  treePane.appendChild(el('div', { class: 'empty-hint' }, '登录后同步笔记本（C2 提供）'));

  const listPane = el('div', { class: 'pane pane-list' });
  listPane.appendChild(el('div', { class: 'pane-title' }, '笔记'));
  listPane.appendChild(el('div', { class: 'empty-hint' }, '选择左侧笔记本查看笔记'));

  const editorPane = el('div', { class: 'pane pane-editor' });
  const welcome = el('div', { class: 'editor-welcome' });
  welcome.append(
    el('h2', {}, '欢迎使用 Leonote'),
    el('p', { class: 'muted' }, '从左侧选择或新建一篇笔记开始记录。'),
  );
  editorPane.appendChild(welcome);

  // 分隔条（可拖拽调宽在 C2 接入；本阶段静态占位）
  const sep1 = el('div', { class: 'pane-separator', role: 'separator' });
  const sep2 = el('div', { class: 'pane-separator', role: 'separator' });

  main.append(treePane, sep1, listPane, sep2, editorPane);
  page.appendChild(main);
  root.appendChild(page);
}

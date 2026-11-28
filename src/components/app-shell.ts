// 应用外壳：72px 一级模块栏 + 60px 顶栏 + 可选二级导航
// 一级模块固定为 笔记 / Todo / 思维导图 / 分享 / 管理后台，偏好与账号置于底部

import { el } from '../core/dom';
import { icon } from './icons';
import { getSession, setSession } from '../router';
import { attachDropdown, type MenuItem } from './dropdown';
import { toast } from './toast';
import { logout } from '../ipc/auth';
import { attachPaneResizer, type PaneResizer } from './pane-resizer';

export type ModuleId = 'notes' | 'todos' | 'mindmaps' | 'import' | 'shared' | 'admin' | 'trash' | 'preferences' | 'account';

export interface ModuleEntry {
  id: ModuleId;
  label: string;
  path: string;
  icon: string;
}

/** 左栏最小宽度，保证分组名与新建按钮完整显示 */
const NAV_MIN_W = 180;
/** 主内容区保底宽度 */
const MAIN_MIN_W = 320;

/** 一级模块顺序固定，偏好与账号在底部单独渲染 */
export const PRIMARY_MODULES: ModuleEntry[] = [
  { id: 'notes', label: '笔记', path: '/', icon: 'notes' },
  { id: 'mindmaps', label: '导图', path: '/mindmaps', icon: 'mindmap' },
  { id: 'todos', label: 'Todo', path: '/todos', icon: 'todo' },
  { id: 'shared', label: '分享', path: '/shared', icon: 'users' },
  { id: 'admin', label: '管理', path: '/admin', icon: 'shield' },
];

/** 回收站为全局公用模块，固定挂在「管理」下方 */
export const TRASH_MODULE: ModuleEntry = {
  id: 'trash',
  label: '回收站',
  path: '/trash',
  icon: 'trash',
};

export interface AppShellOptions {
  /** 当前激活的一级模块 */
  active: ModuleId;
  /** 顶栏标题 */
  title: string;
  /** 顶栏副标题 */
  subtitle?: string;
  /** 是否为管理员账号；缺省时从当前会话读取 */
  isAdmin?: boolean;
  /** 顶栏搜索框或搜索区容器，缺省不渲染 */
  search?: HTMLElement;
  /** 顶栏操作区节点 */
  actions?: HTMLElement[];
  /** 二级导航节点 */
  nav?: HTMLElement;
  /** 主内容区类名 */
  mainClass?: string;
  /** 点击一级模块时的回调，用于需要拦截默认导航的场景 */
  onNavigate?(path: string): void;
  /** 退出登录回调 */
  onLogout?(): void;
  /** 用户菜单额外项，追加在偏好/账号之前 */
  userMenuItems?: MenuItem[];
  /** 模块栏附加入口，追加在「管理」之后 */
  railExtraItems?: HTMLElement[];
}

export interface AppShell {
  /** 应用外壳根节点 */
  element: HTMLElement;
  /** 主内容区 */
  main: HTMLElement;
  /** 二级导航挂载点（未提供 nav 时为空） */
  navHost: HTMLElement;
  /** 左栏分隔条实例；未提供 nav 时为 null */
  navResizer: PaneResizer | null;
  /** 切换窄窗口下的二级导航展开状态 */
  toggleNav(): void;
}

/** 构建一级模块栏 */
function buildRail(options: AppShellOptions): HTMLElement {
  const rail = el('aside', { class: 'module-rail', 'aria-label': '主导航' });
  const isAdmin = options.isAdmin ?? Boolean(getSession().user?.is_admin);

  const brand = el('a', {
    class: 'rail-brand',
    href: '#/',
    'aria-label': 'Leonote 笔记工作台',
  });
  brand.appendChild(el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'L'));
  rail.appendChild(brand);

  const nav = el('nav', { class: 'rail-nav' });
  for (const module of PRIMARY_MODULES) {
    if (module.id === 'admin' && !isAdmin) continue;
    nav.appendChild(buildRailLink(module, options));
  }
  // 回收站是全局公用模块，固定挂在「管理」下方
  nav.appendChild(buildRailLink(TRASH_MODULE, options));
  for (const extra of options.railExtraItems ?? []) {
    nav.appendChild(extra);
  }
  rail.appendChild(nav);

  const bottom = el('nav', { class: 'rail-nav rail-nav-bottom', 'aria-label': '个人设置' });
  bottom.appendChild(buildRailLink(
    { id: 'preferences', label: '偏好', path: '/preferences', icon: 'settings' },
    options,
  ));
  bottom.appendChild(buildRailLink(
    { id: 'account', label: '账号', path: '/account', icon: 'user' },
    options,
  ));
  const userHost = el('div', { class: 'rail-user' });
  userHost.appendChild(buildUserMenu(options));
  bottom.appendChild(userHost);
  rail.appendChild(bottom);

  return rail;
}

/** 单个一级模块链接 */
function buildRailLink(module: ModuleEntry, options: AppShellOptions): HTMLElement {
  const active = options.active === module.id;
  const link = el('a', {
    class: `rail-link${active ? ' active' : ''}`,
    href: `#${module.path}`,
    title: module.label,
  });
  if (active) link.setAttribute('aria-current', 'page');
  link.appendChild(icon(module.icon, 20));
  link.appendChild(el('span', {}, module.label));
  link.addEventListener('click', (event) => {
    if (!options.onNavigate) return;
    event.preventDefault();
    options.onNavigate(module.path);
  });
  return link;
}

/** 供各页面复用的用户菜单额外项（打开分享链接、桌面设置） */
export function sharedUserMenuItems(): MenuItem[] {
  return [
    { key: 'share-link', label: '打开分享链接', onSelect: () => void import('./share-link').then((m) => m.openShareLinkDialog()) },
  ];
}

/** 退出登录：优先执行页面提供的清理钩子（保存未落盘内容），再调用后端登出 */
async function logoutNow(options: AppShellOptions): Promise<void> {
  if (options.onLogout) {
    await options.onLogout();
    return;
  }
  const next = await logout();
  setSession(next);
  toast('已退出登录', 'success');
}

/** 构建模块栏底部的用户头像入口（点击展开用户菜单） */
function buildUserMenu(options: AppShellOptions): HTMLElement {
  const session = getSession();
  const username = session.user?.username || '未登录';
  const button = el('button', { class: 'rail-avatar', 'aria-label': '用户菜单', type: 'button' });
  button.textContent = username.trim().charAt(0).toUpperCase() || 'L';
  button.title = username;

  void attachDropdown(button, () => {
    const items: MenuItem[] = [...(options.userMenuItems ?? [])];
    items.push({ key: 'preferences', label: '个人偏好', onSelect: () => options.onNavigate?.('/preferences') });
    items.push({ key: 'account', label: '账号与安全', onSelect: () => options.onNavigate?.('/account') });
    if (session.user?.is_admin) {
      items.push({ key: 'admin', label: '管理后台', onSelect: () => options.onNavigate?.('/admin') });
    }
    items.push({ key: 'logout', label: '退出登录', danger: true, onSelect: () => void logoutNow(options) });
    return items;
  });
  return button;
}

/** 构建顶栏 */
function buildTopbar(options: AppShellOptions, onToggleNav: () => void): HTMLElement {
  const topbar = el('header', { class: 'app-topbar' });

  const toggle = el('button', {
    class: 'icon-button mobile-nav-toggle',
    type: 'button',
    'aria-label': '打开或关闭栏目导航',
    'aria-expanded': 'false',
  });
  toggle.appendChild(icon('menu', 19));
  toggle.addEventListener('click', onToggleNav);
  topbar.appendChild(toggle);

  const title = el('div', { class: 'app-topbar-title' });
  title.appendChild(el('h1', {}, options.title));
  if (options.subtitle) title.appendChild(el('p', {}, options.subtitle));
  topbar.appendChild(title);

  if (options.search) {
    // 搜索区容器（含搜索框与类型过滤）直接挂载；裸输入框则包一层搜索容器
    if (options.search.classList.contains('global-search')) {
      topbar.appendChild(options.search);
    } else {
      const search = el('div', { class: 'global-search' });
      search.appendChild(icon('search', 17));
      options.search.classList.add('global-search-input');
      search.appendChild(options.search);
      search.appendChild(el('span', { class: 'kbd', 'aria-hidden': 'true' }, 'Ctrl K'));
      topbar.appendChild(search);
    }
  }

  const actions = el('div', { class: 'topbar-actions' });
  for (const action of options.actions ?? []) actions.appendChild(action);
  topbar.appendChild(actions);

  return topbar;
}

/** 构建应用外壳 */
export function createAppShell(options: AppShellOptions): AppShell {
  const shell = el('div', { class: 'app-shell' });
  const stage = el('div', { class: 'app-stage' });

  const navToggle = (): void => {
    const open = shell.classList.toggle('nav-open');
    const button = shell.querySelector('.mobile-nav-toggle');
    button?.setAttribute('aria-expanded', String(open));
  };

  shell.appendChild(buildRail(options));

  stage.appendChild(buildTopbar(options, navToggle));

  const body = el('div', { class: 'app-body' });
  let navResizer: PaneResizer | null = null;
  if (options.nav) {
    body.appendChild(options.nav);
    // 左栏分隔条：宽度写入 .app-body 的 --nav-w，由左栏 flex-basis 消费
    const navSeparator = el('div', {
      class: 'pane-separator nav-separator',
      'aria-label': '拖动调整左栏宽度',
    });
    body.appendChild(navSeparator);
    navResizer = attachPaneResizer(navSeparator, {
      min: NAV_MIN_W,
      def: 224,
      cssVar: '--nav-w',
      container: body,
      // 上限按容器宽度扣除主内容区保底，避免把主区挤没
      maxOf: (containerWidth) => Math.max(NAV_MIN_W, containerWidth - MAIN_MIN_W - 5),
      storageKey: 'leonote.pane.nav-width',
      ariaLabel: '拖动调整左栏宽度',
    });
  }
  const main = el('main', { class: `app-main ${options.mainClass ?? ''}`.trim(), tabindex: '-1' });
  body.appendChild(main);
  stage.appendChild(body);
  shell.appendChild(stage);

  return {
    element: shell,
    main,
    navHost: body,
    navResizer,
    toggleNav: navToggle,
  };
}

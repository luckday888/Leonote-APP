// 极简 hash 路由：根据 hash 切换视图
// 视图：登录（未登录）、工作台（登录），后续里程碑增加 trash/tags/search/settings/admin/share

import type { SessionInfo } from './ipc/session';
import { renderLogin } from './views/login';
import { renderWorkspace } from './views/workspace';
import { renderAccount } from './views/account';
import { renderPreferences } from './views/preferences';
import { renderTodos } from './views/todos';
import { renderMindmaps } from './views/mindmaps';
import { renderAdmin } from './views/admin';
import { renderShareView } from './views/share-view';
import { renderImport } from './views/import';
import { notebookTree } from './ipc/notebooks';
import { setTheme } from './core/theme';
import { clear, el } from './core/dom';

/** 路由表：hash 路径 → 渲染函数 */
type RouteHandler = () => void | (() => void);

const routes = new Map<string, RouteHandler>();
let viewCleanup: (() => void) | undefined;

/** 挂载根节点 */
const root = document.getElementById('app')!;

/** 当前会话（登录态） */
let currentSession: SessionInfo = { logged_in: false, server_url: '', user: null };

/** 注册路由 */
function register(path: string, handler: RouteHandler): void {
  routes.set(path, handler);
}

/** 解析当前 hash，返回路径与 query */
function parseHash(): { path: string; query: URLSearchParams } {
  const raw = window.location.hash.slice(1) || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  return { path: pathPart || '/', query: new URLSearchParams(queryPart) };
}

/** 渲染当前 hash 对应视图 */
function render(): void {
  const { path } = parseHash();
  const handler = routes.get(path)
    ?? (path.startsWith('/s/') ? routes.get('/share') : undefined)
    ?? routes.get('/');
  viewCleanup?.();
  viewCleanup = handler ? (handler() ?? undefined) : undefined;
}

/** 初始化路由并渲染初始视图 */
export function initRouter(session: SessionInfo): void {
  currentSession = session;

  // 首页按登录态分流：已登录工作台，未登录登录页
  register('/', () => {
    if (currentSession.logged_in) {
      renderWorkspace(root, currentSession);
    } else {
      renderLogin(root, currentSession);
    }
  });

  register('/account', () => {
    if (!currentSession.logged_in) {
      renderLogin(root, currentSession);
      return;
    }
    return renderAccount(root, {
      onBack: () => navigate('/'),
      onSessionInvalid: () => {
        window.location.hash = '/';
        setSession({
          logged_in: false,
          server_url: currentSession.server_url,
          user: null,
        });
      },
      onProfileUpdated: (profile) => {
        if (currentSession.user) {
          currentSession.user.username = profile.username;
          currentSession.user.email = profile.email;
          currentSession.user.is_admin = profile.is_admin;
        }
      },
      onError: () => undefined,
    });
  });

  register('/preferences', () => {
    if (!currentSession.logged_in) {
      renderLogin(root, currentSession);
      return;
    }
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void (async () => {
      const tree = await notebookTree();
      const view = await renderPreferences(root, {
        notebooks: tree.notebooks
          .filter((notebook) => notebook.shared_role === 'none' && !notebook.deleted_at)
          .map((notebook) => ({ pid: notebook.pid, title: notebook.title })),
        refreshOnline: true,
        onChange: (preferences) => setTheme(preferences.theme),
        onError: () => undefined,
      });
      if (cancelled) {
        view.destroy();
        return;
      }
      cleanup = () => view.destroy();
      const header = el('header', { class: 'settings-header' });
      const back = el('button', { type: 'button' }, '← 返回工作台');
      back.addEventListener('click', () => navigate('/'));
      header.appendChild(back);
      root.querySelector('.preferences-view')?.prepend(header);
    })().catch((error: unknown) => {
      if (cancelled) return;
      clear(root);
      const message = el('p', { class: 'error settings-error' },
        error instanceof Error ? error.message : '个人偏好加载失败');
      const back = el('button', { type: 'button' }, '返回工作台');
      back.addEventListener('click', () => navigate('/'));
      root.append(back, message);
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  });

  register('/todos', () => {
    if (!currentSession.logged_in) {
      renderLogin(root, currentSession);
      return;
    }
    const cleanup = renderTodos(root, { onError: () => undefined });
    prependBack(root, '.todo-page');
    return cleanup;
  });

  register('/mindmaps', () => {
    if (!currentSession.logged_in) {
      renderLogin(root, currentSession);
      return;
    }
    return renderMindmaps(root, {
      onExit: () => navigate('/'),
      onError: () => undefined,
    });
  });

  register('/admin', () => {
    if (!currentSession.logged_in) {
      renderLogin(root, currentSession);
      return;
    }
    if (!currentSession.user?.is_admin) {
      clear(root);
      const message = el('p', { class: 'error settings-error' }, '当前账号没有管理后台权限');
      const back = el('button', { type: 'button' }, '返回工作台');
      back.addEventListener('click', () => navigate('/'));
      root.append(back, message);
      return;
    }
    return renderAdmin(root, {
      onExit: () => navigate('/'),
      onReloginRequired: () => {
        window.location.hash = '/';
        setSession({ logged_in: false, server_url: currentSession.server_url, user: null });
      },
    });
  });

  register('/share', () => {
    const { path, query } = parseHash();
    const share = query.get('token') || (path.startsWith('/s/') ? path.slice(3) : '');
    return renderShareView(root, share, { serverUrl: currentSession.server_url });
  });

  register('/import', () => {
    if (!currentSession.logged_in) {
      renderLogin(root, currentSession);
      return;
    }
    renderImport(root, { onComplete: () => undefined });
    prependBack(root, '.import-view');
  });

  // 监听 hash 变化
  window.addEventListener('hashchange', render);
  render();
}

/** 更新会话状态（登录/登出后调用） */
export function setSession(session: SessionInfo): void {
  currentSession = session;
  render();
}

/** 页面导航；重复进入当前路径时也主动重渲染 */
export function navigate(path: string): void {
  const next = path.startsWith('/') ? path : `/${path}`;
  if (window.location.hash === `#${next}`) {
    render();
  } else {
    window.location.hash = next;
  }
}

/** 获取当前会话 */
export function getSession(): SessionInfo {
  return currentSession;
}

function prependBack(root: HTMLElement, selector: string): void {
  const page = root.querySelector(selector);
  if (!page) return;
  const header = el('header', { class: 'settings-header module-back-header' });
  const back = el('button', { type: 'button' }, '← 返回工作台');
  back.addEventListener('click', () => navigate('/'));
  header.appendChild(back);
  page.prepend(header);
}
// 极简 hash 路由：根据 hash 切换视图
// 视图：登录（未登录）、工作台（登录），后续里程碑增加 trash/tags/search/settings/admin/share

import type { SessionInfo } from './ipc/session';
import { renderLogin } from './views/login';
import { renderWorkspace } from './views/workspace';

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
  const handler = routes.get(path) ?? routes.get('/');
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

  // 监听 hash 变化
  window.addEventListener('hashchange', render);
  render();
}

/** 更新会话状态（登录/登出后调用） */
export function setSession(session: SessionInfo): void {
  currentSession = session;
  render();
}

/** 获取当前会话 */
export function getSession(): SessionInfo {
  return currentSession;
}
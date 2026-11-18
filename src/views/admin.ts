// 管理后台视图：Rust 权限门后的四个管理面板
// 集成方只需在普通入口按 session.user.is_admin 辅助隐藏，并调用 renderAdmin

import { clear, el } from '../core/dom';
import { adminSession, type AdminActor } from '../ipc/admin';
import { renderAdminUsers } from '../components/admin-users';
import { renderAdminSettings } from '../components/admin-settings';
import { renderAdminAudit } from '../components/admin-audit';
import { renderAdminTags } from '../components/admin-tags';
import { createAdminStyles, describeAdminError } from '../components/admin-ui';

export type AdminTab = 'users' | 'settings' | 'audit' | 'tags';

export interface AdminViewOptions {
  /** 首次进入展示的页签，默认用户管理 */
  initialTab?: AdminTab;
  /** 返回工作台；缺省时跳转 hash 根路由 */
  onExit?: () => void;
  /** 管理员重置本人密码后的会话失效处理 */
  onReloginRequired?: () => void;
}

const ADMIN_TABS: Array<{ id: AdminTab; label: string }> = [
  { id: 'users', label: '用户管理' },
  { id: 'settings', label: '站点设置' },
  { id: 'audit', label: '审计日志' },
  { id: 'tags', label: '标签管理' },
];

export function renderAdmin(root: HTMLElement, options: AdminViewOptions = {}): () => void {
  clear(root);
  const style = createAdminStyles();
  const app = el('div', { class: 'admin-app' });
  const shell = el('div', { class: 'admin-shell' });
  const loading = el('div', { class: 'admin-empty' }, '正在校验管理员权限…');
  shell.appendChild(loading);
  app.appendChild(shell);
  root.append(style, app);

  let disposed = false;
  let sequence = 0;
  let activeCleanup: (() => void) | undefined;
  let activeTab: AdminTab = options.initialTab ?? 'users';
  if (!ADMIN_TABS.some((tab) => tab.id === activeTab)) activeTab = 'users';

  const exit = (): void => {
    if (options.onExit) options.onExit();
    else window.location.hash = '/';
  };
  const relogin = (): void => {
    if (options.onReloginRequired) options.onReloginRequired();
    else exit();
  };

  async function initialize(): Promise<void> {
    const requestSequence = ++sequence;
    try {
      const actor = await adminSession();
      if (disposed || requestSequence !== sequence) return;
      renderConsole(actor);
    } catch (error) {
      if (disposed || requestSequence !== sequence) return;
      clear(shell);
      const denied = el('section', { class: 'admin-card' });
      denied.append(
        el('h1', {}, '无法进入管理后台'),
        el('p', { class: 'admin-danger-note', role: 'alert' }, describeAdminError(error)),
      );
      const back = el('button', { type: 'button' }, '返回工作台');
      back.addEventListener('click', exit);
      denied.appendChild(back);
      shell.appendChild(denied);
    }
  }

  function renderConsole(actor: AdminActor): void {
    clear(shell);
    const header = el('header', { class: 'admin-header' });
    const title = el('div');
    title.append(
      el('h1', {}, '管理后台'),
      el('div', { class: 'muted' }, `${actor.username} · ${actor.email}`),
    );
    const spacer = el('div', { class: 'admin-spacer' });
    const back = el('button', { type: 'button' }, '返回工作台');
    back.addEventListener('click', exit);
    header.append(title, spacer, back);

    const tabs = el('nav', { class: 'admin-tabs', 'aria-label': '管理后台功能' });
    const content = el('div');
    const buttons = new Map<AdminTab, HTMLButtonElement>();
    for (const tab of ADMIN_TABS) {
      const button = el('button', {
        type: 'button',
        class: 'admin-tab',
        'aria-label': tab.label,
      }, tab.label);
      button.addEventListener('click', () => activate(tab.id));
      buttons.set(tab.id, button);
      tabs.appendChild(button);
    }
    shell.append(header, tabs, content);

    function activate(tab: AdminTab): void {
      if (disposed) return;
      activeCleanup?.();
      activeCleanup = undefined;
      activeTab = tab;
      for (const [id, button] of buttons) {
        const selected = id === tab;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-current', selected ? 'page' : 'false');
      }
      clear(content);
      if (tab === 'users') {
        activeCleanup = renderAdminUsers(content, { actor, onReloginRequired: relogin });
      } else if (tab === 'settings') {
        activeCleanup = renderAdminSettings(content);
      } else if (tab === 'audit') {
        activeCleanup = renderAdminAudit(content);
      } else {
        activeCleanup = renderAdminTags(content);
      }
    }

    activate(activeTab);
  }

  void initialize();
  return () => {
    disposed = true;
    sequence += 1;
    activeCleanup?.();
    activeCleanup = undefined;
    clear(root);
  };
}

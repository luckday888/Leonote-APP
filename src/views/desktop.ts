// 桌面与同步设置：关闭到托盘、开机自启、全局快捷键、同步状态与检查更新
// 与通用偏好共用同一套二级导航，作为独立页面而非弹窗

import { clear, el } from '../core/dom';
import { toast } from '../components/toast';
import { createAppShell, sharedUserMenuItems } from '../components/app-shell';
import { icon } from '../components/icons';
import { navigate } from '../router';
import { syncNow, syncStatus } from '../ipc/sync';
import {
  desktopGetSettings,
  desktopSetCloseToTray,
  desktopSetAutostart,
  desktopSetGlobalShortcut,
  desktopSetGlobalShortcutEnabled,
  desktopCheckUpdates,
  type DesktopSettings,
} from '../ipc/desktop';

export interface DesktopViewOptions {
  onError?(error: unknown): void;
}

export function renderDesktop(root: HTMLElement, options: DesktopViewOptions = {}): () => void {
  clear(root);
  let destroyed = false;

  const page = el('div', { class: 'settings-page desktop-page' });

  const nav = el('aside', { class: 'app-secondary-nav', 'aria-label': '设置导航' });
  const navPref = el('section', { class: 'nav-section' });
  navPref.appendChild(el('div', { class: 'nav-section-head' }, '个人偏好'));
  const navItem = (label: string, active: boolean, path: string, iconName: string): HTMLElement => {
    const item = el('button', { class: `nav-item${active ? ' active' : ''}`, type: 'button' });
    item.appendChild(icon(iconName, 17));
    item.appendChild(el('span', { class: 'nav-item-label' }, label));
    item.addEventListener('click', () => navigate(path));
    return item;
  };
  navPref.append(
    navItem('通用偏好', false, '/preferences', 'settings'),
    navItem('编辑器偏好', false, '/preferences-editor', 'edit'),
    navItem('桌面与同步', true, '/desktop', 'monitor'),
  );
  nav.appendChild(navPref);
  const navAccount = el('section', { class: 'nav-section' });
  navAccount.appendChild(el('div', { class: 'nav-section-head' }, '账号'));
  navAccount.appendChild(navItem('账号与安全', false, '/account', 'shield'));
  nav.appendChild(navAccount);

  const content = el('div', { class: 'page-container' });
  const heading = el('div', { class: 'page-heading' });
  const headingText = el('div', { class: 'page-heading-text' });
  headingText.append(
    el('h2', {}, '桌面与同步'),
    el('p', {}, '托盘行为、开机自启、全局快捷键与同步状态。修改立即在本机生效。'),
  );
  heading.appendChild(headingText);
  content.appendChild(heading);

  // 同步状态卡片
  const syncCard = el('section', { class: 'content-card' });
  const syncHead = el('div', { class: 'card-head' });
  const syncHeadText = el('div', { class: 'card-head-text' });
  syncHeadText.append(el('h3', {}, '同步状态'), el('p', {}, '本地优先，出站队列按顺序提交。'));
  const syncButton = el('button', { class: 'button button-secondary' }, '立即同步');
  syncHead.append(syncHeadText, syncButton);
  const syncBody = el('div', { class: 'card-body' });
  const syncSummary = el('p', { class: 'muted' }, '正在读取同步状态…');
  syncBody.appendChild(syncSummary);
  syncCard.append(syncHead, syncBody);
  content.appendChild(syncCard);

  syncButton.addEventListener('click', () => {
    syncButton.disabled = true;
    syncSummary.textContent = '正在同步…';
    void syncNow()
      .then((result) => {
        syncSummary.textContent = result.last_error
          ? `同步未完成：${result.last_error}`
          : '同步已完成，所有待提交修改已推送。';
        if (result.state === 'error' || result.state === 'offline') {
          toast(result.last_error || '同步未完成，请稍后重试', 'error');
        } else {
          toast('同步完成', 'success');
        }
      })
      .catch((error: unknown) => {
        syncSummary.textContent = '同步失败，请稍后重试。';
        showError(error);
      })
      .finally(() => {
        syncButton.disabled = false;
      });
  });

  void syncStatus()
    .then((status) => {
      syncSummary.textContent = status.last_error
        ? `上次同步出错：${status.last_error}`
        : '当前已同步，没有待提交的修改。';
    })
    .catch((error: unknown) => {
      syncSummary.textContent = '同步状态读取失败。';
      showError(error);
    });

  // 桌面行为卡片
  const desktopCard = el('section', { class: 'content-card' });
  const desktopHead = el('div', { class: 'card-head' });
  const desktopHeadText = el('div', { class: 'card-head-text' });
  desktopHeadText.append(el('h3', {}, '桌面行为'), el('p', {}, '托盘、开机自启与全局快捷键。'));
  desktopHead.appendChild(desktopHeadText);
  const desktopBody = el('div', { class: 'card-body settings-form desktop-settings' });
  desktopCard.append(desktopHead, desktopBody);
  content.appendChild(desktopCard);

  const shell = createAppShell({
    active: 'preferences',
    title: '桌面与同步',
    subtitle: '托盘 · 自启 · 快捷键 · 更新',
    nav,
    mainClass: 'app-main-subtle',
    onNavigate: (path) => navigate(path),
    userMenuItems: sharedUserMenuItems(),
  });
  shell.main.appendChild(content);
  page.appendChild(shell.element);
  root.appendChild(page);

  const showError = (error: unknown): void => {
    options.onError?.(error);
    toast(error instanceof Error ? error.message : '操作失败，请稍后重试', 'error');
  };

  void desktopGetSettings()
    .then((settings) => {
      if (destroyed) return;
      renderDesktopSettings(desktopBody, settings, showError);
    })
    .catch(showError);

  return () => {
    destroyed = true;
  };
}

/** 渲染桌面行为控件 */
function renderDesktopSettings(
  container: HTMLElement,
  settings: DesktopSettings,
  showError: (error: unknown) => void,
): void {
  const closeTray = switchRow('关闭窗口时最小化到托盘', '关闭主窗口后应用继续在后台运行。', settings.close_to_tray);
  const autostart = switchRow('开机自动启动', '系统登录后自动运行 Leonote。', settings.autostart);
  const shortcutEnabled = switchRow('启用全局快速新建快捷键', '在任何窗口按下快捷键即可新建笔记。', settings.global_shortcut_enabled);

  const shortcutField = el('div', { class: 'field' });
  const shortcutLabel = el('label', { class: 'field-label' }, '全局快速新建快捷键');
  const shortcut = el('input', {
    class: 'input',
    type: 'text',
    placeholder: 'CommandOrControl+Shift+L',
    spellcheck: 'false',
  });
  shortcut.value = settings.global_shortcut;
  shortcut.disabled = !settings.global_shortcut_enabled;
  shortcutLabel.appendChild(shortcut);
  const hint = el('p', { class: 'field-hint' },
    '使用 + 连接修饰键，例如 CommandOrControl+Shift+L；修改立即生效。');
  shortcutField.append(shortcutLabel, shortcut, hint);

  const updates = el('button', { class: 'button button-secondary', type: 'button' }, '检查更新');
  updates.addEventListener('click', () => {
    updates.disabled = true;
    void desktopCheckUpdates()
      .catch(showError)
      .finally(() => {
        updates.disabled = false;
      });
  });

  container.append(closeTray.row, autostart.row, shortcutEnabled.row, shortcutField, updates);

  const save = (operation: () => Promise<DesktopSettings>, applied: (next: DesktopSettings) => void): void => {
    void operation()
      .then((next) => {
        applied(next);
        toast('已保存', 'success');
      })
      .catch(showError);
  };

  closeTray.input.addEventListener('change', () => {
    save(() => desktopSetCloseToTray(closeTray.input.checked), () => undefined);
  });
  autostart.input.addEventListener('change', () => {
    save(() => desktopSetAutostart(autostart.input.checked), () => undefined);
  });
  shortcutEnabled.input.addEventListener('change', () => {
    save(
      () => desktopSetGlobalShortcutEnabled(shortcutEnabled.input.checked),
      (next) => {
        shortcutEnabled.input.checked = next.global_shortcut_enabled;
        shortcut.disabled = !next.global_shortcut_enabled;
      },
    );
  });
  shortcut.addEventListener('change', () => {
    save(
      () => desktopSetGlobalShortcut(shortcut.value.trim()),
      (next) => {
        shortcut.value = next.global_shortcut;
      },
    );
  });
}

/** 带说明文字的开关行 */
function switchRow(label: string, description: string, checked: boolean): {
  row: HTMLElement;
  input: HTMLInputElement;
} {
  const row = el('div', { class: 'setting-row' });
  const main = el('div', { class: 'setting-row-main' });
  main.append(el('strong', {}, label), el('p', {}, description));
  const control = el('div', { class: 'setting-row-control toggle-control' });
  const wrapper = el('label', { class: 'switch' });
  const input = el('input', { type: 'checkbox' });
  input.checked = checked;
  wrapper.append(input, el('span', { class: 'switch-track' }));
  control.appendChild(wrapper);
  row.append(main, control);
  return { row, input };
}

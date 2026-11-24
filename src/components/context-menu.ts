// 右键菜单：在鼠标位置弹出，复用 dropdown 的图标/分隔线/级联子菜单渲染
// 与 Web 端 openContextMenu 行为对齐：优先向下展开，空间不足向上翻转，限制在视口内

import { el } from '../core/dom';
import { icon } from './icons';
import type { MenuItem } from './dropdown';

/** 右键菜单锚点：鼠标事件（有坐标）或 DOM 元素（贴其左下角） */
export type ContextMenuTarget = MouseEvent | HTMLElement;

/** 打开右键菜单，返回关闭函数 */
export function openContextMenu(target: ContextMenuTarget, items: MenuItem[]): () => void {
  const root = el('div', { class: 'dropdown is-open dropdown-context-root' });
  const menu = el('div', { class: 'dropdown-menu is-open', role: 'menu' });
  root.appendChild(menu);
  document.body.appendChild(root);

  const submenus: HTMLElement[] = [];
  let closed = false;

  function close(): void {
    if (closed) return;
    closed = true;
    document.removeEventListener('mousedown', onDocMousedown, true);
    document.removeEventListener('keydown', onKeydown, true);
    root.remove();
    for (const sub of submenus) sub.remove();
    submenus.length = 0;
  }

  function onDocMousedown(event: MouseEvent): void {
    const node = event.target as Node;
    if (root.contains(node)) return;
    if (submenus.some((sub) => sub.contains(node))) return;
    close();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') close();
  }

  /** 渲染一层菜单；带 children 的项在 hover/focus 时向右侧展开子菜单 */
  function renderLevel(container: HTMLElement, levelItems: MenuItem[]): void {
    for (const item of levelItems) {
      if (item.divider) {
        container.appendChild(el('div', { class: 'dropdown-divider' }));
        continue;
      }
      const children = item.children ?? [];
      const button = el('button', {
        class: `dropdown-item${item.danger ? ' danger' : ''}${children.length ? ' has-submenu' : ''}`,
        role: 'menuitem',
        type: 'button',
      });
      if (item.icon) button.appendChild(icon(item.icon, 16));
      button.appendChild(el('span', { class: 'dropdown-item-text' }, item.label));
      if (children.length) {
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
        button.appendChild(icon('chevronRight', 14, 'dropdown-submenu-arrow'));
      }
      if (item.disabled) button.setAttribute('disabled', 'true');

      if (children.length) {
        const submenu = el('div', { class: 'dropdown-menu dropdown-submenu', role: 'menu' });
        let openSub: HTMLElement | null = null;

        const closeSub = (): void => {
          if (openSub) {
            openSub.hidden = true;
            openSub.remove();
            const index = submenus.indexOf(openSub);
            if (index >= 0) submenus.splice(index, 1);
            openSub = null;
          }
          button.setAttribute('aria-expanded', 'false');
        };

        const showSub = (): void => {
          if (openSub) return;
          renderLevel(submenu, children);
          document.body.appendChild(submenu);
          submenus.push(submenu);
          openSub = submenu;
          button.setAttribute('aria-expanded', 'true');
          const anchor = button.getBoundingClientRect();
          const width = submenu.offsetWidth;
          const height = submenu.offsetHeight;
          let left = anchor.right - 4;
          // 越出视口右缘时翻到父项左侧
          if (left + width > window.innerWidth - 8) left = anchor.left - width + 4;
          left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
          let top = anchor.top - 6;
          if (top + height > window.innerHeight - 8) {
            top = Math.max(8, window.innerHeight - height - 8);
          }
          submenu.style.left = `${left}px`;
          submenu.style.top = `${top}px`;
        };

        button.addEventListener('mouseenter', showSub);
        button.addEventListener('focus', showSub);
        button.addEventListener('mouseleave', (event) => {
          const to = event.relatedTarget as Node | null;
          if (to && openSub?.contains(to)) return;
          closeSub();
        });
      }

      button.addEventListener('click', () => {
        if (item.disabled) return;
        close();
        item.onSelect?.();
      });
      container.appendChild(button);
    }
  }

  renderLevel(menu, items);

  const isEvent = typeof (target as MouseEvent).clientX === 'number';
  const margin = 8;
  const width = menu.offsetWidth || 210;
  const height = menu.offsetHeight || 0;
  let x: number;
  let anchorTop: number;
  let anchorBottom: number;
  if (isEvent) {
    const event = target as MouseEvent;
    x = event.clientX;
    anchorTop = event.clientY;
    anchorBottom = event.clientY;
  } else {
    const rect = (target as HTMLElement).getBoundingClientRect();
    x = rect.left;
    anchorTop = rect.top;
    anchorBottom = rect.bottom;
  }
  x = Math.max(margin, Math.min(x, window.innerWidth - width - margin));
  // 优先向下展开；下边空间不足时改为向上展开，再兜底收敛进视口
  let y = anchorBottom;
  if (height && y + height > window.innerHeight - margin) y = anchorTop - height;
  y = Math.max(margin, Math.min(y, window.innerHeight - height - margin));

  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  document.addEventListener('mousedown', onDocMousedown, true);
  document.addEventListener('keydown', onKeydown, true);
  return close;
}

// Dropdown 下拉菜单：点击外部关闭、键盘可选、aria 标注
// 约束：返回 destroy 函数移除监听；菜单项由调用方提供

import { el } from '../core/dom';

/** 菜单项 */
export interface MenuItem {
  /** 唯一 key */
  key: string;
  /** 显示文案 */
  label: string;
  /** 危险项（红色文案） */
  danger?: boolean;
  /** 禁用 */
  disabled?: boolean;
  /** 点击回调 */
  onSelect?: () => void;
}

/** 下拉菜单实例：destroy 后移除全部监听 */
export interface Dropdown {
  destroy(): void;
}

/** 绑定一个触发按钮：点击弹出菜单，点击外部/Esc 关闭 */
export function attachDropdown(trigger: HTMLElement, items: () => MenuItem[]): Dropdown {
  let menu: HTMLElement | null = null;

  function close(): void {
    if (menu) {
      menu.remove();
      menu = null;
      document.removeEventListener('mousedown', onDocMousedown, true);
      document.removeEventListener('keydown', onKeydown, true);
    }
  }

  function open(): void {
    close();
    menu = el('div', { class: 'dropdown-menu', role: 'menu' });
    for (const item of items()) {
      const btn = el('button', {
        class: `dropdown-item${item.danger ? ' danger' : ''}`,
        role: 'menuitem',
      }, item.label);
      if (item.disabled) btn.setAttribute('disabled', 'true');
      btn.addEventListener('click', () => {
        close();
        item.onSelect?.();
      });
      menu.appendChild(btn);
    }
    // 优先在触发按钮下方展开；空间不足时向上翻转，并限制在视口内。
    const rect = trigger.getBoundingClientRect();
    document.body.appendChild(menu);
    const menuWidth = menu.offsetWidth;
    const menuHeight = menu.offsetHeight;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    const below = rect.bottom + 4;
    const top = below + menuHeight <= window.innerHeight - 8
      ? below
      : Math.max(8, rect.top - menuHeight - 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    document.addEventListener('mousedown', onDocMousedown, true);
    document.addEventListener('keydown', onKeydown, true);
  }

  function onDocMousedown(e: MouseEvent): void {
    if (menu && !menu.contains(e.target as Node) && e.target !== trigger) {
      close();
    }
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') close();
  }

  function onTriggerClick(): void {
    if (menu) close();
    else open();
  }

  trigger.addEventListener('click', onTriggerClick);

  return {
    destroy: () => {
      close();
      trigger.removeEventListener('click', onTriggerClick);
    },
  };
}

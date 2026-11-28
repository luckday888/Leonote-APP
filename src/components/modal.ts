// Modal 模态框：焦点陷阱、Esc 关闭、遮罩点击关闭、aria 标注
// 约束：open 返回 close 函数；关闭时恢复焦点、移除监听

import { el } from '../core/dom';
import { icon } from './icons';

/** Modal 选项 */
export interface ModalOptions {
  /** 标题 */
  title: string;
  /** 正文内容节点（由调用方构建并负责其生命周期） */
  content: HTMLElement;
  /** 底部按钮区（可空） */
  footer?: HTMLElement;
  /** 关闭回调（Esc/遮罩/按钮关闭时触发） */
  onClose?: () => void;
  /** 是否允许 Esc/遮罩关闭（危险操作确认弹窗可禁止） */
  dismissible?: boolean;
}

/** 打开模态框，返回 close 函数；同一时间允许多个（栈式） */
export function openModal(opts: ModalOptions): () => void {
  const overlay = el('div', { class: 'modal-overlay' });
  const dialog = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
  dialog.setAttribute('aria-label', opts.title);

  // 标题栏
  const header = el('div', { class: 'modal-header' });
  header.append(el('h2', {}, opts.title));
  const closeBtn = el('button', { class: 'modal-close icon-button', 'aria-label': '关闭' });
  closeBtn.appendChild(icon('close', 18));
  header.appendChild(closeBtn);

  const body = el('div', { class: 'modal-body' });
  body.appendChild(opts.content);

  dialog.append(header, body);
  if (opts.footer) {
    const footer = el('div', { class: 'modal-footer' });
    footer.appendChild(opts.footer);
    dialog.appendChild(footer);
  }
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  // 焦点移入弹窗
  const prevFocus = document.activeElement as HTMLElement | null;
  const focusables = (): HTMLElement[] =>
    Array.from(
      dialog.querySelectorAll<HTMLElement>('button, input, textarea, select, [tabindex]:not([tabindex="-1"])'),
    ).filter((n) => !n.hasAttribute('disabled'));

  const first = focusables()[0];
  (first ?? closeBtn).focus();

  const dismissible = opts.dismissible ?? true;

  function close(): void {
    document.removeEventListener('keydown', onKeydown, true);
    overlay.remove();
    prevFocus?.focus();
    opts.onClose?.();
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && dismissible) {
      e.stopPropagation();
      close();
      return;
    }
    // 焦点陷阱：Tab 循环
    if (e.key === 'Tab') {
      const items = focusables();
      if (items.length === 0) return;
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    }
  }

  document.addEventListener('keydown', onKeydown, true);

  if (dismissible) {
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) close();
    });
  }
  closeBtn.addEventListener('click', close);

  return close;
}

/**
 * 文本输入弹窗：返回输入的文本；取消或未填写返回 null。
 * 用于批量重命名等需要逐条输入的场景。
 */
export function openTextPrompt(options: {
  title: string;
  label: string;
  value?: string;
  confirmText?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    const form = el('form', { class: 'modal-form' });
    const label = el('label', { class: 'field' });
    const labelText = el('span', { class: 'field-label' }, options.label);
    const input = el('input', { class: 'input', type: 'text', maxlength: '500' });
    input.value = options.value ?? '';
    label.append(labelText, input);
    const actions = el('div', { class: 'modal-actions' });
    const cancel = el('button', { type: 'button' }, '取消');
    const submit = el('button', { class: 'primary', type: 'submit' }, options.confirmText ?? '确定');
    actions.append(cancel, submit);
    form.append(label, actions);

    let settled = false;
    const finish = (value: string | null): void => {
      if (settled) return;
      settled = true;
      close();
      resolve(value);
    };
    const close = openModal({
      title: options.title,
      content: form,
      onClose: () => {
        if (settled) return;
        settled = true;
        resolve(null);
      },
    });
    cancel.addEventListener('click', () => finish(null));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      finish(input.value);
    });
    input.focus();
    input.select();
  });
}

/** 确认弹窗：危险操作二次确认（红色描边按钮），返回 true/false 经 callback */
export function openConfirm(opts: {
  title: string;
  message: string;
  confirmText?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}): () => void {
  const content = el('p', { class: 'confirm-message' }, opts.message);
  const footer = el('div', { class: 'modal-actions' });

  const cancelBtn = el('button', {}, '取消');
  const confirmBtn = el(
    'button',
    { class: opts.danger ? 'danger-outline' : 'primary' },
    opts.confirmText ?? '确认',
  );
  footer.append(cancelBtn, confirmBtn);

  // confirmed 标记：确认后关闭不再触发 onCancel
  let confirmed = false;

  const close = openModal({
    title: opts.title,
    content,
    footer,
    dismissible: true,
    onClose: () => {
      if (!confirmed) opts.onCancel?.();
    },
  });

  cancelBtn.addEventListener('click', () => close());
  confirmBtn.addEventListener('click', () => {
    confirmed = true;
    opts.onConfirm();
    close();
  });

  return close;
}

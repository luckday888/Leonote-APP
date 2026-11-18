// 正文版本冲突对话框：双版本对照、放弃本地、另存副本与复制内容

import { el } from '../core/dom';
import { openModal } from './modal';

export interface ConflictDialogOptions {
  localTitle: string;
  serverTitle: string;
  localContent: string;
  serverContent: string;
  onDiscard(): void;
  onSaveCopy(): Promise<void>;
  onCopyText(): Promise<void>;
  onError(error: unknown): void;
}

/** 打开冲突对话框，所有正文均使用 textarea 展示，不注入 HTML */
export function openConflictDialog(options: ConflictDialogOptions): () => void {
  const content = el('div', { class: 'conflict-dialog' });
  const hint = el('p', { class: 'confirm-message' }, '服务器版本与本地草稿均已保留，请选择处理方式。');
  const columns = el('div', { class: 'conflict-columns' });
  columns.append(
    conflictColumn('我的版本', options.localTitle, options.localContent),
    conflictColumn('服务器版本', options.serverTitle, options.serverContent),
  );
  const actions = el('div', { class: 'modal-actions conflict-actions' });
  const copyText = el('button', {}, '复制本地内容');
  const saveCopy = el('button', {}, '另存冲突副本');
  const discard = el('button', { class: 'danger-outline' }, '放弃本地修改');
  actions.append(copyText, saveCopy, discard);
  content.append(hint, columns, actions);

  const close = openModal({ title: '保存冲突', content, dismissible: false });
  discard.addEventListener('click', () => {
    options.onDiscard();
    close();
  });
  copyText.addEventListener('click', () => {
    void options.onCopyText().then(close).catch(options.onError);
  });
  saveCopy.addEventListener('click', () => {
    void options.onSaveCopy().then(close).catch(options.onError);
  });
  return close;
}

function conflictColumn(label: string, title: string, body: string): HTMLElement {
  const column = el('section', { class: 'conflict-column' });
  const heading = el('h3', {}, `${label}：${title || '无标题'}`);
  const textarea = el('textarea', {
    class: 'conflict-content',
    readonly: 'true',
    'aria-label': label,
  });
  textarea.value = body;
  column.append(heading, textarea);
  return column;
}

// 历史版本面板：摘要列表、正文查看与回滚确认

import { el, clear } from '../core/dom';
import type { HistoryDetail, HistorySummary } from '../ipc/history';
import { openModal, openConfirm } from './modal';

export interface HistoryPanelOptions {
  summaries: HistorySummary[];
  onGet(version: number): Promise<HistoryDetail>;
  onRollback(version: number): Promise<void>;
  onError(error: unknown): void;
}

/** 打开历史版本面板 */
export function openHistoryPanel(options: HistoryPanelOptions): () => void {
  const content = el('div', { class: 'history-panel' });
  const list = el('div', { class: 'history-list' });
  const preview = el('div', { class: 'history-preview' }, '选择版本查看内容');
  content.append(list, preview);
  const close = openModal({ title: '历史版本', content });

  for (const summary of options.summaries) {
    const row = el('div', { class: 'history-row' });
    const view = el('button', {}, `版本 ${summary.version}：${summary.title || '无标题'}`);
    const meta = el('span', {}, `${summary.created_by ?? '未知用户'} · ${summary.created_at}`);
    const rollback = el('button', {}, '回滚');
    row.append(view, meta, rollback);
    list.appendChild(row);
    view.addEventListener('click', () => {
      void options.onGet(summary.version).then((detail) => {
        clear(preview);
        const title = el('h3', {}, `版本 ${detail.version}：${detail.title || '无标题'}`);
        const body = el('textarea', { class: 'history-content', readonly: 'true' });
        body.value = detail.content ?? detail.rendered_html ?? '';
        preview.append(title, body);
      }).catch(options.onError);
    });
    rollback.addEventListener('click', () => {
      openConfirm({
        title: '回滚历史版本',
        message: `将以版本 ${summary.version} 的内容生成一个新版本，现有历史不会删除。`,
        confirmText: '回滚',
        onConfirm: () => {
          void options.onRollback(summary.version).then(close).catch(options.onError);
        },
      });
    });
  }
  return close;
}

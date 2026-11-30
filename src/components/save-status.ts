// 编辑器保存状态：未改动、未保存、保存中、已保存、离线与冲突

import { el } from '../core/dom';

export type SaveState = 'clean' | 'dirty' | 'saving' | 'saved' | 'offline' | 'conflict' | 'error' | 'uploading';

/** 保存状态小组件 */
export class SaveStatus {
  readonly element: HTMLElement;

  constructor() {
    this.element = el('span', { class: 'save-status', role: 'status', 'aria-live': 'polite' });
    this.update('saved');
  }

  update(state: SaveState): void {
    const labels: Record<SaveState, string> = {
      clean: '未改动',
      dirty: '有未保存修改',
      saving: '保存中…',
      saved: `已保存到本地 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`,
      offline: '离线，等待同步',
      conflict: '保存冲突',
      error: '保存失败',
      uploading: '图片上传中…',
    };
    this.element.dataset.state = state;
    this.element.textContent = labels[state];
  }
}

// 笔记列表：摘要/紧凑视图、置顶分组、行内操作、游标增量渲染与滚动加载

import { el, clear } from '../core/dom';
import { toRelativeTime } from '../core/time';
import type { Note } from '../ipc/notes';
import { attachDropdown, type Dropdown, type MenuItem } from './dropdown';
import { openContextMenu } from './context-menu';

export interface NoteListActions {
  onSelect(note: Note): void;
  onCreate(): void;
  onLoadMore(): Promise<void>;
  onMove?(note: Note): void;
  onDuplicate?(note: Note): void;
  onExport?(note: Note): void;
  onShare?(note: Note): void;
  onDelete?(note: Note): void;
  canManage?(note: Note): boolean;
  /** 笔记行菜单项；缺省时使用内置的基础菜单 */
  menuItems?(note: Note): MenuItem[];
}

export type NoteListViewMode = 'summary' | 'list';

/** 笔记列表组件，数据请求由工作台视图完成 */
export class NoteListView {
  private notes: Note[] = [];
  private selectedPid: string | null = null;
  private hasMore = false;
  private loading = false;
  private observer: IntersectionObserver;
  private sentinel: HTMLElement | null = null;
  private dropdowns: Dropdown[] = [];
  private viewMode: NoteListViewMode = 'summary';

  constructor(
    private readonly container: HTMLElement,
    private readonly actions: NoteListActions,
  ) {
    this.observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) this.startLoadMore();
    }, { root: container, rootMargin: '160px' });
  }

  setLoading(): void {
    this.loading = true;
    this.render();
  }

  reset(notes: Note[], hasMore: boolean): void {
    this.notes = deduplicate(notes);
    this.hasMore = hasMore;
    this.loading = false;
    this.container.scrollTop = 0;
    this.render();
  }

  append(notes: Note[], hasMore: boolean): void {
    this.notes = deduplicate([...this.notes, ...notes]);
    this.hasMore = hasMore;
    this.loading = false;
    this.render();
  }

  setSelected(pid: string | null): void {
    this.selectedPid = pid;
    for (const card of this.container.querySelectorAll<HTMLElement>('[data-note-pid]')) {
      const selected = card.dataset.notePid === pid;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-selected', String(selected));
    }
  }

  setViewMode(mode: NoteListViewMode): void {
    this.viewMode = mode;
    this.container.classList.toggle('note-list-compact', mode === 'list');
    this.render();
  }

  getViewMode(): NoteListViewMode {
    return this.viewMode;
  }

  destroy(): void {
    this.observer.disconnect();
    this.destroyDropdowns();
    clear(this.container);
  }

  private startLoadMore(): void {
    if (this.loading || !this.hasMore) return;
    this.loading = true;
    this.render();
    void this.actions.onLoadMore().finally(() => {
      this.loading = false;
      this.render();
    });
  }

  private destroyDropdowns(): void {
    for (const dropdown of this.dropdowns) dropdown.destroy();
    this.dropdowns = [];
  }

  private render(): void {
    if (this.sentinel) this.observer.unobserve(this.sentinel);
    this.destroyDropdowns();
    const scrollTop = this.container.scrollTop;
    clear(this.container);

    if (this.notes.length === 0 && !this.loading) {
      const empty = el('div', { class: 'note-list-empty' });
      empty.append(
        el('p', {}, '当前范围暂无笔记'),
        el('button', { class: 'primary' }, '新建第一篇'),
      );
      empty.querySelector('button')?.addEventListener('click', () => this.actions.onCreate());
      this.container.appendChild(empty);
      return;
    }

    let pinnedRendered = false;
    let regularRendered = false;
    for (const note of this.notes) {
      if (note.is_pinned && !pinnedRendered) {
        this.container.appendChild(el('div', { class: 'note-list-section' }, '置顶'));
        pinnedRendered = true;
      }
      if (!note.is_pinned && !regularRendered) {
        this.container.appendChild(el('div', { class: 'note-list-section' }, pinnedRendered ? '其他' : '笔记'));
        regularRendered = true;
      }
      this.container.appendChild(this.renderNote(note));
    }

    if (this.loading) this.container.appendChild(el('div', { class: 'note-list-loading' }, '加载中…'));
    if (this.hasMore) {
      this.sentinel = el('div', { class: 'note-list-sentinel', 'aria-hidden': 'true' });
      this.container.appendChild(this.sentinel);
      this.observer.observe(this.sentinel);
    } else {
      this.sentinel = null;
    }
    this.container.scrollTop = scrollTop;
  }

  /** 笔记行菜单项：优先由调用方提供，否则回退到基础操作集 */
  private buildMenuItems(note: Note, manageable: boolean): MenuItem[] {
    const custom = this.actions.menuItems?.(note);
    if (custom) return custom;
    return [
      { key: 'move', label: '移动到笔记本…', icon: 'arrowRight', disabled: !manageable || !this.actions.onMove, onSelect: () => this.actions.onMove?.(note) },
      { key: 'copy', label: '复制到笔记本…', icon: 'copy', disabled: !manageable || !this.actions.onDuplicate, onSelect: () => this.actions.onDuplicate?.(note) },
      { key: 'export', label: '导出…', icon: 'download', disabled: !manageable || !this.actions.onExport, onSelect: () => this.actions.onExport?.(note) },
      { key: 'share', label: '分享…', icon: 'share', disabled: !manageable || !this.actions.onShare, onSelect: () => this.actions.onShare?.(note) },
      { key: 'divider', label: '', divider: true },
      { key: 'delete', label: '移入回收站', icon: 'trash', danger: true, disabled: !manageable || !this.actions.onDelete, onSelect: () => this.actions.onDelete?.(note) },
    ];
  }

  private renderNote(note: Note): HTMLElement {
    const card = el('article', {
      class: `note-card${note.pid === this.selectedPid ? ' is-selected' : ''}${this.viewMode === 'list' ? ' is-compact' : ''}`,
      role: 'option',
      tabindex: '0',
      'aria-selected': String(note.pid === this.selectedPid),
      'aria-haspopup': 'menu',
      title: '右键或 Shift+F10 查看操作',
    });
    card.dataset.notePid = note.pid;
    const top = el('div', { class: 'note-card-top' });
    if (note.is_pinned) top.appendChild(el('span', { class: 'note-pin', title: '置顶' }, '◆'));
    top.appendChild(el('span', { class: 'note-card-title' }, note.title.trim() || '无标题'));
    const more = el('button', { class: 'note-card-more', type: 'button', 'aria-label': `笔记操作：${note.title || '无标题'}` }, '⋯');
    top.appendChild(more);
    const manageable = this.actions.canManage?.(note) ?? true;
    const menuItems = this.buildMenuItems(note, manageable);
    this.dropdowns.push(attachDropdown(more, () => menuItems));
    // 右键菜单与「⋯」按钮共用同一套菜单项
    card.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openContextMenu(event, menuItems);
    });
    const summary = el('p', { class: 'note-card-summary' });
    if (note.search_snippet !== undefined) appendSafeSnippet(summary, note.search_snippet);
    else summary.textContent = note.summary || '暂无内容';
    const foot = el('div', { class: 'note-card-foot' });
    foot.append(
      el('time', { datetime: note.updated_at }, toRelativeTime(note.updated_at)),
      el('span', { class: 'note-type' }, note.content_type === 'markdown' ? 'MD' : '富文本'),
    );
    card.append(top, summary, foot);
    const select = (): void => this.actions.onSelect(note);
    card.addEventListener('mousedown', (event) => {
      if (event.button !== 0 || (event.target as HTMLElement).closest('.note-card-more')) return;
      event.preventDefault();
      select();
    });
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select();
      }
      if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
        event.preventDefault();
        more.click();
      }
    });
    return card;
  }
}

/** 仅保留服务端搜索片段中的文本和 mark 元素，其他标签与属性全部丢弃 */
/** 安全渲染搜索片段：仅保留文本与 <mark> 高亮，丢弃其余 HTML 标签 */
export function appendSafeSnippet(container: HTMLElement, snippet: string): void {
  const document = new DOMParser().parseFromString(snippet, 'text/html');
  const appendNodes = (source: Node, target: HTMLElement): void => {
    for (const child of source.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        target.appendChild(window.document.createTextNode(child.textContent ?? ''));
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const element = child as HTMLElement;
        if (element.tagName === 'MARK') {
          const mark = window.document.createElement('mark');
          appendNodes(element, mark);
          target.appendChild(mark);
        } else {
          appendNodes(element, target);
        }
      }
    }
  };
  appendNodes(document.body, container);
}

function deduplicate(notes: Note[]): Note[] {
  const seenPids = new Set<string>();
  return notes.filter((note) => {
    // 标题允许重复，只能按外部 PID 去重，避免误删同名笔记。
    if (seenPids.has(note.pid)) return false;
    seenPids.add(note.pid);
    return true;
  });
}

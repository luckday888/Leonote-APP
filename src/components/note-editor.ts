// 笔记编辑会话：标题、TinyMCE、1.5 秒防抖与串行版本保存

import { el, clear } from '../core/dom';
import type { ClientError } from '../ipc/client';
import type { Note, NoteContent } from '../ipc/notes';
import type { Tag } from '../ipc/tags';
import { TagPicker } from './tag-picker';
import { attachDropdown, type Dropdown } from './dropdown';
import { RichTextEditor } from './editor-rich';
import { MarkdownEditor } from './editor-markdown';
import { SaveStatus } from './save-status';

interface TextEditor {
  getContent(): string;
  setContent(content: string): void;
  destroy(): void;
}

export interface NoteEditorCallbacks {
  onSave(input: {
    pid: string;
    baseVersion: number;
    title: string;
    content: string;
    contentType: NoteContent['content_type'];
  }): Promise<Note>;
  onError(error: ClientError): void;
  onConflict?(local: { title: string; content: string; baseVersion: number }): void;
  tags?: Tag[];
  selectedTagPids?: string[];
  onCreateTag?(name: string): Promise<Tag>;
  onSetTags?(pids: string[]): Promise<void>;
  onMove?(): void;
  onPin?(): void;
  onTrash?(): void;
  isPinned?: boolean;
}

/** 一篇笔记的完整编辑会话 */
export class NoteEditor {
  private version: number;
  private activeRevision = 0;
  private savedRevision = 0;
  private saveTimer: number | undefined;
  private savePromise: Promise<void> | null = null;
  private conflicted = false;
  private saveFailed = false;
  private destroyed = false;
  private status!: SaveStatus;
  private titleInput!: HTMLInputElement;
  private tagPicker: TagPicker | null = null;
  private actionsDropdown: Dropdown | null = null;

  private constructor(
    private readonly container: HTMLElement,
    private content: NoteContent,
    private readonly rich: TextEditor,
    private readonly callbacks: NoteEditorCallbacks,
  ) {
    this.version = content.version;
  }

  static async create(
    container: HTMLElement,
    content: NoteContent,
    callbacks: NoteEditorCallbacks,
  ): Promise<NoteEditor> {
    clear(container);
    const page = el('div', { class: 'note-editor' });
    const bar = el('div', { class: 'editor-bar' });
    const status = new SaveStatus();
    const more = el('button', { class: 'editor-more', 'aria-label': '笔记更多操作' }, '⋯');
    bar.append(status.element, more);
    const title = el('input', {
      class: 'note-title-input',
      type: 'text',
      placeholder: '无标题',
      'aria-label': '笔记标题',
    });
    title.value = content.title;
    const tags = el('div', { class: 'note-meta-row' }, '标签将在 C2-5 接入');
    const richHost = el('div', { class: 'editor-rich-host' });
    page.append(bar, title, tags, richHost);
    container.appendChild(page);

    let rich: TextEditor;
    try {
      const editorOptions = {
        initialContent: content.content,
        onChange: () => instance.markDirty(),
        onSaveShortcut: () => {
          void instance.flush();
        },
      };
      rich = content.content_type === 'markdown'
        ? await MarkdownEditor.create(richHost, editorOptions)
        : await RichTextEditor.create(richHost, editorOptions);
    } catch (err) {
      clear(container);
      throw err;
    }

    const instance = new NoteEditor(container, content, rich, callbacks);
    instance.titleInput = title;
    instance.status = status;
    instance.actionsDropdown = attachDropdown(more, () => [
      { key: 'move', label: '移动到笔记本…', disabled: !callbacks.onMove, onSelect: () => callbacks.onMove?.() },
      { key: 'pin', label: callbacks.isPinned ? '取消置顶' : '置顶', disabled: !callbacks.onPin, onSelect: () => callbacks.onPin?.() },
      { key: 'trash', label: '移入回收站', danger: true, disabled: !callbacks.onTrash, onSelect: () => callbacks.onTrash?.() },
    ]);
    if (callbacks.onSetTags && callbacks.onCreateTag) {
      instance.tagPicker = new TagPicker(tags, {
        tags: callbacks.tags ?? [],
        selectedPids: callbacks.selectedTagPids ?? [],
        onCreate: callbacks.onCreateTag,
        onChange: callbacks.onSetTags,
        onError: callbacks.onError,
      });
    } else {
      tags.textContent = '标签不可用';
    }
    title.addEventListener('input', () => instance.markDirty());
    return instance;
  }

  hasUnsavedChanges(): boolean {
    return this.activeRevision !== this.savedRevision || this.conflicted || this.saveFailed;
  }

  /** 刷新所有未保存修改；冲突或失败时返回 false 并保留编辑会话 */
  async flush(): Promise<boolean> {
    if (this.destroyed) return true;
    this.saveFailed = false;
    window.clearTimeout(this.saveTimer);
    if (this.savePromise) await this.savePromise;
    while (this.activeRevision !== this.savedRevision && !this.conflicted && !this.saveFailed) {
      await this.saveNow();
    }
    return this.activeRevision === this.savedRevision && !this.conflicted && !this.saveFailed;
  }

  /** 用服务器版本替换冲突现场，调用方需先保留需要的本地副本 */
  replaceWithServer(content: NoteContent): void {
    this.content = content;
    this.version = content.version;
    this.titleInput.value = content.title;
    this.rich.setContent(content.content);
    this.activeRevision = 0;
    this.savedRevision = 0;
    this.conflicted = false;
    this.saveFailed = false;
    this.status.update('clean');
  }

  /** 仅在草稿安全保存后销毁；返回 false 时保留当前页面 */
  async destroy(): Promise<boolean> {
    const clean = await this.flush();
    if (!clean) return false;
    this.destroyed = true;
    window.clearTimeout(this.saveTimer);
    this.tagPicker?.destroy();
    this.actionsDropdown?.destroy();
    this.rich.destroy();
    clear(this.container);
    return true;
  }

  private markDirty(): void {
    if (this.destroyed) return;
    this.activeRevision += 1;
    this.conflicted = false;
    this.saveFailed = false;
    this.status.update('dirty');
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      void this.flush();
    }, 1500);
  }

  private async saveNow(): Promise<void> {
    if (this.savePromise) return this.savePromise;
    const revision = this.activeRevision;
    const title = this.titleInput.value;
    const body = this.rich.getContent();
    this.status.update('saving');
    this.savePromise = (async () => {
      try {
        const saved = await this.callbacks.onSave({
          pid: this.content.pid,
          baseVersion: this.version,
          title,
          content: body,
          contentType: this.content.content_type,
        });
        this.version = saved.version;
        this.savedRevision = Math.max(this.savedRevision, revision);
        if (this.activeRevision === this.savedRevision) this.status.update('saved');
      } catch (err) {
        const clientError = err as ClientError;
        if (clientError.code === 'CONFLICT_VERSION') {
          this.conflicted = true;
          this.status.update('conflict');
          this.callbacks.onConflict?.({ title, content: body, baseVersion: this.version });
        } else {
          this.saveFailed = true;
          this.status.update(clientError.code === 'NETWORK_OFFLINE' ? 'offline' : 'error');
        }
        this.callbacks.onError(clientError);
      }
    })().finally(() => {
      this.savePromise = null;
    });
    return this.savePromise;
  }
}

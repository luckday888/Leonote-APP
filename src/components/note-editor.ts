// 笔记编辑会话：标题、TinyMCE、1.5 秒防抖与串行版本保存

import { el, clear } from '../core/dom';
import type { ClientError } from '../ipc/client';
import type { Note, NoteContent } from '../ipc/notes';
import type { Tag } from '../ipc/tags';
import type { FileMetadata } from '../ipc/files';
import type { ExportFormat } from '../ipc/export';
import { TagPicker } from './tag-picker';
import { attachDropdown, type Dropdown } from './dropdown';
import { RichTextEditor } from './editor-rich';
import { MarkdownEditor } from './editor-markdown';
import { SaveStatus } from './save-status';

interface TextEditor {
  getContent(): string;
  setContent(content: string): void;
  insertImage?(url: string): void;
  insertAttachment?(file: FileMetadata): void;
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
  onUploadImage?(file: File): Promise<string>;
  onUploadAttachment?(file: File): Promise<FileMetadata>;
  onDownloadAttachment?(file: FileMetadata): void;
  onHistory?(): void;
  onShare?(): void;
  onExport?(format: ExportFormat): void;
  attachments?: FileMetadata[];
  tags?: Tag[];
  selectedTagPids?: string[];
  onCreateTag?(name: string): Promise<Tag>;
  onSetTags?(pids: string[]): Promise<void>;
  onMove?(): void;
  onPin?(): void;
  onTrash?(): void;
  isPinned?: boolean;
  markdownLivePreview?: boolean;
  richTextToolbarItems?: string[];
  richTextToolbarIconSize?: number;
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
  private attachments: FileMetadata[] = [];
  private attachmentList: HTMLElement | null = null;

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
    const uploadButton = el('button', { class: 'editor-upload', type: 'button' }, '图片');
    uploadButton.disabled = !callbacks.onUploadImage;
    const attachmentButton = el('button', { class: 'editor-upload', type: 'button' }, '附件');
    attachmentButton.disabled = !callbacks.onUploadAttachment;
    const historyButton = el('button', { class: 'editor-upload', type: 'button' }, '历史');
    historyButton.disabled = !callbacks.onHistory;
    const shareButton = el('button', { class: 'editor-upload', type: 'button' }, '分享');
    shareButton.disabled = !callbacks.onShare;
    bar.append(status.element, uploadButton, attachmentButton, historyButton, shareButton, more);
    const title = el('input', {
      class: 'note-title-input',
      type: 'text',
      placeholder: '无标题',
      'aria-label': '笔记标题',
    });
    title.value = content.title;
    const tags = el('div', { class: 'note-meta-row' }, '标签将在 C2-5 接入');
    const attachmentList = el('div', { class: 'attachment-list' });
    const richHost = el('div', { class: 'editor-rich-host' });
    page.append(bar, title, tags, attachmentList, richHost);
    container.appendChild(page);

    let rich: TextEditor;
    try {
      const editorOptions = {
        initialContent: content.content,
        onChange: () => instance.markDirty(),
        onSaveShortcut: () => {
          void instance.flush();
        },
        onUploadImage: callbacks.onUploadImage ? (file: File) => instance.uploadImage(file) : undefined,
        onUploadError: callbacks.onError,
        previewEnabled: callbacks.markdownLivePreview,
        toolbarItems: callbacks.richTextToolbarItems,
        toolbarIconSize: callbacks.richTextToolbarIconSize,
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
    instance.attachments = [...(callbacks.attachments ?? [])];
    instance.attachmentList = attachmentList;
    instance.renderAttachments();
    instance.actionsDropdown = attachDropdown(more, () => [
      { key: 'move', label: '移动到笔记本…', disabled: !callbacks.onMove, onSelect: () => callbacks.onMove?.() },
      { key: 'pin', label: callbacks.isPinned ? '取消置顶' : '置顶', disabled: !callbacks.onPin, onSelect: () => callbacks.onPin?.() },
      { key: 'export-md', label: '导出 Markdown', disabled: !callbacks.onExport, onSelect: () => callbacks.onExport?.('markdown') },
      { key: 'export-html', label: '导出 HTML', disabled: !callbacks.onExport, onSelect: () => callbacks.onExport?.('html') },
      { key: 'export-pdf', label: '导出 PDF', disabled: !callbacks.onExport, onSelect: () => callbacks.onExport?.('pdf') },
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
    uploadButton.addEventListener('click', () => {
      const picker = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/gif,image/webp' });
      picker.addEventListener('change', () => {
        const file = picker.files?.[0];
        if (file) {
          void instance.uploadImage(file).then((url) => {
            instance.rich.insertImage?.(url);
          }).catch(() => undefined);
        }
      });
      picker.click();
    });
    attachmentButton.addEventListener('click', () => {
      const picker = el('input', { type: 'file' });
      picker.addEventListener('change', () => {
        const file = picker.files?.[0];
        if (file) {
          void instance.uploadAttachment(file).then((metadata) => {
            instance.rich.insertAttachment?.(metadata);
          }).catch(() => undefined);
        }
      });
      picker.click();
    });
    historyButton.addEventListener('click', () => callbacks.onHistory?.());
    shareButton.addEventListener('click', () => callbacks.onShare?.());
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

  private async uploadAttachment(file: File): Promise<FileMetadata> {
    if (!this.callbacks.onUploadAttachment) throw new Error('附件上传不可用');
    this.status.update('uploading');
    try {
      const metadata = await this.callbacks.onUploadAttachment(file);
      this.attachments.push(metadata);
      this.renderAttachments();
      this.status.update('saved');
      this.markDirty();
      return metadata;
    } catch (err) {
      this.status.update('error');
      this.callbacks.onError(err as ClientError);
      throw err;
    }
  }

  private renderAttachments(): void {
    if (!this.attachmentList) return;
    clear(this.attachmentList);
    for (const file of this.attachments) {
      const card = el('div', { class: 'attachment-card' });
      card.appendChild(el('span', {}, `📎 ${file.original_name}`));
      const download = el('button', { type: 'button' }, '下载');
      download.addEventListener('click', () => this.callbacks.onDownloadAttachment?.(file));
      card.appendChild(download);
      this.attachmentList.appendChild(card);
    }
  }

  private async uploadImage(file: File): Promise<string> {
    if (!this.callbacks.onUploadImage) throw new Error('图片上传不可用');
    this.status.update('uploading');
    try {
      const url = await this.callbacks.onUploadImage(file);
      this.status.update('saved');
      this.markDirty();
      return url;
    } catch (err) {
      this.status.update('error');
      this.callbacks.onError(err as ClientError);
      throw err;
    }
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

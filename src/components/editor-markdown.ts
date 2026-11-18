// Markdown 编辑器：textarea 原文、marked 解析与 DOMPurify 安全预览

import { el } from '../core/dom';

interface MarkedStatic {
  parse(content: string, options: { async: false; gfm: boolean }): string;
}

interface PurifyStatic {
  sanitize(content: string): string;
}

declare global {
  interface Window {
    marked?: MarkedStatic;
    DOMPurify?: PurifyStatic;
  }
}

let markdownVendor: Promise<void> | null = null;

export interface MarkdownEditorOptions {
  initialContent: string;
  onChange(content: string): void;
  onSaveShortcut(): void;
  previewEnabled?: boolean;
}

/** Markdown 双栏编辑器实例 */
export class MarkdownEditor {
  private previewEnabled: boolean;

  private constructor(
    private readonly container: HTMLElement,
    private readonly textarea: HTMLTextAreaElement,
    private readonly preview: HTMLElement,
    private readonly toggle: HTMLButtonElement,
    private readonly options: MarkdownEditorOptions,
  ) {
    this.previewEnabled = options.previewEnabled
      ?? localStorage.getItem('leonote.markdown.preview') !== 'false';
    this.applyLayout();
    this.updatePreview();
  }

  static async create(container: HTMLElement, options: MarkdownEditorOptions): Promise<MarkdownEditor> {
    await loadMarkdownVendor();
    const page = el('div', { class: 'markdown-editor' });
    const toolbar = el('div', { class: 'markdown-toolbar' });
    const toggle = el('button', { type: 'button' }, '切换预览');
    toolbar.appendChild(toggle);
    const split = el('div', { class: 'markdown-split' });
    const textarea = el('textarea', {
      class: 'markdown-input',
      'aria-label': 'Markdown 编辑区',
      spellcheck: 'false',
    });
    textarea.value = options.initialContent;
    const preview = el('div', { class: 'markdown-preview note-content', 'aria-label': 'Markdown 预览' });
    split.append(textarea, preview);
    page.append(toolbar, split);
    container.replaceChildren(page);

    const instance = new MarkdownEditor(container, textarea, preview, toggle, options);
    textarea.addEventListener('input', instance.onInput);
    textarea.addEventListener('keydown', instance.onKeyDown);
    toggle.addEventListener('click', instance.onToggle);
    return instance;
  }

  getContent(): string {
    return this.textarea.value;
  }

  setContent(content: string): void {
    this.textarea.value = content;
    this.updatePreview();
  }

  insertImage(url: string): void {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    this.textarea.setRangeText(`![图片](${url})`, start, end, 'end');
    this.updatePreview();
    this.options.onChange(this.textarea.value);
  }

  insertAttachment(file: { original_name: string; pid: string }): void {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    this.textarea.setRangeText(`[📎 ${file.original_name}](leonote-file:///${file.pid})`, start, end, 'end');
    this.updatePreview();
    this.options.onChange(this.textarea.value);
  }

  destroy(): void {
    this.textarea.removeEventListener('input', this.onInput);
    this.textarea.removeEventListener('keydown', this.onKeyDown);
    this.toggle.removeEventListener('click', this.onToggle);
    this.container.replaceChildren();
  }

  private readonly onInput = (): void => {
    this.updatePreview();
    this.options.onChange(this.textarea.value);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.options.onSaveShortcut();
    }
  };

  private readonly onToggle = (): void => {
    this.previewEnabled = !this.previewEnabled;
    localStorage.setItem('leonote.markdown.preview', String(this.previewEnabled));
    this.applyLayout();
  };

  private applyLayout(): void {
    const split = this.textarea.parentElement;
    split?.classList.toggle('is-single', !this.previewEnabled);
    this.preview.hidden = !this.previewEnabled;
    this.toggle.textContent = this.previewEnabled ? '单栏编辑' : '双栏预览';
    this.toggle.setAttribute('aria-pressed', String(this.previewEnabled));
  }

  private updatePreview(): void {
    if (!this.previewEnabled) return;
    const marked = window.marked;
    const purify = window.DOMPurify;
    if (!marked || !purify) return;
    const parsed = marked.parse(this.textarea.value, { async: false, gfm: true });
    // 仅此处允许 Markdown 预览 innerHTML：marked 输出必须再经 DOMPurify 净化。
    this.preview.innerHTML = purify.sanitize(parsed);
  }
}

function loadMarkdownVendor(): Promise<void> {
  if (window.marked && window.DOMPurify) return Promise.resolve();
  if (markdownVendor) return markdownVendor;
  markdownVendor = Promise.all([
    loadScript('/vendor/marked/marked.min.js'),
    loadScript('/vendor/dompurify/3.1.6/purify.min.js'),
  ]).then(() => undefined);
  return markdownVendor;
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = el('script', { src, async: 'true' });
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error(`编辑器资源加载失败：${src}`)));
    document.head.appendChild(script);
  });
}

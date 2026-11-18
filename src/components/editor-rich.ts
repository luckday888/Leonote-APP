// TinyMCEStatic 7 富文本封装：本地资源、固定安全配置与明确销毁生命周期

import { el } from '../core/dom';

interface TinyEditorEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  clipboardData?: DataTransfer;
  dataTransfer?: DataTransfer;
  preventDefault(): void;
}

interface TinyEditor {
  on(events: string, callback: (event: TinyEditorEvent) => void): void;
  off(events: string): void;
  remove(): void;
  getContent(): string;
  setContent(content: string): void;
  insertContent(content: string): void;
  setDirty(dirty: boolean): void;
  undoManager: { clear(): void };
}

interface TinyMCEOptions {
  target: HTMLTextAreaElement;
  base_url: string;
  suffix: string;
  license_key: string;
  height: string;
  menubar: boolean;
  statusbar: boolean;
  branding: boolean;
  promotion: boolean;
  resize: boolean;
  plugins: string;
  toolbar: string;
  browser_spellcheck: boolean;
  convert_urls: boolean;
  allow_script_urls: boolean;
  allow_html_data_urls: boolean;
  allow_svg_data_urls: boolean;
  link_rel: string;
  setup(editor: TinyEditor): void;
}

interface TinyMCEStatic {
  init(options: TinyMCEOptions): Promise<TinyEditor[]>;
}

declare global {
  interface Window {
    tinymce?: TinyMCEStatic;
  }
}

export interface RichTextEditorOptions {
  initialContent: string;
  onChange(content: string): void;
  onSaveShortcut(): void;
  onUploadImage?(file: File): Promise<string>;
  onUploadError?(error: unknown): void;
  toolbarItems?: string[];
  toolbarIconSize?: number;
}

let loader: Promise<TinyMCEStatic> | null = null;

/** 富文本编辑器实例 */
export class RichTextEditor {
  private constructor(private readonly editor: TinyEditor) {}

  static async create(
    container: HTMLElement,
    options: RichTextEditorOptions,
  ): Promise<RichTextEditor> {
    const tinymce = await loadTinyMCE();
    const textarea = el('textarea', { 'aria-label': '笔记正文编辑区' });
    textarea.value = options.initialContent;
    container.replaceChildren(textarea);
    const iconSize = Math.min(24, Math.max(8, options.toolbarIconSize ?? 12));
    container.style.setProperty('--rich-icon-size', `${iconSize}px`);

    const editors = await tinymce.init({
      target: textarea,
      base_url: tinyMCEBaseUrl(),
      suffix: '.min',
      license_key: 'gpl',
      height: '100%',
      menubar: false,
      statusbar: false,
      branding: false,
      promotion: false,
      resize: false,
      plugins: 'lists advlist link table code searchreplace charmap insertdatetime nonbreaking visualblocks preview fullscreen help',
      toolbar: mapRichToolbarItems(options.toolbarItems),
      browser_spellcheck: true,
      convert_urls: false,
      allow_script_urls: false,
      allow_html_data_urls: false,
      allow_svg_data_urls: false,
      link_rel: 'noopener noreferrer',
      setup: (editor) => {
        const changed = (): void => options.onChange(editor.getContent());
        editor.on('input change undo redo', changed);
        editor.on('keydown', (event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            options.onSaveShortcut();
          }
        });
        if (options.onUploadImage) {
          const upload = (files: FileList | null, event: TinyEditorEvent): void => {
            if (!files || files.length === 0 || !options.onUploadImage) return;
            event.preventDefault();
            for (const file of Array.from(files)) {
              void options.onUploadImage(file)
                .then((url) => editor.insertContent(`<img src="${url}" alt="${file.name.replace(/["<>]/g, '')}">`))
                .catch(options.onUploadError);
            }
          };
          editor.on('paste', (event) => upload(event.clipboardData?.files ?? null, event));
          editor.on('drop', (event) => upload(event.dataTransfer?.files ?? null, event));
        }
      },
    });
    const editor = editors[0];
    if (!editor) throw new Error('TinyMCE 初始化失败');
    return new RichTextEditor(editor);
  }

  getContent(): string {
    return this.editor.getContent();
  }

  setContent(content: string): void {
    this.editor.setContent(content);
    this.editor.undoManager.clear();
    this.editor.setDirty(false);
  }

  insertImage(url: string): void {
    this.editor.insertContent(`<img src="${url}" alt="图片">`);
  }

  insertAttachment(file: { original_name: string; pid: string }): void {
    const name = file.original_name.replace(/["<>]/g, '');
    this.editor.insertContent(`<a class="note-attachment" href="leonote-file:///${file.pid}">📎 ${name}</a>`);
  }

  destroy(): void {
    this.editor.off('input change undo redo');
    this.editor.remove();
  }
}

/** 将服务端工具名映射到桌面 TinyMCE 已明确支持的按钮 */
export function mapRichToolbarItems(items?: string[]): string {
  if (!items) {
    return 'undo redo | blocks | bold italic underline strikethrough | blockquote code | bullist numlist | link table';
  }
  const supported = new Set([
    'undo', 'redo', '|', 'blocks', 'fontfamily', 'fontsize', 'bold', 'italic',
    'underline', 'strikethrough', 'superscript', 'subscript', 'forecolor', 'backcolor',
    'removeformat', 'bullist', 'numlist', 'outdent', 'indent', 'hr', 'link', 'unlink',
    'table', 'searchreplace', 'charmap', 'insertdatetime', 'nonbreaking', 'visualblocks',
    'preview', 'fullscreen', 'help',
  ]);
  return items.flatMap((item) => {
    if (item === 'lealign') return ['alignleft aligncenter alignright alignjustify'];
    if (item === 'lequote') return ['blockquote'];
    if (item === 'lecode') return ['code'];
    return supported.has(item) ? [item] : [];
  }).join(' ');
}

function tinyMCEBaseUrl(): string {
  return '/vendor/tinymce';
}

function loadTinyMCE(): Promise<TinyMCEStatic> {
  if (window.tinymce) return Promise.resolve(window.tinymce);
  if (loader) return loader;
  loader = new Promise<TinyMCEStatic>((resolve, reject) => {
    const script = el('script', {
      src: `${tinyMCEBaseUrl()}/tinymce.min.js`,
      async: 'true',
    });
    script.addEventListener('load', () => {
      if (window.tinymce) resolve(window.tinymce);
      else reject(new Error('TinyMCE 资源加载失败'));
    });
    script.addEventListener('error', () => reject(new Error('TinyMCE 资源加载失败')));
    document.head.appendChild(script);
  });
  return loader;
}

// 思维导图编辑器：优先加载同源固定版本 simple-mind-map，资源不可用时回退原生 SVG
// 两种实现共享保存、附件、标题与 destroy 生命周期，不向 npm/CDN 发起请求。

import { clear, el } from '../core/dom';
import type { ClientError } from '../ipc/client';
import {
  defaultMindmapData,
  type MindmapAttachment,
  type MindmapData,
  type MindmapDetail,
  type MindmapNode,
} from '../ipc/mindmaps';

const DEFAULT_VENDOR_URL = '/vendor/simple-mind-map/0.14.0/simpleMindMap.umd.min.js';
const DEFAULT_KATEX_PATH = '/vendor/katex/0.16.11/dist/';
const SVG_NS = 'http://www.w3.org/2000/svg';

export interface MindmapEditorOptions {
  onSave(input: {
    pid: string;
    title: string;
    folderPid?: string;
    data: string;
    thumbnail: string;
  }): Promise<MindmapDetail>;
  onError(error: ClientError): void;
  onBack?(): void;
  onDelete?(): void;
  onUploadAttachment?(file: File): Promise<MindmapAttachment>;
  onDownloadAttachment?(pid: string, name: string): void;
  /** 同源固定资源路径；缺省为 public/vendor 下的 0.14.0 产物。 */
  vendorUrl?: string;
  /** 公式字体同源目录，必须以斜杠结尾。 */
  katexFontPath?: string;
}

interface VendorNode {
  getData(key?: string): unknown;
}

interface VendorInstance {
  on(event: string, callback: (...args: unknown[]) => void): void;
  off?(event: string, callback: (...args: unknown[]) => void): void;
  execCommand(command: string, ...args: unknown[]): void;
  getData(withConfig?: boolean): unknown;
  render?(): void;
  resize?(): void;
  destroy(): void;
  export?(type: string, rotate: boolean, name: string, useBlob: boolean): Promise<string>;
}

type VendorConstructor = new (options: Record<string, unknown>) => VendorInstance;

declare global {
  interface Window {
    simpleMindMap?: unknown;
  }
}

let vendorPromise: Promise<VendorConstructor | null> | null = null;

/** 获取 UMD 构造器；只允许与当前页面同源，失败返回 null 触发 SVG 回退。 */
function loadVendor(resourceUrl: string): Promise<VendorConstructor | null> {
  const existing = vendorConstructor();
  if (existing) return Promise.resolve(existing);
  if (vendorPromise) return vendorPromise;

  vendorPromise = new Promise<VendorConstructor | null>((resolve) => {
    let url: URL;
    try {
      url = new URL(resourceUrl, document.baseURI);
      if (url.origin !== window.location.origin || !/^https?:$/.test(url.protocol)) {
        resolve(null);
        return;
      }
    } catch {
      resolve(null);
      return;
    }
    const script = document.createElement('script');
    script.src = url.href;
    script.async = true;
    script.dataset.mindmapVendor = '0.14.0';
    script.addEventListener('load', () => resolve(vendorConstructor()), { once: true });
    script.addEventListener('error', () => {
      script.remove();
      resolve(null);
    }, { once: true });
    document.head.appendChild(script);
  });
  return vendorPromise;
}

function vendorConstructor(): VendorConstructor | null {
  const exported = window.simpleMindMap;
  if (typeof exported === 'function') return exported as VendorConstructor;
  if (exported && typeof exported === 'object' && 'default' in exported) {
    const constructor = (exported as { default?: unknown }).default;
    if (typeof constructor === 'function') return constructor as VendorConstructor;
  }
  return null;
}

interface NativePosition {
  node: MindmapNode;
  depth: number;
  x: number;
  y: number;
}

export class MindmapEditor {
  readonly element: HTMLElement;

  private readonly container: HTMLElement;
  private readonly detail: MindmapDetail;
  private readonly options: MindmapEditorOptions;
  private readonly canvas: HTMLElement;
  private readonly titleInput: HTMLInputElement;
  private readonly status: HTMLElement;
  private readonly modeBadge: HTMLElement;
  private readonly fileInput: HTMLInputElement;

  private data: MindmapData;
  private vendor: VendorInstance | null = null;
  private activeVendorNode: VendorNode | null = null;
  private selectedNativeNode: MindmapNode;
  private resizeObserver: ResizeObserver | null = null;
  private saveTimer: number | undefined;
  private saving: Promise<boolean> | null = null;
  private pendingUploads = new Set<Promise<void>>();
  private revision = 0;
  private savedRevision = 0;
  private ready = false;
  private destroyed = false;

  private constructor(
    container: HTMLElement,
    detail: MindmapDetail,
    options: MindmapEditorOptions,
  ) {
    this.container = container;
    this.detail = detail;
    this.options = options;
    this.data = normalizeData(detail.data);
    this.selectedNativeNode = this.data.root;
    this.element = el('section', { class: 'mindmap-editor' });

    const style = el('style');
    style.textContent = EDITOR_STYLE;
    const header = el('header', { class: 'mm-editor-header' });
    const back = el('button', { type: 'button', class: 'mm-button' }, '返回');
    back.addEventListener('click', () => this.options.onBack?.());
    this.titleInput = el('input', {
      class: 'mm-title-input',
      type: 'text',
      maxlength: '200',
      'aria-label': '思维导图标题',
    });
    this.titleInput.value = detail.title;
    this.titleInput.addEventListener('input', () => this.markDirty());
    this.status = el('span', { class: 'mm-save-status', role: 'status' }, '已保存');
    this.modeBadge = el('span', { class: 'mm-mode-badge' }, '加载中');
    const saveButton = el('button', { type: 'button', class: 'mm-button primary' }, '保存');
    saveButton.addEventListener('click', () => void this.flush());
    const deleteButton = el('button', { type: 'button', class: 'mm-button danger' }, '删除');
    deleteButton.addEventListener('click', () => this.options.onDelete?.());
    header.append(back, this.titleInput, this.modeBadge, this.status, saveButton, deleteButton);

    const toolbar = el('div', { class: 'mm-editor-toolbar', role: 'toolbar' });
    this.addToolbarButton(toolbar, '新增子节点', () => this.addChild());
    this.addToolbarButton(toolbar, '新增同级', () => this.addSibling());
    this.addToolbarButton(toolbar, '编辑节点', () => this.editSelected());
    this.addToolbarButton(toolbar, '删除节点', () => this.deleteSelected());
    this.addToolbarButton(toolbar, '添加附件', () => this.fileInput.click());
    this.addToolbarButton(toolbar, '下载附件', () => this.downloadSelectedAttachment());

    this.canvas = el('div', { class: 'mm-editor-canvas', tabindex: '0' });
    this.fileInput = el('input', { type: 'file', hidden: 'true' });
    this.fileInput.addEventListener('change', () => this.trackAttachmentUpload());
    this.element.append(style, header, toolbar, this.canvas, this.fileInput);
    document.addEventListener('keydown', this.handleKeydown, true);
  }

  static async create(
    container: HTMLElement,
    detail: MindmapDetail,
    options: MindmapEditorOptions,
  ): Promise<MindmapEditor> {
    const editor = new MindmapEditor(container, detail, options);
    clear(container);
    container.appendChild(editor.element);
    const Constructor = await loadVendor(options.vendorUrl ?? DEFAULT_VENDOR_URL);
    if (Constructor && !editor.destroyed) {
      try {
        editor.initializeVendor(Constructor);
      } catch {
        editor.vendor = null;
        clear(editor.canvas);
        editor.initializeNative();
      }
    } else if (!editor.destroyed) {
      editor.initializeNative();
    }
    return editor;
  }

  /** 是否有尚未落本地数据库的修改。 */
  hasUnsavedChanges(): boolean {
    return this.revision !== this.savedRevision;
  }

  /** 将最新标题、data 与真实 dataURL 缩略图保存到本地并唤醒同步。 */
  async flush(): Promise<boolean> {
    if (this.destroyed) return true;
    window.clearTimeout(this.saveTimer);
    if (this.pendingUploads.size > 0) await Promise.all([...this.pendingUploads]);
    if (this.saving) {
      const saved = await this.saving;
      if (!saved) return false;
    }
    if (this.pendingUploads.size > 0) await Promise.all([...this.pendingUploads]);
    if (!this.hasUnsavedChanges()) return true;
    if (this.saving) return this.saving;

    const operation = this.performSave();
    this.saving = operation;
    const saved = await operation;
    if (this.saving === operation) this.saving = null;
    if (saved && this.hasUnsavedChanges()) return this.flush();
    return saved;
  }

  /** 销毁前先冲刷草稿；保存失败时保留编辑器，避免无提示丢失内容。 */
  async destroy(): Promise<boolean> {
    if (this.destroyed) return true;
    if (!(await this.flush())) return false;
    this.dispose();
    return true;
  }

  /** 路由已确定卸载时兜底释放全局监听；正常切换应优先 await destroy()。 */
  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.ready = false;
    window.clearTimeout(this.saveTimer);
    document.removeEventListener('keydown', this.handleKeydown, true);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.vendor) {
      this.vendor.off?.('data_change', this.onVendorDataChange);
      this.vendor.off?.('node_active', this.onVendorNodeActive);
      this.vendor.off?.('node_attachmentClick', this.onVendorAttachmentClick);
      try {
        this.vendor.destroy();
      } catch {
        // 第三方实例已处于销毁阶段，忽略其内部重复清理异常。
      }
      this.vendor = null;
    }
    clear(this.container);
    this.element.remove();
  }

  private initializeVendor(Constructor: VendorConstructor): void {
    this.modeBadge.textContent = '完整编辑器';
    this.modeBadge.title = 'simple-mind-map 0.14.0 同源固定资源';
    this.vendor = new Constructor({
      el: this.canvas,
      data: this.data.root,
      layout: this.data.layout ?? 'logicalStructure',
      theme: this.data.theme?.template ?? 'default',
      themeConfig: this.data.theme?.config ?? {},
      readOnly: false,
      fit: true,
      maxHistoryCount: 500,
      katexFontPath: this.options.katexFontPath ?? DEFAULT_KATEX_PATH,
    });
    this.vendor.on('data_change', this.onVendorDataChange);
    this.vendor.on('node_active', this.onVendorNodeActive);
    this.vendor.on('node_attachmentClick', this.onVendorAttachmentClick);
    this.vendor.render?.();
    this.ready = true;
    this.setStatus('已保存');
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.canvas.offsetWidth > 0 && this.canvas.offsetHeight > 0) this.vendor?.resize?.();
      });
      this.resizeObserver.observe(this.canvas);
    }
  }

  private initializeNative(): void {
    this.modeBadge.textContent = '原生 SVG';
    this.modeBadge.title = '同源 simple-mind-map 资源不可用，已启用 root/children 基础编辑模式';
    this.vendor = null;
    this.ready = true;
    this.renderNative();
    this.setStatus('已保存');
  }

  private readonly onVendorDataChange = (): void => {
    if (this.ready) this.markDirty();
  };

  private readonly onVendorNodeActive = (...args: unknown[]): void => {
    const first = args[0];
    const list = Array.isArray(args[1]) ? args[1] : [];
    const candidate = first ?? list[list.length - 1];
    this.activeVendorNode = isVendorNode(candidate) ? candidate : this.activeVendorNode;
  };

  private readonly onVendorAttachmentClick = (...args: unknown[]): void => {
    const node = args[0];
    if (!isVendorNode(node)) return;
    const url = stringValue(node.getData('attachmentUrl'));
    const name = stringValue(node.getData('attachmentName')) || '导图附件';
    this.downloadAttachment(url, name);
  };

  private addToolbarButton(toolbar: HTMLElement, label: string, action: () => void): void {
    const button = el('button', { type: 'button', class: 'mm-button' }, label);
    button.addEventListener('click', action);
    toolbar.appendChild(button);
  }

  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (this.destroyed) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      event.stopPropagation();
      void this.flush();
      return;
    }
    if (this.vendor || event.target !== this.canvas) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      this.addChild();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.addSibling();
    } else if (event.key === 'F2') {
      event.preventDefault();
      this.editSelected();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.deleteSelected();
    }
  };

  private addChild(): void {
    if (!this.ready) return;
    if (this.vendor) {
      if (this.activeVendorNode) {
        this.vendor.execCommand('INSERT_CHILD_NODE', true, this.activeVendorNode);
      } else {
        this.vendor.execCommand('INSERT_CHILD_NODE', true);
      }
      this.markDirty();
      return;
    }
    const child: MindmapNode = { data: { text: '分支主题' }, children: [] };
    const children = this.selectedNativeNode.children ?? [];
    children.push(child);
    this.selectedNativeNode.children = children;
    this.selectedNativeNode = child;
    this.markDirty();
    this.renderNative();
  }

  private addSibling(): void {
    if (!this.ready) return;
    if (this.vendor) {
      if (this.activeVendorNode) {
        this.vendor.execCommand('INSERT_NODE', true, this.activeVendorNode);
      } else {
        this.vendor.execCommand('INSERT_NODE', true);
      }
      this.markDirty();
      return;
    }
    const found = findParent(this.data.root, this.selectedNativeNode);
    if (!found) {
      this.reportError('根节点不能新增同级节点');
      return;
    }
    const sibling: MindmapNode = { data: { text: '分支主题' }, children: [] };
    const index = found.parent.children?.indexOf(this.selectedNativeNode) ?? -1;
    found.parent.children?.splice(index + 1, 0, sibling);
    this.selectedNativeNode = sibling;
    this.markDirty();
    this.renderNative();
  }

  private editSelected(): void {
    if (!this.ready) return;
    if (this.vendor) {
      const node = this.activeVendorNode;
      if (!node) {
        this.reportError('请先选中一个节点');
        return;
      }
      const next = window.prompt('节点文本', stringValue(node.getData('text')));
      if (next === null || !next.trim()) return;
      this.vendor.execCommand('SET_NODE_TEXT', node, next.trim());
      this.markDirty();
      return;
    }
    const next = window.prompt('节点文本', this.selectedNativeNode.data.text);
    if (next === null || !next.trim()) return;
    this.selectedNativeNode.data.text = next.trim();
    this.markDirty();
    this.renderNative();
  }

  private deleteSelected(): void {
    if (!this.ready) return;
    if (this.vendor) {
      if (!this.activeVendorNode) {
        this.reportError('请先选中一个节点');
        return;
      }
      this.vendor.execCommand('REMOVE_NODE', this.activeVendorNode);
      this.markDirty();
      return;
    }
    const found = findParent(this.data.root, this.selectedNativeNode);
    if (!found) {
      this.reportError('根节点不能删除');
      return;
    }
    if (!window.confirm('确定删除当前节点及其全部子节点吗？')) return;
    found.parent.children = found.parent.children?.filter((node) => node !== this.selectedNativeNode);
    this.selectedNativeNode = found.parent;
    this.markDirty();
    this.renderNative();
  }

  private trackAttachmentUpload(): void {
    const operation = this.uploadSelectedAttachment();
    this.pendingUploads.add(operation);
    void operation.then(
      () => this.pendingUploads.delete(operation),
      () => this.pendingUploads.delete(operation),
    );
  }

  private async uploadSelectedAttachment(): Promise<void> {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = '';
    if (!file || !this.ready) return;
    if (!this.options.onUploadAttachment) {
      this.reportError('当前环境不支持导图附件上传');
      return;
    }
    // 上传期间允许切换选择，但附件只能写回发起操作时选中的节点。
    const vendor = this.vendor;
    const vendorNode = this.activeVendorNode;
    const nativeNode = this.selectedNativeNode;
    if ((vendor && !vendorNode) || (!vendor && !nativeNode)) {
      this.reportError('请先选中一个节点');
      return;
    }
    try {
      const attachment = await this.options.onUploadAttachment(file);
      if (this.destroyed) return;
      const url = attachment.url || `/api/v1/mindmap-attachments/${encodeURIComponent(attachment.pid)}`;
      if (vendor && vendorNode && this.vendor === vendor) {
        vendor.execCommand(
          'SET_NODE_ATTACHMENT',
          vendorNode,
          url,
          attachment.name || file.name,
        );
      } else if (!vendor && !this.vendor) {
        nativeNode.data.attachmentUrl = url;
        nativeNode.data.attachmentName = attachment.name || file.name;
        nativeNode.data.attachmentPid = attachment.pid;
      }
      this.markDirty();
      this.renderNativeIfNeeded();
    } catch (error) {
      this.options.onError(asClientError(error));
    }
  }

  private downloadSelectedAttachment(): void {
    if (this.vendor) {
      const node = this.activeVendorNode;
      if (!node) {
        this.reportError('请先选中一个节点');
        return;
      }
      this.downloadAttachment(
        stringValue(node.getData('attachmentUrl')),
        stringValue(node.getData('attachmentName')) || '导图附件',
      );
      return;
    }
    this.downloadAttachment(
      stringValue(this.selectedNativeNode.data.attachmentUrl),
      stringValue(this.selectedNativeNode.data.attachmentName) || '导图附件',
    );
  }

  private downloadAttachment(url: string, name: string): void {
    const pid = attachmentPid(url);
    if (!pid) {
      this.reportError('当前节点没有可下载的导图附件');
      return;
    }
    if (this.options.onDownloadAttachment) {
      this.options.onDownloadAttachment(pid, name);
    } else {
      this.reportError('当前环境不支持导图附件下载');
    }
  }

  private markDirty(): void {
    if (!this.ready || this.destroyed) return;
    this.revision += 1;
    this.setStatus('未保存');
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.flush(), 800);
  }

  private async performSave(): Promise<boolean> {
    const revision = this.revision;
    this.setStatus('保存中…');
    try {
      const data = this.collectData();
      const generatedThumbnail = await this.buildThumbnail();
      const thumbnail = generatedThumbnail || this.detail.thumbnail;
      if (this.destroyed) return false;
      const saved = await this.options.onSave({
        pid: this.detail.pid,
        title: this.titleInput.value.trim() || '无标题',
        folderPid: this.detail.folder_pid ?? undefined,
        data: JSON.stringify(data),
        thumbnail,
      });
      // 创建换绑或旧别名保存后，后续操作始终使用命令返回的正式标识。
      this.detail.pid = saved.pid;
      this.detail.folder_pid = saved.folder_pid;
      this.detail.title = saved.title;
      this.detail.thumbnail = saved.thumbnail || thumbnail;
      this.titleInput.value = this.titleInput.value.trim() || '无标题';
      this.savedRevision = Math.max(this.savedRevision, revision);
      this.setStatus(this.hasUnsavedChanges() ? '有新修改' : '已保存到本地');
      return true;
    } catch (error) {
      this.setStatus('保存失败');
      this.options.onError(asClientError(error));
      return false;
    }
  }

  private collectData(): MindmapData {
    if (!this.vendor) return this.data;
    const value = this.vendor.getData(true);
    return normalizeData(isRecord(value) ? value as unknown as MindmapData : this.data);
  }

  private async buildThumbnail(): Promise<string> {
    try {
      if (this.vendor?.export) {
        const source = await this.vendor.export('png', false, '', false);
        return source ? await rasterizeThumbnail(source) : '';
      }
      const svg = this.canvas.querySelector('svg');
      if (!svg) return '';
      const source = new XMLSerializer().serializeToString(svg);
      return await rasterizeThumbnail(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`);
    } catch {
      // 缩略图不是正文，生成失败不阻断导图内容保存。
      return '';
    }
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
    this.status.classList.toggle('is-error', text === '保存失败');
  }

  private reportError(message: string): void {
    this.options.onError({ code: 'VALIDATION_FAILED', message });
  }

  private renderNativeIfNeeded(): void {
    if (!this.vendor) this.renderNative();
  }

  private renderNative(): void {
    if (this.vendor) return;
    clear(this.canvas);
    const positions = layoutNativeTree(this.data.root);
    const width = Math.max(720, ...positions.map((position) => position.x + 250));
    const height = Math.max(480, ...positions.map((position) => position.y + 90));
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'mm-native-svg');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('role', 'tree');
    svg.setAttribute('aria-label', '思维导图节点树');

    const byNode = new Map(positions.map((position) => [position.node, position]));
    for (const position of positions) {
      for (const child of position.node.children ?? []) {
        const target = byNode.get(child);
        if (!target) continue;
        const path = document.createElementNS(SVG_NS, 'path');
        const startX = position.x + 180;
        const endX = target.x;
        const control = startX + Math.max(35, (endX - startX) / 2);
        path.setAttribute('d', `M ${startX} ${position.y} C ${control} ${position.y}, ${control} ${target.y}, ${endX} ${target.y}`);
        path.setAttribute('class', 'mm-native-edge');
        svg.appendChild(path);
      }
    }

    for (const position of positions) {
      const group = document.createElementNS(SVG_NS, 'g');
      group.setAttribute('transform', `translate(${position.x}, ${position.y - 24})`);
      group.setAttribute('class', `mm-native-node${position.node === this.selectedNativeNode ? ' is-selected' : ''}`);
      group.setAttribute('role', 'treeitem');
      group.setAttribute('tabindex', '0');
      group.setAttribute('aria-label', position.node.data.text);
      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('width', '180');
      rect.setAttribute('height', stringValue(position.node.data.attachmentName) ? '64' : '48');
      rect.setAttribute('rx', '8');
      const text = document.createElementNS(SVG_NS, 'text');
      text.setAttribute('x', '14');
      text.setAttribute('y', '29');
      text.textContent = truncate(position.node.data.text, 22);
      group.append(rect, text);
      const attachmentName = stringValue(position.node.data.attachmentName);
      if (attachmentName) {
        const attachment = document.createElementNS(SVG_NS, 'text');
        attachment.setAttribute('x', '14');
        attachment.setAttribute('y', '50');
        attachment.setAttribute('class', 'mm-native-attachment');
        attachment.textContent = `附件：${truncate(attachmentName, 18)}`;
        group.appendChild(attachment);
      }
      group.addEventListener('click', () => {
        this.selectedNativeNode = position.node;
        this.renderNative();
        this.canvas.focus();
      });
      group.addEventListener('dblclick', () => {
        this.selectedNativeNode = position.node;
        this.editSelected();
      });
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          this.selectedNativeNode = position.node;
          this.editSelected();
        }
      });
      svg.appendChild(group);
    }
    this.canvas.appendChild(svg);
  }
}

function normalizeData(input: MindmapData): MindmapData {
  if (!input || typeof input !== 'object' || !input.root || typeof input.root !== 'object') {
    return defaultMindmapData();
  }
  const cloned = JSON.parse(JSON.stringify(input)) as MindmapData;
  if (!cloned.root.data || typeof cloned.root.data.text !== 'string' || !cloned.root.data.text) {
    return defaultMindmapData();
  }
  normalizeNode(cloned.root);
  return cloned;
}

function normalizeNode(node: MindmapNode): void {
  if (!Array.isArray(node.children)) node.children = [];
  for (const child of node.children) {
    if (!child.data || typeof child.data.text !== 'string') child.data = { text: '分支主题' };
    normalizeNode(child);
  }
}

function findParent(
  root: MindmapNode,
  target: MindmapNode,
): { parent: MindmapNode } | null {
  for (const child of root.children ?? []) {
    if (child === target) return { parent: root };
    const found = findParent(child, target);
    if (found) return found;
  }
  return null;
}

function layoutNativeTree(root: MindmapNode): NativePosition[] {
  const positions: NativePosition[] = [];
  let leafIndex = 0;
  const visit = (node: MindmapNode, depth: number): number => {
    const children = node.children ?? [];
    const childYs = children.map((child) => visit(child, depth + 1));
    const y = childYs.length > 0
      ? (childYs[0] + childYs[childYs.length - 1]) / 2
      : 40 + leafIndex++ * 78;
    positions.push({ node, depth, x: 45 + depth * 230, y });
    return y;
  };
  visit(root, 0);
  return positions;
}

function isVendorNode(value: unknown): value is VendorNode {
  return Boolean(value && typeof value === 'object' && 'getData' in value
    && typeof (value as { getData?: unknown }).getData === 'function');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function attachmentPid(url: string): string {
  const match = /\/mindmap-attachments\/([^/?#]+)/.exec(url);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function truncate(value: string, length: number): string {
  return Array.from(value).length > length ? `${Array.from(value).slice(0, length).join('')}…` : value;
}

function asClientError(error: unknown): ClientError {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    return error as ClientError;
  }
  return { code: 'INTERNAL', message: error instanceof Error ? error.message : '操作失败' };
}

async function rasterizeThumbnail(source: string): Promise<string> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('缩略图载入失败'));
    image.src = source;
  });
  if (image.width <= 0 || image.height <= 0) return '';
  const width = 320;
  const height = Math.max(1, Math.round(width * image.height / image.width));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.72);
}

const EDITOR_STYLE = `
.mindmap-editor{display:flex;flex-direction:column;height:100%;min-width:0;background:var(--bg,#fff);color:var(--text,#222)}
.mm-editor-header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--border,#ddd)}
.mm-title-input{flex:1;min-width:100px;border:0;background:transparent;color:inherit;font-size:18px;font-weight:600;outline:none}
.mm-save-status{font-size:12px;color:var(--muted,#777);white-space:nowrap}.mm-save-status.is-error{color:#c0392b}
.mm-mode-badge{font-size:11px;color:var(--muted,#777);border:1px solid var(--border,#ddd);padding:2px 6px;border-radius:10px;white-space:nowrap}
.mm-editor-toolbar{display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px;border-bottom:1px solid var(--border,#ddd)}
.mm-button{border:1px solid var(--border,#ccc);background:var(--bg-secondary,#f7f7f7);color:inherit;border-radius:4px;padding:5px 9px;cursor:pointer;font-size:12px}
.mm-button:hover{filter:brightness(.96)}.mm-button.primary{background:var(--primary,#3478f6);color:#fff;border-color:transparent}.mm-button.danger{color:#c0392b}
.mm-editor-canvas{position:relative;flex:1;min-height:360px;overflow:auto;background:var(--bg,#fff)}
.mm-editor-canvas:focus{outline:2px solid var(--primary,#3478f6);outline-offset:-2px}
.mm-native-svg{display:block;min-width:100%;min-height:100%;background:#fff}
.mm-native-edge{fill:none;stroke:#9bb6d3;stroke-width:2}
.mm-native-node{cursor:pointer;outline:none}.mm-native-node rect{fill:#edf5ff;stroke:#6599cf;stroke-width:1.5}
.mm-native-node.is-selected rect{fill:#d6e9ff;stroke:#2369b0;stroke-width:3}.mm-native-node text{fill:#1f2d3d;font-size:14px;pointer-events:none}
.mm-native-node .mm-native-attachment{fill:#52718e;font-size:11px}
`;

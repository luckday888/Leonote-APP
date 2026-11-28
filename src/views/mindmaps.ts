// 思维导图独立视图：文件夹树、导图列表与编辑器均直接消费本地优先 IPC
// 供工作台或独立路由挂载；返回的清理函数负责退订事件并销毁当前编辑器。

import { openUrl } from '@tauri-apps/plugin-opener';
import { clear, el } from '../core/dom';
import { onSyncEvent } from '../core/events';
import { errorText } from '../core/messages';
import { TreeSelection } from '../core/selection';
import type { ClientError } from '../ipc/client';
import {
  defaultMindmapData,
  mindmapAttachmentDownload,
  mindmapAttachmentUpload,
  mindmapCreate,
  mindmapDelete,
  mindmapExportWrite,
  mindmapExportWriteZip,
  mindmapFolderCreate,
  mindmapFolderCopy,
  mindmapFolderDelete,
  mindmapFolderGet,
  mindmapFolderMove,
  mindmapFolderTree,
  mindmapFolderUpdate,
  mindmapGet,
  mindmapSave,
  mindmapsList,
  type Mindmap,
  type MindmapDetail,
  type MindmapFolder,
} from '../ipc/mindmaps';
import { MindmapEditor } from '../components/mindmap-editor';
import {
  exportMindmapDataUrl,
  MINDMAP_EXPORT_FORMATS,
  type MindmapExportFormat,
} from '../components/mindmap-export';
import { buildZip, dataUrlToBytes } from '../core/zip';
import { openShareForTarget } from '../components/share-dialog';
import { openConfirm, openModal, openTextPrompt } from '../components/modal';
import { toast } from '../components/toast';
import { iconButton } from '../components/icons';
import { createAppShell, sharedUserMenuItems } from '../components/app-shell';
import { createTopbarCommon } from '../components/topbar-common';
import { attachPaneResizer } from '../components/pane-resizer';
import { attachDropdown, type Dropdown, type MenuItem } from '../components/dropdown';
import { openContextMenu } from '../components/context-menu';
import { navigate } from '../router';

/** 导图中栏最小宽度 */
const MINDMAP_LIST_MIN_W = 240;
/** 导图编辑区保底宽度 */
const MINDMAP_EDITOR_MIN_W = 360;

export interface MindmapsViewOptions {
  onError?(error: ClientError): void;
  onExit?(): void;
  vendorUrl?: string;
  katexFontPath?: string;
}

/** 渲染思维导图模块；folderPid 的 undefined/空串分别对应全部/未分类。 */
export function renderMindmaps(root: HTMLElement, options: MindmapsViewOptions = {}): () => void {
  clear(root);
  let destroyed = false;
  let folders: MindmapFolder[] = [];
  let mindmaps: Mindmap[] = [];
  let selectedFolderPid: string | undefined;
  let activeEditor: MindmapEditor | null = null;
  let activeDetail: MindmapDetail | null = null;
  let activePid: string | null = null;
  let listSequence = 0;
  let editorSequence = 0;
  let syncTimer: number | undefined;
  const moreDropdowns: Dropdown[] = [];
  const page = el('section', { class: 'mindmaps-page' });
  const style = el('style');
  style.textContent = VIEW_STYLE;
  const newFolder = el('button', { class: 'button button-secondary' }, '新建文件夹');
  const newMap = el('button', { class: 'button button-primary' }, '新建导图');

  const folderPane = el('aside', { class: 'app-secondary-nav mindmaps-folder-pane' });
  const folderTitle = el('div', { class: 'nav-section-head' });
  folderTitle.appendChild(el('span', { class: 'nav-section-title' }, '文件夹'));
  // 左栏多选开关：进入多选模式后文件夹行显示复选框
  const folderMultiSelectButton = iconButton('checks', '多选', { className: 'icon-button small', size: 15 });
  folderMultiSelectButton.setAttribute('aria-pressed', 'false');
  folderTitle.appendChild(folderMultiSelectButton);
  // 左栏选区操作条：仅手动开启多选模式时显示
  const folderSelectionBar = el('div', { class: 'selection-bar', hidden: 'true' });
  const folderSelectionText = el('span', { class: 'selection-count', role: 'status', 'aria-atomic': 'true' }, '已选 0 项');
  const folderClearSelectionButton = el('button', { class: 'button button-secondary button-small', type: 'button' }, '取消选择');
  folderSelectionBar.append(folderSelectionText, folderClearSelectionButton);
  const folderBody = el('div', { class: 'mindmaps-folder-tree' });
  folderPane.append(folderTitle, folderSelectionBar, folderBody);
  /** 左栏文件夹树选区控制器：与笔记 / Todo 左栏共用同一套多选行为 */
  const folderSelection = new TreeSelection(folderBody, {
    pidAttribute: 'data-mindmap-folder-pid',
    onChange: (count) => {
      folderSelectionText.textContent = `已选 ${count} 项`;
      folderSelectionBar.hidden = !folderSelection.isMultiSelect();
    },
  });

  /** 切换左栏多选模式 */
  function setFolderMultiSelect(on: boolean): void {
    folderSelection.setMultiSelect(on);
    document.body.classList.toggle('left-multi-select', on);
    folderMultiSelectButton.setAttribute('aria-pressed', String(on));
    folderMultiSelectButton.setAttribute('aria-label', on ? '退出多选' : '多选');
    folderMultiSelectButton.classList.toggle('active', on);
    folderSelectionBar.hidden = !on;
    // 保留进入多选模式前已选中的项，计数按真实选区刷新
    folderSelectionText.textContent = `已选 ${folderSelection.selection.size()} 项`;
    renderFolderTree();
  }
  folderMultiSelectButton.addEventListener('click', () => setFolderMultiSelect(!folderSelection.isMultiSelect()));
  folderClearSelectionButton.addEventListener('click', () => folderSelection.clear());
  const listPane = el('section', { class: 'mindmaps-list-pane' });
  const listTitle = el('div', { class: 'mindmaps-pane-title' }, '全部导图');
  const listBody = el('div', { class: 'mindmaps-list' });
  listPane.append(listTitle, listBody);
  const listSeparator = el('div', {
    class: 'pane-separator',
    'aria-label': '拖动调整导图列表栏宽度',
  });
  const editorPane = el('section', { class: 'mindmaps-editor-pane' });

  // 顶栏通用内容：搜索框、同步冲突、写作模式、同步状态、主题切换
  // 导图页搜索跳转到笔记页展示全局搜索结果；写作模式暂为占位
  const topbar = createTopbarCommon({
    searchPlaceholder: '搜索笔记、导图、Todo、标签…',
    onToggleWriting: () => toast('导图写作模式即将上线', 'info'),
    onSyncDone: async () => {
      await Promise.all([refreshFolders(), refreshMindmaps()]);
    },
    onError: showError,
  });
  // 搜索框输入后跳转到笔记页展示全局搜索结果
  const jumpToSearch = (): void => {
    const query = topbar.search.value.trim();
    if (!query) return;
    const type = topbar.searchType !== 'all' ? `&type=${topbar.searchType}` : '';
    navigate(`/?q=${encodeURIComponent(query)}${type}`);
  };
  topbar.search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      jumpToSearch();
    }
  });

  const shell = createAppShell({
    active: 'mindmaps',
    title: '思维导图',
    subtitle: '文件夹 · 布局 · 主题 · 演示',
    search: topbar.searchHost,
    nav: folderPane,
    mainClass: 'app-main-subtle full-bleed',
    actions: [...topbar.actions, newFolder, newMap],
    onNavigate: (path) => navigate(path),
    userMenuItems: sharedUserMenuItems(),
  });
  // 导图库在主区内横向铺开，二级导航承载文件夹树
  shell.main.appendChild(listPane);
  shell.main.appendChild(listSeparator);
  shell.main.appendChild(editorPane);
  shell.element.classList.add('mindmaps-shell');
  // 中栏宽度写入 .mindmaps-shell 的 --mindmaps-list-w，由主区 grid 轨道消费
  const listResizer = attachPaneResizer(listSeparator, {
    min: MINDMAP_LIST_MIN_W,
    def: 300,
    cssVar: '--mindmaps-list-w',
    container: shell.main,
    maxOf: (containerWidth) => Math.max(MINDMAP_LIST_MIN_W, containerWidth - MINDMAP_EDITOR_MIN_W - 5),
    storageKey: 'leonote.pane.mindmaps-list-width',
    ariaLabel: '拖动调整导图列表栏宽度',
  });
  page.append(style, shell.element);
  root.appendChild(page);

  function showError(error: unknown): void {
    const clientError = asClientError(error);
    options.onError?.(clientError);
    toast(errorText(clientError), 'error');
  }

  function currentFolderTitle(): string {
    if (selectedFolderPid === undefined) return '全部导图';
    if (selectedFolderPid === '') return '未分类';
    return folders.find((folder) => folder.pid === selectedFolderPid)?.title ?? '全部导图';
  }

  function renderPlaceholder(error?: unknown): void {
    clear(editorPane);
    const placeholder = el('div', { class: 'mindmaps-placeholder' });
    placeholder.append(
      el('h2', {}, error
        ? `思维导图加载失败：${asClientError(error).message}`
        : '选择或新建一张思维导图'),
      el('p', {}, error
        ? errorText(asClientError(error))
        : '内容优先保存到本地，联网后按顺序同步。附件上传需要联网。'),
    );
    editorPane.appendChild(placeholder);
  }

  async function refreshFolders(): Promise<void> {
    try {
      const result = await mindmapFolderTree();
      if (destroyed) return;
      folders = result.folders;
      if (selectedFolderPid && !folders.some((folder) => folder.pid === selectedFolderPid)) {
        try {
          // 创建换绑后仍沿旧 temp pid 找回同一文件夹，保持当前筛选条件。
          const resolved = await mindmapFolderGet(selectedFolderPid);
          if (destroyed) return;
          selectedFolderPid = resolved.pid;
        } catch {
          selectedFolderPid = undefined;
        }
      }
      renderFolderTree();
      listTitle.textContent = currentFolderTitle();
    } catch (error) {
      showError(error);
    }
  }

  async function refreshMindmaps(): Promise<void> {
    const sequence = ++listSequence;
    clear(listBody);
    listBody.appendChild(el('p', { class: 'mindmaps-muted' }, '加载中…'));
    try {
      const result = await mindmapsList(selectedFolderPid, true);
      if (destroyed || sequence !== listSequence) return;
      if (activePid?.startsWith('t_') && activeDetail) {
        try {
          const resolved = await mindmapGet(activePid);
          if (destroyed || sequence !== listSequence) return;
          activeDetail.pid = resolved.pid;
          activeDetail.folder_pid = resolved.folder_pid;
          activePid = resolved.pid;
        } catch {
          // 创建尚未换绑时继续使用 temp pid，保存命令会负责解析。
        }
      }
      mindmaps = result.mindmaps;
      renderMindmapList();
    } catch (error) {
      if (sequence === listSequence) showError(error);
    }
  }

  function renderFolderTree(): void {
    clear(folderBody);
    folderSelection.reset();
    folderBody.appendChild(folderEntry('全部导图', undefined, 0));
    folderBody.appendChild(folderEntry('未分类', '', 0));
    const children = new Map<string, MindmapFolder[]>();
    const roots: MindmapFolder[] = [];
    const known = new Set(folders.map((folder) => folder.pid));
    for (const folder of folders) {
      if (folder.parent_pid && known.has(folder.parent_pid)) {
        const siblings = children.get(folder.parent_pid) ?? [];
        siblings.push(folder);
        children.set(folder.parent_pid, siblings);
      } else {
        roots.push(folder);
      }
    }
    const visited = new Set<string>();
    const appendBranch = (folder: MindmapFolder, depth: number): void => {
      if (visited.has(folder.pid)) return;
      visited.add(folder.pid);
      folderBody.appendChild(folderEntry(folder.title, folder.pid, depth, folder));
      for (const child of children.get(folder.pid) ?? []) appendBranch(child, depth + 1);
    };
    for (const folder of roots) appendBranch(folder, 0);
    for (const folder of folders) appendBranch(folder, 0);
  }

  function folderEntry(
    label: string,
    pid: string | undefined,
    depth: number,
    folder?: MindmapFolder,
  ): HTMLElement {
    const multiSelected = folder !== undefined
      && folderSelection.selection.isSelected(folder.pid)
      && folderSelection.selection.size() > 1;
    const row = el('div', {
      class: `mindmaps-folder-row${selectedFolderPid === pid ? ' is-selected' : ''}${multiSelected ? ' is-multi-selected' : ''}`,
    });
    row.style.paddingLeft = `${8 + depth * 16}px`;
    // 只有真实文件夹才参与选区；全部导图 / 未分类是导航焦点，不是可勾选项目
    if (folder !== undefined) folderSelection.registerRow(row, folder.pid);
    const select = el('button', { class: 'mindmaps-folder-select' }, label);
    select.addEventListener('click', (event) => {
      if (folder === undefined) {
        // 全部导图 / 未分类是导航焦点，不是可勾选项目
        selectedFolderPid = pid;
        renderFolderTree();
        listTitle.textContent = currentFolderTitle();
        void refreshMindmaps();
        return;
      }
      const plain = folderSelection.handleClick(folder.pid, {
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        shift: event.shiftKey,
      });
      if (!plain) return;
      selectedFolderPid = pid;
      renderFolderTree();
      listTitle.textContent = currentFolderTitle();
      void refreshMindmaps();
    });
    // 多选模式：行首显示复选框，勾选只改选区不切换文件夹。
    // 复选框放在 row 的独立子元素，嵌在 <button> 内会被浏览器容错重排。
    if (folder !== undefined && folderSelection.isMultiSelect()) {
      row.appendChild(folderSelection.createCheckbox(folder.pid, `文件夹 ${label}`));
    }
    row.appendChild(select);
    if (folder) {
      const count = mindmaps.filter((mindmap) => mindmap.folder_pid === folder.pid).length;
      if (count > 0) row.appendChild(el('span', { class: 'mindmaps-count' }, String(count)));
      const menuItems = folderMenuItems(folder);
      const more = el('button', {
        class: 'mindmaps-folder-more',
        type: 'button',
        'aria-label': `文件夹操作：${folder.title}`,
        title: '更多操作',
      }, '⋯');
      moreDropdowns.push(attachDropdown(more, () => menuItems));
      // 右键菜单与「⋯」按钮共用同一套菜单项；多选命中多项时改用批量菜单
      row.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        const picked = selectedFolders();
        if (picked.length > 1) {
          openContextMenu(event, folderBatchMenu(picked));
          return;
        }
        openContextMenu(event, menuItems);
      });
      row.appendChild(more);
    }
    return row;
  }

  /** 导图文件夹行菜单：与 Web 端一致（新建、重命名、移动、复制、分享、导出、回收站） */
  function folderMenuItems(folder: MindmapFolder): MenuItem[] {
    return [
      {
        key: 'create',
        label: '新建子文件夹',
        icon: 'folderPlus',
        onSelect: () => openFolderNameDialog('新建子文件夹', '', (name) => {
          void createFolder(name, folder.pid);
        }),
      },
      {
        key: 'rename',
        label: '重命名',
        icon: 'edit',
        onSelect: () => openFolderNameDialog('重命名文件夹', folder.title, (name) => {
          void (async () => {
            try {
              await mindmapFolderUpdate(folder.pid, { title: name });
              await refreshFolders();
              toast('文件夹已重命名', 'success');
            } catch (error) {
              showError(error);
            }
          })();
        }),
      },
      {
        key: 'move',
        label: '移动到…',
        icon: 'arrowRight',
        children: folderTargetSubmenu(folder, (targetPid) => {
          void (async () => {
            try {
              await mindmapFolderMove(folder.pid, targetPid ?? undefined);
              await refreshFolders();
              toast('文件夹已移动', 'success');
            } catch (error) {
              showError(error);
            }
          })();
        }),
      },
      {
        key: 'copy',
        label: '复制到…',
        icon: 'copy',
        children: folderTargetSubmenu(folder, (targetPid) => {
          void (async () => {
            try {
              await mindmapFolderCopy(folder.pid, targetPid ?? undefined);
              await refreshFolders();
              toast('文件夹已复制', 'success');
            } catch (error) {
              showError(error);
            }
          })();
        }),
      },
      {
        key: 'share',
        label: '分享…',
        icon: 'share',
        onSelect: () => openShareForTarget('mindmap_folder', folder.pid, folder.title, showError),
      },
      { key: 'divider', label: '', divider: true },
      {
        key: 'import',
        label: '导入到此文件夹',
        icon: 'upload',
        onSelect: () => importMindmapsToFolder(folder),
      },
      {
        key: 'export',
        label: '批量导出',
        icon: 'download',
        children: MINDMAP_EXPORT_FORMATS.map((format) => ({
          key: `export-${format.type}`,
          label: `导出为 ${format.label}`,
          icon: 'fileText' as const,
          onSelect: () => exportFolderMindmaps(folder, format),
        })),
      },
      { key: 'divider', label: '', divider: true },
      {
        key: 'delete',
        label: '移入回收站',
        icon: 'trash',
        danger: true,
        onSelect: () => confirmDeleteFolder(folder),
      },
    ];
  }

  /** 当前选中的文件夹 */
  function selectedFolders(): MindmapFolder[] {
    const pids = new Set(folderSelection.pids());
    return folders.filter((item) => pids.has(item.pid));
  }

  /** 多选文件夹的批量操作菜单：与 Web 端批量右键菜单一致 */
  function folderBatchMenu(items: MindmapFolder[]): MenuItem[] {
    const moveSubmenu = folderBatchTargetSubmenu(items, (targetPid) => void batchMoveFolders(items, targetPid));
    const copySubmenu = folderBatchTargetSubmenu(items, (targetPid) => void batchCopyFolders(items, targetPid));
    return [
      { key: 'rename', label: '重命名', icon: 'edit', onSelect: () => void batchRenameFolders(items) },
      { key: 'move', label: '移动到…', icon: 'arrowRight', children: moveSubmenu },
      { key: 'copy', label: '复制到…', icon: 'copy', children: copySubmenu },
      { key: 'divider', label: '', divider: true },
      {
        key: 'export',
        label: '批量导出',
        icon: 'download',
        children: MINDMAP_EXPORT_FORMATS.map((format) => ({
          key: `export-${format.type}`,
          label: `导出为 ${format.label}`,
          icon: 'fileText' as const,
          onSelect: () => void batchExportFolders(items, format),
        })),
      },
      { key: 'divider', label: '', divider: true },
      { key: 'delete', label: '移到回收站', icon: 'trash', danger: true, onSelect: () => void batchDeleteFolders(items) },
    ];
  }

  /**
   * 批量移动/复制的目标子菜单：排除全部选中文件夹及其所有子孙，
   * 避免把文件夹移动到自己的子树里。
   */
  function folderBatchTargetSubmenu(
    items: MindmapFolder[],
    onPick: (targetPid: string | null) => void,
  ): MenuItem[] {
    const excluded = new Set<string>(items.map((item) => item.pid));
    let changed = true;
    while (changed) {
      changed = false;
      for (const item of folders) {
        if (item.parent_pid && excluded.has(item.parent_pid) && !excluded.has(item.pid)) {
          excluded.add(item.pid);
          changed = true;
        }
      }
    }
    const menu: MenuItem[] = [
      { key: 'top', label: '顶级', icon: 'arrowRight', onSelect: () => onPick(null) },
    ];
    const walk = (parentPid: string | null, depth: number): void => {
      for (const item of folders) {
        if ((item.parent_pid ?? null) !== parentPid) continue;
        if (excluded.has(item.pid)) continue;
        menu.push({
          key: item.pid,
          label: `${'　'.repeat(depth)}${item.title}`,
          icon: 'folder',
          onSelect: () => onPick(item.pid),
        });
        walk(item.pid, depth + 1);
      }
    };
    walk(null, 0);
    return menu;
  }

  /** 批量重命名文件夹：逐条打开重命名对话框 */
  async function batchRenameFolders(items: MindmapFolder[]): Promise<void> {
    let renamed = 0;
    for (const folder of items) {
      const title = await openTextPrompt({
        title: '重命名文件夹',
        label: '文件夹名称',
        value: folder.title,
        confirmText: '保存',
      });
      if (title === null) continue;
      const next = title.trim();
      if (!next || next === folder.title) continue;
      try {
        await mindmapFolderUpdate(folder.pid, { title: next });
        renamed += 1;
      } catch (error) {
        showError(error);
      }
    }
    folderSelection.clear();
    await refreshFolders();
    if (renamed > 0) toast(`已重命名 ${renamed} 个文件夹`, 'success');
  }

  /** 批量移动文件夹到目标位置 */
  async function batchMoveFolders(items: MindmapFolder[], targetPid: string | null): Promise<void> {
    try {
      for (const folder of items) await mindmapFolderMove(folder.pid, targetPid ?? undefined);
      folderSelection.clear();
      await refreshFolders();
      toast(`已移动 ${items.length} 个文件夹`, 'success');
    } catch (error) {
      showError(error);
    }
  }

  /** 批量复制文件夹到目标位置 */
  async function batchCopyFolders(items: MindmapFolder[], targetPid: string | null): Promise<void> {
    try {
      for (const folder of items) await mindmapFolderCopy(folder.pid, targetPid ?? undefined);
      folderSelection.clear();
      await refreshFolders();
      toast(`已复制 ${items.length} 个文件夹`, 'success');
    } catch (error) {
      showError(error);
    }
  }

  /** 批量导出文件夹内的导图 */
  async function batchExportFolders(items: MindmapFolder[], format: MindmapExportFormat): Promise<void> {
    try {
      for (const folder of items) {
        await exportFolderMindmaps(folder, format);
      }
      folderSelection.clear();
      toast(`已导出 ${items.length} 个文件夹`, 'success');
    } catch (error) {
      showError(error);
    }
  }

  /** 批量删除文件夹 */
  function batchDeleteFolders(items: MindmapFolder[]): void {
    openConfirm({
      title: '移到回收站',
      message: `确定将选中的 ${items.length} 个文件夹移入回收站吗？文件夹必须为空。`,
      confirmText: '移到回收站',
      danger: true,
      onConfirm: () => {
        void (async () => {
          try {
            for (const folder of items) await mindmapFolderDelete(folder.pid);
            folderSelection.clear();
            await refreshFolders();
            await refreshMindmaps();
            toast(`已将 ${items.length} 个文件夹移入回收站`, 'success');
          } catch (error) {
            showError(error);
          }
        })();
      },
    });
  }

  /**
   * 导图文件夹「移动到/复制到」级联子菜单：含「顶级」目标，
   * 排除源文件夹自身及其全部子孙。
   */
  function folderTargetSubmenu(
    folder: MindmapFolder,
    onPick: (targetPid: string | null) => void,
  ): MenuItem[] {
    const excluded = new Set<string>([folder.pid]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const item of folders) {
        if (item.parent_pid && excluded.has(item.parent_pid) && !excluded.has(item.pid)) {
          excluded.add(item.pid);
          changed = true;
        }
      }
    }
    const items: MenuItem[] = [
      { key: 'top', label: '顶级', icon: 'arrowRight', onSelect: () => onPick(null) },
    ];
    const walk = (parentPid: string | null, depth: number): void => {
      for (const item of folders) {
        if ((item.parent_pid ?? null) !== parentPid) continue;
        if (excluded.has(item.pid)) continue;
        items.push({
          key: item.pid,
          label: `${'　'.repeat(depth)}${item.title}`,
          icon: 'folder',
          onSelect: () => onPick(item.pid),
        });
        walk(item.pid, depth + 1);
      }
    };
    walk(null, 0);
    return items;
  }

  function renderMindmapList(): void {
    clear(listBody);
    if (mindmaps.length === 0) {
      listBody.appendChild(el('p', { class: 'mindmaps-muted' }, '当前分类暂无导图'));
      return;
    }
    for (const mindmap of mindmaps) {
      const card = el('article', {
        class: `mindmaps-card${activePid === mindmap.pid ? ' is-active' : ''}`,
      });
      const open = el('button', { class: 'mindmaps-card-open' });
      open.append(
        el('strong', {}, mindmap.title || '无标题'),
        el('span', {}, formatTime(mindmap.updated_at)),
      );
      open.addEventListener('click', () => void openMindmap(mindmap.pid));
      const menuItems = mindmapMenuItems(mindmap);
      const more = el('button', {
        class: 'mindmaps-card-more',
        type: 'button',
        'aria-label': `导图操作：${mindmap.title || '无标题'}`,
        title: '更多操作',
      }, '⋯');
      moreDropdowns.push(attachDropdown(more, () => menuItems));
      // 右键菜单与「⋯」按钮共用同一套菜单项
      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        openContextMenu(event, menuItems);
      });
      card.append(open, more);
      listBody.appendChild(card);
    }
  }

  /** 导图行菜单：与 Web 端一致（重命名、移动、复制、分享、导出、回收站） */
  function mindmapMenuItems(mindmap: Mindmap): MenuItem[] {
    const moveSubmenu = mindmapTargetSubmenu((targetPid) => {
      void (async () => {
        try {
          const detail = await mindmapGet(mindmap.pid);
          await mindmapSave({
            pid: mindmap.pid,
            title: detail.title,
            folderPid: targetPid ?? undefined,
            data: JSON.stringify(detail.data),
            thumbnail: detail.thumbnail,
          });
          await refreshMindmaps();
          toast('导图已移动', 'success');
        } catch (error) {
          showError(error);
        }
      })();
    });
    const copySubmenu = mindmapTargetSubmenu((targetPid) => {
      void (async () => {
        try {
          const detail = await mindmapGet(mindmap.pid);
          const created = await mindmapCreate({
            title: `${detail.title.trim() || '无标题'} 副本`,
            folderPid: targetPid ?? undefined,
            data: JSON.stringify(detail.data),
            thumbnail: detail.thumbnail,
          });
          await refreshMindmaps();
          toast('导图已复制', 'success');
          void created;
        } catch (error) {
          showError(error);
        }
      })();
    });
    return [
      {
        key: 'rename',
        label: '重命名',
        icon: 'edit',
        onSelect: () => openFolderNameDialog('重命名思维导图', mindmap.title, (name) => {
          void (async () => {
            try {
              const detail = await mindmapGet(mindmap.pid);
              await mindmapSave({
                pid: mindmap.pid,
                title: name,
                folderPid: detail.folder_pid ?? undefined,
                data: JSON.stringify(detail.data),
                thumbnail: detail.thumbnail,
              });
              await refreshMindmaps();
              toast('导图已重命名', 'success');
            } catch (error) {
              showError(error);
            }
          })();
        }),
      },
      ...(moveSubmenu.length
        ? [{ key: 'move', label: '移动到文件夹…', icon: 'arrowRight' as const, children: moveSubmenu }]
        : []),
      ...(copySubmenu.length
        ? [{ key: 'copy', label: '复制到文件夹…', icon: 'copy' as const, children: copySubmenu }]
        : []),
      {
        key: 'share',
        label: '分享…',
        icon: 'share',
        onSelect: () => openShareForTarget('mindmap', mindmap.pid, mindmap.title, showError),
      },
      {
        key: 'export',
        label: '导出…',
        icon: 'download',
        children: MINDMAP_EXPORT_FORMATS.map((format) => ({
          key: `export-${format.type}`,
          label: format.label,
          icon: 'fileText' as const,
          onSelect: () => void exportSingleMindmap(mindmap, format),
        })),
      },
      { key: 'divider', label: '', divider: true },
      {
        key: 'delete',
        label: '移入回收站',
        icon: 'trash',
        danger: true,
        onSelect: () => confirmDeleteMindmap(mindmap.pid, mindmap.title),
      },
    ];
  }

  /** 导图「移动到/复制到文件夹」级联子菜单：含「未分类」目标，按文件夹层级展开 */
  function mindmapTargetSubmenu(onPick: (targetPid: string | null) => void): MenuItem[] {
    const items: MenuItem[] = [
      { key: 'uncategorized', label: '未分类', icon: 'inbox', onSelect: () => onPick(null) },
    ];
    const walk = (parentPid: string | null, depth: number): void => {
      for (const item of folders) {
        if ((item.parent_pid ?? null) !== parentPid) continue;
        items.push({
          key: item.pid,
          label: `${'　'.repeat(depth)}${item.title}`,
          icon: 'folder',
          onSelect: () => onPick(item.pid),
        });
        walk(item.pid, depth + 1);
      }
    };
    walk(null, 0);
    return items;
  }

  /** 导出单张导图为指定格式文件 */
  async function exportSingleMindmap(mindmap: Mindmap, format: MindmapExportFormat): Promise<void> {
    try {
      const dataUrl = await exportMindmapDataUrl(mindmap.pid, format);
      if (!dataUrl) {
        toast('导图导出失败', 'error');
        return;
      }
      const name = safeExportName(mindmap.title || '导图');
      const written = await mindmapExportWrite(dataUrl, `${name}.${format.extension}`);
      if (written) toast(`导图已导出（${written.bytes} 字节）`, 'success');
    } catch (error) {
      showError(error);
    }
  }

  /**
   * 批量导出导图为 ZIP：把指定导图按所选格式打包成一个 zip 文件。
   * 与 Web 端一致，json 格式直接落原始数据，其余格式走离屏实例导出。
   */
  async function exportMindmapsAsZip(
    targets: Mindmap[],
    format: MindmapExportFormat,
    baseName: string,
  ): Promise<void> {
    if (targets.length === 0) {
      toast('没有可导出的思维导图', 'error');
      return;
    }
    const entries: Array<{ name: string; bytes: Uint8Array }> = [];
    for (const target of targets) {
      try {
        const dataUrl = await exportMindmapDataUrl(target.pid, format);
        if (!dataUrl) continue;
        entries.push({
          name: `${safeExportName(target.title || '导图')}.${format.extension}`,
          bytes: dataUrlToBytes(dataUrl),
        });
      } catch {
        // 单张失败不中断整批
      }
    }
    if (entries.length === 0) {
      toast('没有成功导出任何文件', 'error');
      return;
    }
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const written = await mindmapExportWriteZip(
        buildZip(entries),
        `${safeExportName(baseName)}-${format.type}-${stamp}.zip`,
      );
      if (written) toast(`已导出 ${entries.length} 张思维导图`, 'success');
    } catch (error) {
      showError(error);
    }
  }

  /** 收集文件夹及其全部子孙的 pid */
  function collectFolderPids(rootPid: string): Set<string> {
    const collected = new Set<string>([rootPid]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const item of folders) {
        if (item.parent_pid && collected.has(item.parent_pid) && !collected.has(item.pid)) {
          collected.add(item.pid);
          changed = true;
        }
      }
    }
    return collected;
  }

  /** 导图文件夹「批量导出」：导出该文件夹（含子孙）内全部导图 */
  function exportFolderMindmaps(folder: MindmapFolder, format: MindmapExportFormat): void {
    void (async () => {
      try {
        // 当前列表只含所选文件夹的导图，批量导出需拉全量再按文件夹归属筛选
        const all = (await mindmapsList(undefined, false)).mindmaps;
        const pids = collectFolderPids(folder.pid);
        const targets = all.filter((item) => pids.has(item.folder_pid ?? ''));
        await exportMindmapsAsZip(targets, format, folder.title || '导图');
      } catch (error) {
        showError(error);
      }
    })();
  }

  /** 「导入到此文件夹」：选择 .smm/.json/.md 文件导入到指定文件夹 */
  function importMindmapsToFolder(folder: MindmapFolder): void {
    const picker = el('input', { type: 'file', accept: '.smm,.json,.xmind,.md', multiple: 'true', hidden: 'true' });
    picker.addEventListener('change', () => {
      const files = Array.from(picker.files ?? []);
      if (files.length === 0) return;
      void (async () => {
        let imported = 0;
        for (const file of files) {
          const ext = (file.name.split('.').pop() || '').toLowerCase();
          // 仅 smm/json/md 可直接解析；xmind 需经编辑器导入路径，此处按文本兜底
          if (ext !== 'smm' && ext !== 'json' && ext !== 'md') continue;
          try {
            const title = file.name.replace(/\.[^.]+$/, '');
            const text = await file.text();
            const data = ext === 'md'
              ? JSON.stringify({ root: { data: { text: title }, children: [] }, layout: 'logicalStructure' })
              : text;
            await mindmapCreate({ title, folderPid: folder.pid, data });
            imported += 1;
          } catch {
            // 单个文件失败继续下一个
          }
        }
        if (imported === 0) {
          toast('没有可导入的文件（支持 .smm/.json/.md）', 'error');
          return;
        }
        await refreshMindmaps();
        toast(`已导入 ${imported} 张思维导图`, 'success');
      })();
    });
    document.body.appendChild(picker);
    picker.click();
    picker.remove();
  }

  async function closeEditor(): Promise<boolean> {
    editorSequence += 1;
    if (!activeEditor) {
      activeDetail = null;
      activePid = null;
      renderPlaceholder();
      return true;
    }
    const editor = activeEditor;
    if (!(await editor.destroy())) {
      toast('当前导图尚未保存，请先处理保存失败', 'error');
      return false;
    }
    if (activeEditor === editor) {
      activeEditor = null;
      activeDetail = null;
      activePid = null;
      renderPlaceholder();
      renderMindmapList();
    }
    return true;
  }

  async function openMindmap(pid: string): Promise<void> {
    if (activePid === pid && activeEditor) return;
    const sequence = ++editorSequence;
    if (activeEditor && !(await activeEditor.destroy())) {
      toast('当前导图尚未保存，已取消切换', 'error');
      return;
    }
    if (sequence !== editorSequence || destroyed) return;
    activeEditor = null;
    activeDetail = null;
    activePid = null;
    clear(editorPane);
    editorPane.appendChild(el('p', { class: 'mindmaps-muted' }, '导图加载中…'));
    try {
      const detail = await mindmapGet(pid);
      if (destroyed || sequence !== editorSequence) return;
      const editor = await MindmapEditor.create(editorPane, detail, {
        vendorUrl: options.vendorUrl,
        katexFontPath: options.katexFontPath,
        onSave: async (input) => {
          const previousFolderPid = detail.folder_pid;
          const saved = await mindmapSave(input);
          if (activePid === pid || activePid === detail.pid) activePid = saved.pid;
          if (selectedFolderPid === previousFolderPid) selectedFolderPid = saved.folder_pid ?? '';
          window.clearTimeout(syncTimer);
          syncTimer = window.setTimeout(() => void refreshMindmaps(), 300);
          return saved;
        },
        onError: showError,
        onBack: () => void closeEditor(),
        onDelete: () => confirmDeleteMindmap(detail.pid, detail.title),
        onExport: mindmapExportWrite,
        onOpenExternal: (url) => {
          void openUrl(url).catch(showError);
        },
        onUploadAttachment: mindmapAttachmentUpload,
        onDownloadAttachment: (attachmentPid, name) => {
          void mindmapAttachmentDownload(attachmentPid, name).then((result) => {
            if (result) toast('附件已下载', 'success');
          }).catch(showError);
        },
      });
      if (destroyed || sequence !== editorSequence) {
        await editor.destroy();
        return;
      }
      activeEditor = editor;
      activeDetail = detail;
      activePid = detail.pid;
      renderMindmapList();
    } catch (error) {
      if (sequence === editorSequence) {
        renderPlaceholder(error);
        showError(error);
      }
    }
  }

  async function createFolder(titleValue: string, parentPid?: string): Promise<void> {
    try {
      const created = await mindmapFolderCreate(titleValue, parentPid);
      selectedFolderPid = created.pid;
      await refreshFolders();
      await refreshMindmaps();
      toast('文件夹已创建', 'success');
    } catch (error) {
      showError(error);
    }
  }

  function confirmDeleteFolder(folder: MindmapFolder): void {
    openConfirm({
      title: '删除导图文件夹',
      message: `确定将“${folder.title}”移入回收站吗？文件夹必须为空。`,
      confirmText: '删除文件夹',
      danger: true,
      onConfirm: () => {
        void (async () => {
          try {
            await mindmapFolderDelete(folder.pid);
            // 文件夹已不存在，从选区移除，避免选区操作条一直显示旧数量
            folderSelection.remove(folder.pid);
            if (selectedFolderPid === folder.pid) selectedFolderPid = undefined;
            await refreshFolders();
            await refreshMindmaps();
            toast('文件夹已移入回收站', 'success');
          } catch (error) {
            showError(error);
          }
        })();
      },
    });
  }

  function confirmDeleteMindmap(pid: string, titleValue: string): void {
    openConfirm({
      title: '删除思维导图',
      message: `确定将“${titleValue || '无标题'}”移入回收站吗？`,
      confirmText: '删除导图',
      danger: true,
      onConfirm: () => {
        void (async () => {
          try {
            if (activePid === pid && !(await closeEditor())) return;
            await mindmapDelete(pid);
            await refreshMindmaps();
            toast('导图已移入回收站', 'success');
          } catch (error) {
            showError(error);
          }
        })();
      },
    });
  }

  newFolder.addEventListener('click', () => {
    const parentPid = selectedFolderPid || undefined;
    openFolderNameDialog(parentPid ? '新建子文件夹' : '新建文件夹', '', (name) => {
      void createFolder(name, parentPid);
    });
  });
  newMap.addEventListener('click', () => {
    openFolderNameDialog('新建思维导图', '无标题', (name) => {
      void (async () => {
        try {
          const folderPid = selectedFolderPid || undefined;
          const created = await mindmapCreate({
            title: name,
            folderPid,
            data: JSON.stringify(defaultMindmapData()),
          });
          await refreshMindmaps();
          await openMindmap(created.pid);
          toast('思维导图已创建', 'success');
        } catch (error) {
          showError(error);
        }
      })();
    });
  });

  const beforeUnload = (event: BeforeUnloadEvent): void => {
    if (activeEditor?.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', beforeUnload);
  const unsubscribeSync = onSyncEvent(() => {
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => {
      void refreshFolders();
      void refreshMindmaps();
    }, 350);
  }, showError);

  renderPlaceholder();
  void (async () => {
    await refreshFolders();
    await refreshMindmaps();
  })();

  return () => {
    destroyed = true;
    editorSequence += 1;
    listSequence += 1;
    window.clearTimeout(syncTimer);
    window.removeEventListener('beforeunload', beforeUnload);
    unsubscribeSync();
    for (const dropdown of moreDropdowns) dropdown.destroy();
    moreDropdowns.length = 0;
    listResizer.destroy();
    shell.navResizer?.destroy();
    topbar.destroy();
    const editor = activeEditor;
    activeEditor = null;
    activeDetail = null;
    if (editor) {
      // 同步清理函数无法等待保存；无论结果如何都要解除已离屏编辑器的全局监听。
      void editor.destroy().then((saved) => {
        if (!saved) editor.dispose();
      });
    }
    clear(root);
  };
}

function openFolderNameDialog(
  title: string,
  initialValue: string,
  onSubmit: (value: string) => void,
): void {
  const form = el('form', { class: 'mindmaps-form' });
  const input = el('input', {
    class: 'input',
    type: 'text',
    maxlength: '200',
    required: 'true',
    autocomplete: 'off',
    'aria-label': title,
  });
  input.value = initialValue;
  const actions = el('div', { class: 'modal-actions' });
  const cancel = el('button', { type: 'button' }, '取消');
  const submit = el('button', { type: 'submit', class: 'primary' }, '确定');
  actions.append(cancel, submit);
  form.append(input, actions);
  const close = openModal({ title, content: form });
  cancel.addEventListener('click', close);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!value) return;
    close();
    onSubmit(value);
  });
  input.focus();
  input.select();
}

function formatTime(value: string): string {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toLocaleString('zh-CN') : value;
}

/** 导出文件名净化：去掉路径分隔符与系统保留字符 */
function safeExportName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || '导图';
}

function asClientError(error: unknown): ClientError {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    return error as ClientError;
  }
  return { code: 'INTERNAL', message: error instanceof Error ? error.message : '操作失败' };
}

const VIEW_STYLE = `
.mindmaps-page{display:flex;flex-direction:column;height:100%;min-height:0;color:var(--text-primary);background:var(--bg-app)}
.mindmaps-shell .app-main{display:grid;grid-template-columns:var(--mindmaps-list-w,300px) 5px minmax(0,1fr)}
.mindmaps-folder-pane,.mindmaps-list-pane{min-width:0;min-height:0;overflow:auto;border-right:1px solid var(--border);background:var(--bg-subtle)}
.mindmaps-pane-title{position:sticky;top:0;z-index:1;padding:12px;background:inherit;border-bottom:1px solid var(--border);font-weight:600}
.mindmaps-folder-row{display:flex;align-items:center;gap:2px;min-height:34px;padding-right:4px;border-radius:7px}
.mindmaps-folder-row:hover{background:var(--bg-hover)}
.mindmaps-folder-row.is-selected{background:var(--bg-surface);box-shadow:var(--shadow-sm);font-weight:600}
.mindmaps-folder-select{flex:1;min-width:0;text-align:left;border:0;background:transparent;color:inherit;padding:7px 9px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-height:34px}
.mindmaps-count{font-size:11px;color:var(--text-muted)}
.mindmaps-folder-more,.mindmaps-card-more{border:0;background:transparent;color:var(--text-muted);cursor:pointer;padding:4px 6px;border-radius:6px;font-size:13px;line-height:1}
.mindmaps-folder-more:hover,.mindmaps-card-more:hover{background:var(--bg-hover);color:var(--text-primary)}
.mindmaps-list{padding:8px}.mindmaps-card{display:flex;align-items:center;gap:6px;padding:8px;margin-bottom:7px;border:1px solid var(--border);border-radius:7px;background:var(--bg-surface)}
.mindmaps-card.is-active{border-color:var(--accent);background:var(--accent-soft)}.mindmaps-card-open{display:flex;flex-direction:column;gap:5px;flex:1;min-width:0;text-align:left;border:0;background:transparent;color:inherit;cursor:pointer}
.mindmaps-card-open strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mindmaps-card-open span{font-size:11px;color:var(--text-muted)}
.mindmaps-editor-pane{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--bg-surface)}.mindmaps-placeholder{display:grid;place-content:center;width:100%;height:100%;padding:30px;text-align:center;color:var(--text-muted)}
.mindmaps-muted{padding:18px;color:var(--text-muted)}.mindmaps-form{display:flex;flex-direction:column;gap:16px;min-width:280px}
@media(max-width:1000px){.mindmaps-shell .app-main{grid-template-columns:var(--mindmaps-list-w,240px) 5px minmax(0,1fr)}}
`;

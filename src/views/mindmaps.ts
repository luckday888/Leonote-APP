// 思维导图独立视图：文件夹树、导图列表与编辑器均直接消费本地优先 IPC
// 供工作台或独立路由挂载；返回的清理函数负责退订事件并销毁当前编辑器。

import { openUrl } from '@tauri-apps/plugin-opener';
import { clear, el } from '../core/dom';
import { onSyncEvent } from '../core/events';
import { errorText } from '../core/messages';
import { TreeSelection } from '../core/selection';
import type { ClientError } from '../ipc/client';
import {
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
  defaultMindmapData,
  type Mindmap,
  type MindmapDetail,
  type MindmapFolder,
} from '../ipc/mindmaps';
import { notebookCreate, notebookTree, type Notebook } from '../ipc/notebooks';
import { tagCreate, tagsList, type Tag } from '../ipc/tags';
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
import { icon, iconButton } from '../components/icons';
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
  let allMindmaps: Mindmap[] = [];
  let mindmaps: Mindmap[] = [];
  let notebooks: Notebook[] = [];
  let tags: Tag[] = [];
  let selectedFolderPid: string | undefined;
  let activeEditor: MindmapEditor | null = null;
  let activeDetail: MindmapDetail | null = null;
  let activePid: string | null = null;
  let listSequence = 0;
  let editorSequence = 0;
  let syncTimer: number | undefined;
  const moreDropdowns: Dropdown[] = [];
  const groupCollapsed = readJsonRecord('leonote.tree.groups');
  const expandedFolders = readStringSet('leonote.mindmap.folders.expanded');
  const page = el('section', { class: 'mindmaps-page' });
  const style = el('style');
  style.textContent = VIEW_STYLE;

  // 左栏对齐 Web 端：导航头 + 四个可折叠分组 + 分享 / 回收站顶级入口
  const folderPane = el('aside', { class: 'app-secondary-nav mindmaps-folder-pane pane pane-tree', 'aria-label': '笔记本导航' });
  const paneHead = el('div', { class: 'pane-head' });
  paneHead.appendChild(el('span', { class: 'pane-title' }, '导航'));
  const folderMultiSelectButton = iconButton('checks', '多选', { className: 'icon-btn', size: 15 });
  folderMultiSelectButton.setAttribute('aria-pressed', 'false');
  const navCollapseButton = iconButton('outline', '收起侧栏', { className: 'icon-btn', size: 15 });
  paneHead.append(folderMultiSelectButton, navCollapseButton);
  const folderSelectionBar = el('div', { class: 'selection-bar', hidden: 'true' });
  const folderSelectionText = el('span', { class: 'selection-count', role: 'status', 'aria-atomic': 'true' }, '已选 0 项');
  const folderClearSelectionButton = el('button', { class: 'btn btn-sm btn-ghost', type: 'button' }, '取消选择');
  folderSelectionBar.append(folderSelectionText, folderClearSelectionButton);
  const folderBody = el('nav', { class: 'tree-body', 'aria-label': '笔记本列表' });

  const notebookGroup = buildTreeGroup('notebooks', 'notes', '笔记本', () => navigate('/'), () => {
    void (async () => {
      const titleValue = await openTextPrompt({
        title: '新建笔记本', label: '笔记本名称', confirmText: '创建',
      });
      if (titleValue === null) return;
      try {
        await notebookCreate(titleValue.trim() || '未命名笔记本');
        await loadNotebookRows();
        toast('笔记本已创建', 'success');
      } catch (error) {
        showError(error);
      }
    })();
  });
  const mindmapGroup = buildTreeGroup('mindmaps', 'mindmap', '头脑风暴', () => navigate('/mindmaps'), () => {
    void (async () => {
      const titleValue = await openTextPrompt({
        title: '新建文件夹', label: '文件夹名称', confirmText: '创建',
      });
      if (titleValue !== null) await createFolder(titleValue.trim() || '未命名文件夹');
    })();
  });
  const todoGroup = buildTreeGroup('todos', 'todo', 'Todo 事项', () => navigate('/todos'), () => navigate('/todos'));
  const tagGroup = buildTreeGroup('tags', 'tag', '标签', () => navigate('/'), () => {
    void (async () => {
      const name = await openTextPrompt({ title: '新建标签', label: '标签名称', confirmText: '创建' });
      if (name === null) return;
      try {
        await tagCreate(name.trim() || '未命名标签');
        await loadTagRows();
        toast('标签已创建', 'success');
      } catch (error) {
        showError(error);
      }
    })();
  });
  const sharedEntry = treeTopEntry('share', '分享', () => navigate('/shared'));
  const trashEntry = treeTopEntry('trash', '回收站', () => navigate('/trash'));
  const folderTree = el('div', { class: 'mindmap-folder-tree' });
  mindmapGroup.body.appendChild(folderTree);
  folderBody.append(
    notebookGroup.group, mindmapGroup.group, todoGroup.group, tagGroup.group, sharedEntry, trashEntry,
  );
  folderPane.append(paneHead, folderSelectionBar, folderBody);

  /** 左栏文件夹树选区控制器：与 Web 端 createSelection 行为一致 */
  const folderSelection = new TreeSelection(folderTree, {
    pidAttribute: 'data-mindmap-folder-pid',
    onChange: (count) => {
      folderSelectionText.textContent = `已选 ${count} 项`;
      folderSelectionBar.hidden = !folderSelection.isMultiSelect();
    },
  });

  function setFolderMultiSelect(on: boolean): void {
    folderSelection.setMultiSelect(on);
    document.body.classList.toggle('left-multi-select', on);
    folderMultiSelectButton.setAttribute('aria-pressed', String(on));
    folderMultiSelectButton.setAttribute('aria-label', on ? '退出多选' : '多选');
    folderMultiSelectButton.classList.toggle('active', on);
    folderSelectionBar.hidden = !on;
    folderSelectionText.textContent = `已选 ${folderSelection.selection.size()} 项`;
    renderFolderTree();
  }
  folderMultiSelectButton.addEventListener('click', () => setFolderMultiSelect(!folderSelection.isMultiSelect()));
  folderClearSelectionButton.addEventListener('click', () => folderSelection.clear());

  // 中栏对齐 Web 端：返回 + 标题 + 多选 + 视图切换，列表顶部带新建按钮
  const listPane = el('section', { class: 'mindmaps-list-pane pane pane-list', 'aria-label': '笔记列表' });
  const listHead = el('div', { class: 'pane-head pane-head-list' });
  const listBackButton = iconButton('chevronLeft', '返回笔记本', { className: 'icon-btn pane-back', size: 16 });
  listBackButton.addEventListener('click', () => navigate('/'));
  const listTitle = el('span', { class: 'pane-title' }, '思维导图');
  const listTools = el('span', { class: 'pane-head-tools' });
  const listMultiSelectButton = iconButton('checks', '多选', { className: 'icon-btn', size: 15 });
  listMultiSelectButton.setAttribute('aria-pressed', 'false');
  const viewToggle = el('span', { class: 'list-view-toggle', role: 'group', 'aria-label': '视图切换' });
  const summaryView = iconButton('list', '摘要视图', { className: 'view-btn is-active', size: 14 });
  const compactView = iconButton('grid', '列表视图', { className: 'view-btn', size: 14 });
  summaryView.disabled = true;
  compactView.disabled = true;
  viewToggle.append(summaryView, compactView);
  listTools.append(listMultiSelectButton, viewToggle);
  listHead.append(listBackButton, listTitle, listTools);
  const listSelectionBar = el('div', { class: 'selection-bar', hidden: 'true' });
  const listSelectionText = el('span', { class: 'selection-count', role: 'status', 'aria-atomic': 'true' }, '已选 0 项');
  const listClearSelectionButton = el('button', { class: 'btn btn-sm btn-ghost', type: 'button' }, '取消选择');
  listSelectionBar.append(listSelectionText, listClearSelectionButton);
  const listBody = el('div', { class: 'list-body' });
  listPane.append(listHead, listSelectionBar, listBody);
  const listSelection = new TreeSelection(listBody, {
    pidAttribute: 'data-mindmap-pid',
    onChange: (count) => {
      listSelectionText.textContent = `已选 ${count} 项`;
      listSelectionBar.hidden = !listSelection.isMultiSelect();
    },
  });
  listMultiSelectButton.addEventListener('click', () => {
    const on = !listSelection.isMultiSelect();
    listSelection.setMultiSelect(on);
    listMultiSelectButton.setAttribute('aria-pressed', String(on));
    listMultiSelectButton.setAttribute('aria-label', on ? '退出多选' : '多选');
    listMultiSelectButton.classList.toggle('active', on);
    listSelectionBar.hidden = !on;
    listSelectionText.textContent = `已选 ${listSelection.selection.size()} 项`;
    renderMindmapList();
  });
  listClearSelectionButton.addEventListener('click', () => listSelection.clear());
  const listSeparator = el('div', {
    class: 'pane-separator',
    'aria-label': '拖动调整导图列表栏宽度',
  });
  const editorPane = el('section', { class: 'mindmaps-editor-pane pane pane-editor', 'aria-label': '笔记编辑区' });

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
    subtitle: '从中心主题展开思路',
    search: topbar.searchHost,
    nav: folderPane,
    mainClass: 'app-main-subtle full-bleed',
    actions: topbar.actions,
    onNavigate: (path) => navigate(path),
    userMenuItems: sharedUserMenuItems(),
  });
  // 导图库在主区内横向铺开，二级导航承载文件夹树
  shell.main.appendChild(listPane);
  shell.main.appendChild(listSeparator);
  shell.main.appendChild(editorPane);
  shell.element.classList.add('mindmaps-shell');
  navCollapseButton.addEventListener('click', () => shell.toggleNav());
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

  function renderPlaceholder(error?: unknown): void {
    clear(editorPane);
    if (error) {
      const failed = el('div', { class: 'mindmaps-placeholder' });
      failed.append(
        el('h2', {}, `思维导图加载失败：${asClientError(error).message}`),
        el('p', {}, errorText(asClientError(error))),
      );
      editorPane.appendChild(failed);
      return;
    }
    const welcome = el('div', { class: 'editor-welcome' });
    const inner = el('div', { class: 'welcome-inner' });
    inner.append(
      icon('notes', 30),
      el('h2', {}, '选择或新建一篇笔记'),
      el('p', {}, '左侧选择笔记本浏览笔记，或点击左上角“新建笔记”开始记录。'),
    );
    welcome.appendChild(inner);
    editorPane.appendChild(welcome);
  }

  async function refreshFolders(): Promise<void> {
    try {
      const [result, all] = await Promise.all([mindmapFolderTree(), mindmapsList(undefined, true)]);
      if (destroyed) return;
      folders = result.folders;
      allMindmaps = all.mindmaps;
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
    clear(folderTree);
    folderSelection.reset();
    mindmapGroup.head.classList.toggle('is-active', selectedFolderPid === undefined);
    folderTree.appendChild(simpleTreeRow('全部导图', 'mindmap', 'diagram-3', selectedFolderPid === undefined, () => {
      selectedFolderPid = undefined;
      renderFolderTree();
      void refreshMindmaps();
    }));
    folderTree.appendChild(simpleTreeRow('未分类', 'inbox', 'inbox', selectedFolderPid === '', () => {
      selectedFolderPid = '';
      renderFolderTree();
      void refreshMindmaps();
    }));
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
    const appendBranch = (folder: MindmapFolder): void => {
      if (visited.has(folder.pid)) return;
      visited.add(folder.pid);
      folderTree.appendChild(folderEntry(folder));
      if (expandedFolders.has(folder.pid)) {
        for (const child of children.get(folder.pid) ?? []) appendBranch(child);
      }
    };
    for (const folder of roots) appendBranch(folder);
    for (const folder of folders) appendBranch(folder);
  }

  function folderEntry(folder: MindmapFolder): HTMLElement {
    const children = folders.filter((item) => (item.parent_pid ?? '') === folder.pid);
    const isOpen = expandedFolders.has(folder.pid);
    const node = el('div', { class: 'mindmap-folder-node' });
    const row = el('div', {
      class: 'tree-item mindmap-folder-item multi-selectable'
        + (selectedFolderPid === folder.pid ? ' is-active' : '')
        + (folderSelection.selection.isSelected(folder.pid) && folderSelection.selection.size() > 1 ? ' is-multi-selected' : ''),
      role: 'button',
      tabindex: '0',
      title: '单击打开，Ctrl/Cmd 或 Shift 多选，右键操作',
      'aria-haspopup': 'menu',
      'aria-expanded': children.length ? String(isOpen) : 'false',
    });
    folderSelection.registerRow(row, folder.pid);
    if (folderSelection.isMultiSelect()) {
      row.appendChild(folderSelection.createCheckbox(folder.pid, `文件夹 ${folder.title}`));
    }
    const caret = el('span', {
      class: `tree-caret${children.length ? (isOpen ? ' is-open' : '') : ' is-leaf'}`,
    });
    if (children.length) {
      caret.setAttribute('role', 'button');
      caret.setAttribute('tabindex', '0');
      caret.setAttribute('aria-label', isOpen ? '收起' : '展开');
    }
    caret.appendChild(icon(children.length ? 'chevronRight' : 'circle', 12));
    if (children.length) {
      caret.addEventListener('click', (event) => {
        event.stopPropagation();
        if (isOpen) expandedFolders.delete(folder.pid);
        else expandedFolders.add(folder.pid);
        writeStringSet('leonote.mindmap.folders.expanded', expandedFolders);
        renderFolderTree();
      });
    }
    row.append(caret, icon('folder', 14), el('span', { class: 'tree-name' }, folder.title || '未命名文件夹'));
    row.appendChild(el('span', {
      class: 'tree-count mindmap-folder-count',
      title: `共 ${folderTotalCount(folder.pid)} 篇思维导图（含子文件夹）`,
    }, String(folderTotalCount(folder.pid))));
    row.addEventListener('click', (event) => {
      const plain = folderSelection.handleClick(folder.pid, {
        ctrl: event.ctrlKey, meta: event.metaKey, shift: event.shiftKey,
      });
      if (!plain) return;
      selectedFolderPid = folder.pid;
      renderFolderTree();
      void refreshMindmaps();
    });
    row.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      selectedFolderPid = folder.pid;
      renderFolderTree();
      void refreshMindmaps();
    });
    row.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      const picked = selectedFolders();
      openContextMenu(event, picked.length > 1 ? folderBatchMenu(picked) : folderMenuItems(folder));
    });
    node.appendChild(row);
    if (children.length && isOpen) {
      const childWrap = el('div', { class: 'tree-children is-open' });
      for (const child of children) childWrap.appendChild(folderEntry(child));
      node.appendChild(childWrap);
    }
    return node;
  }

  function folderTotalCount(pid: string): number {
    const descendants = new Set<string>([pid]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const folder of folders) {
        if (folder.parent_pid && descendants.has(folder.parent_pid) && !descendants.has(folder.pid)) {
          descendants.add(folder.pid);
          changed = true;
        }
      }
    }
    return allMindmaps.filter((mindmap) => mindmap.folder_pid !== null && descendants.has(mindmap.folder_pid)).length;
  }

  function simpleTreeRow(label: string, unusedIcon: string, iconName: string, active: boolean, onClick: () => void): HTMLElement {
    const row = el('button', { class: `tree-item${active ? ' is-active' : ''}`, type: 'button' });
    const caret = el('span', { class: 'tree-caret is-leaf' });
    caret.appendChild(icon('circle', 12));
    row.append(caret, icon(iconName, 14), el('span', { class: 'tree-name' }, label));
    row.addEventListener('click', onClick);
    void unusedIcon;
    return row;
  }

  function treeTopEntry(iconName: string, label: string, onClick: () => void): HTMLElement {
    const row = el('button', { class: 'tree-item tree-item-top', type: 'button' });
    const caret = el('span', { class: 'tree-caret is-leaf' });
    caret.appendChild(icon('circle', 12));
    row.append(caret, icon(iconName, 14), el('span', { class: 'tree-name' }, label));
    row.addEventListener('click', onClick);
    return row;
  }

  const treeGroups: Array<{ name: string; head: HTMLElement; body: HTMLElement; caret: HTMLElement }> = [
    notebookGroup, mindmapGroup, todoGroup, tagGroup,
  ];
  applyGroupState();

  function applyGroupState(): void {
    for (const group of treeGroups) {
      const collapsed = groupCollapsed[group.name] !== false;
      group.body.hidden = collapsed;
      group.head.setAttribute('aria-expanded', String(!collapsed));
      group.caret.classList.toggle('is-collapsed', collapsed);
      if (!collapsed) mountGroup(group.name);
    }
  }

  function setGroupCollapsed(name: string, collapsed: boolean): void {
    groupCollapsed[name] = collapsed;
    writeJsonRecord('leonote.tree.groups', groupCollapsed);
    applyGroupState();
  }

  function mountGroup(name: string): void {
    if (name === 'mindmaps') renderFolderTree();
    if (name === 'notebooks') void loadNotebookRows();
    if (name === 'todo') renderTodoRows();
    if (name === 'tags') void loadTagRows();
  }

  function buildTreeGroup(
    name: string,
    headIcon: string,
    label: string,
    onNavigate: () => void,
    onAdd: () => void,
  ): { name: string; group: HTMLElement; head: HTMLElement; body: HTMLElement; caret: HTMLElement } {
    const group = el('div', { class: 'tree-group', 'data-group': name });
    const head = el('button', { class: 'tree-group-head', type: 'button' });
    const caret = el('span', { class: 'tree-caret' });
    caret.appendChild(icon('chevronDown', 13));
    const tools = el('span', { class: 'tree-group-tools' });
    const add = el('span', {
      class: 'tree-group-add', role: 'button', tabindex: '0',
      title: label === '头脑风暴' ? '新建文件夹' : `新建${label}`,
      'aria-label': label === '头脑风暴' ? '新建文件夹' : `新建${label}`,
    });
    add.appendChild(icon('plus', 13));
    add.addEventListener('click', (event) => {
      event.stopPropagation();
      onAdd();
    });
    add.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      onAdd();
    });
    tools.appendChild(add);
    head.append(caret, icon(headIcon, 14), el('span', { class: 'tree-group-name' }, label), tools);
    head.addEventListener('click', onNavigate);
    caret.addEventListener('click', (event) => {
      event.stopPropagation();
      setGroupCollapsed(name, groupCollapsed[name] === false);
    });
    const body = el('div', { class: 'tree-group-body' });
    group.append(head, body);
    return { name, group, head, body, caret };
  }

  function renderTodoRows(): void {
    if (todoGroup.body.childElementCount) return;
    todoGroup.body.append(
      simpleTreeRow('全部事项', 'todo', 'todo', false, () => navigate('/todos')),
      simpleTreeRow('未分类', 'inbox', 'inbox', false, () => navigate('/todos')),
    );
  }

  async function loadNotebookRows(): Promise<void> {
    try {
      const result = await notebookTree();
      if (destroyed) return;
      notebooks = result.notebooks;
      clear(notebookGroup.body);
      notebookGroup.body.appendChild(simpleTreeRow('全部笔记', 'notes', 'notes', false, () => navigate('/')));
      const children = new Map<string, Notebook[]>();
      for (const notebook of notebooks) {
        const parent = notebook.parent_pid ?? '';
        const siblings = children.get(parent) ?? [];
        siblings.push(notebook);
        children.set(parent, siblings);
      }
      const visited = new Set<string>();
      const append = (notebook: Notebook): void => {
        if (visited.has(notebook.pid)) return;
        visited.add(notebook.pid);
        const row = simpleTreeRow(notebook.title, 'folder', 'folder', false, () => navigate('/'));
        row.appendChild(el('span', { class: 'tree-count' }, String(notebook.note_count)));
        notebookGroup.body.appendChild(row);
        for (const child of children.get(notebook.pid) ?? []) append(child);
      };
      for (const notebook of children.get('') ?? []) append(notebook);
      for (const notebook of notebooks) append(notebook);
    } catch (error) {
      showError(error);
    }
  }

  async function loadTagRows(): Promise<void> {
    try {
      const result = await tagsList();
      if (destroyed) return;
      tags = result;
      clear(tagGroup.body);
      for (const tag of tags) {
        const row = simpleTreeRow(tag.name, 'tag', 'tag', false, () => navigate('/'));
        row.appendChild(el('span', { class: 'tree-count' }, String(tag.usage_count)));
        tagGroup.body.appendChild(row);
      }
    } catch (error) {
      showError(error);
    }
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

  async function createMindmap(): Promise<void> {
    const titleValue = await openTextPrompt({
      title: '新建思维导图', label: '导图标题', confirmText: '创建',
    });
    if (titleValue === null) return;
    try {
      const created = await mindmapCreate({
        title: titleValue.trim() || '无标题',
        folderPid: selectedFolderPid ?? '',
        data: JSON.stringify(defaultMindmapData()),
      });
      await Promise.all([refreshFolders(), refreshMindmaps()]);
      toast('已创建思维导图', 'success');
      await openMindmap(created.pid);
    } catch (error) {
      showError(error);
    }
  }

  function renderMindmapList(): void {
    clear(listBody);
    listSelection.reset();
    const view = el('section', { class: 'mindmap-view', 'aria-label': '思维导图列表' });
    const toolbar = el('div', { class: 'mindmap-toolbar' });
    const newButton = el('button', { class: 'btn btn-primary btn-sm', type: 'button' });
    newButton.append(icon('plus', 14), el('span', {}, '新建思维导图'));
    newButton.addEventListener('click', () => void createMindmap());
    toolbar.appendChild(newButton);
    view.appendChild(toolbar);

    const items = el('div', { class: 'mindmap-items', 'aria-live': 'polite' });
    if (mindmaps.length === 0) {
      const empty = el('div', { class: 'mindmap-empty' });
      empty.append(
        icon('mindmap', 26),
        el('h3', {}, selectedFolderPid === undefined ? '还没有思维导图' : '这个文件夹还没有思维导图'),
        el('p', {}, selectedFolderPid === undefined
          ? '新建第一张思维导图，开始记录'
          : '在当前文件夹中新建第一张思维导图'),
      );
      const emptyAction = el('button', { class: 'btn btn-primary btn-sm', type: 'button' }, '新建思维导图');
      emptyAction.addEventListener('click', () => void createMindmap());
      empty.appendChild(emptyAction);
      items.appendChild(empty);
    }
    for (const mindmap of mindmaps) {
      const card = el('article', {
        class: 'mindmap-card multi-selectable',
        role: 'button',
        tabindex: '0',
        title: '单击打开，Ctrl/Cmd 或 Shift 多选，右键批量操作',
        'aria-haspopup': 'menu',
      });
      listSelection.registerRow(card, mindmap.pid);
      const thumb = el('div', { class: 'mindmap-card-thumb' });
      const placeholder = el('div', { class: 'mindmap-card-thumb-empty' });
      placeholder.appendChild(icon('mindmap', 22));
      thumb.appendChild(placeholder);
      const top = el('div', { class: 'mindmap-card-top' });
      if (listSelection.isMultiSelect()) {
        top.appendChild(listSelection.createCheckbox(mindmap.pid, `思维导图 ${mindmap.title || '无标题'}`));
      }
      top.appendChild(el('span', { class: 'mindmap-card-title' }, mindmap.title || '无标题'));
      const menuItems = mindmapMenuItems(mindmap);
      const more = el('button', {
        class: 'mindmap-card-more', type: 'button',
        'aria-label': '思维导图操作', title: '更多操作',
      });
      more.appendChild(icon('more', 15));
      moreDropdowns.push(attachDropdown(more, () => menuItems));
      top.appendChild(more);
      const foot = el('div', { class: 'mindmap-card-foot' });
      foot.appendChild(el('span', { class: 'mindmap-time' }, formatTime(mindmap.updated_at)));
      card.append(thumb, top, foot);
      card.addEventListener('click', (event) => {
        event.stopPropagation();
        const plain = listSelection.handleClick(mindmap.pid, {
          ctrl: event.ctrlKey, meta: event.metaKey, shift: event.shiftKey,
        });
        if (plain) void openMindmap(mindmap.pid);
      });
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          void openMindmap(mindmap.pid);
        }
      });
      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        const picked = selectedMindmaps();
        openContextMenu(event, picked.length > 1 ? mindmapBatchMenu(picked) : menuItems);
      });
      items.appendChild(card);
    }
    view.appendChild(items);
    listBody.appendChild(view);
  }

  function selectedMindmaps(): Mindmap[] {
    const pids = new Set(listSelection.pids());
    return mindmaps.filter((mindmap) => pids.has(mindmap.pid));
  }

  function mindmapBatchMenu(items: Mindmap[]): MenuItem[] {
    return [
      { key: 'count', label: `已选 ${items.length} 张导图`, disabled: true },
      {
        key: 'rename', label: '重命名', icon: 'edit',
        onSelect: () => void batchRenameMindmaps(items),
      },
      {
        key: 'export', label: '批量导出', icon: 'download',
        children: MINDMAP_EXPORT_FORMATS.map((format) => ({
          key: `export-${format.type}`,
          label: `导出为 ${format.label}`,
          icon: 'fileText' as const,
          onSelect: () => void exportMindmapsAsZip(items, format, '思维导图'),
        })),
      },
      { key: 'divider', label: '', divider: true },
      {
        key: 'delete', label: '移入回收站', icon: 'trash', danger: true,
        onSelect: () => confirmBatchDeleteMindmaps(items),
      },
    ];
  }

  async function batchRenameMindmaps(items: Mindmap[]): Promise<void> {
    for (const mindmap of items) {
      const name = await openTextPrompt({
        title: '重命名思维导图', label: '导图标题', value: mindmap.title, confirmText: '保存',
      });
      if (name === null || !name.trim()) continue;
      try {
        const detail = await mindmapGet(mindmap.pid);
        await mindmapSave({
          pid: mindmap.pid,
          title: name.trim(),
          folderPid: detail.folder_pid ?? undefined,
          data: JSON.stringify(detail.data),
          thumbnail: detail.thumbnail,
        });
      } catch (error) {
        showError(error);
      }
    }
    listSelection.clear();
    await refreshMindmaps();
  }

  function confirmBatchDeleteMindmaps(items: Mindmap[]): void {
    openConfirm({
      title: '移入回收站',
      message: `确定将选中的 ${items.length} 张思维导图移入回收站吗？`,
      confirmText: '移入回收站',
      danger: true,
      onConfirm: () => {
        void (async () => {
          try {
            for (const mindmap of items) {
              if (activePid === mindmap.pid && !(await closeEditor())) return;
              await mindmapDelete(mindmap.pid);
            }
            listSelection.clear();
            await refreshMindmaps();
            toast(`已将 ${items.length} 张导图移入回收站`, 'success');
          } catch (error) {
            showError(error);
          }
        })();
      },
    });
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

function readJsonRecord(key: string): Record<string, boolean> {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    return value && typeof value === 'object' ? value as Record<string, boolean> : {};
  } catch {
    return {};
  }
}

function writeJsonRecord(key: string, value: Record<string, boolean>): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 本地存储不可用时仅影响记忆，不影响当前会话
  }
}

function readStringSet(key: string): Set<string> {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeStringSet(key: string, value: Set<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...value]));
  } catch {
    // 本地存储不可用时仅影响记忆，不影响当前会话
  }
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
.mindmaps-shell{--mm-primary:#2563eb;--mm-primary-hover:#1d4ed8;--mm-primary-weak:#e8f0fe;--mm-primary-border:#93b4fd}
html[data-theme="dark"] .mindmaps-shell{--mm-primary:#3b82f6;--mm-primary-hover:#60a5fa;--mm-primary-weak:#1e3a5f;--mm-primary-border:#3b82f6}
.mindmaps-page{display:flex;flex-direction:column;height:100%;min-height:0;color:var(--text-primary);background:var(--bg-app)}
.mindmaps-shell .app-main{display:grid;grid-template-columns:var(--mindmaps-list-w,320px) 5px minmax(0,1fr)}
.mindmaps-shell .pane-tree,.mindmaps-shell .pane-list{min-width:0;min-height:0;border-right:1px solid var(--border);background:var(--bg-surface)}
.mindmaps-shell .pane-tree{display:flex;flex-direction:column;width:var(--nav-w);flex:0 0 var(--nav-w);overflow:hidden;padding:0}
.mindmaps-shell .pane-head{display:flex;align-items:center;gap:6px;padding:12px 12px 8px;flex:none}
.mindmaps-shell .pane-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:600;color:var(--text-muted)}
.mindmaps-shell .icon-btn{width:28px;min-width:28px;height:28px;min-height:28px;padding:0;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--text-muted);display:inline-grid;place-items:center;cursor:pointer}
.mindmaps-shell .icon-btn:hover:not(:disabled){background:var(--bg-subtle);color:var(--text)}
.mindmaps-shell .icon-btn.active{background:var(--mm-primary-weak);color:var(--mm-primary)}
.mindmaps-shell .selection-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 12px;background:var(--bg-subtle);border-bottom:1px solid var(--border);font-size:12px;color:var(--text-muted)}
.mindmaps-shell .selection-count{font-weight:600}
.mindmaps-shell .btn.btn-sm{min-height:28px;padding:0 10px;border:1px solid var(--border);border-radius:6px;background:var(--bg-surface);color:var(--text);font-size:12px;cursor:pointer}
.mindmaps-shell .btn.btn-ghost{background:transparent;border-color:transparent;color:var(--text-muted)}
.mindmaps-shell .tree-body{flex:1;min-height:0;overflow-y:auto;padding:0 8px 12px}
.mindmaps-shell .tree-group{margin-bottom:2px}
.mindmaps-shell .tree-group-head{width:100%;display:flex;align-items:center;gap:6px;min-height:32px;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:var(--text);font-size:12.5px;font-weight:600;text-align:left;cursor:pointer}
.mindmaps-shell .tree-group-head:hover{background:var(--bg-subtle)}
.mindmaps-shell .tree-group-head.is-active{background:var(--bg-subtle);color:var(--mm-primary)}
.mindmaps-shell .tree-group-head.is-active .tree-group-icon{color:var(--mm-primary)}
.mindmaps-shell .tree-group-caret{width:14px;display:grid;place-items:center;color:var(--text-faint);transition:transform .15s ease}
.mindmaps-shell .tree-group-caret.is-collapsed{transform:rotate(-90deg)}
.mindmaps-shell .tree-group-icon{flex:none;color:var(--text-muted)}
.mindmaps-shell .tree-group-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mindmaps-shell .tree-group-tools{display:flex;align-items:center;gap:4px;opacity:0;transition:opacity .15s ease}
.mindmaps-shell .tree-group-head:hover .tree-group-tools,.mindmaps-shell .tree-group-head:focus-within .tree-group-tools{opacity:1}
.mindmaps-shell .tree-group-add{display:grid;place-items:center;width:20px;height:20px;border-radius:5px;color:var(--text-muted);cursor:pointer}
.mindmaps-shell .tree-group-add:hover{color:var(--mm-primary);background:var(--mm-primary-weak)}
.mindmaps-shell .tree-group-body{padding-left:16px}
.mindmaps-shell .tree-item{width:100%;min-height:30px;display:flex;align-items:center;gap:6px;padding:5px 8px;border:0;border-radius:6px;background:transparent;color:var(--text);font-size:12.5px;text-align:left;cursor:pointer}
.mindmaps-shell .tree-item:hover{background:var(--bg-subtle)}
.mindmaps-shell .tree-item.is-active{background:var(--bg-subtle);color:var(--mm-primary);font-weight:600}
.mindmaps-shell .tree-item.is-multi-selected{background:var(--mm-primary-weak);color:var(--mm-primary);box-shadow:inset 2px 0 0 var(--mm-primary)}
.mindmaps-shell .tree-item-top{margin-top:2px}
.mindmaps-shell .tree-caret{width:14px;display:grid;place-items:center;color:var(--text-faint);flex:none}
.mindmaps-shell .tree-caret.is-leaf svg{opacity:.35}
.mindmaps-shell .tree-caret.is-open{transform:rotate(90deg)}
.mindmaps-shell .tree-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mindmaps-shell .tree-count{font-size:11.5px;color:var(--text-faint)}
.mindmaps-shell .tree-children{padding-left:14px}
.mindmaps-shell .multi-select-checkbox{width:14px;height:14px;margin:0;accent-color:var(--mm-primary)}
.mindmaps-shell.nav-collapsed .pane-tree{visibility:visible;width:52px;flex-basis:52px;padding:0 4px;border-right:1px solid var(--border)}
.mindmaps-shell.nav-collapsed .pane-title,.mindmaps-shell.nav-collapsed .tree-group-name,.mindmaps-shell.nav-collapsed .tree-group-tools,.mindmaps-shell.nav-collapsed .tree-group-caret,.mindmaps-shell.nav-collapsed .tree-caret,.mindmaps-shell.nav-collapsed .tree-name,.mindmaps-shell.nav-collapsed .tree-count,.mindmaps-shell.nav-collapsed .tree-group-body,.mindmaps-shell.nav-collapsed .selection-bar{display:none}
.mindmaps-shell.nav-collapsed .pane-head,.mindmaps-shell.nav-collapsed .tree-group-head,.mindmaps-shell.nav-collapsed .tree-item{justify-content:center;padding-left:0;padding-right:0}

.mindmaps-shell .pane-list{display:flex;flex-direction:column;overflow:hidden;background:var(--bg-app)}
.mindmaps-shell .pane-head-list{padding:12px 12px 8px;border-bottom:1px solid var(--border)}
.mindmaps-shell .pane-head-tools{display:flex;align-items:center;gap:6px}
.mindmaps-shell .list-view-toggle{display:inline-flex;border:1px solid var(--border);border-radius:6px;overflow:hidden}
.mindmaps-shell .view-btn{border:0;border-right:1px solid var(--border);border-radius:0}
.mindmaps-shell .view-btn:last-child{border-right:0}
.mindmaps-shell .view-btn.is-active{background:var(--bg-subtle);color:var(--text)}
.mindmaps-shell .list-body{flex:1;min-height:0;overflow:auto;padding:12px}
.mindmaps-shell .mindmap-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap}
.mindmaps-shell .btn.btn-primary{background:var(--mm-primary);border-color:var(--mm-primary);color:#fff}
.mindmaps-shell .btn.btn-primary:hover{background:var(--mm-primary-hover);border-color:var(--mm-primary-hover)}
.mindmaps-shell .mindmap-items{display:flex;flex-direction:column;gap:8px}
.mindmaps-shell .mindmap-card{display:block;width:100%;padding:10px 11px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface);color:inherit;cursor:pointer;transition:border-color .15s ease,box-shadow .15s ease,background .15s ease}
.mindmaps-shell .mindmap-card:hover{border-color:var(--border-strong);box-shadow:var(--shadow-xs)}
.mindmaps-shell .mindmap-card.is-multi-selected{border-color:var(--mm-primary);background:var(--mm-primary-weak);box-shadow:0 0 0 1px var(--mm-primary-border)}
.mindmaps-shell .mindmap-card-thumb{position:relative;width:100%;height:96px;margin-bottom:8px;border-radius:var(--radius-sm);overflow:hidden;background:var(--bg-subtle)}
.mindmaps-shell .mindmap-card-thumb-empty{position:absolute;inset:0;display:grid;place-items:center;color:var(--text-faint)}
.mindmaps-shell .mindmap-card-top{display:flex;align-items:center;gap:6px;min-width:0}
.mindmaps-shell .mindmap-card-title{font-size:14px;font-weight:600;color:var(--text);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mindmaps-shell .mindmap-card-more{display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--text-muted);cursor:pointer;opacity:0;transition:opacity .15s ease}
.mindmaps-shell .mindmap-card:hover .mindmap-card-more,.mindmaps-shell .mindmap-card:focus-within .mindmap-card-more{opacity:1}
.mindmaps-shell .mindmap-card-more:hover{background:var(--bg-subtle);color:var(--text)}
.mindmaps-shell .mindmap-card-foot{display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap}
.mindmaps-shell .mindmap-time{font-size:11.5px;color:var(--text-faint)}
.mindmaps-shell .mindmap-empty{display:grid;place-items:center;gap:8px;padding:48px 16px;text-align:center;color:var(--text-faint)}
.mindmaps-shell .mindmap-empty h3{margin:0;color:var(--text-secondary);font-size:14px;font-weight:600}
.mindmaps-shell .mindmap-empty p{margin:0;font-size:12.5px}
.mindmaps-shell .mindmaps-muted{padding:18px;color:var(--text-muted)}
.mindmaps-shell .mindmaps-form{display:flex;flex-direction:column;gap:16px;min-width:280px}

.mindmaps-shell .pane-editor{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--bg-surface)}
.mindmaps-shell .editor-welcome{display:flex;flex:1;align-items:center;justify-content:center;height:100%;padding:32px;text-align:center;color:var(--text-muted)}
.mindmaps-shell .welcome-inner{display:grid;place-items:center;gap:12px;max-width:360px}
.mindmaps-shell .welcome-inner svg{color:var(--text-faint)}
.mindmaps-shell .welcome-inner h2{margin:0;font-size:16px;font-weight:600;color:var(--text-secondary)}
.mindmaps-shell .welcome-inner p{margin:0;font-size:12.5px;line-height:1.6}
.mindmaps-shell .mindmaps-placeholder{display:grid;place-content:center;width:100%;height:100%;padding:30px;text-align:center;color:var(--text-muted)}
@media(max-width:1000px){.mindmaps-shell .app-main{grid-template-columns:var(--mindmaps-list-w,240px) 5px minmax(0,1fr)}}
`;

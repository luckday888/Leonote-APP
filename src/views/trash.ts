// 回收站视图：全局公用组件，笔记 / 笔记本 / Todo / 导图等删除对象统一在此查看与还原
// 布局严格按客户端重设计原型：页头 + 搜索/类型筛选 + 保留策略提示 + data-list 列表

import { clear, el } from '../core/dom';
import { errorText } from '../core/messages';
import type { ClientError } from '../ipc/client';
import { notebookTree } from '../ipc/notebooks';
import {
  trashEmpty,
  trashList,
  trashPurge,
  trashRestore,
  type TrashItem,
  type TrashKind,
} from '../ipc/trash';
import { createAppShell, sharedUserMenuItems } from '../components/app-shell';
import { openConfirm, openModal } from '../components/modal';
import { toast } from '../components/toast';
import { icon } from '../components/icons';
import { navigate } from '../router';

export interface TrashViewOptions {
  onError?(error: ClientError): void;
}

/** 回收站对象类型筛选（全部类型 + 各业务类型）；文件夹归入所属业务类型 */
const TRASH_KIND_OPTIONS: Array<[string, string]> = [
  ['', '全部类型'],
  ['note', '笔记'],
  ['mindmap', '思维导图'],
  ['todo', 'Todo 事项'],
];

/** 筛选值到服务端 type 参数的映射：文件夹与所属业务类型合并查询 */
const TRASH_KIND_QUERY: Record<string, TrashKind[]> = {
  note: ['note', 'notebook'],
  mindmap: ['mindmap', 'mindmap_folder'],
  todo: ['todo', 'folder'],
};

/** 服务端回收站支持的全部对象类型；「全部类型」需逐类型请求后合并 */
const ALL_TRASH_KINDS: TrashKind[] = [
  'note',
  'notebook',
  'todo',
  'folder',
  'mindmap',
  'mindmap_folder',
];

/** 渲染回收站页面；返回清理函数 */
export function renderTrash(root: HTMLElement, options: TrashViewOptions = {}): () => void {
  clear(root);
  let destroyed = false;
  let kind: TrashKind | undefined;
  let keyword = '';

  const page = el('section', { class: 'trash-view' });
  const shell = createAppShell({
    active: 'trash',
    title: '回收站',
    subtitle: '还原内容或永久清除',
    mainClass: 'app-main-subtle',
    onNavigate: (path) => navigate(path),
    userMenuItems: sharedUserMenuItems(),
  });
  const container = el('div', { class: 'page-container narrow' });
  shell.main.appendChild(container);
  page.appendChild(shell.element);
  root.appendChild(page);

  const showError = (err: unknown): void => {
    if (err && typeof err === 'object' && 'code' in err) {
      options.onError?.(err as ClientError);
      return;
    }
    options.onError?.({ code: 'INTERNAL', message: errorText(err as ClientError) });
  };

  // 页头：标题 + 说明 + 清空回收站
  const heading = el('div', { class: 'page-heading' });
  const headingText = el('div', { class: 'page-heading-text' });
  headingText.append(
    el('h2', {}, '回收站'),
    el('p', {}, '删除的内容在保留期内可以还原。到期或彻底删除后不可恢复。'),
  );
  const emptyButton = el('button', { class: 'button button-danger', type: 'button' });
  emptyButton.append(icon('trash', 16), document.createTextNode('清空回收站'));
  emptyButton.addEventListener('click', () => confirmEmpty());
  const headingActions = el('div', { class: 'page-actions' });
  headingActions.appendChild(emptyButton);
  heading.append(headingText, headingActions);
  container.appendChild(heading);

  // 筛选栏：搜索 + 类型
  const filterBar = el('div', { class: 'filter-bar' });
  const searchField = el('div', { class: 'field' });
  searchField.style.flex = '1';
  searchField.appendChild(el('label', { class: 'field-label', for: 'trash-search' }, '搜索已删除内容'));
  const searchWrap = el('div', { class: 'input-with-icon' });
  searchWrap.append(icon('search', 16));
  const searchInput = el('input', {
    id: 'trash-search',
    class: 'input',
    type: 'search',
    placeholder: '输入标题',
  }) as HTMLInputElement;
  searchWrap.appendChild(searchInput);
  searchField.appendChild(searchWrap);

  const kindField = el('div', { class: 'field' });
  kindField.appendChild(el('label', { class: 'field-label', for: 'trash-kind' }, '内容类型'));
  const filter = el('select', { id: 'trash-kind', class: 'select', 'aria-label': '内容类型' });
  for (const [value, label] of TRASH_KIND_OPTIONS) {
    const option = el('option', { value }, label);
    option.selected = (kind ?? '') === value;
    filter.appendChild(option);
  }
  kindField.appendChild(filter);
  filterBar.append(searchField, kindField);
  container.appendChild(filterBar);

  // 保留策略提示（保留天数从条目 expires_at - deleted_at 推算，空回收站时用默认文案）
  const retention = el('div', { class: 'retention-note' });
  const retentionText = el('span', {}, '原笔记本已删除的笔记，还原时会要求选择新的目标笔记本。');
  retention.append(icon('info', 17), retentionText);
  container.appendChild(retention);

  // 列表
  const list = el('div', { class: 'data-list' });
  container.appendChild(list);

  // 搜索与筛选变更时重新加载
  let searchTimer: number | undefined;
  searchInput.addEventListener('input', () => {
    keyword = searchInput.value.trim();
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void renderList(), 250);
  });
  filter.addEventListener('change', () => {
    kind = (filter.value || undefined) as TrashKind | undefined;
    void renderList();
  });

  async function renderList(): Promise<void> {
    clear(list);
    list.appendChild(el('div', { class: 'note-list-loading' }, '加载中…'));
    try {
      // 每个筛选项按服务端真实类型分别请求再合并，避免依赖服务端「不传 type 返回全部」的行为
      const kinds = kind ? TRASH_KIND_QUERY[kind] : ALL_TRASH_KINDS;
      const results = await Promise.all(kinds.map((k) => trashList(k)));
      if (destroyed) return;
      // 同一对象可能被多个类型查询重复返回，按 type:pid 去重后按删除时间倒序
      const seen = new Set<string>();
      const items = results
        .flatMap((r) => r.items)
        .filter((item) => {
          const key = `${item.type}:${item.pid}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .sort((a, b) => Date.parse(b.deleted_at) - Date.parse(a.deleted_at));
      clear(list);
      emptyButton.disabled = items.length === 0;
      const filtered = keyword
        ? items.filter((item) => (item.title || '').toLowerCase().includes(keyword.toLowerCase()))
        : items;
      // 保留天数直接取服务端返回的站点当前设置
      const retentionDays = results[0].retention_days;
      retentionText.textContent = retentionDays > 0
        ? `当前站点保留策略为 ${retentionDays} 天。原笔记本已删除的笔记，还原时会要求选择新的目标笔记本。`
        : '原笔记本已删除的笔记，还原时会要求选择新的目标笔记本。';
      if (filtered.length === 0) {
        // 空态直接显示在底色上，不套 data-list 白底
        list.classList.add('trash-empty');
        list.appendChild(el('div', { class: 'note-list-empty' }, keyword ? '没有匹配的已删除内容' : '回收站为空'));
        return;
      }
      list.classList.remove('trash-empty');
      for (const item of filtered) list.appendChild(renderItem(item));
    } catch (err) {
      if (destroyed) return;
      clear(list);
      list.classList.add('trash-empty');
      list.appendChild(el('div', { class: 'note-list-empty' }, '回收站加载失败'));
      showError(err);
    }
  }

  function renderItem(item: TrashItem): HTMLElement {
    const row = el('div', { class: 'data-list-row' });
    const days = Math.max(0, Math.ceil((Date.parse(item.expires_at) - Date.now()) / 86400000));

    const iconBox = el('div', { class: 'data-list-icon' });
    iconBox.appendChild(icon(trashTypeIcon(item.type), 19));

    const main = el('div', { class: 'data-list-main' });
    main.append(
      el('strong', {}, item.title || '无标题'),
      el('p', {}, trashItemDesc(item)),
    );

    const badge = el('span', { class: `badge ${days <= 3 ? 'badge-danger' : ''}` }, `剩余 ${days} 天`);

    const actions = el('div', { class: 'data-list-actions' });
    const restore = el('button', { class: 'button button-small button-secondary', type: 'button' });
    restore.append(icon('undo', 14), document.createTextNode('还原'));
    restore.addEventListener('click', () => restoreItem(item));
    const purge = el('button', { class: 'icon-button small', type: 'button', 'aria-label': `彻底删除${item.title || '无标题'}`, title: '彻底删除' });
    purge.appendChild(icon('trash', 15));
    purge.addEventListener('click', () => confirmPurge(item));
    actions.append(restore, purge);

    row.append(iconBox, main, badge, actions);
    return row;
  }

  async function restoreItem(item: TrashItem, targetNotebookPid?: string): Promise<void> {
    try {
      await trashRestore(item.type, item.pid, targetNotebookPid);
      await renderList();
      toast('对象已还原', 'success');
    } catch (err) {
      const clientError = err as ClientError;
      // 笔记原笔记本已不存在时，服务端要求指定还原目标
      if (item.type === 'note' && clientError.fields && 'target_notebook_pid' in clientError.fields) {
        void pickTargetNotebook((pid) => restoreItem(item, pid));
        return;
      }
      showError(err);
    }
  }

  async function pickTargetNotebook(onPick: (pid: string) => void): Promise<void> {
    const targets = (await notebookTree().then((tree) => tree.notebooks)).filter(
      (notebook) => notebook.shared_role === 'none',
    );
    const form = el('form', { class: 'notebook-form' });
    const label = el('label', { class: 'form-label' }, '目标笔记本');
    const select = el('select', { class: 'select', name: 'target_notebook_pid' });
    if (targets.length === 0) {
      select.appendChild(el('option', { value: '' }, '暂无可用笔记本'));
      select.disabled = true;
    }
    for (const notebook of targets) {
      select.appendChild(el('option', { value: notebook.pid }, notebook.title || '未命名笔记本'));
    }
    label.appendChild(select);
    const actions = el('div', { class: 'modal-actions' });
    const cancel = el('button', { type: 'button' }, '取消');
    const submit = el('button', { class: 'primary', type: 'submit' }, '还原');
    actions.append(cancel, submit);
    form.append(label, actions);

    const close = openModal({ title: '选择还原目标', content: form });
    cancel.addEventListener('click', close);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!select.value) return;
      close();
      onPick(select.value);
    });
  }

  function confirmPurge(item: TrashItem): void {
    openConfirm({
      title: '彻底删除',
      message: `“${item.title || '无标题'}”将被永久删除，无法恢复。`,
      confirmText: '彻底删除',
      danger: true,
      onConfirm: () => {
        void (async () => {
          try {
            await trashPurge(item.type, item.pid);
            await renderList();
            toast('对象已彻底删除', 'success');
          } catch (err) {
            showError(err);
          }
        })();
      },
    });
  }

  function confirmEmpty(): void {
    openConfirm({
      title: '清空回收站',
      message: '回收站内可删除的对象将被永久清除，此操作无法撤销。非空笔记本可能按服务端规则跳过。',
      confirmText: '清空回收站',
      danger: true,
      onConfirm: () => {
        void (async () => {
          try {
            const result = await trashEmpty();
            await renderList();
            const skipped = result.notebooks_skipped > 0 ? `，跳过 ${result.notebooks_skipped} 个非空笔记本` : '';
            toast(`回收站已清空${skipped}`, 'success');
          } catch (err) {
            showError(err);
          }
        })();
      },
    });
  }

  void renderList();

  return () => {
    destroyed = true;
    window.clearTimeout(searchTimer);
  };
}

/** 回收站对象类型的中文标签 */
export function trashTypeLabel(kind: TrashKind): string {
  const labels: Record<TrashKind, string> = {
    note: '笔记',
    notebook: '笔记本',
    todo: 'Todo',
    folder: 'Todo 文件夹',
    mindmap: '思维导图',
    mindmap_folder: '导图文件夹',
  };
  return labels[kind];
}

/** 回收站对象类型的图标名 */
function trashTypeIcon(kind: TrashKind): string {
  const icons: Record<TrashKind, string> = {
    note: 'fileText',
    notebook: 'folder',
    todo: 'todo',
    folder: 'folder',
    mindmap: 'mindmap',
    mindmap_folder: 'folder',
  };
  return icons[kind];
}

/** 列表行描述：类型 + 位置/状态 */
function trashItemDesc(item: TrashItem): string {
  const label = trashTypeLabel(item.type);
  if (item.type === 'note') {
    return item.notebook_pid ? `笔记 · 原笔记本已删除` : `笔记`;
  }
  if (item.type === 'notebook') return `笔记本 · 空笔记本`;
  if (item.type === 'folder') return `Todo 文件夹 · 空文件夹`;
  if (item.type === 'mindmap_folder') return `思维导图文件夹 · 空文件夹`;
  return label;
}


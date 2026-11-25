// 回收站视图：全局公用组件，笔记 / 笔记本 / Todo / 导图等删除对象统一在此查看与还原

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
import { navigate } from '../router';

export interface TrashViewOptions {
  onError?(error: ClientError): void;
}

/** 回收站对象类型筛选（全部类型 + 各业务类型） */
const TRASH_KIND_OPTIONS: Array<[string, string]> = [
  ['', '全部类型'],
  ['note', '笔记'],
  ['notebook', '笔记本'],
  ['todo', 'Todo 事项'],
  ['folder', 'Todo 文件夹'],
  ['mindmap', '思维导图'],
  ['mindmap_folder', '导图文件夹'],
];

/** 渲染回收站页面；返回清理函数 */
export function renderTrash(root: HTMLElement, options: TrashViewOptions = {}): () => void {
  clear(root);
  let destroyed = false;
  let kind: TrashKind | undefined;

  const page = el('section', { class: 'trash-view' });
  const shell = createAppShell({
    active: 'trash',
    title: '回收站',
    subtitle: '笔记 · 笔记本 · Todo · 思维导图',
    mainClass: 'app-main-subtle',
    onNavigate: (path) => navigate(path),
    userMenuItems: sharedUserMenuItems(),
  });
  shell.main.appendChild(page);
  root.appendChild(shell.element);

  const showError = (err: unknown): void => {
    if (err && typeof err === 'object' && 'code' in err) {
      options.onError?.(err as ClientError);
      return;
    }
    options.onError?.({ code: 'INTERNAL', message: errorText(err as ClientError) });
  };

  const controls = el('div', { class: 'trash-controls' });
  const filter = el('select', { class: 'select', 'aria-label': '回收站类型' });
  for (const [value, label] of TRASH_KIND_OPTIONS) {
    const option = el('option', { value }, label);
    option.selected = (kind ?? '') === value;
    filter.appendChild(option);
  }
  filter.addEventListener('change', () => {
    kind = (filter.value || undefined) as TrashKind | undefined;
    void renderList();
  });
  const emptyButton = el('button', { class: 'danger-outline' }, '清空回收站');
  emptyButton.addEventListener('click', () => confirmEmpty());
  controls.append(filter, emptyButton);

  const list = el('div', { class: 'trash-list' });
  page.append(controls, list);

  async function renderList(): Promise<void> {
    clear(list);
    list.appendChild(el('div', { class: 'note-list-loading' }, '加载中…'));
    try {
      const items = await trashList(kind);
      if (destroyed) return;
      clear(list);
      emptyButton.disabled = items.length === 0;
      if (items.length === 0) {
        list.appendChild(el('div', { class: 'note-list-empty' }, '回收站为空'));
        return;
      }
      for (const item of items) list.appendChild(renderItem(item));
    } catch (err) {
      if (destroyed) return;
      clear(list);
      list.appendChild(el('div', { class: 'note-list-empty' }, '回收站加载失败'));
      showError(err);
    }
  }

  function renderItem(item: TrashItem): HTMLElement {
    const card = el('article', { class: 'trash-card' });
    const days = Math.max(0, Math.ceil((Date.parse(item.expires_at) - Date.now()) / 86400000));
    const info = el('div', { class: 'trash-info' });
    info.append(
      el('strong', {}, item.title || '无标题'),
      el('p', {}, `${trashTypeLabel(item.type)} · 剩余 ${days} 天`),
    );
    const actions = el('div', { class: 'trash-actions' });
    const restore = el('button', {}, '还原');
    restore.addEventListener('click', () => restoreItem(item));
    const purge = el('button', { class: 'danger-outline' }, '彻底删除');
    purge.addEventListener('click', () => confirmPurge(item));
    actions.append(restore, purge);
    card.append(info, actions);
    return card;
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

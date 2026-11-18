// Todo 清单独立视图：文件夹树、状态筛选、排序及本地优先写操作

import { attachDropdown, type Dropdown } from '../components/dropdown';
import { openConfirm, openModal, type ModalOptions } from '../components/modal';
import { TodoListView } from '../components/todo-list';
import { toast } from '../components/toast';
import { clear, el } from '../core/dom';
import { errorText } from '../core/messages';
import type { ClientError } from '../ipc/client';
import {
  todoCreate,
  todoDelete,
  todoFolderCreate,
  todoFolderDelete,
  todoFolderMove,
  todoFolderTree,
  todoFolderUpdate,
  todoToggle,
  todoUpdate,
  todosList,
  type Todo,
  type TodoFolder,
  type TodoStatus,
} from '../ipc/todos';

type TodoSort = 'due_asc' | 'due_desc' | 'updated_desc';

export interface TodosViewOptions {
  initialStatus?: TodoStatus;
  /** null/undefined 为全部，空串为未分类，其他值为文件夹 PID */
  initialFolderPid?: string | null;
  onFolderChange?(folderPid: string | null): void;
  onError?(error: ClientError): void;
}

const EXPANDED_STORAGE_KEY = 'leonote.todo.folders.expanded';

/** 挂载完整 Todo 页面，返回销毁函数供主线程切换视图时清理 */
export function renderTodos(root: HTMLElement, options: TodosViewOptions = {}): () => void {
  clear(root);

  const page = el('section', { class: 'todo-page', 'aria-label': 'Todo 清单' });
  const sidebar = el('aside', { class: 'todo-sidebar' });
  const sidebarHead = el('div', { class: 'todo-sidebar-head' });
  const newFolderButton = el('button', {
    class: 'todo-add-folder',
    type: 'button',
    title: '新建文件夹',
    'aria-label': '新建文件夹',
  }, '+');
  sidebarHead.append(el('h2', { class: 'todo-sidebar-title' }, 'Todo 清单'), newFolderButton);
  const folderTreeNode = el('div', { class: 'todo-folder-tree', role: 'tree' });
  sidebar.append(sidebarHead, folderTreeNode);

  const content = el('section', { class: 'todo-content' });
  const toolbar = el('div', { class: 'todo-toolbar' });
  const listTitle = el('h2', { class: 'todo-list-title' }, '全部事项');
  const newTodoButton = el('button', { class: 'primary', type: 'button' }, '新建事项');
  const statusSelect = el('select', { class: 'select todo-select', 'aria-label': '按完成状态筛选' });
  appendOptions(statusSelect, [
    ['open', '待完成'],
    ['done', '已完成'],
    ['all', '全部事项'],
  ]);
  const sortSelect = el('select', { class: 'select todo-select', 'aria-label': '事项排序方式' });
  appendOptions(sortSelect, [
    ['due_asc', '截止时间升序'],
    ['due_desc', '截止时间降序'],
    ['updated_desc', '最近更新'],
  ]);
  const filters = el('div', { class: 'todo-filters' });
  filters.append(statusSelect, sortSelect);
  toolbar.append(listTitle, filters, newTodoButton);
  const loading = el('div', { class: 'todo-loading', role: 'status' }, '加载中…');
  loading.hidden = true;
  const empty = el('div', { class: 'todo-empty' });
  empty.hidden = true;
  const listBody = el('div', { class: 'todo-list', 'aria-live': 'polite' });
  content.append(toolbar, loading, empty, listBody);
  page.append(sidebar, content);
  root.appendChild(page);

  let folders: TodoFolder[] = [];
  let todos: Todo[] = [];
  let selectedFolder = options.initialFolderPid ?? null;
  let status: TodoStatus = options.initialStatus ?? 'open';
  let sort: TodoSort = 'due_asc';
  let refreshSequence = 0;
  let destroyed = false;
  let dropdowns: Dropdown[] = [];
  const modalClosers = new Set<() => void>();
  const expanded = readExpanded();

  statusSelect.value = status;
  sortSelect.value = sort;

  const listView = new TodoListView(listBody, {
    onToggle: toggleTodo,
    onEdit: (todo) => openTodoEditor(todo),
    onDelete: confirmDeleteTodo,
  });

  function openViewModal(modalOptions: ModalOptions): () => void {
    let tracked = (): void => {};
    const close = openModal({
      ...modalOptions,
      onClose: () => {
        modalClosers.delete(tracked);
        modalOptions.onClose?.();
      },
    });
    tracked = () => {
      modalClosers.delete(tracked);
      close();
    };
    modalClosers.add(tracked);
    return tracked;
  }

  function openViewConfirm(confirmOptions: Parameters<typeof openConfirm>[0]): void {
    let tracked = (): void => {};
    const close = openConfirm({
      ...confirmOptions,
      onConfirm: () => {
        modalClosers.delete(tracked);
        confirmOptions.onConfirm();
      },
      onCancel: () => {
        modalClosers.delete(tracked);
        confirmOptions.onCancel?.();
      },
    });
    tracked = () => {
      modalClosers.delete(tracked);
      close();
    };
    modalClosers.add(tracked);
  }

  function showError(error: unknown): void {
    if (destroyed) return;
    const clientError = error as ClientError;
    if (options.onError) options.onError(clientError);
    else toast(errorText(clientError), 'error');
  }

  function setSelectedFolder(pid: string | null): void {
    if (selectedFolder === pid) return;
    selectedFolder = pid;
    options.onFolderChange?.(pid);
    renderAll();
  }

  async function reload(): Promise<void> {
    const sequence = ++refreshSequence;
    loading.hidden = false;
    try {
      const [folderResult, todoResult] = await Promise.all([
        todoFolderTree(),
        todosList({ status: 'all' }),
      ]);
      if (destroyed || sequence !== refreshSequence) return;
      folders = folderResult.folders;
      todos = todoResult.todos;
      if (selectedFolder && !folders.some((folder) => folder.pid === selectedFolder)) {
        selectedFolder = null;
        options.onFolderChange?.(null);
      }
      renderAll();
    } catch (error) {
      if (!destroyed && sequence === refreshSequence) showError(error);
    } finally {
      if (!destroyed && sequence === refreshSequence) loading.hidden = true;
    }
  }

  function renderAll(): void {
    renderFolderTree();
    renderList();
  }

  function renderFolderTree(): void {
    for (const dropdown of dropdowns) dropdown.destroy();
    dropdowns = [];
    clear(folderTreeNode);
    folderTreeNode.appendChild(folderShortcut('全部事项', null));
    folderTreeNode.appendChild(folderShortcut('未分类', ''));

    const byPid = new Map(folders.map((folder) => [folder.pid, folder]));
    const children = folderChildren(folders);
    const roots = folders.filter((folder) => !folder.parent_pid || !byPid.has(folder.parent_pid));
    const reachable = new Set<string>();
    const markReachable = (folder: TodoFolder, ancestors: Set<string>): void => {
      if (reachable.has(folder.pid) || ancestors.has(folder.pid)) return;
      reachable.add(folder.pid);
      const nextAncestors = new Set(ancestors);
      nextAncestors.add(folder.pid);
      for (const child of children.get(folder.pid) ?? []) markReachable(child, nextAncestors);
    };
    for (const rootFolder of roots) markReachable(rootFolder, new Set());
    const rendered = new Set<string>();

    const renderNode = (folder: TodoFolder, depth: number, ancestors: Set<string>): HTMLElement | null => {
      if (rendered.has(folder.pid) || ancestors.has(folder.pid)) return null;
      rendered.add(folder.pid);
      const nextAncestors = new Set(ancestors);
      nextAncestors.add(folder.pid);
      const node = el('div', { class: 'todo-folder-node' });
      const childFolders = children.get(folder.pid) ?? [];
      const isExpanded = expanded.has(folder.pid);
      const row = el('div', {
        class: `todo-folder-row${selectedFolder === folder.pid ? ' is-selected' : ''}`,
        role: 'treeitem',
        'aria-selected': String(selectedFolder === folder.pid),
        'aria-level': String(depth + 1),
      });
      row.style.setProperty('--todo-tree-depth', String(depth));

      if (childFolders.length > 0) {
        row.setAttribute('aria-expanded', String(isExpanded));
        const toggle = el('button', {
          class: 'todo-folder-toggle',
          type: 'button',
          'aria-label': isExpanded ? `收起 ${folder.title}` : `展开 ${folder.title}`,
        }, isExpanded ? '▾' : '▸');
        toggle.addEventListener('click', (event) => {
          event.stopPropagation();
          if (isExpanded) expanded.delete(folder.pid);
          else expanded.add(folder.pid);
          writeExpanded(expanded);
          renderFolderTree();
        });
        row.appendChild(toggle);
      } else {
        row.appendChild(el('span', { class: 'todo-folder-spacer' }));
      }

      const select = el('button', { class: 'todo-folder-select', type: 'button' });
      const counts = folderCounts(folder.pid);
      select.append(
        el('span', { class: 'todo-folder-name' }, folder.title),
        el('span', {
          class: 'todo-folder-count',
          title: `待完成 ${counts.open} 项，共 ${counts.total} 项（含子文件夹）`,
        }, `${counts.open}/${counts.total}`),
      );
      select.addEventListener('click', () => setSelectedFolder(folder.pid));
      row.appendChild(select);

      const more = el('button', {
        class: 'todo-folder-more',
        type: 'button',
        'aria-label': `文件夹操作：${folder.title}`,
      }, '⋯');
      dropdowns.push(attachDropdown(more, () => [
        { key: 'create', label: '新建子文件夹', onSelect: () => openFolderNameDialog(null, folder) },
        { key: 'rename', label: '重命名', onSelect: () => openFolderNameDialog(folder, null) },
        { key: 'move', label: '移动到…', onSelect: () => openFolderMoveDialog(folder) },
        { key: 'delete', label: '删除文件夹', danger: true, onSelect: () => confirmDeleteFolder(folder) },
      ]));
      row.appendChild(more);
      node.appendChild(row);

      if (isExpanded && childFolders.length > 0) {
        const group = el('div', { class: 'todo-folder-children', role: 'group' });
        for (const child of childFolders) {
          const childNode = renderNode(child, depth + 1, nextAncestors);
          if (childNode) group.appendChild(childNode);
        }
        node.appendChild(group);
      }
      return node;
    };

    for (const rootFolder of roots) {
      const node = renderNode(rootFolder, 0, new Set());
      if (node) folderTreeNode.appendChild(node);
    }
    // 只兜底真正无法从根到达的异常节点；正常折叠后代仍保持隐藏
    for (const folder of folders) {
      if (reachable.has(folder.pid)) continue;
      const node = renderNode(folder, 0, new Set());
      if (node) folderTreeNode.appendChild(node);
    }
  }

  function folderShortcut(label: string, pid: string | null): HTMLElement {
    const row = el('button', {
      class: `todo-folder-row todo-folder-shortcut${selectedFolder === pid ? ' is-selected' : ''}`,
      type: 'button',
      role: 'treeitem',
      'aria-selected': String(selectedFolder === pid),
    });
    const counts = pid === null
      ? {
          open: todos.filter((todo) => !todo.done).length,
          total: todos.length,
        }
      : (() => {
          const own = todos.filter((todo) => todo.folder_pid === null);
          return { open: own.filter((todo) => !todo.done).length, total: own.length };
        })();
    row.append(
      el('span', { class: 'todo-folder-spacer' }),
      el('span', { class: 'todo-folder-name' }, label),
      el('span', { class: 'todo-folder-count' }, `${counts.open}/${counts.total}`),
    );
    row.addEventListener('click', () => setSelectedFolder(pid));
    return row;
  }

  function folderCounts(pid: string): { open: number; total: number } {
    const subtree = collectSubtreePids(pid);
    const own = todos.filter((todo) => todo.folder_pid !== null && subtree.has(todo.folder_pid));
    return { open: own.filter((todo) => !todo.done).length, total: own.length };
  }

  function collectSubtreePids(pid: string): Set<string> {
    const result = new Set<string>([pid]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const folder of folders) {
        if (folder.parent_pid && result.has(folder.parent_pid) && !result.has(folder.pid)) {
          result.add(folder.pid);
          changed = true;
        }
      }
    }
    return result;
  }

  function renderList(): void {
    const selected = selectedFolder ? folders.find((folder) => folder.pid === selectedFolder) : null;
    listTitle.textContent = selectedFolder === null
      ? '全部事项'
      : selectedFolder === ''
        ? '未分类'
        : (selected?.title ?? '全部事项');
    const allowed = selectedFolder ? collectSubtreePids(selectedFolder) : null;
    const visible = todos
      .filter((todo) => status === 'all' || (status === 'done' ? todo.done : !todo.done))
      .filter((todo) => {
        if (selectedFolder === null) return true;
        if (selectedFolder === '') return todo.folder_pid === null;
        return todo.folder_pid !== null && allowed?.has(todo.folder_pid) === true;
      })
      .sort(compareTodos);
    empty.hidden = visible.length > 0;
    empty.textContent = status === 'done'
      ? '还没有已完成的事项'
      : status === 'open'
        ? '待办清单已清空，点击“新建事项”开始记录'
        : '当前范围暂无事项';
    listBody.hidden = visible.length === 0;
    listView.setItems(visible, folders);
  }

  function compareTodos(left: Todo, right: Todo): number {
    if (sort === 'updated_desc') {
      return dateValue(right.updated_at) - dateValue(left.updated_at)
        || left.sort_order - right.sort_order
        || left.pid.localeCompare(right.pid);
    }
    if (left.due_at === null && right.due_at !== null) return 1;
    if (left.due_at !== null && right.due_at === null) return -1;
    if (left.due_at !== null && right.due_at !== null) {
      const difference = dateValue(left.due_at) - dateValue(right.due_at);
      if (difference !== 0) return sort === 'due_desc' ? -difference : difference;
    }
    return left.sort_order - right.sort_order
      || dateValue(right.updated_at) - dateValue(left.updated_at)
      || left.pid.localeCompare(right.pid);
  }

  function upsertTodo(saved: Todo, previousPid?: string): void {
    todos = [
      ...todos.filter((todo) => todo.pid !== saved.pid && todo.pid !== previousPid),
      saved,
    ];
    renderAll();
  }

  async function toggleTodo(todo: Todo): Promise<void> {
    try {
      const saved = await todoToggle(todo.pid);
      if (destroyed) return;
      upsertTodo(saved, todo.pid);
      toast(saved.done ? '已完成事项' : '已恢复为待完成', 'success');
    } catch (error) {
      showError(error);
      throw error;
    }
  }

  function confirmDeleteTodo(todo: Todo): void {
    openViewConfirm({
      title: '删除 Todo 事项',
      message: `确定删除“${todo.title}”吗？删除后将移入回收站。`,
      confirmText: '删除',
      danger: true,
      onConfirm: () => {
        void (async () => {
          try {
            await todoDelete(todo.pid);
            if (destroyed) return;
            todos = todos.filter((item) => item.pid !== todo.pid);
            renderAll();
            toast('事项已移入回收站', 'success');
          } catch (error) {
            showError(error);
          }
        })();
      },
    });
  }

  function openTodoEditor(todo: Todo | null): void {
    const form = el('form', { class: 'todo-form' });
    const titleInput = el('input', {
      class: 'input',
      type: 'text',
      maxlength: '500',
      required: 'true',
      autocomplete: 'off',
      placeholder: '输入事项标题',
    });
    titleInput.value = todo?.title ?? '';
    const noteInput = el('textarea', {
      class: 'input todo-note-input',
      rows: '4',
      placeholder: '补充说明（可选）',
    });
    noteInput.value = todo?.note ?? '';
    const folderSelect = el('select', { class: 'select', 'aria-label': '所属文件夹' });
    folderSelect.appendChild(el('option', { value: '' }, '未分类'));
    for (const entry of flattenFolders(folders)) {
      folderSelect.appendChild(el('option', { value: entry.folder.pid },
        `${'　'.repeat(entry.depth)}${entry.folder.title}`));
    }
    folderSelect.value = todo?.folder_pid
      ?? (selectedFolder === null || selectedFolder === '' ? '' : selectedFolder);
    if (!folderSelect.value) folderSelect.value = '';

    const dueInput = el('input', {
      class: 'input',
      type: 'datetime-local',
      'aria-label': '截止时间',
    });
    dueInput.value = toDateTimeInput(todo?.due_at ?? null);
    const prioritySelect = el('select', { class: 'select', 'aria-label': '优先级' });
    appendOptions(prioritySelect, [
      ['0', '无优先级'],
      ['1', '低优先级'],
      ['2', '中优先级'],
      ['3', '高优先级'],
    ]);
    prioritySelect.value = String(todo?.priority ?? 0);
    if (!['0', '1', '2', '3'].includes(prioritySelect.value)) {
      prioritySelect.appendChild(el('option', { value: String(todo?.priority ?? 0) },
        `优先级 ${todo?.priority ?? 0}`));
      prioritySelect.value = String(todo?.priority ?? 0);
    }
    const sortInput = el('input', {
      class: 'input',
      type: 'number',
      step: '1',
      'aria-label': '排序值',
    });
    sortInput.value = String(todo?.sort_order ?? 0);
    const errorNode = el('p', { class: 'todo-form-error', role: 'alert' });
    errorNode.hidden = true;

    form.append(
      formField('标题', titleInput),
      formField('备注', noteInput),
      formField('所属文件夹', folderSelect),
    );
    const grid = el('div', { class: 'todo-form-grid' });
    grid.append(
      formField('截止时间', dueInput),
      formField('优先级', prioritySelect),
    );
    form.append(grid, formField('排序值（越小越靠前）', sortInput), errorNode);

    const actions = el('div', { class: 'modal-actions' });
    const cancel = el('button', { type: 'button' }, '取消');
    const submit = el('button', { class: 'primary', type: 'submit' }, todo ? '保存' : '创建');
    actions.append(cancel, submit);
    form.appendChild(actions);
    const close = openViewModal({ title: todo ? '编辑 Todo 事项' : '新建 Todo 事项', content: form });
    cancel.addEventListener('click', close);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void (async () => {
        errorNode.hidden = true;
        const title = titleInput.value.trim();
        const sortOrder = Number(sortInput.value);
        if (!title) {
          showFormError(errorNode, '标题不能为空');
          return;
        }
        if (!Number.isInteger(sortOrder)) {
          showFormError(errorNode, '排序值必须是整数');
          return;
        }
        submit.disabled = true;
        try {
          const input = {
            folderPid: folderSelect.value || null,
            title,
            note: noteInput.value.length > 0 ? noteInput.value : null,
            priority: Number(prioritySelect.value),
            dueAt: fromDateTimeInput(dueInput.value),
            sortOrder,
          };
          const saved = todo
            ? await todoUpdate(todo.pid, input)
            : await todoCreate({ ...input, done: false });
          if (!destroyed) upsertTodo(saved, todo?.pid);
          close();
          toast(todo ? '事项已保存' : '事项已创建', 'success');
        } catch (error) {
          showFormError(errorNode, errorText(error as ClientError));
        } finally {
          submit.disabled = false;
        }
      })();
    });
    titleInput.focus();
    titleInput.select();
  }

  function openFolderNameDialog(folder: TodoFolder | null, parent: TodoFolder | null): void {
    const form = el('form', { class: 'todo-form' });
    const input = el('input', {
      class: 'input',
      type: 'text',
      maxlength: '200',
      required: 'true',
      autocomplete: 'off',
    });
    input.value = folder?.title ?? '';
    const errorNode = el('p', { class: 'todo-form-error', role: 'alert' });
    errorNode.hidden = true;
    form.append(formField('文件夹名称', input), errorNode);
    const actions = el('div', { class: 'modal-actions' });
    const cancel = el('button', { type: 'button' }, '取消');
    const submit = el('button', { class: 'primary', type: 'submit' }, folder ? '保存' : '创建');
    actions.append(cancel, submit);
    form.appendChild(actions);
    const close = openViewModal({
      title: folder ? '重命名文件夹' : parent ? '新建子文件夹' : '新建文件夹',
      content: form,
    });
    cancel.addEventListener('click', close);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void (async () => {
        const title = input.value.trim();
        if (!title) {
          showFormError(errorNode, '文件夹名称不能为空');
          return;
        }
        submit.disabled = true;
        errorNode.hidden = true;
        try {
          if (folder) {
            await todoFolderUpdate(folder.pid, title);
          } else {
            const created = await todoFolderCreate(title, parent?.pid ?? null);
            selectedFolder = created.pid;
            options.onFolderChange?.(created.pid);
          }
          if (!destroyed) await reload();
          close();
          toast(folder ? '文件夹已重命名' : '文件夹已创建', 'success');
        } catch (error) {
          showFormError(errorNode, errorText(error as ClientError));
        } finally {
          submit.disabled = false;
        }
      })();
    });
    input.focus();
    input.select();
  }

  function openFolderMoveDialog(folder: TodoFolder): void {
    const excluded = collectSubtreePids(folder.pid);
    const form = el('form', { class: 'todo-form' });
    const select = el('select', { class: 'select', 'aria-label': '目标父文件夹' });
    select.appendChild(el('option', { value: '' }, '顶级文件夹'));
    for (const entry of flattenFolders(folders, excluded)) {
      select.appendChild(el('option', { value: entry.folder.pid },
        `${'　'.repeat(entry.depth)}${entry.folder.title}`));
    }
    select.value = folder.parent_pid && !excluded.has(folder.parent_pid) ? folder.parent_pid : '';
    const errorNode = el('p', { class: 'todo-form-error', role: 'alert' });
    errorNode.hidden = true;
    form.append(formField('目标父文件夹', select), errorNode);
    const actions = el('div', { class: 'modal-actions' });
    const cancel = el('button', { type: 'button' }, '取消');
    const submit = el('button', { class: 'primary', type: 'submit' }, '移动');
    actions.append(cancel, submit);
    form.appendChild(actions);
    const close = openViewModal({ title: `移动文件夹：${folder.title}`, content: form });
    cancel.addEventListener('click', close);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void (async () => {
        submit.disabled = true;
        try {
          await todoFolderMove(folder.pid, select.value || null);
          if (!destroyed) await reload();
          close();
          toast('文件夹已移动', 'success');
        } catch (error) {
          showFormError(errorNode, errorText(error as ClientError));
        } finally {
          submit.disabled = false;
        }
      })();
    });
  }

  function confirmDeleteFolder(folder: TodoFolder): void {
    openViewConfirm({
      title: '删除文件夹',
      message: `确定删除“${folder.title}”吗？文件夹必须为空，删除后将移入回收站。`,
      confirmText: '删除',
      danger: true,
      onConfirm: () => {
        void (async () => {
          try {
            await todoFolderDelete(folder.pid);
            if (destroyed) return;
            if (selectedFolder === folder.pid) {
              selectedFolder = null;
              options.onFolderChange?.(null);
            }
            await reload();
            toast('文件夹已移入回收站', 'success');
          } catch (error) {
            showError(error);
          }
        })();
      },
    });
  }

  statusSelect.addEventListener('change', () => {
    status = statusSelect.value as TodoStatus;
    renderList();
  });
  sortSelect.addEventListener('change', () => {
    sort = sortSelect.value as TodoSort;
    renderList();
  });
  newTodoButton.addEventListener('click', () => openTodoEditor(null));
  newFolderButton.addEventListener('click', () => openFolderNameDialog(null, null));

  renderAll();
  void reload();

  return () => {
    destroyed = true;
    refreshSequence += 1;
    for (const dropdown of dropdowns) dropdown.destroy();
    dropdowns = [];
    for (const close of [...modalClosers]) close();
    modalClosers.clear();
    listView.destroy();
    clear(root);
  };
}

function appendOptions(select: HTMLSelectElement, options: Array<[string, string]>): void {
  for (const [value, label] of options) {
    select.appendChild(el('option', { value }, label));
  }
}

function formField(labelText: string, control: HTMLElement): HTMLElement {
  const label = el('label', { class: 'todo-form-field' });
  label.append(el('span', { class: 'todo-form-label' }, labelText), control);
  return label;
}

function showFormError(node: HTMLElement, message: string): void {
  node.textContent = message;
  node.hidden = false;
}

function folderChildren(folders: TodoFolder[]): Map<string, TodoFolder[]> {
  const children = new Map<string, TodoFolder[]>();
  for (const folder of folders) {
    if (!folder.parent_pid) continue;
    const siblings = children.get(folder.parent_pid) ?? [];
    siblings.push(folder);
    children.set(folder.parent_pid, siblings);
  }
  for (const siblings of children.values()) siblings.sort(compareFolders);
  return children;
}

function flattenFolders(
  folders: TodoFolder[],
  excluded: Set<string> = new Set(),
): Array<{ folder: TodoFolder; depth: number }> {
  const byPid = new Map(folders.map((folder) => [folder.pid, folder]));
  const children = folderChildren(folders);
  const result: Array<{ folder: TodoFolder; depth: number }> = [];
  const visited = new Set<string>();

  const walk = (folder: TodoFolder, depth: number, ancestors: Set<string>): void => {
    if (visited.has(folder.pid) || ancestors.has(folder.pid)) return;
    visited.add(folder.pid);
    if (!excluded.has(folder.pid)) result.push({ folder, depth });
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(folder.pid);
    for (const child of children.get(folder.pid) ?? []) walk(child, depth + 1, nextAncestors);
  };

  const roots = folders
    .filter((folder) => !folder.parent_pid || !byPid.has(folder.parent_pid))
    .sort(compareFolders);
  for (const folder of roots) walk(folder, 0, new Set());
  for (const folder of [...folders].sort(compareFolders)) walk(folder, 0, new Set());
  return result;
}

function compareFolders(left: TodoFolder, right: TodoFolder): number {
  return left.sort_order - right.sort_order
    || left.title.localeCompare(right.title, 'zh-CN')
    || left.pid.localeCompare(right.pid);
}

function dateValue(value: string): number {
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function toDateTimeInput(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function fromDateTimeInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('截止时间无效');
  return date.toISOString();
}

function readExpanded(): Set<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(EXPANDED_STORAGE_KEY) ?? '[]');
    if (Array.isArray(value)) {
      return new Set(value.filter((item): item is string => typeof item === 'string'));
    }
  } catch {
    // 展开状态损坏时回退为全部折叠
  }
  return new Set();
}

function writeExpanded(expanded: Set<string>): void {
  try {
    localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify([...expanded]));
  } catch {
    // 本地存储不可用不影响文件夹展开与业务数据
  }
}

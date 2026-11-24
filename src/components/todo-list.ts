// Todo 事项列表：原生 DOM 渲染，数据请求与本地刷新由视图注入

import { clear, el } from '../core/dom';
import type { Todo, TodoFolder } from '../ipc/todos';
import { openContextMenu } from './context-menu';
import { iconButton } from './icons';
import type { MenuItem } from './dropdown';

export interface TodoListActions {
  onToggle(todo: Todo): Promise<void>;
  onEdit(todo: Todo): void;
  onShare(todo: Todo): void;
  onDelete(todo: Todo): void;
  /** 事项行右键菜单项；缺省时不弹菜单 */
  menuItems?(todo: Todo): MenuItem[];
}

export class TodoListView {
  private todos: Todo[] = [];
  private folders = new Map<string, TodoFolder>();

  constructor(
    private readonly container: HTMLElement,
    private readonly actions: TodoListActions,
  ) {}

  setItems(todos: Todo[], folders: TodoFolder[]): void {
    this.todos = todos;
    this.folders = new Map(folders.map((folder) => [folder.pid, folder]));
    this.render();
  }

  destroy(): void {
    clear(this.container);
  }

  private render(): void {
    clear(this.container);
    for (const todo of this.todos) {
      this.container.appendChild(this.renderTodo(todo));
    }
  }

  private renderTodo(todo: Todo): HTMLElement {
    const item = el('article', {
      class: `todo-item${todo.done ? ' is-done' : ''}`,
      'data-todo-pid': todo.pid,
    });
    const checkbox = el('input', {
      class: 'todo-check',
      type: 'checkbox',
      'aria-label': `${todo.done ? '恢复待完成' : '标记已完成'}：${todo.title}`,
    });
    checkbox.checked = todo.done;
    checkbox.addEventListener('change', () => {
      checkbox.disabled = true;
      void this.actions.onToggle(todo)
        .catch(() => {
          checkbox.checked = todo.done;
        })
        .finally(() => {
          if (checkbox.isConnected) checkbox.disabled = false;
        });
    });

    const main = el('div', { class: 'todo-main' });
    const title = el('button', {
      class: 'todo-title',
      type: 'button',
      title: '编辑事项',
    }, todo.title);
    title.addEventListener('click', () => this.actions.onEdit(todo));
    main.appendChild(title);
    if (todo.note) main.appendChild(el('p', { class: 'todo-note' }, todo.note));

    const meta = el('div', { class: 'todo-meta' });
    if (todo.folder_pid) {
      const folder = this.folders.get(todo.folder_pid);
      if (folder) meta.appendChild(el('span', { class: 'todo-folder-badge' }, folder.title));
    }
    if (todo.priority !== 0) {
      meta.appendChild(el('span', {
        class: `todo-priority todo-priority-${todo.priority}`,
      }, priorityText(todo.priority)));
    }
    if (todo.due_at) {
      const overdue = !todo.done && dateValue(todo.due_at) < Date.now();
      meta.appendChild(el('time', {
        class: `todo-due${overdue ? ' is-overdue' : ''}`,
        datetime: todo.due_at,
      }, `截止 ${formatDate(todo.due_at)}`));
    }
    meta.appendChild(el('time', {
      class: 'todo-updated',
      datetime: todo.updated_at,
    }, `更新于 ${formatDate(todo.updated_at)}`));
    main.appendChild(meta);

    const actions = el('div', { class: 'todo-actions' });
    const edit = iconButton('edit', '编辑事项', { className: 'todo-action', size: 15 });
    edit.addEventListener('click', () => this.actions.onEdit(todo));
    const remove = iconButton('trash', '删除事项', { className: 'todo-action todo-delete', size: 15 });
    remove.addEventListener('click', () => this.actions.onDelete(todo));
    actions.append(edit, remove);

    item.append(checkbox, main, actions);
    // 右键菜单与 Web 端一致：标题、备注等操作统一走菜单
    const menuItems = this.actions.menuItems?.(todo);
    if (menuItems) {
      item.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openContextMenu(event, menuItems);
      });
    }
    return item;
  }
}

function priorityText(priority: number): string {
  if (priority === 1) return '低优先级';
  if (priority === 2) return '中优先级';
  if (priority === 3) return '高优先级';
  return `优先级 ${priority}`;
}

function dateValue(value: string): number {
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '时间未知';
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// 多选选区：与 Web 端 core/dom.js 的 createSelection 行为一致
// Ctrl/Cmd 点击切换单项，Shift 点击按可见顺序选区间

export interface Selection {
  /** 当前选中的 pid 集合 */
  readonly set: Set<string>;
  isSelected(pid: string): boolean;
  /** 只保留该 pid */
  selectOnly(pid: string | null): void;
  /** 切换该 pid 的选中状态 */
  toggle(pid: string): void;
  /** 选中 anchor 到 pid 之间的区间 */
  selectRange(orderedPids: string[], pid: string): void;
  /** 取消选中该 pid */
  remove(pid: string): void;
  /** 清空选区 */
  clear(): void;
  size(): number;
  pids(): string[];
  /** 选区变化回调 */
  onChange(listener: () => void): void;
}

export function createSelection(): Selection {
  const selected = new Set<string>();
  const listeners = new Set<() => void>();
  let anchor: string | null = null;

  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  const selectOnly = (pid: string | null): void => {
    selected.clear();
    if (pid !== null) {
      selected.add(pid);
      anchor = pid;
    } else {
      anchor = null;
    }
    notify();
  };

  const toggle = (pid: string): void => {
    if (selected.has(pid)) {
      selected.delete(pid);
      if (anchor === pid) anchor = null;
    } else {
      selected.add(pid);
      anchor = pid;
    }
    notify();
  };

  const selectRange = (orderedPids: string[], pid: string): void => {
    const end = orderedPids.indexOf(pid);
    if (end === -1) {
      selectOnly(pid);
      return;
    }
    const start = anchor !== null && orderedPids.includes(anchor) ? orderedPids.indexOf(anchor) : end;
    const from = Math.min(start, end);
    const to = Math.max(start, end);
    selected.clear();
    for (let i = from; i <= to; i += 1) selected.add(orderedPids[i]);
    anchor = pid;
    notify();
  };

  return {
    set: selected,
    isSelected: (pid) => selected.has(pid),
    selectOnly,
    toggle,
    selectRange,
    remove: (pid) => {
      if (!selected.delete(pid)) return;
      if (anchor === pid) anchor = null;
      notify();
    },
    clear: () => {
      selected.clear();
      anchor = null;
      notify();
    },
    size: () => selected.size,
    pids: () => [...selected],
    onChange: (listener) => {
      listeners.add(listener);
    },
  };
}

/**
 * 处理带修饰键的选中操作。
 * 返回 true 表示这是普通操作（应触发打开/导航），false 表示仅改变选区。
 * modifiers 显式传入，键盘事件与鼠标事件共用同一套判定。
 */
export function handleSelectClick(
  selection: Selection,
  pid: string,
  orderedPids: string[],
  modifiers: { ctrl?: boolean; meta?: boolean; shift?: boolean } = {},
): boolean {
  if (modifiers.ctrl || modifiers.meta) {
    selection.toggle(pid);
    return false;
  }
  if (modifiers.shift) {
    selection.selectRange(orderedPids, pid);
    return false;
  }
  selection.selectOnly(pid);
  return true;
}

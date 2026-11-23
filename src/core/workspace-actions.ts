// 应用层与工作台之间的桌面动作桥接：工作台未就绪时保留一次新建请求。

export interface WorkspaceDesktopActions {
  createNote(): void;
}

let current: WorkspaceDesktopActions | null = null;
let pendingNewNote = false;

/** 工作台完成首次数据加载后注册；销毁时注销，避免操作隐藏页面。 */
export function registerWorkspaceDesktopActions(actions: WorkspaceDesktopActions): () => void {
  current = actions;
  if (pendingNewNote) {
    pendingNewNote = false;
    actions.createNote();
  }
  return () => {
    if (current === actions) current = null;
  };
}

/** 当前工作台可直接执行，否则等待路由挂载并完成首次加载。 */
export function requestDesktopNewNote(): void {
  if (current) {
    current.createNote();
    return;
  }
  pendingNewNote = true;
}

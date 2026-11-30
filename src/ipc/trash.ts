// 回收站 IPC 薄封装

import { call } from './client';

export type TrashKind = 'note' | 'notebook' | 'todo' | 'folder' | 'mindmap' | 'mindmap_folder';

export interface TrashItem {
  type: TrashKind;
  pid: string;
  title: string;
  deleted_at: string;
  expires_at: string;
  notebook_pid?: string | null;
}

export interface TrashEmptyResult {
  notes_purged: number;
  todos_purged: number;
  folders_purged: number;
  mindmaps_purged: number;
  mindmap_folders_purged: number;
  notebooks_purged: number;
  notebooks_skipped: number;
}

export interface TrashListResult {
  /** 站点当前回收站保留天数（实时取站点设置） */
  retention_days: number;
  items: TrashItem[];
}

export function trashList(kind?: TrashKind): Promise<TrashListResult> {
  return call<TrashListResult>('trash_list', { req: { kind: kind ?? null } });
}

export function trashRestore(kind: TrashKind, pid: string, targetNotebookPid?: string): Promise<{ restored: boolean }> {
  return call('trash_restore', {
    req: { kind, pid, target_notebook_pid: targetNotebookPid ?? null },
  });
}

export function trashPurge(kind: TrashKind, pid: string): Promise<{ purged: boolean }> {
  return call('trash_purge', { req: { kind, pid } });
}

export function trashEmpty(): Promise<TrashEmptyResult> {
  return call<TrashEmptyResult>('trash_empty');
}

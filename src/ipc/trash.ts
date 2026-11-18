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

export function trashList(kind?: TrashKind): Promise<TrashItem[]> {
  return call<TrashItem[]>('trash_list', { req: { kind: kind ?? null } });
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

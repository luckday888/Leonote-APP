// 离线同步与冲突处理 IPC 薄封装

import { call } from './client';
import type { SearchPage, SearchScope } from './search';

export type SyncState = 'idle' | 'pulling' | 'pushing' | 'offline' | 'error';
export type SyncObjectType = 'notebook' | 'note' | 'tag' | 'file' | 'share' | 'preference' | 'todo' | 'mindmap';
export type SyncChangeType = 'upsert' | 'delete';

/** sync_status 与 sync_now 的统一返回结构 */
export interface SyncStatus {
  state: SyncState;
  last_sync_at?: string | null;
  pending_outbound: number;
  last_error?: string | null;
}

/** sync://event 的瘦事件载荷，不包含正文 */
export interface SyncChangeEvent {
  object_type: SyncObjectType;
  pid: string;
  change_type: SyncChangeType;
}

/** sync://conflict 的通知载荷，完整内容经 conflicts_list 获取 */
export interface SyncConflictEvent {
  conflict_id: number;
  note_pid: string;
}

export type ConflictState = 'open' | 'kept_copy' | 'discarded' | 'copied';
export type ConflictResolution = 'keep_copy' | 'discard_local' | 'copy_local';

export interface Conflict {
  id: number;
  note_pid: string;
  note_title?: string | null;
  server_version: number;
  server_content?: string | null;
  local_content: string;
  state: ConflictState;
  created_at: string;
}

export interface ConflictResolveResult {
  id: number;
  state: Exclude<ConflictState, 'open'>;
}

/** 与 search_online 使用相同查询及分页结构，便于离线无缝切换 */
export interface SearchLocalInput {
  query: string;
  scope: SearchScope;
  notebookPid?: string;
  tagPid?: string;
  cursor?: string;
  limit?: number;
}

export function syncStatus(): Promise<SyncStatus> {
  return call('sync_status');
}

export function syncNow(): Promise<SyncStatus> {
  return call('sync_now');
}

export function conflictsList(): Promise<Conflict[]> {
  return call('conflicts_list');
}

export function conflictResolve(
  id: number,
  resolution: ConflictResolution,
): Promise<ConflictResolveResult> {
  return call('conflict_resolve', { req: { id, resolution } });
}

export function searchLocal(input: SearchLocalInput): Promise<SearchPage> {
  return call('search_local', {
    req: {
      query: input.query,
      scope: input.scope,
      notebook_pid: input.notebookPid ?? null,
      tag_pid: input.tagPid ?? null,
      cursor: input.cursor ?? null,
      limit: input.limit ?? null,
    },
  });
}

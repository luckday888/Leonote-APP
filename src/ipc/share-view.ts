// 应用内匿名分享 IPC：仅传链接令牌，访客 Cookie 由 Rust 独立保存

import { call } from './client';

export type ShareViewStatus = 'ok' | 'password_required' | 'invalid';
export type ShareViewTargetType = 'note' | 'notebook';

export interface ShareViewMeta {
  status: ShareViewStatus;
  target_type?: ShareViewTargetType | null;
  target_pid?: string | null;
  title?: string | null;
  requires_password: boolean;
  permission?: 'read' | null;
}

export interface ShareViewNoteContent {
  pid: string;
  title: string;
  content_type: 'markdown' | 'html';
  rendered_html: string;
  updated_at: string;
}

export interface ShareViewTreeItem {
  pid: string;
  title: string;
  updated_at: string;
}

export interface ShareViewNotebookTree {
  notebook_pid: string;
  notes: ShareViewTreeItem[];
}

/** 接受 43 位左右原始令牌或完整 /s/{token} 链接，不采用链接中的主机作为请求目标。 */
export function shareTokenFromInput(input: string): string {
  const value = input.trim();
  if (!value) return '';
  if (/^[A-Za-z0-9_-]+$/.test(value)) return value;
  try {
    const url = new URL(value);
    const match = /(?:^|\/)s\/([^/]+)\/?$/.exec(url.pathname);
    return match ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
}

export function shareViewServerUrl(): Promise<string> {
  return call<string>('share_view_server_url');
}

export function shareViewMeta(token: string): Promise<ShareViewMeta> {
  return call<ShareViewMeta>('share_view_meta', { req: { token } });
}

export function shareViewVerify(token: string, password: string): Promise<ShareViewMeta> {
  return call<ShareViewMeta>('share_view_verify', { req: { token, password } });
}

export function shareViewNoteContent(token: string): Promise<ShareViewNoteContent> {
  return call<ShareViewNoteContent>('share_view_note_content', { req: { token } });
}

export function shareViewNotebookTree(token: string): Promise<ShareViewNotebookTree> {
  return call<ShareViewNotebookTree>('share_view_notebook_tree', { req: { token } });
}

export function shareViewLinkedNoteContent(token: string, notePid: string): Promise<ShareViewNoteContent> {
  return call<ShareViewNoteContent>('share_view_linked_note_content', {
    req: { token, note_pid: notePid },
  });
}

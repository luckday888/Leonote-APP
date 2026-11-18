// 在线搜索 IPC 薄封装

import { call } from './client';

export type SearchScope = 'all' | 'notebook' | 'tag';

export interface SearchResult {
  pid: string;
  title: string;
  snippet: string;
  notebook_pid: string;
  updated_at: string;
}

export interface SearchPage {
  results: SearchResult[];
  has_more: boolean;
  next_cursor: string | null;
}

export function searchOnline(input: {
  query: string;
  scope: SearchScope;
  notebookPid?: string;
  tagPid?: string;
  cursor?: string;
}): Promise<SearchPage> {
  return call<SearchPage>('search_online', {
    req: {
      query: input.query,
      scope: input.scope,
      notebook_pid: input.notebookPid ?? null,
      tag_pid: input.tagPid ?? null,
      cursor: input.cursor ?? null,
    },
  });
}

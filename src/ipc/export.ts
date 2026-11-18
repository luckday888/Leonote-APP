// 导出 IPC：原生保存对话框、单篇/批量导出与 PDF 任务

import { save } from '@tauri-apps/plugin-dialog';
import { call } from './client';
import type { NoteContentType } from './notes';

export type ExportFormat = 'markdown' | 'html' | 'pdf';

export interface ExportTask {
  task_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  format: string;
  error_msg?: string | null;
  download_url?: string | null;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export interface ExportBatchResult {
  kind: 'file' | 'task';
  file?: { bytes: number; destination: string };
  task?: ExportTask;
}

export async function exportNote(
  pid: string,
  title: string,
  format: ExportFormat,
): Promise<{ bytes: number; destination: string } | null> {
  const extension = format === 'markdown' ? 'md' : format;
  const destination = await save({ defaultPath: `${safeFileName(title || '无标题')}.${extension}` });
  if (!destination) return null;
  return call('export_notes', { req: { pid, format, destination } });
}

export async function exportBatch(
  input: { notebookPid?: string; notePids?: string[]; format: ExportFormat },
): Promise<{ result: ExportBatchResult; destination: string } | null> {
  const destination = await save({ defaultPath: '笔记导出.zip' });
  if (!destination) return null;
  const result = await call<ExportBatchResult>('export_batch_start', {
    req: {
      notebook_pid: input.notebookPid ?? null,
      note_pids: input.notePids ?? [],
      format: input.format,
      destination,
    },
  });
  return { result, destination };
}

export function exportTaskGet(taskId: string): Promise<ExportTask> {
  return call('export_tasks_get', { req: { task_id: taskId } });
}

export function exportTaskDownload(taskId: string, destination: string): Promise<{ bytes: number; destination: string }> {
  return call('export_tasks_download', { req: { task_id: taskId, destination } });
}

function safeFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || '笔记';
}

export function formatForContentType(contentType: NoteContentType): ExportFormat {
  return contentType === 'markdown' ? 'markdown' : 'html';
}

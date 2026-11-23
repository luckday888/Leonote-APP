// 应用内保存对话框：替代 Linux 上会阻塞事件循环的 Tauri 原生保存框。
// 用户在应用内输入文件名并选择目录，Rust 负责最终写盘。

import { el } from '../core/dom';
import { openModal } from './modal';
import { call } from '../ipc/client';

export interface SaveLocation {
  directory: string;
  suggestions: string[];
}

export interface SavePathRequest {
  title?: string;
  /** 默认文件名，含扩展名。 */
  fileName: string;
  /** 文件名过滤说明，仅用于展示。 */
  filter?: string;
}

interface SaveDialogState {
  directory: string;
  fileName: string;
}

/** 打开应用内保存对话框；用户确认后返回绝对路径，取消返回 null。 */
export async function pickSavePath(request: SavePathRequest): Promise<string | null> {
  const location = await call<SaveLocation>('desktop_save_location');
  return new Promise<string | null>((resolve) => {
    const state: SaveDialogState = {
      directory: location.directory,
      fileName: sanitizeFileName(request.fileName),
    };
    let settled = false;
    const finish = (value: string | null): void => {
      if (settled) return;
      settled = true;
      close();
      resolve(value);
    };

    const form = el('form', { class: 'save-dialog' });
    const nameLabel = el('label', { class: 'form-label' }, '文件名');
    const nameInput = el('input', {
      class: 'input',
      type: 'text',
      value: state.fileName,
      maxlength: '180',
      required: 'true',
      'aria-label': '文件名',
    });
    nameLabel.appendChild(nameInput);

    const dirLabel = el('label', { class: 'form-label' }, '保存目录');
    const dirInput = el('input', {
      class: 'input',
      type: 'text',
      value: state.directory,
      required: 'true',
      'aria-label': '保存目录',
    });
    dirLabel.appendChild(dirInput);

    const hint = el('p', { class: 'muted' }, request.filter
      ? `文件类型：${request.filter}`
      : '目录需为绝对路径，保存时若文件已存在会被覆盖。');

    const suggestions = el('div', { class: 'save-dialog-suggestions' });
    for (const dir of location.suggestions) {
      const chip = el('button', { class: 'save-dialog-chip', type: 'button' }, shortDir(dir));
      chip.title = dir;
      chip.addEventListener('click', () => {
        dirInput.value = dir;
      });
      suggestions.appendChild(chip);
    }

    const error = el('p', { class: 'error', role: 'alert' });
    form.append(nameLabel, dirLabel, suggestions, hint, error);

    const actions = el('div', { class: 'modal-actions' });
    const cancel = el('button', { type: 'button' }, '取消');
    const confirm = el('button', { type: 'submit', class: 'primary' }, '保存');
    actions.append(cancel, confirm);
    form.appendChild(actions);

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const fileName = sanitizeFileName(nameInput.value);
      const directory = dirInput.value.trim();
      if (!fileName) {
        error.textContent = '文件名不能为空';
        return;
      }
      if (!isAbsoluteDirectory(directory)) {
        error.textContent = '保存目录必须是绝对路径';
        return;
      }
      // 文件名不允许包含路径分隔符，避免拼出目录层级。
      if (/[\\/]/.test(nameInput.value.trim())) {
        error.textContent = '文件名不能包含路径分隔符，请只填写文件名';
        return;
      }
      state.fileName = fileName;
      state.directory = directory;
      confirm.disabled = true;
      confirm.textContent = '保存中…';
      finish(joinPath(state.directory, state.fileName));
    });

    cancel.addEventListener('click', () => finish(null));
    const close = openModal({
      title: request.title ?? '保存文件',
      content: form,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });
    nameInput.focus();
    nameInput.select();
  });
}

function isAbsoluteDirectory(directory: string): boolean {
  return directory.startsWith('/')
    || /^[A-Za-z]:[\\/]/.test(directory)
    || /^\\\\[^\\]+\\[^\\]+/.test(directory);
}

function joinPath(directory: string, fileName: string): string {
  const separator = directory.includes('\\') ? '\\' : '/';
  const trimmed = directory.replace(/[\\/]+$/, '');
  if (!trimmed) return `${separator}${fileName}`;
  return `${trimmed}${trimmed.endsWith(separator) ? '' : separator}${fileName}`;
}

/** 清理文件名中的路径分隔符与控制字符。 */
export function sanitizeFileName(value: string): string {
  const cleaned = value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  return cleaned.slice(0, 180) || '未命名文件';
}
function shortDir(dir: string): string {
  const home = /^(?:\/home\/[^/]+|\/Users\/[^/]+|[A-Za-z]:[\\/]Users[\\/][^\\/]+)/.exec(dir);
  if (home) {
    const rest = dir.slice(home[0].length).replace(/^[\\/]+/, '').replace(/\\/g, '/');
    return rest ? `主目录/${rest}` : '主目录';
  }
  return dir;
}

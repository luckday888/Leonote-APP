// 管理后台共用 UI：确认框、错误文案、游标分页、格式化与局部样式

import { clear, el } from '../core/dom';
import { errorText } from '../core/messages';
import { openConfirm } from './modal';
import type { ClientError } from '../ipc/client';

/** 把服务端字段级错误放在最前，确保“末位管理员”等具体原因不被通用文案覆盖 */
export function describeAdminError(error: unknown): string {
  if (error && typeof error === 'object') {
    const candidate = error as Partial<ClientError>;
    if (candidate.fields) {
      const first = Object.values(candidate.fields).find((value) => String(value).length > 0);
      if (first !== undefined) return String(first);
    }
    if (typeof candidate.code === 'string' && typeof candidate.message === 'string') {
      return errorText(candidate as ClientError);
    }
  }
  return '操作失败，请稍后重试';
}

/** Promise 化确认框，所有危险写操作均在调用 IPC 前等待用户确认 */
export function confirmAdminAction(options: {
  title: string;
  message: string;
  confirmText: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    openConfirm({
      title: options.title,
      message: options.message,
      confirmText: options.confirmText,
      danger: options.danger ?? true,
      onConfirm: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

export function formatAdminDate(raw: string | null): string {
  if (!raw) return '—';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleString('zh-CN', { hour12: false });
}

export function formatAdminBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return '—';
  if (Math.abs(bytes) < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let index = -1;
  do {
    value /= 1024;
    index += 1;
  } while (Math.abs(value) >= 1024 && index < units.length - 1);
  const digits = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[index]}`;
}

export function validAdminEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
}

export function adminTableMessage(tbody: HTMLElement, columns: number, message: string): void {
  clear(tbody);
  const row = el('tr');
  const cell = el('td', { class: 'admin-empty', colspan: String(columns) }, message);
  row.appendChild(cell);
  tbody.appendChild(row);
}

/** 仅依赖服务端不透明游标的前后端分页控件 */
export class AdminCursorPager {
  readonly element: HTMLElement;
  private readonly firstButton: HTMLButtonElement;
  private readonly previousButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly label: HTMLElement;

  constructor(onPage: (page: number) => void) {
    this.element = el('nav', { class: 'admin-pager', 'aria-label': '分页' });
    this.firstButton = el('button', { type: 'button' }, '首页');
    this.previousButton = el('button', { type: 'button' }, '上一页');
    this.nextButton = el('button', { type: 'button', class: 'primary' }, '下一页');
    this.label = el('span', { class: 'muted' }, '第 1 页');
    this.element.append(this.firstButton, this.previousButton, this.label, this.nextButton);

    let currentPage = 0;
    let hasMore = false;
    this.firstButton.addEventListener('click', () => onPage(0));
    this.previousButton.addEventListener('click', () => onPage(Math.max(0, currentPage - 1)));
    this.nextButton.addEventListener('click', () => {
      if (hasMore) onPage(currentPage + 1);
    });
    this.update = (page, next, loading = false): void => {
      currentPage = page;
      hasMore = next;
      this.label.textContent = `第 ${page + 1} 页`;
      this.firstButton.disabled = loading || page === 0;
      this.previousButton.disabled = loading || page === 0;
      this.nextButton.disabled = loading || !next;
      this.nextButton.hidden = !next && page === 0;
    };
  }

  readonly update: (page: number, hasMore: boolean, loading?: boolean) => void;
}

/** 样式限定在 admin-app 内，避免修改共享样式文件 */
export function createAdminStyles(): HTMLStyleElement {
  const style = el('style');
  style.textContent = `
.admin-app{height:100%;overflow:auto;background:var(--bg-app);color:var(--text)}
.admin-shell{min-height:100%;display:grid;grid-template-columns:210px minmax(0,1fr);grid-template-rows:auto 1fr}
.admin-header{grid-column:1/-1;display:flex;align-items:center;gap:16px;min-height:64px;padding:0 24px;border-bottom:1px solid var(--border);background:var(--bg-surface)}
.admin-header h1{margin:0;font-size:22px}.admin-header .admin-spacer{flex:1}
.admin-tabs{display:flex;flex-direction:column;gap:5px;padding:18px 12px;border-right:1px solid var(--border);background:var(--bg-surface);overflow:auto}
.admin-tab{border:0;border-radius:8px;background:transparent;padding:10px 14px;white-space:nowrap;text-align:left;color:var(--text-subtle)}
.admin-tab:hover{background:var(--bg-subtle);color:var(--text)}.admin-tab.is-active{background:var(--c-primary-weak);color:var(--c-primary);font-weight:500}
.admin-shell>div:last-child{width:100%;max-width:1280px;min-width:0;padding:28px 32px 60px}
.admin-panel{min-width:0}.admin-toolbar{display:flex;align-items:end;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.admin-toolbar label,.admin-dialog-form label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--text-subtle)}
.admin-toolbar input,.admin-toolbar select{min-width:150px}.admin-toolbar .admin-grow{flex:1;min-width:220px}
.admin-table-wrap{overflow:auto;border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-surface)}
.admin-table{border-collapse:collapse;width:100%;min-width:900px;font-size:13px}
.admin-table th,.admin-table td{padding:11px 12px;border-bottom:1px solid var(--border);text-align:left;vertical-align:middle}
.admin-table th{background:var(--bg-subtle);color:var(--text-subtle);font-weight:600;white-space:nowrap}
.admin-table tr:last-child td{border-bottom:0}.admin-table td{max-width:360px;overflow-wrap:anywhere}
.admin-actions{display:flex;gap:6px;flex-wrap:wrap;min-width:260px}.admin-actions button{padding:4px 8px;font-size:12px}
.admin-status,.admin-role{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--bg-subtle);white-space:nowrap}
.admin-status.is-active{color:var(--c-success)}.admin-status.is-inactive,.admin-danger-text{color:var(--c-danger)}
.admin-role.is-admin{color:var(--c-primary)}.admin-usage{white-space:nowrap}.admin-over{color:var(--c-danger)}
.admin-empty{text-align:center!important;color:var(--text-muted);padding:32px!important}.admin-pager{display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:14px}
.admin-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:16px;align-items:start}
.admin-card{padding:20px;border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-surface)}
.admin-card-head{display:flex;align-items:center;gap:10px;margin-bottom:16px}.admin-card-head h2{margin:0;font-size:17px;flex:1}
.admin-fields{display:flex;flex-direction:column;gap:14px}.admin-field{display:grid;grid-template-columns:minmax(150px,40%) 1fr;gap:14px;align-items:start}
.admin-field-label{padding-top:8px}.admin-field-control{min-width:0}.admin-field-control>input:not([type=checkbox]),.admin-field-control>select{width:100%}
.admin-field-error{color:var(--c-danger);font-size:12px;min-height:0;margin:4px 0 0}.admin-field-error:empty{display:none}
.admin-hint{color:var(--text-muted);font-size:12px;margin:5px 0 0}.admin-switch{display:flex;align-items:center;gap:8px;padding-top:6px}
.admin-card-footer{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}.admin-check{display:flex!important;flex-direction:row!important;align-items:center;gap:8px}
.admin-dialog-form{display:flex;flex-direction:column;gap:12px}.admin-dialog-form input,.admin-dialog-form select{width:100%}
.admin-dialog-form .error{margin:0}.admin-modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
.admin-danger-note{padding:10px;border:1px solid var(--c-danger);border-radius:var(--radius-sm);color:var(--c-danger);background:var(--c-danger-weak)}
.admin-chip-box{display:flex;gap:6px;flex-wrap:wrap;padding:7px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface)}
.admin-chip-box input{flex:1;min-width:140px;border:0;box-shadow:none;padding:4px}.admin-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border-radius:999px;background:var(--bg-subtle);color:var(--text)}
.admin-chip button{border:0;padding:0;background:transparent;font-size:12px}.admin-chip.is-blocked{background:var(--c-danger-weak);color:var(--c-danger);border:1px solid var(--c-danger)}
.admin-rejected{margin-top:8px;color:var(--c-danger);font-size:12px}.admin-rejected .admin-chip{margin:3px}
.admin-detail{font-family:var(--font-mono,monospace);font-size:12px;white-space:pre-wrap;min-width:220px}.admin-selection{display:flex;align-items:center;gap:10px;margin-bottom:12px}
.admin-audit-filter input[type=datetime-local]{min-width:205px}.admin-self{font-size:12px;color:var(--text-muted)}
@media(max-width:760px){.admin-shell{grid-template-columns:1fr}.admin-tabs{flex-direction:row;border-right:0;border-bottom:1px solid var(--border);padding:8px 12px}.admin-header{flex-wrap:wrap;padding:10px 14px}.admin-shell>div:last-child{padding:20px 14px 40px}.admin-field{grid-template-columns:1fr}.admin-field-label{padding-top:0}.admin-toolbar{align-items:stretch}.admin-toolbar label{width:100%}.admin-toolbar input,.admin-toolbar select{width:100%}}
`;
  return style;
}

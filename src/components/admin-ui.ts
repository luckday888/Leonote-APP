// 管理后台共用 UI：确认框、错误文案、游标分页、格式化与局部样式

import { clear, el } from '../core/dom';
import { storageGet, storageSet } from '../core/storage';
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

/** 日志页每页条数的可选档位；与服务端单页上限 200 及后端 Web 下拉一致。 */
const LOG_PAGE_SIZES = [20, 50, 100, 200];

/**
 * 页码分页控件：总条数 + 上一页 + 页码胶囊（可点击跳页）+ 下一页 + 每页条数。
 *
 * 跳页采用胶囊内联编辑：点击当前页号进入编辑态，回车提交、Esc 取消、
 * 上下键步进，失焦时提交；非法页号标红并留在编辑态。
 */
export class AdminPagePager {
  readonly element: HTMLElement;
  private readonly totalLabel: HTMLElement;
  private readonly previousButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly pageBox: HTMLElement;
  private readonly currentLabel: HTMLElement;
  private readonly countLabel: HTMLElement;
  private readonly editInput: HTMLInputElement;
  private readonly sizeSelect: HTMLSelectElement;

  private page = 1;
  private pageSize = 50;
  private total = 0;
  private totalPages = 1;
  private editing = false;
  private readonly onPage: (page: number, pageSize: number) => void;

  /** sizeKey 为每页条数的本地存储键，两个页签各自记忆。 */
  constructor(onPage: (page: number, pageSize: number) => void, sizeKey: string) {
    this.onPage = onPage;
    this.element = el('nav', { class: 'admin-pager admin-page-pager', 'aria-label': '分页' });
    this.totalLabel = el('span', { class: 'admin-pager-total' }, '共 0 条');
    this.previousButton = el('button', { type: 'button', class: 'admin-page-nav' }, '上一页');
    this.nextButton = el('button', { type: 'button', class: 'admin-page-nav' }, '下一页');
    this.currentLabel = el('span', { class: 'admin-pager-current' }, '1');
    this.countLabel = el('span', { class: 'admin-pager-count' }, '1');
    this.editInput = el('input', {
      type: 'text',
      class: 'admin-pager-edit',
      inputmode: 'numeric',
      maxlength: '6',
      'aria-label': '输入页码',
    });
    this.pageBox = el('span', {
      class: 'admin-pager-page',
      tabindex: '0',
      role: 'button',
      'aria-label': '当前页，点击可输入页码跳转',
    });
    this.pageBox.append(this.currentLabel, el('span', { class: 'admin-pager-sep' }, '/'), this.countLabel, this.editInput);
    this.sizeSelect = el('select', { class: 'admin-pager-size', 'aria-label': '每页显示条数' });
    for (const size of LOG_PAGE_SIZES) {
      this.sizeSelect.appendChild(el('option', { value: String(size) }, `${size} 条/页`));
    }

    const actions = el('span', { class: 'admin-pager-actions' });
    actions.append(this.previousButton, this.pageBox, this.nextButton, this.sizeSelect);
    this.element.append(this.totalLabel, actions);

    this.pageSize = this.readStoredSize(sizeKey);
    this.sizeSelect.value = String(this.pageSize);
    this.render();

    this.currentLabel.addEventListener('click', (event) => {
      event.stopPropagation();
      this.enterEdit();
    });
    this.pageBox.addEventListener('keydown', (event) => {
      if (this.editing) return;
      if (event.key === 'Enter' || event.key === 'F2') {
        event.preventDefault();
        this.enterEdit();
      }
    });
    this.editInput.addEventListener('keydown', (event) => {
      // 阻止冒泡：回车提交后事件继续冒到胶囊会重新进入编辑态。
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        this.submitEdit();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.exitEdit();
        this.pageBox.focus();
        return;
      }
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const current = Number(this.editInput.value) || this.page;
        const next = event.key === 'ArrowUp' ? current + 1 : current - 1;
        this.editInput.value = String(Math.min(Math.max(next, 1), this.totalPages));
        this.editInput.classList.remove('is-invalid');
      }
    });
    this.editInput.addEventListener('blur', () => {
      if (!this.editing) return;
      if (!this.submitEdit()) this.editInput.focus();
    });
    this.editInput.addEventListener('input', () => {
      this.editInput.value = this.editInput.value.replace(/\D/g, '');
      this.editInput.classList.remove('is-invalid');
    });

    this.sizeSelect.addEventListener('change', () => {
      this.pageSize = Number(this.sizeSelect.value) || 50;
      this.storeSize(sizeKey, this.pageSize);
      this.page = 1;
      this.exitEdit();
      this.render();
      this.onPage(this.page, this.pageSize);
    });
    this.previousButton.addEventListener('click', () => {
      if (this.page <= 1) return;
      this.page -= 1;
      this.render();
      this.onPage(this.page, this.pageSize);
    });
    this.nextButton.addEventListener('click', () => {
      if (this.page >= this.totalPages) return;
      this.page += 1;
      this.render();
      this.onPage(this.page, this.pageSize);
    });
  }

  /**
   * 设置总条数；页数随之重算。
   *
   * 返回 true 表示当前页因总条数变少而回落到最后一页，
   * 调用方需在解除加载锁后重新拉取该页数据。
   */
  setTotal(total: number): boolean {
    this.total = Number(total) || 0;
    const before = this.page;
    this.render();
    return this.page !== before;
  }

  /** 回到第 1 页；筛选条件变化后调用。 */
  reset(): void {
    this.page = 1;
    this.exitEdit();
    this.render();
  }

  /** 当前页号（1 起）。 */
  currentPage(): number {
    return this.page;
  }

  /** 当前每页条数。 */
  currentPageSize(): number {
    return this.pageSize;
  }

  private render(): void {
    this.totalPages = Math.max(1, Math.ceil(this.total / this.pageSize));
    if (this.page > this.totalPages) this.page = this.totalPages;
    if (this.page < 1) this.page = 1;
    this.currentLabel.textContent = String(this.page);
    this.countLabel.textContent = String(this.totalPages);
    this.totalLabel.textContent = `共 ${this.total} 条`;
    this.pageBox.classList.toggle('is-single', this.totalPages <= 1);
    this.previousButton.disabled = this.page <= 1;
    this.nextButton.disabled = this.page >= this.totalPages;
  }

  private enterEdit(): void {
    if (this.editing) return;
    this.editing = true;
    this.pageBox.classList.add('is-editing');
    this.editInput.value = String(this.page);
    this.editInput.classList.remove('is-invalid');
    this.editInput.focus();
    this.editInput.select();
  }

  private exitEdit(): void {
    if (!this.editing) return;
    this.editing = false;
    this.pageBox.classList.remove('is-editing');
    this.editInput.classList.remove('is-invalid');
  }

  /** 提交页号：合法则跳转，非法则标红并停留在编辑态。 */
  private submitEdit(): boolean {
    const raw = this.editInput.value.trim();
    const value = Number(raw);
    if (!raw || !Number.isInteger(value) || value < 1 || value > this.totalPages) {
      this.editInput.classList.add('is-invalid');
      return false;
    }
    this.editInput.classList.remove('is-invalid');
    this.exitEdit();
    if (value === this.page) {
      this.render();
      return true;
    }
    this.page = value;
    this.render();
    this.onPage(this.page, this.pageSize);
    return true;
  }

  private readStoredSize(sizeKey: string): number {
    try {
      const saved = Number(storageGet(sizeKey));
      if (LOG_PAGE_SIZES.includes(saved)) return saved;
    } catch {
      // localStorage 不可用时用默认值
    }
    return 50;
  }

  private storeSize(sizeKey: string, size: number): void {
    try {
      storageSet(sizeKey, String(size));
    } catch {
      // localStorage 不可用时忽略
    }
  }
}

/** 样式限定在 admin-app 内，避免修改共享样式文件 */
export function createAdminStyles(): HTMLStyleElement {
  const style = el('style');
  style.textContent = `
.admin-app{height:100%;overflow:auto;background:var(--bg-app);color:var(--text)}
/* 内容区此前没有样式定义，宽度由内容撑开；显式约束后子元素才会随主区一起收缩 */
.admin-content{width:100%;min-width:0;box-sizing:border-box;padding:var(--space-5) var(--space-6) var(--space-8)}
.admin-shell{min-height:100%;display:grid;grid-template-columns:210px minmax(0,1fr);grid-template-rows:auto 1fr}
.admin-header{grid-column:1/-1;display:flex;align-items:center;gap:16px;min-height:64px;padding:0 24px;border-bottom:1px solid var(--border);background:var(--bg-surface)}
.admin-header h1{margin:0;font-size:22px}.admin-header .admin-spacer{flex:1}
.admin-tabs{display:flex;flex-direction:column;gap:5px;padding:18px 12px;border-right:1px solid var(--border);background:var(--bg-surface);overflow:auto}
.admin-tab{border:0;border-radius:8px;background:transparent;padding:10px 14px;white-space:nowrap;text-align:left;color:var(--text-subtle)}
.admin-tab:hover{background:var(--bg-subtle);color:var(--text)}.admin-tab.is-active{background:var(--c-primary-weak);color:var(--c-primary);font-weight:500}
.admin-shell>div:last-child{width:100%;max-width:1280px;min-width:0;padding:28px 32px 60px}
.admin-panel{width:100%;min-width:0}.admin-toolbar{display:flex;align-items:end;gap:12px;flex-wrap:wrap;margin-bottom:16px}
/* 工具栏控件统一高度：原生 input/select/date 控件各有内建高度（39/47/37px），需显式归一 */
.admin-toolbar input,.admin-toolbar select,.admin-toolbar button{height:var(--control-h);min-height:var(--control-h);box-sizing:border-box}
.admin-toolbar input,.admin-toolbar select{padding:0 10px}
.admin-toolbar button{padding:0 13px}
.admin-toolbar label,.admin-dialog-form label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--text-subtle)}
.admin-toolbar input,.admin-toolbar select{min-width:150px}.admin-toolbar .admin-grow{flex:1;min-width:220px}
/* 原生日期时间控件内建宽度大，统一与其它输入框同宽 */
.admin-audit-filter input[type=datetime-local],.admin-audit-filter input[type=date]{min-width:150px;width:150px}
.admin-table-wrap{overflow:auto;overscroll-behavior:contain;border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-surface)}
/* 表格下限压到 760px，操作列按钮可换行，避免窄窗口把末列挤出可视区 */
.admin-table{border-collapse:collapse;width:100%;min-width:760px;font-size:13px}
.admin-table th,.admin-table td{padding:11px 12px;border-bottom:1px solid var(--border);text-align:left;vertical-align:middle}
.admin-table th{background:var(--bg-subtle);color:var(--text-subtle);font-weight:600;white-space:nowrap}
.admin-table tr:last-child td{border-bottom:0}.admin-table td{max-width:360px;overflow-wrap:anywhere}
.admin-actions{display:flex;gap:6px;flex-wrap:wrap;min-width:0}.admin-actions button{padding:4px 8px;font-size:12px}
.admin-status,.admin-role{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--bg-subtle);white-space:nowrap}
.admin-status.is-active{color:var(--c-success)}.admin-status.is-inactive,.admin-danger-text{color:var(--c-danger)}
.admin-role.is-admin{color:var(--c-primary)}.admin-usage{white-space:nowrap}.admin-over{color:var(--c-danger)}
.admin-empty{text-align:center!important;color:var(--text-muted);padding:32px!important}.admin-pager{display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:14px}
.admin-page-pager{justify-content:space-between}.admin-pager-total{color:var(--text-muted);font-size:13px}.admin-pager-actions{display:flex;align-items:center;gap:8px}
.admin-page-nav{font-size:13px}.admin-pager-page{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border:1px solid var(--border-strong);border-radius:999px;font-size:13px;cursor:pointer}
.admin-pager-page.is-single{cursor:default}.admin-pager-sep{color:var(--text-muted)}
.admin-pager-edit{width:48px;border:0;outline:none;text-align:center;font-size:13px;background:transparent;color:inherit}
.admin-pager-page.is-editing{border-color:var(--c-primary)}
.admin-pager-edit.is-invalid{color:var(--c-danger)}
.admin-pager-size{width:auto;min-width:96px;font-size:13px}
.admin-card{padding:20px;border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-surface);min-width:0}
.admin-card-head{display:flex;align-items:center;gap:10px;margin-bottom:16px}.admin-card-head h2,.admin-card-head h3{margin:0;font-size:17px;flex:1}
.admin-card-head-text{flex:1;min-width:0}
.admin-card-meta{margin:2px 0 0;color:var(--text-muted);font-size:12px}
.admin-card-icon{display:grid;place-items:center;width:32px;height:32px;flex:0 0 auto;border-radius:8px;background:var(--accent-soft);color:var(--accent)}
.admin-fields{display:flex;flex-direction:column;gap:14px}.admin-field{display:grid;grid-template-columns:minmax(150px,1fr) 2fr;gap:14px;align-items:start}
.admin-field-label{padding-top:8px;min-width:0;overflow-wrap:anywhere}.admin-field-control{min-width:0}.admin-field-control>input:not([type=checkbox]),.admin-field-control>select{width:100%}
.admin-field-error{color:var(--c-danger);font-size:12px;min-height:0;margin:4px 0 0}.admin-field-error:empty{display:none}
.admin-hint{color:var(--text-muted);font-size:12px;margin:5px 0 0}.admin-switch{display:flex;align-items:center;gap:8px;padding-top:6px}
.admin-card-footer{display:flex;justify-content:flex-end;gap:8px;margin-top:0}.admin-card-footer button{height:var(--control-h);min-height:var(--control-h);box-sizing:border-box;padding:0 13px}.admin-check{display:flex!important;flex-direction:row!important;align-items:center;gap:8px}
/* ---- 站点设置页 ----
 * 风格取 Minimalism & Swiss Style：栅格化布局、清晰排版层次、
 * 靠边框而非阴影分隔、8px 间距节奏（space-4/5/6）。 */
.admin-settings-panel{display:flex;flex-direction:column;gap:var(--space-5)}
.admin-settings-header{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--space-4)}
.admin-settings-header-text{min-width:0}
.admin-settings-header h2{margin:0 0 6px;font-size:22px;letter-spacing:-.02em;font-weight:650}
.admin-settings-header p{margin:0;max-width:640px}
/* ---- Tab 栏：与 Web 端管理后台同一套结构 ---- */
.admin-settings-tabs{display:flex;gap:2px;flex-wrap:wrap;border-bottom:1px solid var(--border);margin-bottom:var(--space-6)}
.admin-settings-tab{position:relative;display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--text-muted);font-size:14px;font-weight:500;white-space:nowrap;cursor:pointer;transition:color var(--motion-fast),border-color var(--motion-fast)}
.admin-settings-tab:hover{color:var(--text-primary)}
.admin-settings-tab.is-active{color:var(--accent);font-weight:600;border-bottom-color:var(--accent)}
.admin-settings-tab svg{flex:0 0 auto}
.admin-settings-panes{min-width:0}
.admin-settings-pane[hidden]{display:none}
/* ---- 分组块：无卡片边框，靠下边框分隔 ---- */
.admin-settings-group{padding:4px 0 var(--space-6);margin-bottom:var(--space-2);border-bottom:1px solid var(--border)}
.admin-settings-group:last-child{border-bottom:0}
.admin-settings-group.is-danger{padding:14px 18px 18px;margin-bottom:var(--space-4);border:1px solid var(--c-danger);border-radius:var(--radius);background:var(--c-danger-weak)}
.admin-settings-group-head{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.admin-settings-group-icon{display:grid;place-items:center;width:30px;height:30px;flex:0 0 auto;border-radius:8px;background:var(--accent-soft);color:var(--accent)}
.admin-settings-group.is-danger .admin-settings-group-icon{background:var(--c-danger-weak);color:var(--c-danger)}
.admin-settings-group-head h3{margin:0;font-size:15.5px;font-weight:600;color:var(--text-primary)}
.admin-danger-badge{display:inline-flex;align-items:center;gap:4px;margin-left:auto;font-size:12px;font-weight:600;color:var(--c-danger)}
/* ---- 字段行：标签固定 240px 在左，控件在右 ---- */
.admin-settings-fields{display:flex;flex-direction:column}
.admin-settings-fields .admin-field{display:flex;align-items:flex-start;gap:var(--space-4);padding:10px 0}
.admin-settings-fields .admin-field-label{flex:0 0 240px;min-width:0;padding-top:6px;font-size:13.5px;font-weight:500;color:var(--text-primary);overflow-wrap:anywhere}
.admin-settings-fields .admin-field-control{flex:1 1 auto;min-width:0}
.admin-settings-fields .admin-field-control>input:not([type=checkbox]),.admin-settings-fields .admin-field-control>select{width:100%;height:var(--control-h)}
.admin-settings-fields .admin-field-error{margin:4px 0 0}
.admin-settings-group-footer{display:flex;align-items:center;gap:8px;margin-top:var(--space-4)}
.admin-settings-group-footer button{height:var(--control-h);min-height:var(--control-h);box-sizing:border-box;padding:0 13px}
@media(max-width:760px){
  .admin-settings-fields .admin-field{flex-direction:column;gap:6px}
  .admin-settings-fields .admin-field-label{flex:1 1 auto;padding-top:0}
}
/* 开关：透明原生勾选框覆盖整个开关区域，轨道 + 状态文字负责视觉表达 */
.admin-switch{display:inline-flex;align-items:center;gap:10px;padding-top:0;cursor:pointer;width:auto;position:relative}
.admin-switch input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;z-index:1}
.admin-switch .switch-track{flex:0 0 auto;position:relative}
.admin-switch .switch-track::after{content:"";display:block;width:18px;height:18px;margin:2px;border-radius:50%;background:var(--bg-surface);box-shadow:var(--shadow-sm);transition:transform var(--motion-base) var(--ease-out)}
.admin-switch input:checked+.switch-track{background:var(--accent)}
.admin-switch input:checked+.switch-track::after{transform:translateX(16px)}
.admin-switch input:focus-visible+.switch-track{outline:2px solid var(--focus-ring);outline-offset:2px}
.admin-switch-state{font-size:13px;color:var(--text-secondary)}
.admin-field.is-on .admin-switch-state{color:var(--accent);font-weight:600}
/* 分组级错误框：无内容时不占位，避免在 gap 布局里留下空行 */
.admin-settings-group .error{margin:0;min-height:0}
.admin-settings-group .error:empty{display:none}
.admin-dialog-form{display:flex;flex-direction:column;gap:12px}.admin-dialog-form input,.admin-dialog-form select{width:100%}
.admin-dialog-form .error{margin:0}.admin-modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
.admin-danger-note{padding:10px;border:1px solid var(--c-danger);border-radius:var(--radius-sm);color:var(--c-danger);background:var(--c-danger-weak)}
.admin-chip-box{display:flex;gap:6px;flex-wrap:wrap;padding:7px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);min-width:0}
.admin-chip-box input{flex:1;min-width:140px;border:0;box-shadow:none;padding:4px}.admin-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border-radius:999px;background:var(--bg-subtle);color:var(--text)}
.admin-chip button{border:0;padding:0;background:transparent;font-size:12px}.admin-chip.is-blocked{background:var(--c-danger-weak);color:var(--c-danger);border:1px solid var(--c-danger)}
.admin-extension-control{display:flex;flex-direction:column;gap:10px}.admin-type-picker{border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px;background:var(--bg-subtle)}
.admin-type-group+.admin-type-group{margin-top:10px}.admin-type-group-title{font-size:12px;color:var(--text-muted);margin-bottom:6px}
.admin-type-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:4px}
.admin-type-item{display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;min-width:0}
.admin-type-ext{font-family:var(--font-mono,monospace);font-size:12px;flex:0 0 auto}.admin-type-label{color:var(--text-muted);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.admin-rejected{margin-top:8px;color:var(--c-danger);font-size:12px}.admin-rejected .admin-chip{margin:3px}
.admin-detail{font-family:var(--font-mono,monospace);font-size:12px;white-space:pre-wrap;min-width:0;max-width:360px;overflow-wrap:anywhere}.admin-selection{display:flex;align-items:center;gap:10px;margin-bottom:12px}
.admin-self{font-size:12px;color:var(--text-muted)}
@media(max-width:760px){.admin-shell{grid-template-columns:1fr}.admin-tabs{flex-direction:row;border-right:0;border-bottom:1px solid var(--border);padding:8px 12px}.admin-header{flex-wrap:wrap;padding:10px 14px}.admin-shell>div:last-child{padding:20px 14px 40px}.admin-content{padding:var(--space-4) var(--space-3) var(--space-6)}.admin-field{grid-template-columns:1fr}.admin-field-label{padding-top:0}.admin-toolbar{align-items:stretch}.admin-toolbar label{width:100%}.admin-toolbar input,.admin-toolbar select{width:100%;min-width:0}}
`;
  return style;
}

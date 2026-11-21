// 系统日志面板：按日期、级别与关键字查询服务端系统日志，倒序游标分页

import { clear, el } from '../core/dom';
import { adminSystemLogsList, type AdminSystemLog } from '../ipc/admin';
import { toast } from './toast';
import {
  AdminCursorPager,
  adminTableMessage,
  describeAdminError,
  formatAdminDate,
} from './admin-ui';

const LEVEL_LABELS: Record<string, string> = {
  debug: '调试',
  info: '信息',
  warn: '警告',
  error: '错误',
};

export function renderAdminSystemLogs(root: HTMLElement): () => void {
  clear(root);
  const panel = el('section', { class: 'admin-panel', 'aria-label': '系统日志' });
  const intro = el('p', { class: 'muted' }, '系统日志按日期存放在服务端，日志等级与保留天数由站点设置控制。');
  const toolbar = el('form', { class: 'admin-toolbar admin-audit-filter' });

  const dateLabel = el('label', {}, '日期');
  const date = el('input', { type: 'date' });
  date.value = today();
  dateLabel.appendChild(date);

  const levelLabel = el('label', {}, '级别');
  const level = el('select', { class: 'form-select form-select-sm' });
  level.appendChild(el('option', { value: '' }, '全部级别'));
  for (const [value, label] of Object.entries(LEVEL_LABELS)) {
    level.appendChild(el('option', { value }, label));
  }
  levelLabel.appendChild(level);

  const keywordLabel = el('label', {}, '关键字');
  const keyword = el('input', { type: 'text', maxlength: '128', placeholder: '日志内容关键字' });
  keywordLabel.appendChild(keyword);

  const query = el('button', { type: 'submit', class: 'primary' }, '查询');
  const reset = el('button', { type: 'button' }, '重置');
  toolbar.append(dateLabel, levelLabel, keywordLabel, query, reset);

  const tableWrap = el('div', { class: 'admin-table-wrap' });
  const table = el('table', { class: 'admin-table' });
  const head = el('thead');
  const headRow = el('tr');
  for (const title of ['时间', '级别', '来源', '内容', '附加字段']) {
    headRow.appendChild(el('th', { scope: 'col' }, title));
  }
  head.appendChild(headRow);
  const tbody = el('tbody');
  table.append(head, tbody);
  tableWrap.appendChild(table);

  const pager = new AdminCursorPager((page) => void loadPage(page));
  panel.append(intro, toolbar, tableWrap, pager.element);
  root.appendChild(panel);

  let cursorStack = [''];
  let currentPage = 0;
  let hasMore = false;
  let loading = false;
  let sequence = 0;
  let disposed = false;

  async function loadPage(page: number): Promise<void> {
    if (loading || disposed || page < 0 || (page > 0 && !cursorStack[page])) return;
    loading = true;
    const requestSequence = ++sequence;
    pager.update(page, hasMore, true);
    adminTableMessage(tbody, 5, '正在加载系统日志…');
    try {
      const result = await adminSystemLogsList({
        date: date.value,
        level: level.value,
        keyword: keyword.value.trim(),
        cursor: cursorStack[page] ?? '',
        limit: 20,
      });
      if (disposed || requestSequence !== sequence) return;
      currentPage = page;
      hasMore = result.has_more && result.next_cursor.length > 0;
      cursorStack = cursorStack.slice(0, page + 1);
      if (hasMore) cursorStack[page + 1] = result.next_cursor;
      renderLogs(result.logs);
      pager.update(currentPage, hasMore);
    } catch (error) {
      if (disposed || requestSequence !== sequence) return;
      adminTableMessage(tbody, 5, describeAdminError(error));
      pager.update(currentPage, hasMore);
      toast(describeAdminError(error), 'error');
    } finally {
      if (requestSequence === sequence) loading = false;
    }
  }

  function restart(): void {
    cursorStack = [''];
    currentPage = 0;
    hasMore = false;
    loading = false;
    sequence += 1;
    void loadPage(0);
  }

  function renderLogs(logs: AdminSystemLog[]): void {
    clear(tbody);
    if (logs.length === 0) {
      adminTableMessage(tbody, 5, '没有符合条件的系统日志');
      return;
    }
    for (const log of logs) {
      const row = el('tr');
      row.append(
        el('td', {}, formatAdminDate(log.time)),
        el('td', {}, LEVEL_LABELS[log.level] ?? log.level),
        el('td', {}, log.source || '—'),
        el('td', { class: 'admin-detail' }, log.message || '—'),
        el('td', { class: 'admin-detail' }, formatFields(log.fields)),
      );
      tbody.appendChild(row);
    }
  }

  toolbar.addEventListener('submit', (event) => {
    event.preventDefault();
    restart();
  });
  reset.addEventListener('click', () => {
    date.value = today();
    level.value = '';
    keyword.value = '';
    restart();
  });
  void loadPage(0);

  return () => {
    disposed = true;
    sequence += 1;
    clear(root);
  };
}

/** 附加字段按「键=值」逐行展示，便于定位结构化上下文。 */
function formatFields(fields: Record<string, string> | undefined): string {
  if (!fields) return '—';
  const entries = Object.entries(fields);
  if (entries.length === 0) return '—';
  return entries.map(([key, value]) => `${key}=${value}`).join('\n');
}

/** 本地日期（YYYY-MM-DD）；服务端按该格式按日归档日志文件。 */
function today(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

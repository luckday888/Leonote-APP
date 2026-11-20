// 同步状态徽标：状态、最后同步时间、待出站数与手动同步

import { el } from '../core/dom';
import { onSyncStatus, type Unsubscribe } from '../core/events';
import { icon } from './icons';
import type { SyncState, SyncStatus } from '../ipc/sync';

export interface SyncStatusBadgeOptions {
  initialStatus?: SyncStatus;
  onSyncNow(): Promise<SyncStatus>;
  onError(error: unknown): void;
}

const DEFAULT_STATUS: SyncStatus = {
  state: 'idle',
  last_sync_at: null,
  pending_outbound: 0,
  last_error: null,
};

const STATE_LABELS: Record<SyncState, string> = {
  idle: '同步空闲',
  pulling: '正在拉取',
  pushing: '正在推送',
  offline: '当前离线',
  error: '同步错误',
};

/** 顶栏同步状态组件；destroy 会退订 Tauri 事件并移除节点 */
export class SyncStatusBadge {
  readonly element: HTMLButtonElement;

  private readonly badge: HTMLElement;
  private readonly stateLabel: HTMLElement;
  private readonly lastSync: HTMLTimeElement;
  private readonly pending: HTMLElement;
  private readonly error: HTMLElement;
  private readonly unlisten: Unsubscribe;
  private status: SyncStatus;
  private syncing = false;
  private destroyed = false;
  constructor(private readonly options: SyncStatusBadgeOptions) {
    this.status = options.initialStatus ?? DEFAULT_STATUS;
    this.element = el('button', {
      class: 'sync-status',
      'data-state': this.status.state,
      type: 'button',
      'aria-label': '立即同步',
    });    this.badge = el('span', {
      class: 'sync-status-badge',
      role: 'status',
      'aria-live': 'polite',
    });
    this.stateLabel = el('span', { class: 'sync-status-state sync-label' });
    this.badge.append(
      el('span', { class: 'sync-status-dot', 'aria-hidden': 'true' }),
      this.stateLabel,
    );

    const meta = el('span', { class: 'sync-status-meta' });
    this.lastSync = el('time', { class: 'sync-status-last' });
    this.pending = el('span', { class: 'sync-status-pending' });
    meta.append(this.lastSync, this.pending);

    this.error = el('span', { class: 'sync-status-error', role: 'alert' });
    this.element.append(this.badge, meta, this.error);
    this.element.appendChild(icon('cloud', 17));

    this.element.addEventListener('click', () => {
      void this.runSync();
    });
    this.unlisten = onSyncStatus((status) => this.update(status), options.onError);
    this.render();
  }

  /** 接收 sync_status 查询结果或 Rust 推送的最新状态 */
  update(status: SyncStatus): void {
    if (this.destroyed) return;
    this.status = status;
    this.render();
  }

  /** 浏览器网络事件立即反馈离线，保留最后同步时间和待出站数 */
  markOffline(): void {
    if (this.destroyed) return;
    this.status = {
      ...this.status,
      state: 'offline',
      last_error: '网络已断开，本地修改会在联网后继续同步',
    };
    this.render();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.unlisten();
    this.element.remove();
  }

  private async runSync(): Promise<void> {
    if (this.destroyed || this.syncing) return;
    this.syncing = true;
    this.render();
    try {
      const status = await this.options.onSyncNow();
      if (!this.destroyed) {
        this.status = status;
      }
    } catch (error) {
      if (!this.destroyed) this.options.onError(error);
    } finally {
      if (!this.destroyed) {
        this.syncing = false;
        this.render();
      }
    }
  }

  private render(): void {
    const state = this.status.state;
    const errorMessage = state === 'error' ? this.status.last_error?.trim() : '';
    this.element.dataset.state = state;
    this.badge.dataset.state = state;
    this.stateLabel.textContent = STATE_LABELS[state];
    const lastSyncText = formatLastSync(this.status.last_sync_at);
    this.lastSync.textContent = `最后同步：${lastSyncText}`;
    const statusText = `${STATE_LABELS[state]}，最后同步：${lastSyncText}`;
    this.badge.setAttribute('aria-label', errorMessage ? `${statusText}，${errorMessage}` : statusText);
    if (this.status.last_sync_at) {
      this.lastSync.dateTime = this.status.last_sync_at;
    } else {
      this.lastSync.removeAttribute('datetime');
    }
    this.pending.textContent = `待出站：${this.status.pending_outbound} 条`;
    this.pending.hidden = this.status.pending_outbound === 0;
    this.error.textContent = errorMessage ?? '';
    this.error.hidden = !errorMessage;
    this.element.disabled = this.syncing || state === 'pulling' || state === 'pushing';
    this.element.classList.toggle('syncing', this.syncing);
    this.stateLabel.textContent = this.syncing
      ? '同步中…'
      : this.status.last_sync_at
        ? `已同步 · ${formatLastSync(this.status.last_sync_at)}`
        : STATE_LABELS[state];
  }
}

function formatLastSync(iso?: string | null): string {
  if (!iso) return '尚未同步';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '时间未知';
  return date.toLocaleString('zh-CN', { hour12: false });
}

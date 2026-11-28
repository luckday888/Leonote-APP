// 顶栏通用内容：搜索框（含类型过滤）、同步冲突、写作模式、同步状态徽标、主题切换
// 笔记 / 导图 / Todo 三个模块共用，避免各页面重复构建顶栏操作区
// 搜索框仅负责 DOM 构建与类型过滤，搜索逻辑（防抖、结果展示）由各页面自行绑定

import { el } from '../core/dom';
import { icon, iconButton } from './icons';
import { attachDropdown, type Dropdown } from './dropdown';
import { ConflictCenter } from './conflict-center';
import { SyncStatusBadge } from './sync-status';
import { openModal } from './modal';
import { toast } from './toast';
import { conflictsList, conflictResolve, syncNow, syncStatus } from '../ipc/sync';
import { getStoredTheme, setTheme, type Theme } from '../core/theme';
import { storageGet, storageSet } from '../core/storage';
import type { SearchType } from '../ipc/search';

/** 写作模式本地存储键 */
const WRITING_MODE_KEY = 'leonote.writing.mode';

/** 搜索类型过滤选项 */
const SEARCH_TYPE_OPTIONS: { value: SearchType; label: string }[] = [
  { value: 'all', label: '全部类型' },
  { value: 'note', label: '笔记' },
  { value: 'mindmap', label: '导图' },
  { value: 'todo', label: 'Todo' },
  { value: 'tag', label: '标签' },
];

/** 顶栏通用内容构建选项 */
export interface TopbarCommonOptions {
  /** 搜索框占位文案 */
  searchPlaceholder?: string;
  /** 搜索类型切换回调 */
  onSearchTypeChange?(type: SearchType): void;
  /** 写作模式切换回调；占位模块可返回 false 表示暂未实现 */
  onToggleWriting?(enabled: boolean): void;
  /** 同步完成后刷新当前模块数据的回调 */
  onSyncDone?(): void | Promise<void>;
  /** 主题切换回调（用于保存偏好） */
  onThemeChange?(theme: Theme): void;
  /** 错误提示回调 */
  onError?(error: unknown): void;
}

/** 顶栏通用内容实例 */
export interface TopbarCommon {
  /** 搜索框输入节点（搜索逻辑由各页面自行绑定） */
  search: HTMLInputElement;
  /** 搜索框 + 类型过滤的容器节点，直接挂到顶栏 */
  searchHost: HTMLElement;
  /** 当前搜索类型 */
  searchType: SearchType;
  /** 设置搜索类型（同步漏斗按钮状态，不触发回调） */
  setSearchType(type: SearchType): void;
  /** 顶栏操作区节点（同步冲突、写作模式、同步状态、主题切换） */
  actions: HTMLElement[];
  /** 同步状态徽标实例 */
  syncBadge: SyncStatusBadge;
  /** 写作模式按钮 */
  writingButton: HTMLButtonElement;
  /** 当前写作模式状态 */
  writingMode: boolean;
  /** 切换写作模式 */
  toggleWritingMode(): void;
  /** 销毁：退订事件、移除节点 */
  destroy(): void;
}

/** 构建主题切换按钮（亮/暗/跟随系统） */
function buildThemeButton(onChanged?: (theme: Theme) => void): HTMLElement {
  const btn = iconButton('sun', '切换主题', { className: 'icon-button' });
  btn.title = '切换主题';

  let dd: Dropdown | null = null;
  dd = attachDropdown(btn, () => {
    const current = getStoredTheme();
    const mark = (t: Theme): string => (t === current ? ' ✓' : '');
    return [
      { key: 'light', label: `浅色${mark('light')}`, onSelect: () => { setTheme('light'); onChanged?.('light'); } },
      { key: 'dark', label: `深色${mark('dark')}`, onSelect: () => { setTheme('dark'); onChanged?.('dark'); } },
      { key: 'system', label: `跟随系统${mark('system')}`, onSelect: () => { setTheme('system'); onChanged?.('system'); } },
    ];
  });

  void dd;
  return btn;
}

/** 构建顶栏通用内容（搜索框 + 类型过滤 + 同步冲突 + 写作模式 + 同步状态 + 主题切换） */
export function createTopbarCommon(options: TopbarCommonOptions = {}): TopbarCommon {
  const search = el('input', {
    class: 'topbar-search-input',
    type: 'search',
    placeholder: options.searchPlaceholder ?? '搜索笔记、导图、Todo、标签…',
    'aria-label': '全局搜索',
  });

  // 搜索框 + 类型过滤漏斗按钮 + Ctrl K 提示，整体作为顶栏搜索区
  const searchHost = el('div', { class: 'global-search' });
  searchHost.appendChild(icon('search', 17));
  search.classList.add('global-search-input');
  searchHost.appendChild(search);

  let searchType: SearchType = 'all';
  const setSearchType = (type: SearchType): void => {
    searchType = type;
    filterButton.classList.toggle('active', searchType !== 'all');
  };
  const filterButton = iconButton('filter', '搜索类型过滤', { className: 'icon-button search-type-btn' });
  filterButton.setAttribute('aria-haspopup', 'menu');
  filterButton.setAttribute('aria-expanded', 'false');
  const filterDropdown = attachDropdown(filterButton, () => {
    const mark = (t: SearchType): string => (t === searchType ? ' ✓' : '');
    return SEARCH_TYPE_OPTIONS.map((option) => ({
      key: option.value,
      label: `${option.label}${mark(option.value)}`,
      onSelect: () => {
        if (searchType === option.value) return;
        setSearchType(option.value);
        options.onSearchTypeChange?.(searchType);
      },
    }));
  });
  searchHost.appendChild(filterButton);
  searchHost.appendChild(el('span', { class: 'kbd', 'aria-hidden': 'true' }, 'Ctrl K'));

  const conflictButton = iconButton('alert', '同步冲突', { className: 'icon-button' });
  const writingButton = iconButton('writing', '写作模式', { className: 'icon-button writing-toggle' });
  writingButton.setAttribute('aria-pressed', 'false');
  writingButton.title = '写作模式（Ctrl/⌘+E）';
  const syncHost = el('div', { class: 'sync-host' });

  let writingMode = false;
  let activeConflictCenter: ConflictCenter | null = null;
  let syncBadge: SyncStatusBadge | null = null;

  const applyWritingMode = (enabled: boolean): void => {
    writingMode = enabled;
    writingButton.setAttribute('aria-label', enabled ? '退出写作模式' : '写作模式');
    writingButton.setAttribute('aria-pressed', String(enabled));
    writingButton.classList.toggle('active', enabled);
  };

  const toggleWritingMode = (): void => {
    const next = !writingMode;
    applyWritingMode(next);
    storageSet(WRITING_MODE_KEY, next ? '1' : '0');
    options.onToggleWriting?.(next);
  };

  const openConflictCenter = (): void => {
    if (activeConflictCenter) return;
    const host = el('div');
    let center: ConflictCenter | null = null;
    openModal({
      title: '同步冲突',
      content: host,
      onClose: () => {
        center?.destroy();
        activeConflictCenter = null;
      },
    });
    center = new ConflictCenter({
      onList: conflictsList,
      onResolve: async (id, resolution) => {
        await conflictResolve(id, resolution);
        await options.onSyncDone?.();
      },
      onError: options.onError ?? ((error) => toast(String(error), 'error')),
    });
    activeConflictCenter = center;
    host.appendChild(center.element);
  };

  conflictButton.addEventListener('click', openConflictCenter);

  syncBadge = new SyncStatusBadge({
    onSyncNow: async () => {
      const result = await syncNow();
      await options.onSyncDone?.();
      if (result.state === 'error' || result.state === 'offline') {
        toast(result.last_error || '同步未完成，请稍后重试', 'error');
      } else {
        toast('同步完成', 'success');
      }
      return result;
    },
    onError: options.onError ?? ((error) => toast(String(error), 'error')),
  });
  syncHost.appendChild(syncBadge.element);
  void syncStatus().then((status) => syncBadge?.update(status)).catch(options.onError);

  // 写作模式快捷键（Ctrl/⌘+E）
  const handleWritingShortcut = (event: KeyboardEvent): void => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
      event.preventDefault();
      toggleWritingMode();
    }
  };
  document.addEventListener('keydown', handleWritingShortcut);

  // 恢复上次写作模式状态
  applyWritingMode(storageGet(WRITING_MODE_KEY) === '1');

  const actions = [
    conflictButton,
    writingButton,
    syncHost,
    buildThemeButton(options.onThemeChange),
  ];

  return {
    search,
    searchHost,
    get searchType() {
      return searchType;
    },
    setSearchType,
    actions,
    syncBadge: syncBadge!,
    writingButton,
    writingMode,
    toggleWritingMode,
    destroy: () => {
      document.removeEventListener('keydown', handleWritingShortcut);
      filterDropdown.destroy();
      syncBadge?.destroy();
      activeConflictCenter?.destroy();
    },
  };
}
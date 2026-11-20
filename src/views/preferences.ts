// 个人偏好视图：原生 DOM 七类设置，自动本地保存并通知主线程即时应用

import { clear, el } from '../core/dom';
import { errorText } from '../core/messages';
import { createAppShell, sharedUserMenuItems } from '../components/app-shell';
import { icon } from '../components/icons';
import { navigate } from '../router';
import type { ClientError } from '../ipc/client';
import {
  preferencesGet,
  preferencesRefresh,
  preferencesSave,
  type DefaultEditor,
  type PreferenceNotesSort,
  type Preferences,
  type PreferenceTheme,
  type SavePreferencesInput,
} from '../ipc/preferences';

import { DEFAULT_RICHTEXT_TOOLBAR_ITEMS, RICHTEXT_TOOL_NAMES } from '../components/rich-text-tools';

const RICHTEXT_TOOLBAR_TOOLS = RICHTEXT_TOOL_NAMES;

export type PreferenceField = keyof SavePreferencesInput;
export type PreferenceChange = PreferenceField | 'refresh';

export interface PreferencesNotebookOption {
  pid: string;
  title: string;
}

export interface PreferencesOptions {
  /** 默认笔记本候选；主线程应先通过 notebookTree 获取本人笔记本。 */
  notebooks: readonly PreferencesNotebookOption[];
  /** 本地保存或在线刷新成功后调用；refresh 表示整份远端偏好需要重新应用。 */
  onChange(preferences: Preferences, changed: PreferenceChange): void | Promise<void>;
  /** 额外错误通知；无论是否提供，表单内都会显示错误。 */
  onError?(error: ClientError): void;
  /** 首次读取本地缓存后是否尝试在线刷新，默认 false。 */
  refreshOnline?: boolean;
  /** 展示的偏好分组，默认展示全部。 */
  section?: PreferenceSection;
}

/** 偏好分组：通用 / 编辑器 */
export type PreferenceSection = 'general' | 'editor';

export interface PreferencesView {
  /** 当前完整 DTO 的副本，包含未在表单中编辑的 last_notebook_pid。 */
  getPreferences(): Preferences;
  /** 主动在线刷新并触发 refresh 回调；失败时保留当前值。 */
  refresh(): Promise<Preferences>;
  destroy(): void;
}

/**
 * 渲染七类设置：默认编辑器、主题、笔记排序、分页、默认笔记本、Markdown 预览、富文本工具栏。
 * 控件 change 后先写本地缓存和 FIFO，再等待 onChange 完成，避免主线程应用旧值。
 */
export async function renderPreferences(
  root: HTMLElement,
  options: PreferencesOptions,
): Promise<PreferencesView> {
  clear(root);
  root.appendChild(el('p', { class: 'preferences-loading muted' }, '正在读取个人偏好…'));

  let current = await preferencesGet();
  let initialRefreshError: unknown = null;
  if (options.refreshOnline) {
    try {
      current = await preferencesRefresh();
    } catch (error) {
      initialRefreshError = error;
    }
  }

  clear(root);
  const page = el('section', { class: 'preferences-view', 'aria-label': '个人偏好' });
  const heading = el('div', { class: 'preferences-heading' });
  const preferenceSection = options.section ?? 'general';
  const isEditor = preferenceSection === 'editor';
  heading.append(
    el('h1', {}, isEditor ? '编辑器偏好' : '通用偏好'),
    el('p', { class: 'muted' }, '设置立即在本机生效，并通过后台同步到其他设备。'),
  );
  const form = el('form', { class: 'preferences-form' });
  const fieldset = el('fieldset', { class: 'preferences-fields' });
  // 编辑器相关字段单独成组，通用偏好页不展示
  const editorFieldset = el('fieldset', { class: 'preferences-fields preferences-editor-fields' });
  const showEditor = preferenceSection === 'editor';
  const showGeneral = !showEditor;
  fieldset.hidden = !showGeneral;
  editorFieldset.hidden = !showEditor;

  const defaultEditor = selectInput('preferences-default-editor', [
    ['html', '富文本'],
    ['markdown', 'Markdown'],
  ]);
  editorFieldset.appendChild(fieldRow('默认编辑器', '新建笔记时使用的编辑器。', defaultEditor));

  const theme = selectInput('preferences-theme', [
    ['system', '跟随系统'],
    ['light', '浅色'],
    ['dark', '深色'],
  ]);
  fieldset.appendChild(fieldRow('主题', '选择浅色、深色或跟随系统外观。', theme));

  const notesSort = selectInput('preferences-notes-sort', [
    ['updated_desc', '最近更新优先'],
    ['updated_asc', '最早更新优先'],
    ['created_desc', '最近创建优先'],
    ['created_asc', '最早创建优先'],
    ['title_asc', '标题升序'],
    ['title_desc', '标题降序'],
  ]);
  fieldset.appendChild(fieldRow('笔记排序', '应用到笔记列表的默认排列顺序。', notesSort));

  const pageSize = el('input', {
    id: 'preferences-page-size',
    class: 'input preferences-page-size',
    type: 'number',
    min: '10',
    max: '100',
    step: '1',
    required: 'true',
  });
  fieldset.appendChild(fieldRow('每页笔记数', '请输入 10 到 100 的整数。', pageSize));

  const defaultNotebook = el('select', {
    id: 'preferences-default-notebook',
    class: 'select preferences-default-notebook',
  });
  fieldset.appendChild(fieldRow('默认笔记本', '没有最近浏览位置时，新建笔记优先放入此笔记本。', defaultNotebook));

  const markdownPreview = el('input', {
    id: 'preferences-markdown-preview',
    type: 'checkbox',
  });
  editorFieldset.appendChild(fieldRow(
    'Markdown 实时预览',
    '开启后 Markdown 编辑器使用原文与预览双栏布局。',
    markdownPreview,
  ));

  const toolbarSection = el('section', { class: 'preferences-toolbar-settings' });
  const toolbarHeading = el('div', { class: 'preferences-toolbar-heading' });
  toolbarHeading.append(
    el('h2', {}, '富文本工具栏'),
    el('p', { class: 'muted' }, '设置图标大小和有序按钮清单；留空按钮清单可清空工具栏。'),
  );
  const iconSize = el('input', {
    id: 'preferences-toolbar-icon-size',
    type: 'range',
    min: '8',
    max: '24',
    step: '1',
  });
  const iconSizeValue = el('output', { for: iconSize.id });
  const iconRow = el('label', { class: 'preferences-inline-field', for: iconSize.id });
  iconRow.append(el('span', {}, '图标大小'), iconSize, iconSizeValue);
  const toolbarItems = el('textarea', {
    id: 'preferences-toolbar-items',
    class: 'input preferences-toolbar-items',
    rows: '6',
    spellcheck: 'false',
    'aria-label': '富文本工具栏按钮清单',
  });
  const toolbarHint = el('p', { class: 'muted' }, '按顺序填写，以空格或逗号分隔；“|”表示分隔符。');
  const toolbarNames = el('details', { class: 'preferences-toolbar-names' });
  toolbarNames.append(
    el('summary', {}, '查看可用工具名'),
    el('code', {}, [...RICHTEXT_TOOLBAR_TOOLS, '|'].join(' ')),
  );
  const resetToolbar = el('button', { type: 'button', class: 'secondary' }, '恢复默认工具栏');
  toolbarSection.append(toolbarHeading, iconRow, toolbarItems, toolbarHint, toolbarNames, resetToolbar);
  editorFieldset.appendChild(toolbarSection);

  const errorBox = el('div', { class: 'error preferences-error', role: 'alert' });
  const status = el('div', { class: 'status preferences-status', role: 'status' }, '修改后自动保存');
  const saveButton = el('button', { type: 'submit', class: 'button button-primary' }, '保存设置');
  const refreshButton = el('button', { type: 'button', class: 'button button-secondary' }, '从服务器刷新');
  const actions = el('div', { class: 'preferences-actions' });
  actions.append(saveButton, refreshButton, status);
  form.append(fieldset, editorFieldset, errorBox, actions);

  // 二级导航：偏好分组，与管理后台保持同一种导航形态
  const nav = el('aside', { class: 'app-secondary-nav', 'aria-label': '设置导航' });
  const navSection = el('section', { class: 'nav-section' });
  navSection.appendChild(el('div', { class: 'nav-section-head' }, '个人偏好'));
  const navItem = (label: string, active: boolean, path?: string, iconName?: string): HTMLElement => {
    const item = el('button', { class: `nav-item${active ? ' active' : ''}`, type: 'button' });
    if (iconName) item.appendChild(icon(iconName, 17));
    item.appendChild(el('span', { class: 'nav-item-label' }, label));
    if (path) {
      item.addEventListener('click', () => navigate(path));
    } else {
      item.addEventListener('click', () => {
        item.scrollIntoView({ block: 'start' });
      });
    }
    return item;
  };
  navSection.append(
    navItem('通用偏好', preferenceSection === 'general', '/preferences', 'settings'),
    navItem('编辑器偏好', preferenceSection === 'editor', '/preferences-editor', 'edit'),
    navItem('桌面与同步', false, '/desktop', 'monitor'),
  );
  nav.appendChild(navSection);
  const navAccount = el('section', { class: 'nav-section' });
  navAccount.appendChild(el('div', { class: 'nav-section-head' }, '账号'));
  navAccount.appendChild(navItem('账号与安全', false, '/account', 'shield'));
  nav.appendChild(navAccount);

  const shell = createAppShell({
    active: 'preferences',
    title: isEditor ? '编辑器偏好' : '通用偏好',
    subtitle: '通用 · 编辑器 · 桌面与同步',
    nav,
    mainClass: 'app-main-subtle',
    onNavigate: (path) => navigate(path),
    userMenuItems: sharedUserMenuItems(),
  });
  const container = el('div', { class: 'page-container' });
  container.append(heading, form);
  shell.main.appendChild(container);
  page.appendChild(shell.element);
  root.appendChild(page);

  let destroyed = false;
  let busy = false;
  let lastChanged: PreferenceField = 'default_editor';

  const showError = (error: unknown): void => {
    const normalized = normalizeError(error);
    errorBox.textContent = errorText(normalized);
    options.onError?.(normalized);
  };

  const fillForm = (preferences: Preferences): void => {
    defaultEditor.value = preferences.default_editor;
    theme.value = preferences.theme;
    notesSort.value = preferences.notes_sort;
    pageSize.value = String(preferences.page_size);
    fillNotebookOptions(defaultNotebook, options.notebooks, preferences.default_notebook_pid);
    markdownPreview.checked = preferences.markdown_live_preview;
    iconSize.value = String(preferences.richtext_toolbar_icon_size);
    iconSizeValue.value = `${preferences.richtext_toolbar_icon_size}px`;
    toolbarItems.value = preferences.richtext_toolbar_items.join(' ');
  };

  const readInput = (): SavePreferencesInput => {
    const parsedPageSize = Number(pageSize.value);
    if (!Number.isInteger(parsedPageSize) || parsedPageSize < 10 || parsedPageSize > 100) {
      throw validationError('每页笔记数必须是 10 到 100 的整数');
    }
    const parsedIconSize = Number(iconSize.value);
    if (!Number.isInteger(parsedIconSize) || parsedIconSize < 8 || parsedIconSize > 24) {
      throw validationError('工具栏图标大小必须是 8 到 24 的整数');
    }
    const items = toolbarItems.value
      .split(/[\s,]+/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    if (items.some((item) => item !== '|' && !RICHTEXT_TOOLBAR_TOOLS.includes(item))) {
      throw validationError('工具栏包含未知工具名，请从可用工具名列表中选择');
    }
    return {
      default_editor: defaultEditor.value as DefaultEditor,
      theme: theme.value as PreferenceTheme,
      notes_sort: notesSort.value as PreferenceNotesSort,
      page_size: parsedPageSize,
      default_notebook_pid: defaultNotebook.value || null,
      markdown_live_preview: markdownPreview.checked,
      richtext_toolbar_icon_size: parsedIconSize,
      richtext_toolbar_items: items,
    };
  };

  const setBusy = (value: boolean): void => {
    busy = value;
    fieldset.disabled = value;
    saveButton.disabled = value;
    refreshButton.disabled = value;
  };

  const applyChange = async (preferences: Preferences, changed: PreferenceChange): Promise<void> => {
    try {
      await options.onChange(copyPreferences(preferences), changed);
    } catch (error) {
      showError(error);
      status.textContent = '偏好已保存，但界面应用失败';
    }
  };

  const save = async (changed: PreferenceField): Promise<void> => {
    if (destroyed || busy) return;
    lastChanged = changed;
    let input: SavePreferencesInput;
    try {
      input = readInput();
    } catch (error) {
      showError(error);
      return;
    }

    setBusy(true);
    errorBox.textContent = '';
    status.textContent = '正在保存…';
    let saved: Preferences;
    try {
      saved = await preferencesSave(input);
    } catch (error) {
      if (!destroyed) {
        showError(error);
        status.textContent = '保存失败，可修改后重试或点击保存设置';
      }
      setBusy(false);
      return;
    }
    if (destroyed) return;
    current = saved;
    fillForm(saved);
    status.textContent = '已保存在本机，后台同步中';
    await applyChange(saved, changed);
    if (!destroyed) setBusy(false);
  };

  const refresh = async (): Promise<Preferences> => {
    if (destroyed || busy) return copyPreferences(current);
    setBusy(true);
    errorBox.textContent = '';
    status.textContent = '正在从服务器刷新…';
    try {
      const refreshed = await preferencesRefresh();
      if (destroyed) return copyPreferences(current);
      current = refreshed;
      fillForm(refreshed);
      status.textContent = '偏好已刷新';
      await applyChange(refreshed, 'refresh');
    } catch (error) {
      if (!destroyed) {
        showError(error);
        status.textContent = '刷新失败，继续显示本地偏好';
      }
    } finally {
      if (!destroyed) setBusy(false);
    }
    return copyPreferences(current);
  };

  const bindChange = (control: HTMLElement, changed: PreferenceField): void => {
    control.addEventListener('change', () => {
      void save(changed);
    });
  };
  bindChange(defaultEditor, 'default_editor');
  bindChange(theme, 'theme');
  bindChange(notesSort, 'notes_sort');
  bindChange(pageSize, 'page_size');
  bindChange(defaultNotebook, 'default_notebook_pid');
  bindChange(markdownPreview, 'markdown_live_preview');
  bindChange(iconSize, 'richtext_toolbar_icon_size');
  bindChange(toolbarItems, 'richtext_toolbar_items');
  iconSize.addEventListener('input', () => {
    iconSizeValue.value = `${iconSize.value}px`;
  });
  resetToolbar.addEventListener('click', () => {
    iconSize.value = '12';
    iconSizeValue.value = '12px';
    toolbarItems.value = DEFAULT_RICHTEXT_TOOLBAR_ITEMS.join(' ');
    void save('richtext_toolbar_items');
  });
  refreshButton.addEventListener('click', () => {
    void refresh();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void save(lastChanged);
  });

  fillForm(current);
  if (initialRefreshError !== null) {
    showError(initialRefreshError);
    status.textContent = '在线刷新失败，当前显示本地偏好';
  }

  return {
    getPreferences: () => copyPreferences(current),
    refresh,
    destroy: () => {
      destroyed = true;
      page.remove();
    },
  };
}

function selectInput(id: string, options: readonly (readonly [string, string])[]): HTMLSelectElement {
  const select = el('select', { id, class: 'select' });
  for (const [value, label] of options) {
    select.appendChild(el('option', { value }, label));
  }
  return select;
}

function fieldRow(label: string, hint: string, control: HTMLElement): HTMLElement {
  const row = el('div', { class: 'setting-row' });
  const main = el('div', { class: 'setting-row-main' });
  const labelElement = el('label', { for: control.id }, label);
  const description = el('p', { class: 'muted' }, hint);
  main.append(labelElement, description);
  const wrapper = el('div', { class: 'setting-row-control' });
  wrapper.appendChild(control);
  row.append(main, wrapper);
  return row;
}

function fillNotebookOptions(
  select: HTMLSelectElement,
  notebooks: readonly PreferencesNotebookOption[],
  selected: string | null,
): void {
  clear(select);
  select.appendChild(el('option', { value: '' }, '不指定默认笔记本'));
  for (const notebook of notebooks) {
    select.appendChild(el('option', { value: notebook.pid }, notebook.title));
  }
  if (selected && !notebooks.some((notebook) => notebook.pid === selected)) {
    select.appendChild(el('option', { value: selected }, `当前默认笔记本（${selected}）`));
  }
  select.value = selected ?? '';
}

function copyPreferences(preferences: Preferences): Preferences {
  return {
    ...preferences,
    richtext_toolbar_items: [...preferences.richtext_toolbar_items],
  };
}

function validationError(message: string): ClientError {
  return { code: 'VALIDATION_FAILED', message };
}

function normalizeError(error: unknown): ClientError {
  if (
    error !== null
    && typeof error === 'object'
    && 'code' in error
    && 'message' in error
    && typeof error.code === 'string'
    && typeof error.message === 'string'
  ) {
    return error as ClientError;
  }
  return {
    code: 'INTERNAL',
    message: error instanceof Error ? error.message : '操作失败，请稍后重试',
  };
}

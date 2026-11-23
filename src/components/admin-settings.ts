// 站点设置面板：由服务端 schema 生成卡片表单、字段校验、白名单标签、SMTP 测试发信与 Redis 连接测试

import { clear, el } from '../core/dom';
import {
  adminAttachmentTypes,
  adminMailTest,
  adminRedisTest,
  adminSettingsGet,
  adminSettingsSchema,
  adminSettingsUpdate,
  type AdminAttachmentType,
  type AdminRedisTestRequest,
  type AdminSettingField,
  type AdminSettingPrimitive,
  type AdminSettings,
  type AdminSettingsGroup,
  type AdminSettingsGroupSchema,
} from '../ipc/admin';
import type { ClientError } from '../ipc/client';
import { openModal, type ModalOptions } from './modal';
import { toast } from './toast';
import { confirmAdminAction, describeAdminError, validAdminEmail } from './admin-ui';

// 与服务端 fileup 硬黑名单同步用于即时标红；最终剔除和安全防线仍以服务端为准
const HARD_BLOCKED_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'com', 'scr', 'msi', 'dll', 'ocx', 'cpl', 'sys', 'drv', 'pif',
  'lnk', 'reg', 'app', 'deb', 'rpm', 'bin', 'ps1', 'psm1', 'vbs', 'vbe', 'vb', 'jse',
  'wsf', 'wsh', 'hta', 'msu', 'sh', 'bash', 'zsh', 'fish', 'csh', 'so', 'dylib', 'o',
  'a', 'php', 'php3', 'php4', 'php5', 'phar', 'phtml', 'jsp', 'jspx', 'asp', 'aspx',
  'ashx', 'cer', 'cgi', 'pl', 'pm', 'py', 'pyc', 'pyo', 'rb', 'lua', 'html', 'htm',
  'shtml', 'xhtml', 'js', 'mjs', 'svg', 'xml', 'xsl', 'swf', 'htc', 'wasm', 'class',
  'jar', 'java', 'cs',
]);

const UPLOAD_LIST_FIELDS = new Set([
  'upload.allowed_extensions',
  'upload.allowed_attachment_types',
]);

/** 附件类型规则库分类的中文标题。 */
const CATEGORY_LABELS: Record<string, string> = {
  document: '文档',
  archive: '压缩包',
  media: '音视频',
};

interface SettingControl {
  element: HTMLElement;
  input: HTMLElement;
  error: HTMLElement;
  read: () => AdminSettingPrimitive | undefined;
  validate: () => boolean;
}

let fieldSequence = 0;

export function renderAdminSettings(root: HTMLElement): () => void {
  clear(root);
  const panel = el('section', { class: 'admin-panel', 'aria-label': '站点设置' });
  const intro = el('p', { class: 'muted' },
    '设置按服务端分组展示，保存后立即生效。红色扩展名命中硬黑名单或不受支持，服务端会强制剔除。');
  const cards = el('div', { class: 'admin-cards' });
  const loading = el('div', { class: 'admin-empty' }, '正在读取站点设置…');
  panel.append(intro, loading, cards);
  root.appendChild(panel);

  let settings: AdminSettings = {};
  let disposed = false;
  const dialogClosers = new Set<() => void>();
  const rejectedByGroup = new Map<string, string[]>();
  /** 附件类型规则库清单；为空时附件类型字段退化为纯文本输入。 */
  let attachmentTypes: AdminAttachmentType[] = [];

  function trackedModal(options: ModalOptions): () => void {
    let close: () => void;
    close = openModal({
      ...options,
      onClose: () => {
        dialogClosers.delete(close);
        options.onClose?.();
      },
    });
    dialogClosers.add(close);
    return close;
  }

  async function initialize(): Promise<void> {
    try {
      const [schema, values] = await Promise.all([adminSettingsSchema(), adminSettingsGet()]);
      if (disposed) return;
      settings = values;
      // 附件类型规则库用于渲染多选开关；取不到时退化为纯文本输入，不阻塞设置页。
      try {
        attachmentTypes = await adminAttachmentTypes();
      } catch {
        attachmentTypes = [];
      }
      if (disposed) return;
      loading.remove();
      clear(cards);
      for (const group of schema) {
        const host = el('div');
        cards.appendChild(host);
        renderGroup(host, group);
      }
      if (schema.length === 0) {
        cards.appendChild(el('div', { class: 'admin-empty' }, '服务端尚未提供设置元数据'));
      }
    } catch (error) {
      if (disposed) return;
      loading.textContent = describeAdminError(error);
      toast(describeAdminError(error), 'error');
    }
  }

  function renderGroup(host: HTMLElement, group: AdminSettingsGroupSchema): void {
    clear(host);
    const card = el('article', { class: 'admin-card', 'data-group': group.group });
    const heading = el('div', { class: 'admin-card-head' });
    heading.appendChild(el('h2', {}, group.title));
    card.appendChild(heading);
    const fields = el('div', { class: 'admin-fields' });
    const controls = new Map<string, SettingControl>();
    const generalError = el('p', { class: 'error', role: 'alert' });
    let saveButton: HTMLButtonElement | null = null;
    const markDirty = (): void => {
      if (saveButton) saveButton.disabled = false;
    };
    const groupValues = settings[group.group] ?? {};
    for (const field of group.fields) {
      const control = buildSettingControl(field, groupValues, markDirty, attachmentTypes);
      controls.set(field.key, control);
      fields.appendChild(control.element);
    }
    card.appendChild(fields);

    const rejected = rejectedByGroup.get(group.group) ?? [];
    if (rejected.length > 0) {
      const rejectedBox = el('div', { class: 'admin-rejected', role: 'alert' });
      rejectedBox.appendChild(el('div', {}, '以下扩展名未被保存（硬黑名单或规则库不支持）：'));
      for (const extension of rejected) {
        rejectedBox.appendChild(el('span', { class: 'admin-chip is-blocked' }, extension));
      }
      card.appendChild(rejectedBox);
    }
    card.appendChild(generalError);
    const footer = el('div', { class: 'admin-card-footer' });
    if (group.group === 'mail') {
      const testButton = el('button', { type: 'button' }, '发送测试邮件');
      testButton.addEventListener('click', openMailTestDialog);
      footer.appendChild(testButton);
    }
    if (group.group === 'redis') {
      const testButton = el('button', { type: 'button' }, '测试连接');
      testButton.addEventListener('click', () => {
        void testRedisConnection(controls, testButton, generalError);
      });
      footer.appendChild(testButton);
    }
    const save = el('button', { type: 'button', class: 'primary', disabled: 'disabled' }, '保存本组');
    save.disabled = true;
    saveButton = save;
    save.addEventListener('click', () => {
      void saveGroup(group, controls, generalError, save, host);
    });
    footer.appendChild(save);
    card.appendChild(footer);
    host.appendChild(card);
  }

  async function saveGroup(
    group: AdminSettingsGroupSchema,
    controls: Map<string, SettingControl>,
    generalError: HTMLElement,
    save: HTMLButtonElement,
    host: HTMLElement,
  ): Promise<void> {
    generalError.textContent = '';
    let valid = true;
    for (const control of controls.values()) {
      if (!control.validate()) valid = false;
    }
    if (!valid) {
      generalError.textContent = '请修正标红字段后再保存';
      return;
    }
    const patch: AdminSettingsGroup = {};
    for (const [key, control] of controls) {
      const value = control.read();
      if (value !== undefined) patch[key] = value;
    }
    if (Object.keys(patch).length === 0) {
      generalError.textContent = '没有需要保存的字段';
      return;
    }
    const dangerousCleanup = group.group === 'trash' || group.group === 'file';
    const confirmed = await confirmAdminAction({
      title: `保存${group.title}`,
      message: `确定保存“${group.title}”分组并立即生效吗？${dangerousCleanup ? '保留期设置可能触发不可逆的自动清理。' : ''}`,
      confirmText: '确认保存',
      danger: dangerousCleanup,
    });
    if (!confirmed || disposed) return;
    save.disabled = true;
    save.textContent = '保存中…';
    try {
      const result = await adminSettingsUpdate({ [group.group]: patch });
      if (disposed) return;
      settings = result.settings;
      rejectedByGroup.set(group.group, result.rejected_extensions);
      toast(
        result.rejected_extensions.length > 0
          ? `设置已保存，${result.rejected_extensions.length} 个扩展名被服务端剔除`
          : `${group.title}已保存并即时生效`,
        result.rejected_extensions.length > 0 ? 'info' : 'success',
      );
      renderGroup(host, group);
    } catch (error) {
      if (disposed) return;
      applyFieldErrors(error, controls, generalError);
      save.disabled = false;
      save.textContent = '保存本组';
    }
  }

  function openMailTestDialog(): void {
    const content = el('div', { class: 'admin-dialog-form' });
    content.appendChild(el('p', { class: 'muted' }, '将使用服务端当前已保存的 SMTP 配置发送一封真实测试邮件。'));
    const label = el('label', {}, '收件邮箱');
    const input = el('input', { type: 'email', autocomplete: 'off', placeholder: 'you@example.com' });
    label.appendChild(input);
    const errorBox = el('p', { class: 'error', role: 'alert' });
    content.append(label, errorBox);
    const footer = el('div', { class: 'admin-modal-actions' });
    const cancel = el('button', { type: 'button' }, '取消');
    const send = el('button', { type: 'button', class: 'primary' }, '发送测试邮件');
    footer.append(cancel, send);
    const close = trackedModal({ title: 'SMTP 测试发信', content, footer });
    cancel.addEventListener('click', close);
    send.addEventListener('click', () => {
      void (async () => {
        const to = input.value.trim();
        if (!validAdminEmail(to)) {
          errorBox.textContent = '请输入合法的收件邮箱';
          return;
        }
        const confirmed = await confirmAdminAction({
          title: '确认发送测试邮件',
          message: `确定使用已保存的 SMTP 配置向 ${to} 发送一封真实邮件吗？未保存的表单修改不会生效。`,
          confirmText: '确认发送',
          danger: false,
        });
        if (!confirmed || disposed) return;
        send.disabled = true;
        try {
          await adminMailTest(to);
          close();
          toast(`测试邮件已提交发送至 ${to}`, 'success');
        } catch (error) {
          errorBox.textContent = describeAdminError(error);
          send.disabled = false;
        }
      })();
    });
    input.focus();
  }

  /** 测试 Redis 连通性；按当前表单草稿合成目标配置，未保存的修改也参与本次测试。 */
  async function testRedisConnection(
    controls: Map<string, SettingControl>,
    button: HTMLButtonElement,
    errorBox: HTMLElement,
  ): Promise<void> {
    errorBox.textContent = '';
    let valid = true;
    for (const control of controls.values()) {
      if (!control.validate()) valid = false;
    }
    if (!valid) {
      errorBox.textContent = '请修正标红字段后再测试';
      return;
    }
    const draft = new Map<string, AdminSettingPrimitive | undefined>();
    for (const [key, control] of controls) draft.set(key, control.read());
    const addr = String(draft.get('redis.addr') ?? '').trim();
    if (!addr) {
      errorBox.textContent = '请先填写 Redis 地址';
      return;
    }
    const rawDb = draft.get('redis.db');
    const db = rawDb === undefined ? undefined : Number(rawDb);
    const rawEnabled = draft.get('redis.enabled');
    const request: AdminRedisTestRequest = {
      addr,
      username: String(draft.get('redis.username') ?? '').trim(),
      db,
      enabled: rawEnabled === undefined ? undefined : Boolean(rawEnabled),
    };
    // 口令留空表示沿用已保存口令，不参与本次测试。
    const password = draft.get('redis.password');
    if (typeof password === 'string' && password.length > 0) request.password = password;

    button.disabled = true;
    const originalText = button.textContent;
    button.textContent = '测试中…';
    try {
      await adminRedisTest(request);
      toast('Redis 连接正常', 'success');
    } catch (error) {
      errorBox.textContent = describeAdminError(error);
    } finally {
      button.disabled = false;
      button.textContent = originalText;
    }
  }

  void initialize();
  return () => {
    disposed = true;
    for (const close of Array.from(dialogClosers)) close();
    clear(root);
  };
}

function buildSettingControl(
  field: AdminSettingField,
  groupValues: AdminSettingsGroup,
  onChange: () => void,
  attachmentTypes: AdminAttachmentType[],
): SettingControl {
  const row = el('div', { class: 'admin-field' });
  const id = `admin-setting-${fieldSequence += 1}`;
  const label = el('label', { class: 'admin-field-label', for: id }, field.label);
  const controlBox = el('div', { class: 'admin-field-control' });
  const error = el('p', { class: 'admin-field-error', role: 'alert' });
  row.append(label, controlBox);
  const value = groupValues[field.key];

  if (UPLOAD_LIST_FIELDS.has(field.key)) {
    const control = buildExtensionControl(field, value, id, error, onChange, attachmentTypes);
    controlBox.append(control.input, buildListHint(field.key), error);
    return { ...control, element: row, error };
  }

  if (field.type === 'bool') {
    const input = el('input', { id, type: 'checkbox' });
    input.checked = value === true;
    input.addEventListener('change', onChange);
    const switchLabel = el('label', { class: 'admin-switch', for: id });
    switchLabel.append(input, el('span', {}, input.checked ? '已启用' : '已关闭'));
    input.addEventListener('change', () => {
      const text = switchLabel.querySelector('span');
      if (text) text.textContent = input.checked ? '已启用' : '已关闭';
    });
    controlBox.append(switchLabel, error);
    return {
      element: row,
      input,
      error,
      read: () => input.checked,
      validate: () => true,
    };
  }

  if (field.type === 'enum') {
    const input = el('select', { id });
    for (const optionValue of field.enum ?? []) {
      input.appendChild(el('option', { value: optionValue }, optionValue));
    }
    input.value = String(value ?? field.default);
    input.addEventListener('change', onChange);
    controlBox.append(input, error);
    return {
      element: row,
      input,
      error,
      read: () => input.value,
      validate: () => {
        const valid = (field.enum ?? []).includes(input.value);
        error.textContent = valid ? '' : '请选择枚举范围内的值';
        return valid;
      },
    };
  }

  if (field.type === 'int' || field.type === 'int64') {
    const input = el('input', {
      id,
      type: 'number',
      step: '1',
      min: String(field.min || 0),
      value: String(value ?? field.default),
    });
    if (field.max > 0 && Number.isSafeInteger(field.max)) input.max = String(field.max);
    const hint = numericHint(field);
    input.addEventListener('input', () => {
      error.textContent = '';
      onChange();
    });
    input.addEventListener('blur', () => validate());
    const validate = (): boolean => {
      const number = Number(input.value);
      const min = field.min || 0;
      const hasHardMax = field.max > 0 && Number.isSafeInteger(field.max);
      const valid = input.value.trim().length > 0
        && Number.isSafeInteger(number)
        && number >= min
        && (!hasHardMax || number <= field.max);
      error.textContent = valid
        ? ''
        : hasHardMax
          ? `必须是 ${min} 到 ${field.max} 之间的整数`
          : `必须是不小于 ${min} 的安全整数`;
      input.classList.toggle('admin-danger-text', !valid);
      return valid;
    };
    controlBox.append(input);
    if (hint) controlBox.appendChild(el('p', { class: 'admin-hint' }, hint));
    controlBox.appendChild(error);
    return { element: row, input, error, read: () => Number(input.value), validate };
  }

  const input = el('input', {
    id,
    type: field.sensitive ? 'password' : 'text',
    value: field.sensitive ? '' : String(value ?? ''),
    autocomplete: field.sensitive ? 'new-password' : 'off',
  });
  if (field.sensitive) {
    input.placeholder = groupValues.has_password === true
      ? '已设置，留空表示不修改'
      : '未设置，留空表示不修改';
  }
  input.addEventListener('input', () => {
    error.textContent = '';
    onChange();
  });
  controlBox.append(input);
  if (field.sensitive) {
    controlBox.appendChild(el('p', { class: 'admin-hint' }, '敏感值不回显；留空不修改，如需清空请按服务端规则处理。'));
  }
  controlBox.appendChild(error);
  return {
    element: row,
    input,
    error,
    read: () => field.sensitive && input.value === '' ? undefined : input.value,
    validate: () => true,
  };
}

function buildExtensionControl(
  field: AdminSettingField,
  value: AdminSettingPrimitive | undefined,
  id: string,
  error: HTMLElement,
  onChange: () => void,
  attachmentTypes: AdminAttachmentType[],
): Pick<SettingControl, 'input' | 'read' | 'validate'> {
  const box = el('div', { class: 'admin-chip-box' });
  const input = el('input', {
    id,
    type: 'text',
    placeholder: '输入扩展名后按回车，如 webp',
    'aria-label': `${field.label}输入框`,
  });
  let extensions = parseExtensions(value);
  // 复选框同步钩子；规则库多选开关建好后挂上，文本框增删时同步其勾选态。
  let syncPicker: (() => void) | null = null;

  const render = (): void => {
    box.querySelectorAll('.admin-chip').forEach((chip) => chip.remove());
    for (const extension of extensions) {
      const blocked = HARD_BLOCKED_EXTENSIONS.has(extension);
      const chip = el('span', {
        class: `admin-chip${blocked ? ' is-blocked' : ''}`,
        title: blocked ? '命中服务端硬黑名单，保存时将被剔除' : '白名单扩展名',
      });
      chip.appendChild(document.createTextNode(extension));
      const remove = el('button', { type: 'button', 'aria-label': `移除 ${extension}` }, '×');
      remove.addEventListener('click', () => {
        extensions = extensions.filter((item) => item !== extension);
        render();
        onChange();
      });
      chip.appendChild(remove);
      box.insertBefore(chip, input);
    }
    syncPicker?.();
  };
  const addInput = (): void => {
    const incoming = input.value.split(/[,，\n]/).map(normalizeExtension).filter(Boolean);
    if (incoming.length === 0) return;
    extensions = Array.from(new Set([...extensions, ...incoming]));
    input.value = '';
    error.textContent = '';
    render();
    onChange();
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
      event.preventDefault();
      addInput();
    }
  });
  input.addEventListener('blur', addInput);
  box.appendChild(input);

  const wrapper = el('div', { class: 'admin-extension-control' });
  wrapper.appendChild(box);

  // 附件类型字段额外提供规则库多选开关，勾选即加入白名单。
  if (field.key === 'upload.allowed_attachment_types') {
    const picker = buildAttachmentTypePicker(attachmentTypes, extensions, (extension) => {
      if (!extensions.includes(extension)) {
        extensions = [...extensions, extension];
        render();
        onChange();
      }
    });
    if (picker) {
      wrapper.appendChild(picker.element);
      syncPicker = () => picker.sync(extensions);
    }
  }

  render();

  return {
    input: wrapper,
    read: () => extensions.join(','),
    validate: () => true,
  };
}

/**
 * 附件类型规则库多选开关。
 *
 * 规则库来自服务端 GET /admin/attachment-types，是附件类型的权威来源；
 * 已有白名单中的类型默认勾选，勾选后并入白名单，管理员仍可用文本框补充库外类型。
 */
function buildAttachmentTypePicker(
  types: AdminAttachmentType[],
  selected: string[],
  onToggle: (extension: string) => void,
): { element: HTMLElement; sync: (selected: string[]) => void } | null {
  if (types.length === 0) return null;

  const container = el('div', { class: 'admin-type-picker' });
  const groups = new Map<string, AdminAttachmentType[]>();
  for (const type of types) {
    const bucket = groups.get(type.category) ?? [];
    bucket.push(type);
    groups.set(type.category, bucket);
  }

  // 记录每个扩展名对应的复选框，便于与文本框里的白名单保持同步。
  const checkboxes = new Map<string, HTMLInputElement>();
  for (const [category, items] of groups) {
    const groupBox = el('div', { class: 'admin-type-group' });
    groupBox.appendChild(el('div', { class: 'admin-type-group-title' }, CATEGORY_LABELS[category] ?? category));
    const list = el('div', { class: 'admin-type-list' });
    for (const item of items) {
      const extension = normalizeExtension(item.ext);
      const checkbox = el('input', { type: 'checkbox' });
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) onToggle(extension);
      });
      const label = el('label', { class: 'admin-type-item' });
      label.append(checkbox, el('span', { class: 'admin-type-ext' }, extension), el('span', { class: 'admin-type-label' }, item.label));
      list.appendChild(label);
      checkboxes.set(extension, checkbox);
    }
    groupBox.appendChild(list);
    container.appendChild(groupBox);
  }

  const sync = (current: string[]): void => {
    const active = new Set(current.map(normalizeExtension));
    for (const [extension, checkbox] of checkboxes) {
      checkbox.checked = active.has(extension);
    }
  };
  sync(selected);
  return { element: container, sync };
}

function parseExtensions(value: AdminSettingPrimitive | undefined): string[] {
  const raw = typeof value === 'string' ? value : '';
  return Array.from(new Set(raw.split(',').map(normalizeExtension).filter(Boolean)));
}

function normalizeExtension(raw: string): string {
  return raw.trim().replace(/^\.+/, '').toLowerCase();
}

function buildListHint(key: string): HTMLElement {
  const text = key === 'upload.allowed_extensions'
    ? '图片/头像扩展名白名单；红色项为硬黑名单，服务端保存时强制剔除。'
    : '附件类型白名单；红色项为硬黑名单，不受规则库支持的类型也会在保存后标红。';
  return el('p', { class: 'admin-hint' }, text);
}

function numericHint(field: AdminSettingField): string {
  const hints: string[] = [];
  if (field.suggest_min !== 0 || field.suggest_max !== 0) {
    hints.push(`建议范围 ${field.suggest_min} 到 ${field.suggest_max}`);
  }
  if (field.key.startsWith('auth.')) hints.push('0 表示永不过期');
  else if (field.key.endsWith('retention_days')) hints.push('0 表示永久保留，不自动清理');
  else if (field.max === 0) hints.push('0 通常表示不设限，以字段业务语义为准');
  return hints.join('；');
}

function applyFieldErrors(
  error: unknown,
  controls: Map<string, SettingControl>,
  generalError: HTMLElement,
): void {
  let applied = false;
  if (error && typeof error === 'object') {
    const fields = (error as Partial<ClientError>).fields;
    if (fields) {
      for (const [key, message] of Object.entries(fields)) {
        const control = controls.get(key);
        if (control) {
          control.error.textContent = String(message);
          control.input.classList.add('admin-danger-text');
          applied = true;
        }
      }
    }
  }
  generalError.textContent = describeAdminError(error);
  if (!applied) generalError.textContent += '（请检查本组输入）';
}

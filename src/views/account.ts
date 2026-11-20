// 账号设置：资料、邮箱、设备、密码、TOTP 与物理注销

import { clear, el } from '../core/dom';
import { openConfirm } from '../components/modal';
import { toast } from '../components/toast';
import { drawQRCode } from '../components/qr';
import { createAppShell, sharedUserMenuItems } from '../components/app-shell';
import { icon } from '../components/icons';
import { navigate } from '../router';
import {
  accountProfile,
  accountUpdateUsername,
  accountUploadAvatar,
  accountClearAvatar,
  accountChangePassword,
  accountResendVerification,
  accountChangeEmail,
  accountConfirmEmailChange,
  accountDevices,
  accountRevokeDevice,
  accountLogoutAll,
  accountDelete,
  type AccountProfile,
  type AccountActionResult,
  type DeviceInfo,
} from '../ipc/account';
import { totpStatus, totpEnable, totpConfirm, totpDisable, type TotpStatus } from '../ipc/auth';
import type { ClientError } from '../ipc/client';

export interface AccountViewOptions {
  onBack(): void;
  onSessionInvalid(deleted: boolean): void;
  onProfileUpdated(profile: AccountProfile): void;
  onError(error: unknown): void;
}

export function renderAccount(root: HTMLElement, options: AccountViewOptions): () => void {
  clear(root);
  let destroyed = false;
  let resendTimer: number | undefined;
  let profile: AccountProfile | null = null;

  const page = el('div', { class: 'settings-page account-page' });
  const errorBox = el('p', { class: 'error settings-error', role: 'alert' });
  const content = el('div', { class: 'settings-content' });

  // 二级导航：账号与安全是独立入口，偏好分组保持可达
  const nav = el('aside', { class: 'app-secondary-nav', 'aria-label': '设置导航' });
  const navPref = el('section', { class: 'nav-section' });
  navPref.appendChild(el('div', { class: 'nav-section-head' }, '个人偏好'));
  const navItem = (label: string, active: boolean, path: string, iconName: string): HTMLElement => {
    const item = el('button', { class: `nav-item${active ? ' active' : ''}`, type: 'button' });
    item.appendChild(icon(iconName, 17));
    item.appendChild(el('span', { class: 'nav-item-label' }, label));
    item.addEventListener('click', () => navigate(path));
    return item;
  };
  navPref.append(
    navItem('通用偏好', false, '/preferences', 'settings'),
    navItem('编辑器偏好', false, '/preferences-editor', 'edit'),
    navItem('桌面与同步', false, '/desktop', 'monitor'),
  );
  nav.appendChild(navPref);
  const navAccount = el('section', { class: 'nav-section' });
  navAccount.appendChild(el('div', { class: 'nav-section-head' }, '账号'));
  navAccount.appendChild(navItem('账号与安全', true, '/account', 'shield'));
  nav.appendChild(navAccount);

  const shell = createAppShell({
    active: 'account',
    title: '账号与安全',
    subtitle: '资料 · 邮箱 · 密码 · 双重验证 · 设备',
    nav,
    mainClass: 'app-main-subtle',
    onNavigate: (path) => navigate(path),
    userMenuItems: sharedUserMenuItems(),
  });
  const container = el('div', { class: 'page-container' });
  container.append(errorBox, content);
  shell.main.appendChild(container);
  page.appendChild(shell.element);
  root.appendChild(page);

  const showError = (error: unknown): void => {
    const client = error as ClientError;
    errorBox.textContent = client?.message || '操作失败，请稍后重试';
    options.onError(error);
  };
  const clearError = (): void => {
    errorBox.textContent = '';
  };
  const sessionInvalid = (result: AccountActionResult): void => {
    if (!destroyed && result.relogin_required) options.onSessionInvalid(result.deleted);
  };

  const profileSection = settingSection('个人资料', '头像、昵称、邮箱和存储用量');
  const passwordSection = settingSection('登录密码', '修改密码后，所有设备都需要重新登录');
  const emailSection = settingSection('邮箱管理', '验证邮箱或设置待确认的新邮箱');
  const totpSection = settingSection('双重验证', '使用验证器动态码保护登录');
  const deviceSection = settingSection('登录设备', '吊销不再使用的设备或退出全部设备');
  const dangerSection = settingSection('危险操作', '物理删除账号及其全部数据');
  content.append(profileSection, emailSection, passwordSection, totpSection, deviceSection, dangerSection);

  async function loadProfile(): Promise<void> {
    try {
      profile = await accountProfile();
      if (destroyed) return;
      renderProfile();
      renderEmail();
      options.onProfileUpdated(profile);
    } catch (error) {
      if (!destroyed) showError(error);
    }
  }

  function renderProfile(): void {
    if (!profile) return;
    clear(profileSection.body);
    const summary = el('div', { class: 'account-profile-summary' });
    const avatar = el('div', { class: 'account-avatar' });
    if (profile.avatar_url) {
      const image = el('img', { src: profile.avatar_url, alt: '当前头像' });
      avatar.appendChild(image);
    } else {
      avatar.textContent = profile.username.trim().charAt(0).toUpperCase() || 'L';
    }
    const identity = el('div', { class: 'account-identity' });
    identity.append(
      el('strong', {}, profile.username),
      el('span', { class: 'muted' }, profile.email),
    );
    summary.append(avatar, identity);

    const quota = Math.max(0, profile.storage_quota);
    const used = Math.max(0, profile.storage_used);
    const usage = el('div', { class: 'account-usage' });
    const meter = el('progress', {
      max: String(Math.max(quota, 1)),
      value: String(Math.min(used, Math.max(quota, 1))),
    });
    usage.append(
      el('div', { class: 'account-usage-label' },
        `存储用量 ${formatBytes(used)} / ${quota > 0 ? formatBytes(quota) : '不限'}`),
      meter,
    );

    const nameInput = input('text', '输入昵称', profile.username);
    const saveName = el('button', { class: 'primary', type: 'button' }, '保存昵称');
    saveName.addEventListener('click', () => void run(saveName, async () => {
      profile = await accountUpdateUsername(nameInput.value);
      renderProfile();
      options.onProfileUpdated(profile);
      toast('昵称已更新', 'success');
    }));
    const nameForm = inlineForm('昵称', nameInput, saveName);

    const avatarActions = el('div', { class: 'account-avatar-actions' });
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/gif,image/webp' });
    const upload = el('button', { type: 'button' }, '上传头像');
    upload.addEventListener('click', () => {
      const selected = file.files?.[0];
      if (!selected) {
        toast('请先选择头像图片', 'error');
        return;
      }
      void run(upload, async () => {
        profile = await accountUploadAvatar(selected);
        renderProfile();
        options.onProfileUpdated(profile);
        toast('头像已更新', 'success');
      });
    });
    const clearAvatar = el('button', { type: 'button' }, '移除头像');
    clearAvatar.disabled = !profile.avatar_url;
    clearAvatar.addEventListener('click', () => void run(clearAvatar, async () => {
      profile = await accountClearAvatar();
      renderProfile();
      options.onProfileUpdated(profile);
    }));
    avatarActions.append(file, upload, clearAvatar);
    profileSection.body.append(summary, usage, nameForm, avatarActions);
  }

  function renderEmail(): void {
    if (!profile) return;
    clear(emailSection.body);
    const state = el('p', {
      class: profile.email_verified ? 'status' : 'account-email-warning',
    }, profile.email_verified ? `已验证：${profile.email}` : `邮箱尚未验证：${profile.email}`);
    emailSection.body.appendChild(state);
    if (profile.pending_email) {
      emailSection.body.appendChild(el('p', { class: 'account-email-warning' },
        `等待确认的新邮箱：${profile.pending_email}，确认前原邮箱继续有效。`));
    }
    if (!profile.email_verified) {
      const resend = el('button', { type: 'button' }, '重发验证邮件');
      resend.addEventListener('click', () => void run(resend, async () => {
        await accountResendVerification();
        toast('验证邮件已发送', 'success');
        startResendCountdown(resend, 60);
      }));
      emailSection.body.appendChild(resend);
    }

    const newEmail = input('email', '新邮箱');
    const password = input('password', '当前密码');
    const submit = el('button', { type: 'button' }, '发送换绑确认邮件');
    submit.addEventListener('click', () => void run(submit, async () => {
      await accountChangeEmail(newEmail.value.trim(), password.value);
      password.value = '';
      toast('确认邮件已发送，新邮箱尚未生效', 'success');
      await loadProfile();
    }));
    emailSection.body.appendChild(stackedForm([
      labeled('新邮箱', newEmail),
      labeled('当前密码', password),
      submit,
    ]));

    const token = input('text', '邮件中的换绑确认令牌');
    const confirm = el('button', { type: 'button' }, '确认换绑邮箱');
    confirm.addEventListener('click', () => void run(confirm, async () => {
      const result = await accountConfirmEmailChange(token.value.trim());
      sessionInvalid(result);
    }));
    const confirmDetails = el('details', { class: 'account-email-confirm' });
    confirmDetails.append(
      el('summary', {}, '已有换绑确认令牌'),
      stackedForm([token, confirm]),
    );
    emailSection.body.appendChild(confirmDetails);
  }

  function startResendCountdown(button: HTMLButtonElement, seconds: number): void {
    window.clearInterval(resendTimer);
    let remaining = seconds;
    button.disabled = true;
    button.textContent = `重新发送（${remaining}s）`;
    resendTimer = window.setInterval(() => {
      remaining -= 1;
      if (destroyed || remaining <= 0) {
        window.clearInterval(resendTimer);
        if (!destroyed) {
          button.disabled = false;
          button.textContent = '重发验证邮件';
        }
        return;
      }
      button.textContent = `重新发送（${remaining}s）`;
    }, 1000);
  }

  const oldPassword = input('password', '当前密码');
  const newPassword = input('password', '新密码（至少 8 位）');
  const repeatPassword = input('password', '再次输入新密码');
  const changePassword = el('button', { class: 'primary', type: 'button' }, '修改密码');
  changePassword.addEventListener('click', () => {
    if (newPassword.value !== repeatPassword.value) {
      errorBox.textContent = '两次输入的新密码不一致';
      return;
    }
    void run(changePassword, async () => {
      const result = await accountChangePassword(oldPassword.value, newPassword.value);
      sessionInvalid(result);
    });
  });
  passwordSection.body.appendChild(stackedForm([
    labeled('当前密码', oldPassword),
    labeled('新密码', newPassword),
    labeled('确认新密码', repeatPassword),
    changePassword,
  ]));

  async function loadTotp(): Promise<void> {
    try {
      const status = await totpStatus();
      if (!destroyed) renderTotp(status);
    } catch (error) {
      if (!destroyed) showError(error);
    }
  }

  function renderTotp(status: TotpStatus): void {
    clear(totpSection.body);
    if (status.enabled) {
      totpSection.body.appendChild(el('p', { class: 'status' },
        `双重验证已启用，剩余 ${status.recovery_remaining} 个恢复码。`));
      const password = input('password', '当前密码（二选一）');
      const code = input('text', '或 6 位动态码');
      const disable = el('button', { class: 'danger-outline', type: 'button' }, '关闭双重验证');
      disable.addEventListener('click', () => void run(disable, async () => {
        await totpDisable({ password: password.value || undefined, totp_code: code.value.trim() || undefined });
        toast('双重验证已关闭', 'success');
        await loadTotp();
      }));
      totpSection.body.appendChild(stackedForm([password, code, disable]));
      return;
    }
    if (status.configured) {
      totpSection.body.appendChild(el('p', { class: 'account-email-warning' }, '上次绑定尚未确认，可重新生成二维码。'));
    }
    const begin = el('button', { class: 'primary', type: 'button' }, '设置双重验证');
    begin.addEventListener('click', () => void run(begin, async () => {
      const setup = await totpEnable();
      renderTotpSetup(setup.secret, setup.otpauth_uri);
    }));
    totpSection.body.appendChild(begin);
  }

  function renderTotpSetup(secret: string, otpauthUri: string): void {
    clear(totpSection.body);
    const canvas = el('canvas', { class: 'totp-qr' });
    const code = input('text', '输入验证器中的 6 位动态码');
    code.inputMode = 'numeric';
    code.maxLength = 6;
    const confirm = el('button', { class: 'primary', type: 'button' }, '确认启用');
    const copy = el('button', { type: 'button' }, '复制密钥');
    copy.addEventListener('click', () => void navigator.clipboard.writeText(secret)
      .then(() => toast('密钥已复制', 'success'))
      .catch(showError));
    confirm.addEventListener('click', () => {
      if (!/^\d{6}$/.test(code.value.trim())) {
        errorBox.textContent = '请输入 6 位数字动态码';
        return;
      }
      void run(confirm, async () => {
        const result = await totpConfirm(code.value.trim());
        renderRecoveryCodes(result.recovery_codes, result.relogin_required);
      });
    });
    totpSection.body.append(
      el('p', {}, '1. 使用验证器扫描二维码，或手动输入密钥'),
      canvas,
      (() => {
        const row = el('div', { class: 'totp-secret' });
        row.append(el('code', {}, secret), copy);
        return row;
      })(),
      el('p', {}, '2. 输入动态码完成绑定'),
      stackedForm([code, confirm]),
    );
    try {
      drawQRCode(canvas, otpauthUri);
    } catch (error) {
      showError(error);
    }
  }

  function renderRecoveryCodes(codes: string[], reloginRequired: boolean): void {
    clear(totpSection.body);
    const warning = el('p', { class: 'account-delete-warning' },
      '恢复码只显示这一次。每个恢复码只能使用一次，请立即保存。');
    const grid = el('div', { class: 'totp-recovery-grid' });
    for (const code of codes) grid.appendChild(el('code', {}, code));
    const copy = el('button', { type: 'button' }, '复制全部恢复码');
    copy.addEventListener('click', () => void navigator.clipboard.writeText(codes.join('\n'))
      .then(() => toast('恢复码已复制', 'success'))
      .catch(showError));
    const done = el('button', { class: 'primary', type: 'button' },
      reloginRequired ? '保存完成，重新登录' : '保存完成');
    done.addEventListener('click', () => {
      if (reloginRequired) options.onSessionInvalid(false);
      else void loadTotp();
    });
    totpSection.body.append(warning, grid, copy, done);
  }

  async function loadDevices(): Promise<void> {
    try {
      const devices = await accountDevices();
      if (!destroyed) renderDevices(devices);
    } catch (error) {
      if (!destroyed) showError(error);
    }
  }

  function renderDevices(devices: DeviceInfo[]): void {
    clear(deviceSection.body);
    const list = el('div', { class: 'device-list' });
    for (const device of devices) {
      const row = el('article', { class: 'device-row' });
      const info = el('div', { class: 'device-info' });
      info.append(
        el('strong', {}, `${device.device_name || '未知设备'}${device.current ? '（当前设备）' : ''}`),
        el('span', {}, `${device.ip || '未知 IP'} · ${formatTime(device.last_used_at)}`),
        el('small', { class: 'muted' }, device.user_agent || '未知客户端'),
      );
      const revoke = el('button', { class: 'danger-outline', type: 'button' }, '吊销');
      revoke.addEventListener('click', () => openConfirm({
        title: '吊销设备',
        message: `确定吊销“${device.device_name || device.device_id}”的登录令牌吗？`,
        confirmText: '吊销设备',
        danger: true,
        onConfirm: () => void (async () => {
          try {
            const result = await accountRevokeDevice(device.device_id, device.current);
            if (result.relogin_required) sessionInvalid(result);
            else await loadDevices();
          } catch (error) {
            showError(error);
          }
        })(),
      }));
      row.append(info, revoke);
      list.appendChild(row);
    }
    if (devices.length === 0) list.appendChild(el('p', { class: 'muted' }, '暂无有效设备'));
    const logoutAll = el('button', { class: 'danger-outline', type: 'button' }, '退出全部设备');
    logoutAll.addEventListener('click', () => openConfirm({
      title: '退出全部设备',
      message: '将吊销当前账号所有设备的登录令牌，离线笔记会保留。',
      confirmText: '全部退出',
      danger: true,
      onConfirm: () => void (async () => {
        try {
          sessionInvalid(await accountLogoutAll());
        } catch (error) {
          showError(error);
        }
      })(),
    }));
    deviceSection.body.append(list, logoutAll);
  }

  const deletePassword = input('password', '当前密码');
  const deleteConfirmation = input('text', '输入“注销账号”以确认');
  const deleteButton = el('button', { class: 'danger-outline', type: 'button' }, '永久注销账号');
  deleteButton.addEventListener('click', () => {
    if (!deletePassword.value || deleteConfirmation.value !== '注销账号') {
      errorBox.textContent = '请输入当前密码和“注销账号”确认文字';
      return;
    }
    openConfirm({
      title: '永久物理删除账号',
      message: '账号、全部笔记、附件和分享将立即物理删除，无法恢复。此操作不是移入回收站。',
      confirmText: '永久删除全部数据',
      danger: true,
      onConfirm: () => void (async () => {
        try {
          const result = await accountDelete(deletePassword.value, deleteConfirmation.value);
          sessionInvalid(result);
        } catch (error) {
          showError(error);
        }
      })(),
    });
  });
  dangerSection.body.append(
    el('p', { class: 'account-delete-warning' }, '注销会立即物理删除账号及全部数据，无法恢复。'),
    stackedForm([deletePassword, deleteConfirmation, deleteButton]),
  );

  async function run(button: HTMLButtonElement, action: () => Promise<void>): Promise<void> {
    if (destroyed || button.disabled) return;
    button.disabled = true;
    clearError();
    try {
      await action();
    } catch (error) {
      if (!destroyed) showError(error);
    } finally {
      if (!destroyed) button.disabled = false;
    }
  }

  void loadProfile();
  void loadTotp();
  void loadDevices();

  return () => {
    destroyed = true;
    window.clearInterval(resendTimer);
  };
}

function settingSection(title: string, description: string): HTMLElement & { body: HTMLElement } {
  const section = el('section', { class: 'settings-card' }) as HTMLElement & { body: HTMLElement };
  const head = el('div', { class: 'settings-card-head' });
  head.append(el('h2', {}, title), el('p', { class: 'muted' }, description));
  section.body = el('div', { class: 'settings-card-body' });
  section.append(head, section.body);
  return section;
}

function input(type: string, placeholder: string, value = ''): HTMLInputElement {
  const field = el('input', { class: 'input', type, placeholder });
  field.value = value;
  return field;
}

function labeled(label: string, field: HTMLElement): HTMLElement {
  const wrapper = el('label', { class: 'form-label' });
  wrapper.append(document.createTextNode(label), field);
  return wrapper;
}

function stackedForm(children: Array<HTMLElement | string>): HTMLElement {
  const form = el('div', { class: 'settings-form' });
  for (const child of children) {
    form.append(child);
  }
  return form;
}

function inlineForm(label: string, field: HTMLElement, action: HTMLElement): HTMLElement {
  const row = el('div', { class: 'settings-inline-form' });
  row.append(labeled(label, field), action);
  return row;
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / (1024 ** index)).toFixed(index > 1 ? 1 : 0)} ${units[index]}`;
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '时间未知' : date.toLocaleString('zh-CN', { hour12: false });
}

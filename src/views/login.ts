// 登录视图：登录 / 注册 / 找回密码 三 Tab 切换，含图形验证码与 TOTP 双重验证
// 字段级错误内联展示；CAPTCHA_REQUIRED 时加载验证码图片；TOTP 按账号预探测展开动态码输入；不存储令牌

import type { SessionInfo } from '../ipc/session';
import { configureServer } from '../ipc/session';
import { setSession } from '../router';
import {
  login,
  register,
  forgotPassword,
  resetPassword,
  getCaptcha,
  checkServer,
  totpProbe,
  type CaptchaData,
} from '../ipc/auth';
import { errorText } from '../core/messages';
import { el, clear } from '../core/dom';
import { setTheme } from '../core/theme';
import { openConfirm } from '../components/modal';
import { icon } from '../components/icons';

/** 表单字段标签 */
function field(label: string, input: HTMLElement): HTMLElement {
  const wrap = el('div', { class: 'field' });
  wrap.append(el('label', { class: 'field-label' }, label), input);
  return wrap;
}

/** 文本/密码输入 */
function inputEl(type: string, placeholder: string): HTMLInputElement {
  const input = el('input', { type, placeholder, spellcheck: 'false' });
  input.autocomplete = 'off';
  return input;
}

/** 行内错误文案 */
function fieldError(): HTMLElement {
  return el('div', { class: 'field-error' });
}

/** 渲染登录视图到 root；serverUnconfigured 为 true 时先渲染服务器配置向导 */
export function renderLogin(root: HTMLElement, session: SessionInfo): void {
  clear(root);

  const card = el('div', { class: 'auth auth-page' });
  const main = el('main', { class: 'auth-form-pane' });
  const box = el('div', { class: 'auth-box' });
  const heading = el('h2', {}, session.server_url ? '欢迎回来' : '连接 Leonote');
  const subtitle = el('p', {}, session.server_url
    ? '登录你的 Leonote 账号继续记录'
    : `服务器：${session.server_url || '未配置'}`);

  const header = el('div', { class: 'auth-box-header' });
  header.append(heading, subtitle);
  box.appendChild(header);
  main.append(authThemeControls(), box);
  card.append(authAside(), main);

  // 服务器未配置：先展示配置表单
  if (!session.server_url) {
    box.append(renderServerSetup(root));
    root.appendChild(card);
    return;
  }

  // Tab 栏
  const tabs = el('div', { class: 'auth-tabs', role: 'tablist' });
  const tabLogin = el('button', { class: 'auth-tab active', role: 'tab' }, '登录');
  const tabRegister = el('button', { class: 'auth-tab', role: 'tab' }, '注册');
  const tabForgot = el('button', { class: 'auth-tab', role: 'tab' }, '找回密码');
  tabs.append(tabLogin, tabRegister, tabForgot);
  box.append(tabs);

  const panel = el('div');
  box.append(panel);

  const switchTab = (
    active: HTMLElement,
    title: string,
    description: string,
    renderPanel: () => HTMLElement,
  ): void => {
    for (const t of [tabLogin, tabRegister, tabForgot]) {
      t.classList.remove('active');
      t.setAttribute('aria-selected', 'false');
    }
    active.classList.add('active');
    active.setAttribute('aria-selected', 'true');
    heading.textContent = title;
    subtitle.textContent = description;
    clear(panel);
    panel.appendChild(renderPanel());
  };

  tabLogin.addEventListener('click', () => switchTab(
    tabLogin, '欢迎回来', '登录你的 Leonote 账号继续记录', () => loginForm(),
  ));
  tabRegister.addEventListener('click', () => switchTab(
    tabRegister, '创建账号', '注册后即可在多端同步你的笔记', () => registerForm(),
  ));
  tabForgot.addEventListener('click', () => switchTab(
    tabForgot, '找回密码', '填写注册邮箱，获取一次性重置链接', () => forgotForm(() => tabLogin.click()),
  ));

  // 默认渲染登录面板
  tabLogin.setAttribute('aria-selected', 'true');
  panel.appendChild(loginForm());

  root.appendChild(card);
}

/** 登录页品牌侧栏：只承载产品信息与卖点，不包含任何模拟操作。 */
function authAside(): HTMLElement {
  const aside = el('aside', { class: 'auth-brand-pane' });
  const brand = el('div', { class: 'auth-brand' });
  brand.appendChild(el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'L'));
  brand.appendChild(el('span', {}, 'Leonote'));
  aside.appendChild(brand);

  const copy = el('div', { class: 'auth-brand-copy' });
  const badge = el('div', { class: 'badge' }, '自托管 · 本地优先');
  const title = el('h1', {}, '把知识，整理成可信的第二大脑。');
  const desc = el('p', {}, '笔记本、笔记与标签三级组织，配合本地优先的增量同步，让内容始终停留在你的设备上。');
  const features = el('ul', { class: 'auth-feature-list' });
  for (const text of [
    '笔记本 / 笔记 / 标签三级组织，层级清晰',
    '富文本白名单净化、可吊销令牌，安全基线内置',
    '本地优先、多端增量同步，冲突不丢数据',
  ]) {
    const item = el('li');
    item.appendChild(icon('check', 16));
    item.appendChild(el('span', {}, text));
    features.appendChild(item);
  }
  copy.append(badge, title, desc, features);
  aside.appendChild(copy);
  aside.appendChild(el('div', { class: 'auth-brand-footer' }, '数据始终在你自己的服务器上'));
  aside.appendChild(el('div', { class: 'auth-decoration' }));
  return aside;
}

function authThemeControls(): HTMLElement {
  const controls = el('div', { class: 'auth-theme', role: 'group', 'aria-label': '界面主题' });
  for (const [theme, label] of [['light', '浅色主题'], ['dark', '深色主题']] as const) {
    const button = el('button', {
      class: 'icon-button',
      type: 'button',
      title: label,
      'aria-label': label,
    });
    button.appendChild(icon(theme === 'light' ? 'sun' : 'moon', 18));
    button.addEventListener('click', () => setTheme(theme));
    controls.appendChild(button);
  }
  return controls;
}

/** 服务器配置表单（登录页内嵌，地址保存后刷新到登录表单） */
function renderServerSetup(root: HTMLElement): HTMLElement {
  const wrap = el('div', { class: 'auth-form' });

  const urlInput = inputEl('text', 'https://notes.example.com');
  const err = fieldError();
  const status = el('div', { class: 'status' });

  const form = el('form', { class: 'auth-form' });
  const attempt = async (url: string, confirmClear: boolean): Promise<void> => {
    err.textContent = '';
    submitBtn.disabled = true;
    status.textContent = '正在检查服务器连通性…';
    try {
      // 先本地保存并更新 API 基址，再调 /readyz 校验。
      const session = await configureServer(url, confirmClear);
      await checkServer();
      status.textContent = '';
      renderLogin(root, session);
    } catch (ex) {
      status.textContent = '';
      const code = (ex as { code?: string }).code;
      if (!confirmClear && code === 'SERVER_CHANGE_CONFIRM_REQUIRED') {
        openConfirm({
          title: '更换服务器',
          message: '更换服务器将清空原服务器的本地笔记、待同步修改和文件缓存，此操作不可撤销。',
          confirmText: '清空并切换',
          danger: true,
          onConfirm: () => {
            void attempt(url, true);
          },
        });
        return;
      }
      err.textContent = errorText(ex as { code: string; message: string });
    } finally {
      submitBtn.disabled = false;
    }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    if (!url) {
      err.textContent = '服务器地址不能为空';
      return;
    }
    void attempt(url, false);
  });

  form.append(
    field('服务器地址', urlInput),
    err,
    status,
  );
  const submitBtn = el('button', { type: 'submit', class: 'primary' }, '连接服务器');
  form.append(submitBtn);
  wrap.appendChild(form);
  return wrap;
}

/** 登录表单 */
function loginForm(): HTMLElement {
  const form = el('form', { class: 'auth-form' });

  const email = inputEl('text', '邮箱或用户名');
  const password = inputEl('password', '密码');
  const err = fieldError();

  // 验证码区（触发 CAPTCHA_REQUIRED 后展示）
  const captchaRow = el('div', { class: 'captcha-row', hidden: 'true' });
  const captchaImg = el('img', { alt: '验证码' });
  const captchaInput = inputEl('text', '验证码');
  captchaRow.append(captchaImg, captchaInput);

  // TOTP 区（账号预探测需要 2FA 或服务端返回 TOTP_REQUIRED 后展示）
  const totpRow = el('div', { class: 'field', hidden: 'true' });
  const totpInput = inputEl('text', '双重验证动态码（或恢复码）');
  totpRow.append(el('label', { class: 'field-label' }, '双重验证'), totpInput);

  let captchaData: CaptchaData | null = null;
  // 记录最后一次探测的登录标识，避免用户改账号后仍误用旧的 TOTP 展示状态
  let probedIdent = '';

  const loadCaptcha = async (): Promise<void> => {
    try {
      captchaData = await getCaptcha();
      captchaImg.src = `data:image/png;base64,${captchaData.image_base64}`;
      captchaRow.removeAttribute('hidden');
    } catch {
      // 验证码加载失败不阻断登录，提交时由服务端再报错
      captchaRow.setAttribute('hidden', 'true');
      captchaData = null;
    }
  };

  // 账号失焦时预探测是否需要 TOTP（不泄露账号存在性，仅影响是否显示输入框）
  email.addEventListener('blur', async () => {
    const ident = email.value.trim();
    if (!ident || ident === probedIdent) return;
    probedIdent = ident;
    try {
      const need = await totpProbe(ident);
      if (need) totpRow.removeAttribute('hidden');
      else totpRow.setAttribute('hidden', 'true');
    } catch {
      // 探测失败不阻断，提交时由服务端返回 TOTP_REQUIRED 兜底
    }
  });

  const submitBtn = el('button', { type: 'submit', class: 'primary' }, '登录');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    submitBtn.disabled = true;

    // 动态码与恢复码二选一：输入内容非空时按动态码优先，识别到含连字符的恢复码形态则走恢复码
    const twoFactor = totpInput.value.trim();
    const usesRecoveryCode = twoFactor.includes('-');

    const attempt = async (confirmClear: boolean): Promise<void> => {
      submitBtn.disabled = true;
      try {
        const session = await login({
          email: email.value.trim(),
          password: password.value,
          captcha_id: captchaData?.captcha_id,
          captcha_code: captchaInput.value.trim() || undefined,
          totp_code: twoFactor && !usesRecoveryCode ? twoFactor : undefined,
          recovery_code: usesRecoveryCode ? twoFactor : undefined,
          confirm_clear: confirmClear,
        });
        setSession(session);
      } catch (ex) {
        const e2 = ex as { code: string; message: string };
        if (e2.code === 'ACCOUNT_CHANGE_CONFIRM_REQUIRED' && !confirmClear) {
          openConfirm({
            title: '切换本地账号',
            message: '新账号与原账号不同。继续将清空原账号的本地笔记、待同步修改和文件缓存，此操作不可撤销。',
            confirmText: '清空并登录',
            danger: true,
            onConfirm: () => void attempt(true),
          });
          return;
        }
        err.textContent = errorText(e2);
        if (e2.code === 'CAPTCHA_REQUIRED' || e2.code === 'RATE_LIMITED') {
          await loadCaptcha();
        }
        if (e2.code === 'TOTP_REQUIRED') {
          totpRow.removeAttribute('hidden');
          totpInput.focus();
        }
      } finally {
        submitBtn.disabled = false;
      }
    };
    await attempt(false);
  });

  form.append(
    field('账号', email),
    field('密码', password),
    totpRow,
    captchaRow,
    err,
    submitBtn,
  );
  return form;
}

/** 注册表单 */
function registerForm(): HTMLElement {
  const form = el('form', { class: 'auth-form' });

  const email = inputEl('email', '邮箱');
  const username = inputEl('text', '用户名');
  const password = inputEl('password', '密码（至少 8 位）');
  const err = fieldError();

  const submitBtn = el('button', { type: 'submit', class: 'primary' }, '注册并登录');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (password.value.length < 8) {
      err.textContent = '密码至少 8 位';
      return;
    }
    submitBtn.disabled = true;
    const attempt = async (confirmClear: boolean): Promise<void> => {
      submitBtn.disabled = true;
      try {
        const session = await register({
          email: email.value.trim(),
          username: username.value.trim(),
          password: password.value,
          confirm_clear: confirmClear,
        });
        setSession(session);
      } catch (ex) {
        const e2 = ex as { code: string; message: string };
        if (e2.code === 'ACCOUNT_CHANGE_CONFIRM_REQUIRED' && !confirmClear) {
          openConfirm({
            title: '切换本地账号',
            message: '继续注册并登录将清空原账号的本地笔记、待同步修改和文件缓存，此操作不可撤销。',
            confirmText: '清空并注册',
            danger: true,
            onConfirm: () => void attempt(true),
          });
          return;
        }
        err.textContent = errorText(e2);
      } finally {
        submitBtn.disabled = false;
      }
    };
    await attempt(false);
  });

  form.append(
    field('邮箱', email),
    field('用户名', username),
    field('密码', password),
    err,
    submitBtn,
  );
  return form;
}

/** 找回密码表单（两步：发重置链接 → 填令牌与新密码） */
function forgotForm(backToLogin: () => void): HTMLElement {
  const form = el('form', { class: 'auth-form' });

  const email = inputEl('email', '注册邮箱');
  const err = fieldError();
  const ok = el('div', { class: 'status' });

  // 第二步：重置令牌 + 新密码（发送链接成功后展示）
  const step2 = el('div', { hidden: 'true' });
  const token = inputEl('text', '邮件中的重置令牌');
  const newPwd = inputEl('password', '新密码（至少 8 位）');
  step2.append(
    field('重置令牌', token),
    field('新密码', newPwd),
  );

  const submitBtn = el('button', { type: 'submit', class: 'primary' }, '发送重置链接');

  // 当前处于哪一步：false=发链接，true=交令牌
  let isStep2 = false;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    ok.textContent = '';
    submitBtn.disabled = true;
    try {
      if (!isStep2) {
        // 第一步：发送重置链接（统一文案，不泄露账号是否存在）
        await forgotPassword(email.value.trim());
        ok.textContent = '如果该邮箱已注册，重置链接已发送，请查收邮件并填写令牌与新密码';
        isStep2 = true;
        step2.removeAttribute('hidden');
        submitBtn.textContent = '重置密码';
      } else {
        // 第二步：提交令牌与新密码
        if (newPwd.value.length < 8) {
          err.textContent = '新密码至少 8 位';
          return;
        }
        await resetPassword(token.value.trim(), newPwd.value);
        ok.textContent = '密码已重置，请使用新密码登录';
        // 重置完成回到登录 tab，重置表单状态
        isStep2 = false;
        step2.setAttribute('hidden', 'true');
        submitBtn.textContent = '发送重置链接';
        backToLogin();
      }
    } catch (ex) {
      err.textContent = errorText(ex as { code: string; message: string });
    } finally {
      submitBtn.disabled = false;
    }
  });

  form.append(field('邮箱', email), step2, err, ok, submitBtn);
  return form;
}

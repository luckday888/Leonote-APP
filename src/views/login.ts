// 登录视图：登录 / 注册 / 找回密码 三 Tab 切换，含图形验证码
// 字段级错误内联展示；CAPTCHA_REQUIRED 时加载验证码图片；不存储令牌

import type { SessionInfo } from '../ipc/session';
import { configureServer } from '../ipc/session';
import {
  login,
  register,
  forgotPassword,
  getCaptcha,
  checkServer,
  type CaptchaData,
} from '../ipc/auth';
import { errorText } from '../core/messages';
import { el, clear } from '../core/dom';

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

  const card = el('div', { class: 'auth' });
  const box = el('div', { class: 'auth-card' });

  box.append(el('h1', {}, 'Leonote'));
  box.append(el('p', { class: 'muted' }, `服务器：${session.server_url || '未配置'}`));

  // 服务器未配置：先展示配置表单
  if (!session.server_url) {
    box.append(renderServerSetup(root));
    card.appendChild(box);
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

  const switchTab = (active: HTMLElement, renderPanel: () => HTMLElement): void => {
    for (const t of [tabLogin, tabRegister, tabForgot]) t.classList.remove('active');
    active.classList.add('active');
    clear(panel);
    panel.appendChild(renderPanel());
  };

  tabLogin.addEventListener('click', () => switchTab(tabLogin, () => loginForm(root)));
  tabRegister.addEventListener('click', () => switchTab(tabRegister, () => registerForm(root)));
  tabForgot.addEventListener('click', () => switchTab(tabForgot, () => forgotForm(root)));

  // 默认渲染登录面板
  panel.appendChild(loginForm(root));

  card.appendChild(box);
  root.appendChild(card);
}

/** 服务器配置表单（登录页内嵌，地址保存后刷新到登录表单） */
function renderServerSetup(root: HTMLElement): HTMLElement {
  const wrap = el('div', { class: 'auth-form' });

  const urlInput = inputEl('text', 'https://notes.example.com');
  const err = fieldError();
  const status = el('div', { class: 'status' });

  const form = el('form', { class: 'auth-form' });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    if (!url) {
      err.textContent = '服务器地址不能为空';
      return;
    }
    err.textContent = '';
    submitBtn.disabled = true;
    status.textContent = '正在检查服务器连通性…';
    try {
      // 先本地保存并更新 API 基址，再调 /readyz 校验
      const session = await configureServer(url);
      await checkServer();
      status.textContent = '';
      // 成功后重渲染登录视图
      renderLogin(root, session);
    } catch (ex) {
      status.textContent = '';
      err.textContent = errorText(ex as { code: string; message: string });
    } finally {
      submitBtn.disabled = false;
    }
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
function loginForm(root: HTMLElement): HTMLElement {
  const form = el('form', { class: 'auth-form' });

  const email = inputEl('email', '邮箱');
  const password = inputEl('password', '密码');
  const err = fieldError();

  // 验证码区（触发 CAPTCHA_REQUIRED 后展示）
  const captchaRow = el('div', { class: 'captcha-row', hidden: 'true' });
  const captchaImg = el('img', { alt: '验证码' });
  const captchaInput = inputEl('text', '验证码');
  captchaRow.append(captchaImg, captchaInput);

  let captchaData: CaptchaData | null = null;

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

  const submitBtn = el('button', { type: 'submit', class: 'primary' }, '登录');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    submitBtn.disabled = true;
    try {
      const session = await login({
        email: email.value.trim(),
        password: password.value,
        captcha_id: captchaData?.captcha_id,
        captcha_code: captchaInput.value.trim() || undefined,
      });
      // 登录成功：进入工作台（C2 接入工作台视图，暂以占位提示）
      clear(root);
      root.appendChild(el('div', { class: 'auth' }, `已登录：${session.user?.username ?? ''}（工作台在 C2 提供）`));
    } catch (ex) {
      const e2 = ex as { code: string; message: string };
      err.textContent = errorText(e2);
      if (e2.code === 'CAPTCHA_REQUIRED' || e2.code === 'RATE_LIMITED') {
        await loadCaptcha();
      }
    } finally {
      submitBtn.disabled = false;
    }
  });

  form.append(
    field('邮箱', email),
    field('密码', password),
    captchaRow,
    err,
    submitBtn,
  );
  return form;
}

/** 注册表单 */
function registerForm(root: HTMLElement): HTMLElement {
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
    try {
      const session = await register({
        email: email.value.trim(),
        username: username.value.trim(),
        password: password.value,
      });
      clear(root);
      root.appendChild(el('div', { class: 'auth' }, `已登录：${session.user?.username ?? ''}（工作台在 C2 提供）`));
    } catch (ex) {
      err.textContent = errorText(ex as { code: string; message: string });
    } finally {
      submitBtn.disabled = false;
    }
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

/** 找回密码表单 */
function forgotForm(_root: HTMLElement): HTMLElement {
  const form = el('form', { class: 'auth-form' });

  const email = inputEl('email', '注册邮箱');
  const err = fieldError();
  const ok = el('div', { class: 'status' });

  const submitBtn = el('button', { type: 'submit', class: 'primary' }, '发送重置链接');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    ok.textContent = '';
    submitBtn.disabled = true;
    try {
      await forgotPassword(email.value.trim());
      // 统一成功文案（不泄露账号是否存在）；MAIL_NOT_CONFIGURED 由错误码映射提示联系管理员
      ok.textContent = '如果该邮箱已注册，重置链接已发送，请查收邮件';
    } catch (ex) {
      err.textContent = errorText(ex as { code: string; message: string });
    } finally {
      submitBtn.disabled = false;
    }
  });

  form.append(field('邮箱', email), err, ok, submitBtn);
  return form;
}

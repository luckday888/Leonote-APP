// 主题管理：亮/暗/跟随系统，首屏防闪烁
// 主题来源优先用户偏好，未登录时回退系统偏好

const THEME_KEY = 'leonote.ui.theme';

/** 应用主题：light / dark / system */
export type Theme = 'light' | 'dark' | 'system';

/** 设置 <html data-theme> 为实际生效的亮/暗值（system 时读取系统） */
export function applyTheme(theme?: Theme): void {
  const t = theme ?? getStoredTheme();
  const effective = t === 'system' ? systemTheme() : t;
  document.documentElement.setAttribute('data-theme', effective);
}

/** 读取本地存储的主题偏好，默认 system */
export function getStoredTheme(): Theme {
  const v = localStorage.getItem(THEME_KEY);
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
}

/** 持久化主题偏好并立即应用 */
export function setTheme(theme: Theme): void {
  localStorage.setItem(THEME_KEY, theme);
  applyTheme(theme);
}

/** 系统当前是深色还是浅色 */
function systemTheme(): 'light' | 'dark' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
// helpers.js：思维导图编辑器工具函数（无状态纯函数）。
// 供 index.js / toolbar.js / appearance.js 复用。

// 读取站点 CSS 变量（需在 DOM 已就绪后调用，走 computed style）
export function readCssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || null;
}

// 判断站点当前是否深色外观
export function isDark() {
  return document.documentElement.dataset.theme === 'dark';
}

// 主题包元数据挂在库的构造器上（UMD 导出为 {default: 构造器}）
export function themeMeta() {
  const SM = window.simpleMindMap;
  const ctor = SM && (typeof SM === 'function' ? SM : SM.default);
  return (ctor && ctor.leonoteThemes) || { light: [], dark: [] };
}

// UMD 产物导出为 {default: 构造器}，取 default 才是真正的类
export function getMindMapCtor() {
  const SM = window.simpleMindMap;
  if (!SM) return null;
  return typeof SM === 'function' ? SM : SM.default;
}

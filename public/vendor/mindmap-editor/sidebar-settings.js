// sidebar-settings.js：思维导图「设置」面板（渲染开关类）。
// 背景颜色 / 背景图片 / 平铺 / 位置 / 大小等背景类功能已迁入「全局样式」面板
//（sidebar-global.js），本文件只保留渲染行为开关。
//
// UI 规范：与节点面板（sidebar.js）、弹框（dialog.js）共用同一套视觉语言——
// 头部（标题 + 副标题 + 关闭）/ 分组卡片 / 可滚动内容区。

import { el } from '../core/dom.js';

// 渲染设置面板内容到给定容器；ctx 需提供 getMindMap()、markDirty()
export function renderSettingsPanel(host, ctx) {
  const mm = ctx.getMindMap();
  if (!mm) return;

  const body = host;

  // ---- 实时渲染开关 ----
  const realtimeToggle = el('button', {
    class: 'btn btn-sm mindmap-toggle', type: 'button',
    text: mm.opt.openRealtimeRenderOnNodeTextEdit ? '文本实时渲染：开' : '文本实时渲染：关',
  });
  realtimeToggle.addEventListener('click', () => {
    const next = !mm.opt.openRealtimeRenderOnNodeTextEdit;
    mm.updateConfig({ openRealtimeRenderOnNodeTextEdit: next });
    realtimeToggle.textContent = next ? '文本实时渲染：开' : '文本实时渲染：关';
    // 通知富文本编辑器配置已更新
    if (mm.textEdit && typeof mm.textEdit.onOpenRealtimeRenderOnNodeTextEditConfigUpdate === 'function') {
      mm.textEdit.onOpenRealtimeRenderOnNodeTextEditConfigUpdate();
    }
    ctx.markDirty();
  });

  // ---- 彩虹线条开关 ----
  const rainbowToggle = el('button', {
    class: 'btn btn-sm mindmap-toggle', type: 'button',
    text: mm.opt.rainbowLinesConfig && mm.opt.rainbowLinesConfig.open ? '彩虹线条：开' : '彩虹线条：关',
  });
  rainbowToggle.addEventListener('click', () => {
    const cur = mm.opt.rainbowLinesConfig || {};
    const next = !cur.open;
    mm.updateConfig({ rainbowLinesConfig: { ...cur, open: next } });
    rainbowToggle.textContent = next ? '彩虹线条：开' : '彩虹线条：关';
    // 彩虹线条开关切换后需重绘画布
    mm.render();
    ctx.markDirty();
  });

  body.appendChild(section('渲染', [
    row('文本实时渲染', realtimeToggle),
    row('彩虹线条开关', rainbowToggle),
  ]));

  // 提示：背景类功能已迁移
  body.appendChild(el('p', {
    class: 'text-muted',
    text: '背景颜色、背景图片等画布外观设置已移至「全局样式」分组。',
  }));
}

// 分组卡片：标题 + 内容
function section(title, children) {
  const wrap = el('section', { class: 'mindmap-settings-section' });
  wrap.appendChild(el('div', { class: 'mindmap-settings-section-label', text: title }));
  const list = el('div', { class: 'mindmap-settings-section-body' });
  children.forEach((c) => { if (c) list.appendChild(c); });
  wrap.appendChild(list);
  return wrap;
}

// 一行：左标签 + 右控件
function row(label, ...controls) {
  const wrap = el('div', { class: 'mindmap-settings-row' });
  wrap.appendChild(el('span', { class: 'mindmap-settings-label', text: label }));
  const ctl = el('div', { class: 'mindmap-settings-control' });
  controls.forEach((c) => { if (c) ctl.appendChild(c); });
  wrap.appendChild(ctl);
  return wrap;
}

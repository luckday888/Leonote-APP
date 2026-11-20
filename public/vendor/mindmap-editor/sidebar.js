// sidebar.js：思维导图侧栏框架（右浮 320px，分组切换：图标/节点样式/全局样式/设置）。
// 四个分组共用同一个侧栏面板：内容渲染到同一内容区，顶部分段按钮始终可见，可互相切换。
// 图标组用 sidebar-icons，节点样式组用 sidebar-style（依赖选中节点），
// 全局样式组用 sidebar-global（作用于整图，不需选中），设置组用 sidebar-settings。
//
// UI 规范：侧栏统一为「头部（标题 + 关闭）/ 分段切换 / 可滚动内容区」三段式，
// 与弹框（dialog.js）共用同一套视觉语言：同一圆角、同一分隔线、同一按钮规格。

import { el } from '../core/dom.js';
import { renderIconPanel } from './sidebar-icons.js';
import { renderStylePanel } from './sidebar-style.js';
import { renderGlobalPanel } from './sidebar-global.js';
import { renderSettingsPanel } from './sidebar-settings.js';
import { createSidebar } from './dialog.js';

// 打开侧栏；ctx 需提供 getMindMap()、markDirty() 等（透传给各分组）
export function openSidebar(ctx) {
  const s = createSidebar({
    title: '节点面板',
    subtitle: '节点样式针对选中节点，全局样式作用于整张导图',
    ariaLabel: '节点面板',
    // 贴边抽屉从画布区顶部开始，避免遮挡顶栏与工具栏
    top: ctx.getSidebarTop ? ctx.getSidebarTop() : 0,
    getTop: ctx.getSidebarTop ? () => ctx.getSidebarTop() : undefined,
  });
  const panel = s.panel;
  const tabs = el('div', { class: 'mindmap-sidebar-tabs', role: 'tablist' });

  // 分段切换放在头部与内容区之间
  panel.insertBefore(tabs, s.content);

  function show(name) {
    while (s.content.firstChild) s.content.removeChild(s.content.firstChild);
    if (name === '图标') {
      renderIconPanel(s.content, ctx);
    } else if (name === '节点样式') {
      renderStylePanel(s.content, ctx);
    } else if (name === '全局样式') {
      renderGlobalPanel(s.content, ctx);
    } else if (name === '设置') {
      renderSettingsPanel(s.content, ctx);
    }
    tabs.querySelectorAll('.mindmap-tab').forEach((t) => {
      const on = t.textContent === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  ['图标', '节点样式', '全局样式', '设置'].forEach((name) => {
    const b = el('button', {
      class: 'btn btn-sm mindmap-tab', type: 'button', text: name, role: 'tab',
    });
    b.addEventListener('click', () => show(name));
    tabs.appendChild(b);
  });

  show('图标');

  // 监听节点激活事件，节点样式 tab 打开时自动刷新面板
  const mm = ctx.getMindMap && ctx.getMindMap();
  if (mm) {
    const onNodeActive = () => {
      const activeTab = tabs.querySelector('.mindmap-tab.is-active');
      if (activeTab && activeTab.textContent === '节点样式') {
        show('节点样式');
      }
    };
    mm.on('node_active', onNodeActive);

    // 侧栏关闭时移除监听
    const origClose = s.close;
    s.close = function() {
      mm.off('node_active', onNodeActive);
      origClose.call(this);
    };
  }

  // 返回侧栏 handle（含 close），供编辑器销毁时同步关闭已打开的侧栏。
  return s;
}

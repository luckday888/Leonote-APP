// sidebar-icons.js：节点图标面板（内置图标组渲染 + 点选写 icon 字符串数组）。
// 图标数据源：库 svg/icons.js 的 nodeIconList（构建时内置于 vendor，但不在运行时可访问）。
// 库不导出 nodeIconList 到全局，故这里硬编码图标分组清单（与 src/svg/icons.js 同步）。

import { el } from '../core/dom.js';
import { toastError } from '../core/messages.js';

// 图标分组（name/type/items 与库 icons.js nodeIconList 对齐；
// item.name 用于构造 "type_name" 键，item.icon 为内联 SVG）
function builtinIconGroups() {
  const svg = (fill, path) => `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 1024 1024"><path d="${path}" fill="${fill}"/></svg>`;
  return [
    {
      name: '优先级图标', type: 'priority',
      items: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
        name: String(n), icon: prioritySvg(n),
      })),
    },
    {
      name: '进度图标', type: 'progress',
      items: [1, 2, 3, 4, 5, 6, 7, 8].map((n, i) => ({
        name: String(n), icon: progressSvg(i),
      })),
    },
    {
      name: '表情图标', type: 'expression',
      items: Array.from({ length: 20 }, (_, i) => i + 1).map((n, i) => ({
        name: String(n), icon: expressionSvg(i),
      })),
    },
    {
      name: '标记图标', type: 'sign',
      items: Array.from({ length: 23 }, (_, i) => i + 1).map((n, i) => ({
        name: String(n), icon: signSvg(i),
      })),
    },
  ];
}

// 简化的优先级圆形数字图标（保持可识别的品牌色，不逐字节复刻库图标）
function prioritySvg(n) {
  const colors = ['#E93B30', '#FA8D2E', '#2E66FA', '#6D768D'];
  const c = colors[(n - 1) % colors.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="${c}"/><text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-size="40" fill="#fff" font-family="sans-serif">${n}</text></svg>`;
}

function progressSvg(i) {
  const colors = ['#6D768D', '#FA8D2E', '#22C55E', '#3B82F6', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981'];
  const texts = ['○', '◐', '●', '◔', '◑', '◕', '◒', '◓'];
  const idx = i % colors.length;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="${colors[idx]}"/><text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-size="44" fill="#fff" font-family="sans-serif">${texts[idx]}</text></svg>`;
}

function expressionSvg(i) {
  const colors = ['#FACC15', '#60A5FA', '#A78BFA', '#F87171', '#34D399', '#FBBF24', '#F472B6', '#818CF8'];
  const faces = ['😀', '😢', '😮', '😡', '😊', '😍', '🤔', '😴', '😎', '🤗', '😱', '🤯', '😇', '🤠', '🥳', '😷', '🤒', '🤕', '🤢', '🤮'];
  const idx = i % colors.length;
  const face = faces[i] || '😀';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="${colors[idx]}"/><text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-size="40">${face}</text></svg>`;
}

function signSvg(i) {
  const colors = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316'];
  const symbols = ['★', '☆', '✓', '✗', '⚠', '♥', '♦', '♣', '♠', '☀', '☁', '☂', '☃', '⚡', '🔥', '💧', '🌟', '💡', '📌', '📍', '🎯', '🏁', '🚩'];
  const idx = i % colors.length;
  const symbol = symbols[i] || '★';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="${colors[idx]}"/><text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-size="40" fill="#fff">${symbol}</text></svg>`;
}

// 取当前激活节点（优先 ctx 缓存的 lastActiveNode，回退到库激活列表）
function activeNode(ctx) {
  if (ctx.getActiveNode) return ctx.getActiveNode();
  const mm = ctx.getMindMap && ctx.getMindMap();
  if (!mm) return null;
  const list = mm.renderer && mm.renderer.activeNodeList;
  return list && list.length > 0 ? list[0] : null;
}

// 打开图标面板（挂在侧栏框架内）；ctx 需提供 getMindMap()、markDirty()
export function renderIconPanel(host, ctx) {
  // 清空 host 内容，避免重复追加
  while (host.firstChild) host.removeChild(host.firstChild);

  const mm = ctx.getMindMap();
  const node = activeNode(ctx);
  const curIcons = node ? (node.getData('icon') || []) : [];

  builtinIconGroups().forEach((group) => {
    host.appendChild(el('div', { class: 'mindmap-icon-group-label', text: group.name }));
    const grid = el('div', { class: 'mindmap-icon-grid' });
    group.items.forEach((item) => {
      const key = group.type + '_' + item.name;
      const cell = el('div', { class: 'mindmap-icon-cell' + (curIcons.includes(key) ? ' is-on' : '') });
      cell.innerHTML = item.icon;
      cell.title = item.name;
      cell.addEventListener('click', () => {
        const nodeNow = activeNode(ctx);
        if (!nodeNow) { toastError('请先选中节点'); return; }
        let icons = nodeNow.getData('icon') || [];
        if (icons.includes(key)) {
          icons = icons.filter((k) => k !== key);
        } else {
          // 同 type 替换，不同 type 追加
          const typeIdx = icons.findIndex((k) => String(k).split('_')[0] === group.type);
          if (typeIdx !== -1) icons[typeIdx] = key;
          else icons.push(key);
        }
        mm.execCommand('SET_NODE_ICON', nodeNow, [...icons]);
        ctx.markDirty();
        // 重新渲染高亮
        renderIconPanel(host, ctx);
      });
      grid.appendChild(cell);
    });
    host.appendChild(grid);
  });

  // 清除全部图标
  const clearBtn = el('button', { class: 'btn btn-outline-secondary btn-sm btn-block', type: 'button', text: '清除全部图标' });
  clearBtn.addEventListener('click', () => {
    const nodeNow = activeNode(ctx);
    if (!nodeNow) return;
    mm.execCommand('SET_NODE_ICON', nodeNow, []);
    ctx.markDirty();
    renderIconPanel(host, ctx);
  });
  host.appendChild(clearBtn);
}
// richtext-toolbar.js：节点文本编辑时的行内富文本格式条（对齐原项目 RichTextToolbar.vue 完整控件集）。
// 依托 vendor bundle 内置的 RichText 插件（quill）：节点双击进入文本编辑后，
// 监听库事件 rich_text_selection_change(hasRange, rectInfo, formatInfo)，
// 选中文字时浮出格式条，提供 10 项控件：
//   加粗 / 斜体 / 下划线 / 删除线 / 字体 / 字号 / 字体颜色 / 背景色 / 对齐 / 清除格式
// 颜色与对齐沿用原项目交互（弹出面板选择），全部经 mindMap.richText.formatText 应用。
//
// 定位与显隐对齐原项目：left = rect.left + rect.width/2，top = rect.top - 60，
// hasRange 为 false 时隐藏（点击非文本区域 / 失焦自动收起）。

import { el } from '../core/dom.js';
import { FONT_FAMILY_LIST, FONT_SIZE_LIST } from './styleOptions.js';

// 原项目 colorList（web/src/config/zh.js）：行内文字颜色的预设色板。
// 与节点样式侧栏的色板（colorPicker.js PRESET_COLORS）不同源，两者用途不同，勿合并。
const INLINE_COLOR_LIST = [
  '#4D4D4D', '#999999', '#FFFFFF', '#F44E3B', '#FE9200', '#FCDC00', '#DBDF00',
  '#A4DD00', '#68CCCA', '#73D8FF', '#AEA1FF', '#FDA1FF', '#EEEEEE', '#000000',
  '#333333', '#808080', '#cccccc', '#D33115', '#E27300', '#FCC400', '#B0BC00',
  '#68BC00', '#16A5A5', '#009CE0', '#7B64FF', '#FA28FF', '#333333', '#666666',
  '#B3B3B3', '#9F0500', '#C45100', '#FB9E00', '#808900', '#194D33', '#0C797D',
  '#0062B1', '#653294', '#FA28FF',
];

// 通用小按钮（图标 + 提示）
function tbtn(iconCls, title) {
  return el('button', {
    class: 'mindmap-rt-btn', type: 'button', title, 'aria-label': title,
  }, [el('i', { class: iconCls })]);
}

// 弹出面板（字体/字号/对齐共用）：固定定位贴按钮下方，外部点击关闭。
// 返回 { el, toggle(anchor), close }；items: [{text, value, style?}]。
function popList(items, onPick) {
  let open = false;
  const pop = el('div', { class: 'mindmap-rt-pop', role: 'listbox', hidden: true });
  items.forEach((it) => {
    const item = el('div', {
      class: 'mindmap-rt-pop-item', role: 'option', 'data-value': it.value,
    });
    if (it.style) item.setAttribute('style', it.style);
    item.textContent = it.text;
    item.addEventListener('mousedown', (e) => {
      // mousedown 而非 click：quill 选区在 blur 时可能被收起，需在失焦前完成格式应用
      e.preventDefault();
      e.stopPropagation();
      onPick(it.value);
      close();
    });
    pop.appendChild(item);
  });
  document.body.appendChild(pop);

  function place(anchor) {
    const b = anchor.getBoundingClientRect();
    pop.style.left = Math.min(b.left, window.innerWidth - pop.offsetWidth - 8) + 'px';
    const h = pop.offsetHeight || 120;
    if (b.bottom + 4 + h > window.innerHeight - 8 && b.top - 4 - h > 8) {
      pop.style.top = (b.top - 4 - h) + 'px';
    } else {
      pop.style.top = (b.bottom + 4) + 'px';
    }
  }
  function toggle(anchor) {
    if (open) { close(); return; }
    open = true;
    pop.hidden = false;
    place(anchor);
    setTimeout(() => document.addEventListener('mousedown', onDoc, true), 0);
  }
  function onDoc(e) {
    if (!pop.contains(e.target)) close();
  }
  function close() {
    if (!open) return;
    open = false;
    pop.hidden = true;
    document.removeEventListener('mousedown', onDoc, true);
  }
  return { el: pop, toggle, close };
}

// 颜色弹出面板：预设色网格 + 清除项。onPick('#hex'|'')，空串表示恢复默认。
function colorPop(title, onPick) {
  let open = false;
  const pop = el('div', { class: 'mindmap-rt-pop mindmap-rt-color-pop', role: 'dialog', hidden: true });
  const grid = el('div', { class: 'mindmap-rt-color-grid' });
  INLINE_COLOR_LIST.forEach((c) => {
    const cell = el('button', {
      class: 'mindmap-rt-color-cell', type: 'button', title: c,
      style: 'background:' + c, 'aria-label': title + ' ' + c,
    });
    cell.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onPick(c);
      close();
    });
    grid.appendChild(cell);
  });
  pop.appendChild(grid);
  const clearBtn = el('button', {
    class: 'mindmap-rt-color-clear', type: 'button', text: '恢复默认',
  });
  clearBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    onPick('');
    close();
  });
  pop.appendChild(clearBtn);
  document.body.appendChild(pop);

  function place(anchor) {
    const b = anchor.getBoundingClientRect();
    pop.style.left = Math.min(b.left, window.innerWidth - pop.offsetWidth - 8) + 'px';
    pop.style.top = (b.bottom + 4) + 'px';
  }
  function toggle(anchor) {
    if (open) { close(); return; }
    open = true;
    pop.hidden = false;
    place(anchor);
    setTimeout(() => document.addEventListener('mousedown', onDoc, true), 0);
  }
  function onDoc(e) {
    if (!pop.contains(e.target)) close();
  }
  function close() {
    if (!open) return;
    open = false;
    pop.hidden = true;
    document.removeEventListener('mousedown', onDoc, true);
  }
  return { el: pop, toggle, close };
}

// 创建行内格式条；mm 为 simple-mind-map 实例（需已挂 RichText 插件）。
// 返回 { el, destroy() }；el 挂 body，显隐随 rich_text_selection_change 自动管理。
export function createRichTextToolbar(mm) {
  if (!mm || !mm.richText) return null;

  const bar = el('div', { class: 'mindmap-rt-toolbar', role: 'toolbar', 'aria-label': '文字格式', hidden: true });
  document.body.appendChild(bar);

  // 交互锁：mousedown 落在工具条或任一弹层上时置位，期间忽略 quill 的假失焦事件。
  // 根节点双击会自动全选文本，点工具条瞬间 quill 多派发一次 selection-change(null)，
  // 若直接据此隐藏工具条/关弹层，根节点的二级菜单会一闪即关（子节点无自动全选故不受影响）。
  let interacting = false;
  let unlockTimer = null;
  const popEls = []; // 弹层元素在创建后注册进来
  const isUiTarget = (node) => {
    if (!node) return false;
    if (bar.contains(node)) return true;
    return popEls.some((p) => p.contains(node));
  };
  // 捕获阶段统一拦截：preventDefault 阻止 quill 失焦；同时置交互锁挡住残余的假失焦事件
  function onDocMouseDown(e) {
    if (isUiTarget(e.target)) {
      e.preventDefault();
      interacting = true;
      if (unlockTimer) clearTimeout(unlockTimer);
    }
  }
  function onDocMouseUp() {
    if (interacting) {
      // 延迟解锁：放过 mousedown 后同轮任务里 quill 补发的 selection-change
      unlockTimer = setTimeout(() => { interacting = false; }, 0);
    }
  }
  document.addEventListener('mousedown', onDocMouseDown, true);
  document.addEventListener('mouseup', onDocMouseUp, true);

  // 当前格式快照（formatInfo），用于按钮激活态与弹出面板回显
  let curFormat = {};

  const rt = () => mm.richText;

  // 切换型格式：点击 = 取反当前态
  function toggleBtn(iconCls, title, key) {
    const b = tbtn(iconCls, title);
    b.addEventListener('mousedown', (e) => {
      // mousedown 完成格式应用，避免 quill 选区因失焦丢失
      e.preventDefault();
      e.stopPropagation();
      const next = !curFormat[key];
      rt().formatText({ [key]: next });
      // 立即刷新激活态（selection-change 会随后再次回写，双保险）
      curFormat[key] = next;
      syncActive();
    });
    return b;
  }

  const boldBtn = toggleBtn('bi-type-bold', '加粗', 'bold');
  const italicBtn = toggleBtn('bi-type-italic', '斜体', 'italic');
  const underlineBtn = toggleBtn('bi-type-underline', '下划线', 'underline');
  const strikeBtn = toggleBtn('bi-type-strikethrough', '删除线', 'strike');

  // 字体 / 字号 / 对齐弹出面板
  const fontPop = popList(
    FONT_FAMILY_LIST.map((f) => ({
      value: f.value, text: f.name,
      style: 'font-family:' + f.value,
    })),
    (v) => rt().formatText({ font: v }),
  );
  const fontBtn = tbtn('bi-fonts', '字体');
  fontBtn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); fontPop.toggle(fontBtn); });

  const sizePop = popList(
    FONT_SIZE_LIST.map((n) => ({ value: String(n), text: String(n) })),
    (v) => rt().formatText({ size: v + 'px' }),
  );
  const sizeBtn = tbtn('bi-type-h2', '字号');
  sizeBtn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); sizePop.toggle(sizeBtn); });

  const alignPop = popList(
    [
      { value: 'left', text: '左对齐' },
      { value: 'center', text: '居中对齐' },
      { value: 'right', text: '右对齐' },
    ],
    (v) => rt().formatText({ align: v }),
  );
  const alignBtn = tbtn('bi-text-left', '对齐');
  alignBtn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); alignPop.toggle(alignBtn); });

  // 颜色：字体色 / 背景色。原项目空色值传 hex '#fff'/透明即恢复默认；
  // quill 里 color/background 传 false 即清除该格式，等价「恢复默认」。
  const colorSet = (key) => (v) => rt().formatText({ [key]: v || false });
  const colorPopEl = colorPop('字体颜色', colorSet('color'));
  const colorBtn = tbtn('bi-palette', '字体颜色');
  colorBtn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); colorPopEl.toggle(colorBtn); });

  const bgPopEl = colorPop('背景色', colorSet('background'));
  const bgBtn = tbtn('bi-highlighter', '背景色');
  bgBtn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); bgPopEl.toggle(bgBtn); });

  // 清除格式
  const clearBtn = tbtn('bi-eraser', '清除格式');
  clearBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    rt().removeFormat();
  });

  [boldBtn, italicBtn, underlineBtn, strikeBtn, fontBtn, sizeBtn, alignBtn, colorBtn, bgBtn, clearBtn]
    .forEach((b) => bar.appendChild(b));
  // 注册全部弹层元素，供交互锁命中判断（mousedown 落在弹层上时忽略 quill 假失焦）
  [fontPop, sizePop, alignPop, colorPopEl, bgPopEl].forEach((p) => popEls.push(p.el));

  // 按钮激活态：当前选区含对应格式时高亮
  function syncActive() {
    boldBtn.classList.toggle('is-on', !!curFormat.bold);
    italicBtn.classList.toggle('is-on', !!curFormat.italic);
    underlineBtn.classList.toggle('is-on', !!curFormat.underline);
    strikeBtn.classList.toggle('is-on', !!curFormat.strike);
  }

  // 库事件：选区变化 → 定位并显隐格式条
  function onSelectionChange(hasRange, rect, formatInfo) {
    // 正在操作工具条/弹层时 quill 可能补发 selection-change(null)（根节点自动全选场景必现），
    // 此为假失焦：忽略，避免工具条一闪而过、二级菜单被立刻关掉。
    if (!hasRange && interacting) return;
    [fontPop, sizePop, alignPop, colorPopEl, bgPopEl].forEach((p) => p.close());
    if (!hasRange || !rect) {
      bar.hidden = true;
      return;
    }
    curFormat = formatInfo || {};
    syncActive();
    const left = rect.left + rect.width / 2;
    bar.hidden = false;
    // 先显示再测量，避免隐藏态尺寸为 0 导致定位偏移
    const w = bar.offsetWidth || 300;
    bar.style.left = Math.max(Math.min(left - w / 2, window.innerWidth - w - 8), 8) + 'px';
    bar.style.top = Math.max(rect.top - 60, 8) + 'px';
  }

  mm.on('rich_text_selection_change', onSelectionChange);

  return {
    el: bar,
    destroy() {
      try { mm.off('rich_text_selection_change', onSelectionChange); } catch { /* 忽略 */ }
      document.removeEventListener('mousedown', onDocMouseDown, true);
      document.removeEventListener('mouseup', onDocMouseUp, true);
      if (unlockTimer) clearTimeout(unlockTimer);
      [fontPop, sizePop, alignPop, colorPopEl, bgPopEl].forEach((p) => p.el.remove());
      bar.remove();
    },
  };
}

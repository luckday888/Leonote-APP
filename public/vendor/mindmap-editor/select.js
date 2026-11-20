// select.js：自绘下拉选择组件（替代原生 select，用于需要内嵌 SVG 预览的选项）。
// 原生 <option> 无法承载 SVG（形状、线型预览），故用按钮 + 弹出列表实现。
// 支持 options:[{ name, value, node? }]，node 为自定义渲染的选项内容（如 SVG）。

import { el, icon } from '../core/dom.js';

// 创建下拉；opts：{ options, value, 'aria-label', onChange(v), onItemRender(item) }
// 返回 { el }。onItemRender 可选，返回自定义节点用于选项列表展示。
export function select(opts) {
  const { options = [], value, onChange } = opts || {};
  let current = value;
  let open = false;

  const btn = el('button', {
    class: 'mindmap-select-btn',
    type: 'button',
    'aria-label': opts['aria-label'] || '选择',
    'aria-haspopup': 'listbox',
    'aria-expanded': 'false',
  });
  const btnLabel = el('span', { class: 'mindmap-select-btn-label' });
  const btnIcon = icon('caret-down-fill', 'mindmap-select-btn-caret');
  btn.appendChild(btnLabel);
  btn.appendChild(btnIcon);

  const listbox = el('div', { class: 'mindmap-select-pop', role: 'listbox', hidden: true });

  function findOption(v) {
    return options.find((o) => String(o.value) === String(v));
  }

  function renderBtnLabel() {
    const cur = findOption(current);
    btnLabel.textContent = cur ? cur.name : '';
  }

  function renderOptions() {
    while (listbox.firstChild) listbox.removeChild(listbox.firstChild);
    options.forEach((o) => {
      const item = el('button', {
        type: 'button',
        class: 'mindmap-select-item' + (String(o.value) === String(current) ? ' is-on' : ''),
        role: 'option',
        'aria-selected': String(o.value) === String(current) ? 'true' : 'false',
      });
      // 自定义渲染（带 SVG 预览）：custom 作为前缀节点，文字始终追加在后面，
      // 保证选项同时具备可视化预览与可读文字（无障碍与定位器都依赖文字）。
      if (opts.onItemRender) {
        const custom = opts.onItemRender(o);
        if (custom) item.appendChild(custom);
      }
      item.appendChild(document.createTextNode(o.name));
      item.addEventListener('click', () => {
        current = o.value;
        renderBtnLabel();
        renderOptions();
        close();
        onChange && onChange(o.value);
      });
      listbox.appendChild(item);
    });
  }

  function toggle() {
    open = !open;
    listbox.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) correctPopPosition();
  }

  // 弹层位置修正：避免被侧栏 overflow 裁切
  function correctPopPosition() {
    const sbContent = wrapper.closest('.mindmap-sidebar-content');
    if (!sbContent) return;
    const sc = sbContent.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    const pr = listbox.getBoundingClientRect();

    // 垂直方向：若下方空间不足，向上展开
    const spaceBelow = sc.bottom - br.bottom;
    const spaceAbove = br.top - sc.top;
    if (spaceBelow < pr.height && spaceAbove > spaceBelow) {
      listbox.style.bottom = '100%';
      listbox.style.top = 'auto';
    } else {
      listbox.style.top = '100%';
      listbox.style.bottom = 'auto';
    }

    // 水平方向：若右侧超出，向左夹紧
    const wantRight = Math.min(br.right, sc.right - 4);
    const leftOnWrapper = wantRight - pr.width - wrapper.getBoundingClientRect().left;
    listbox.style.left = leftOnWrapper + 'px';
    listbox.style.right = 'auto';

    // 夹紧左边界
    const pr2 = listbox.getBoundingClientRect();
    if (pr2.left < sc.left) {
      listbox.style.left = (sc.left - wrapper.getBoundingClientRect().left + 4) + 'px';
    }
  }
  function close() {
    if (!open) return;
    open = false;
    listbox.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  }
  btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });

  const wrapper = el('div', { class: 'mindmap-select' }, [btn, listbox]);

  const onDocumentClick = (e) => {
    if (open && !wrapper.contains(e.target)) close();
  };
  document.addEventListener('click', onDocumentClick);

  // 监听 wrapper 被移除时自动清理文档监听器
  const observer = new MutationObserver(() => {
    if (!document.body.contains(wrapper)) {
      document.removeEventListener('click', onDocumentClick);
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  listbox.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      btn.focus();
    }
  }, true);

  renderBtnLabel();
  renderOptions();

  return {
    el: wrapper,
    getValue: () => current,
    setValue: (v) => { current = v; renderBtnLabel(); renderOptions(); },
  };
}
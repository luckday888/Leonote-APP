// contextmenu.js：节点右键 + 画布右键菜单（自绘）。
// 菜单项：插入同级/子/父、概要、上移/下移、删除/仅删当前、展开/收起下级、
// 移除图片/超链接/备注（有则显示）、清除自定义样式、导出节点为 PNG、
// 回到根节点、适应画布、一键整理布局、展开到 1-6 级、复制为 SMM/JSON/MD/TXT。
// 根节点禁用「插入父/上移/删除/仅删当前」等越界项。

import { el } from '../core/dom.js';
import { toastError, toastSuccess } from '../core/messages.js';
import { openNodeTreePicker } from './nodeTreePicker.js';
import { downloadExport } from '../api/mindmapAttachments.js';

let menu = null;

// 取当前激活节点（优先 ctx 缓存的 lastActiveNode，回退到库激活列表）
function activeNode(ctx) {
  if (ctx.getActiveNode) return ctx.getActiveNode();
  const mm = ctx.getMindMap && ctx.getMindMap();
  if (!mm) return null;
  const list = mm.renderer && mm.renderer.activeNodeList;
  return list && list.length > 0 ? list[0] : null;
}

function close() {
  if (menu) {
    menu.remove();
    menu = null;
    document.removeEventListener('mousedown', onOutside);
  }
}
function onOutside(e) { if (menu && !menu.contains(e.target)) close(); }

// 创建菜单项
function item(text, onclick, disabled = false) {
  return el('button', {
    class: 'mindmap-menu-item ' + (disabled ? 'is-disabled' : ''),
    type: 'button',
    disabled,
    text,
    onclick: (e) => { e.stopPropagation(); close(); onclick(); },
  });
}

function sep() {
  return el('div', { class: 'mindmap-menu-sep' });
}

// 打开节点右键菜单
// targetNode 为右键按下时命中的节点实例：右键不改变库的选中态，
// 没有它就无法定位右键目标，菜单会因取不到节点而打不开。
export function openNodeMenu(ctx, e, targetNode) {
  e.preventDefault();
  close();
  const mm = ctx.getMindMap();
  const node = targetNode || activeNode(ctx);
  if (!node) return;

  const isRoot = node.getData && node.getData('isRoot') === true;
  const hasImage = node.getData && node.getData('image');
  const hasHyperlink = node.getData && node.getData('hyperlink');
  const hasNote = node.getData && node.getData('note');
  const hasAttachment = node.getData && !!node.getData('attachmentUrl');
  const hasTag = node.getData && Array.isArray(node.getData('tag')) && node.getData('tag').length > 0;

  // 先把右键的节点设为激活：库的插入概要等命令硬依赖激活列表，
  // 右键本身不改变选中态，不显式激活会导致这些命令静默失效。
  try {
    mm.execCommand('SET_NODE_ACTIVE', node, true);
  } catch (err) {
    // 激活失败不阻断菜单打开
  }

  menu = el('div', { class: 'mindmap-menu mindmap-menu-node' });

  const items = [
    item('插入同级节点', () => mm.execCommand('INSERT_NODE', true, node), false),
    item('插入子节点', () => mm.execCommand('INSERT_CHILD_NODE', true, node), false),
    item('插入父节点', () => mm.execCommand('INSERT_PARENT_NODE', true, node), isRoot),
    sep(),
    item('插入概要', () => mm.execCommand('ADD_GENERALIZATION'), false),
    item('上移节点', () => mm.execCommand('UP_NODE', node), isRoot),
    item('下移节点', () => mm.execCommand('DOWN_NODE', node), isRoot),
    item('上移一层', () => mm.execCommand('MOVE_UP_ONE_LEVEL', node), isRoot),
    sep(),
    // 删除节点连同其子级一并删除；仅删除当前节点则子级上提到父级。
    item('删除节点', () => mm.execCommand('REMOVE_NODE', node), false),
    item('仅删除当前节点', () => mm.execCommand('REMOVE_CURRENT_NODE', node), isRoot),
    item('移动到指定节点', () => openNodeTreePicker(ctx, node), isRoot),
    sep(),
    item('展开所有下级', () => mm.execCommand('EXPAND_ALL'), false),
    item('收起所有下级', () => mm.execCommand('UNEXPAND_ALL'), false),
  ];

  // 有内容时才显示移除入口
  if (hasImage || hasHyperlink || hasNote || hasAttachment || hasTag) {
    items.push(sep());
    if (hasImage) items.push(item('移除图片', () => mm.execCommand('SET_NODE_IMAGE', node, { url: null }), false));
    if (hasHyperlink) items.push(item('移除超链接', () => mm.execCommand('SET_NODE_HYPERLINK', node, '', ''), false));
    if (hasNote) items.push(item('移除备注', () => mm.execCommand('SET_NODE_NOTE', node, ''), false));
    if (hasAttachment) items.push(item('移除附件', () => mm.execCommand('SET_NODE_ATTACHMENT', node, ''), false));
    if (hasTag) items.push(item('移除标签', () => mm.execCommand('SET_NODE_TAG', node, []), false));
  }

  items.push(sep());
  items.push(item('导出节点为 PNG', () => exportNodePng(mm, node), false));

  items.forEach((it) => menu.appendChild(it));
  positionMenu(menu, e.clientX, e.clientY);
}

// 打开画布右键菜单
export function openCanvasMenu(ctx, e) {
  e.preventDefault();
  close();
  const mm = ctx.getMindMap();

  menu = el('div', { class: 'mindmap-menu mindmap-menu-canvas' });

  const items = [
    item('回到根节点', () => mm.renderer.setRootNodeCenter(), false),
    item('适应画布', () => mm.view && mm.view.fit(), false),
    item('一键整理布局', () => mm.execCommand('RESET_LAYOUT'), false),
    sep(),
    item('展开所有', () => mm.execCommand('EXPAND_ALL'), false),
    item('收起所有', () => mm.execCommand('UNEXPAND_ALL'), false),
    item('展开到 1 级', () => mm.execCommand('UNEXPAND_TO_LEVEL', 1), false),
    item('展开到 2 级', () => mm.execCommand('UNEXPAND_TO_LEVEL', 2), false),
    item('展开到 3 级', () => mm.execCommand('UNEXPAND_TO_LEVEL', 3), false),
    item('展开到 4 级', () => mm.execCommand('UNEXPAND_TO_LEVEL', 4), false),
    item('展开到 5 级', () => mm.execCommand('UNEXPAND_TO_LEVEL', 5), false),
    item('展开到 6 级', () => mm.execCommand('UNEXPAND_TO_LEVEL', 6), false),
    sep(),
    item('复制为 SMM', () => copyAs(ctx, 'smm'), false),
    item('复制为 JSON', () => copyAs(ctx, 'json'), false),
    item('复制为 Markdown', () => copyAs(ctx, 'md'), false),
    item('复制为 TXT', () => copyAs(ctx, 'txt'), false),
  ];

  items.forEach((it) => menu.appendChild(it));
  positionMenu(menu, e.clientX, e.clientY);
}

function positionMenu(menu, x, y) {
  menu.style.position = 'fixed';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  document.body.appendChild(menu);
  // 菜单可能很长（节点菜单二十余项），靠近视口下/右边缘时用点击坐标定位会溢出
  // 视口导致菜单点不到。此处按实际尺寸向内修正，保证整份菜单可见可点。
  const rect = menu.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 8;
  let left = x;
  let top = y;
  if (rect.width > 0 && x + rect.width > vw - margin) {
    left = Math.max(margin, vw - margin - rect.width);
  }
  if (rect.height > 0 && y + rect.height > vh - margin) {
    top = Math.max(margin, vh - margin - rect.height);
  }
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  document.addEventListener('mousedown', onOutside);
}

// 导出当前节点为 PNG，与整图导出共用桌面原生保存桥。
async function exportNodePng(mm, node) {
  try {
    const name = (node.getData && node.getData('text')) || '节点';
    const dataURL = await mm.export('png', false, name, false, node);
    if (!dataURL || typeof dataURL !== 'string') {
      throw new Error('导出插件未返回文件内容');
    }
    const saved = await downloadExport(dataURL, name + '.png');
    if (saved === null) return;
    toastSuccess('已导出节点 PNG');
  } catch (err) {
    toastError(err, '节点 PNG 导出失败');
  }
}

// 复制为指定格式
function copyAs(ctx, type) {
  const mm = ctx.getMindMap();
  if (!mm) return;
  const data = mm.getData ? mm.getData(true) : null;
  if (!data) return;
  let text;
  if (type === 'smm' || type === 'json') {
    text = JSON.stringify(data, null, 2);
  } else if (type === 'md') {
    text = treeToMd(data.root);
  } else if (type === 'txt') {
    text = treeToTxt(data.root);
  }
  if (text && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toastSuccess('已复制到剪贴板', 1200))
      .catch(() => toastError('复制失败'));
  } else {
    toastError('浏览器不支持剪贴板写入');
  }
}

function treeToMd(node, depth = 0) {
  if (!node) return '';
  let out = '#'.repeat(Math.min(depth + 1, 6)) + ' ' + (node.data && node.data.text || '') + '\n';
  (node.children || []).forEach((c) => { out += treeToMd(c, depth + 1); });
  return out;
}

function treeToTxt(node, depth = 0) {
  if (!node) return '';
  let out = '  '.repeat(depth) + (node.data && node.data.text || '') + '\n';
  (node.children || []).forEach((c) => { out += treeToTxt(c, depth + 1); });
  return out;
}
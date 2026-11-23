// mindmapEditor/index.js：思维导图编辑器对外入口。
// 负责实例生命周期、顶栏与画布 DOM、保存状态、搜索/小地图/导出/导入/视图辅助接线。
// 工具条构建见 toolbar.js，外观适配见 appearance.js，工具函数见 helpers.js。
import { el, icon, clear } from '../core/dom.js';
import { toastError } from '../core/messages.js';
import { downloadAttachment, openExternal } from '../api/mindmapAttachments.js';
import { buildToolbar } from './toolbar.js';
import { buildAdaptConfig } from './appearance.js';
import { isDark, themeMeta, getMindMapCtor } from './helpers.js';
import { openImport } from './import.js';
import { openExportMenu as openExportMenuImpl } from './exporter.js';
import { insertImage, removeImage } from './image.js';
import { openSidebar } from './sidebar.js';
import { openHyperlinkDialog, openNoteDialog, openTagDialog, openAttachmentDialog } from './content-dialogs.js';
import { addGeneralization, removeGeneralization } from './generalization.js';
import { enterAssociativeLine, cancelAssociativeLine, guardAssociativeLineOverlap } from './associativeLine.js';
import { addOuterFrame, removeOuterFrame } from './outerFrame.js';
import { openBatchInsert } from './batchInsert.js';
import { openNodeTreePicker } from './nodeTreePicker.js';
import { enterPainter, exitPainter } from './painter.js';
import { openNodeMenu, openCanvasMenu } from './contextmenu.js';
import { initOutline, toggleOutline, destroyOutline } from './outline.js';
import { toggleDemonstrate, destroyDemonstrate } from './demonstrate.js';
import { createDialog, addDialogActions } from './dialog.js';
import { createRichTextToolbar } from './richtext-toolbar.js';
import { openFormulaDialog } from './formulaDialog.js';

// 快捷键速查表（与库 KeyCommand 默认键对齐，Ctrl=⌘）
const SHORTCUT_ROWS = [
  ['插入下级节点', 'Tab / Insert'],
  ['插入同级节点', 'Enter'],
  ['插入父节点', 'Shift + Tab'],
  ['上移节点', 'Ctrl + ↑'],
  ['下移节点', 'Ctrl + ↓'],
  ['插入概要', 'Ctrl + G'],
  ['展开/收起节点', '/'],
  ['删除节点', 'Delete / Backspace'],
  ['仅删除当前节点', 'Shift + Backspace'],
  ['复制节点', 'Ctrl + C'],
  ['剪切节点', 'Ctrl + X'],
  ['粘贴节点', 'Ctrl + V'],
  ['编辑节点', 'F2'],
  ['文本换行', 'Shift + Enter'],
  ['撤销', 'Ctrl + Z'],
  ['重做', 'Ctrl + Y'],
  ['全选', 'Ctrl + A'],
  ['一键整理布局', 'Ctrl + L'],
  ['搜索和替换', 'Ctrl + F'],
  ['放大 / 缩小', 'Ctrl + + / Ctrl + -'],
  ['回到根节点', 'Ctrl + Enter'],
  ['适应画布', 'Ctrl + I'],
  ['保存', 'Ctrl + S'],
  // 多选与框选（库 select 插件的三种多选方式）
  ['多选：加选/取消节点', 'Ctrl / ⌘ + 单击'],
  ['多选：框选多个节点', 'Ctrl / ⌘ + 左键拖拽'],
  ['多选：框选多个节点', '右键拖拽'],
];

// 由 DOM 节点元素反查库的节点实例：遍历 renderer.nodeCache 比对实例的 group 元素。
// 右键不改变库的选中态，需要按 DOM 目标定位节点实例。
function nodeInstanceByDom(mm, domEl) {
  const renderer = mm && mm.renderer;
  if (!renderer || !domEl) return null;
  const cache = renderer.nodeCache || {};
  const uids = Object.keys(cache);
  for (let i = 0; i < uids.length; i++) {
    const node = cache[uids[i]];
    if (!node) continue;
    // 直接引用匹配（group 为 DOM 元素）
    if (node.group === domEl) return node;
    // group 为 DOM 元素且包含 domEl
    if (node.group && typeof node.group.contains === 'function' && node.group.contains(domEl)) return node;
    // group 或 node 上的其他属性可能持有指向 DOM 元素的引用（兼容非同一引用的情况）
    const walk = (obj) => {
      if (!obj || typeof obj !== 'object') return false;
      for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (val && val.nodeType === 1) {
          if (val === domEl || (typeof val.contains === 'function' && val.contains(domEl))) return true;
        }
      }
      return false;
    };
    if (walk(node.group)) return node;
    if (walk(node)) return node;
  }
  return null;
}

export function createMindmapEditor(opts) {
  const { container, initialData, initialTitle, onSave, onDestroy } = opts;
  // clientConfig 由调用方从 GET /mindmaps/client-config 取得（实时读站点设置）；
  // 缺省时用编辑器内的兜底常量。
  const clientConfig = opts.clientConfig || {};

  let mindMap = null; // window.simpleMindMap 实例
  let currentPid = null;
  let currentFolderPid = null;
  let dirty = false;
  let revision = 0;
  let savePromise = null;
  let autoSaveTimer = null;
  // 最近一次选中的节点（点击工具条按钮时 canvas 外的点击会清除库的激活态，
  // 保留最近一次选中节点，使内容组按钮仍可对该节点操作）
  let lastActiveNode = null;
  // 已打开的侧栏 handle（销毁编辑器实例时同步关闭，避免残留侧栏持有已销毁的 ctx）
  let sidebarHandle = null;
  // 格式刷激活态（与 toolbar 格式刷按钮同步）
  let painterActive = false;
  // 行内富文本格式条（richtext-toolbar.js 创建，随导图实例销毁）
  let richtextToolbar = null;
  // 节点富文本编辑开关；随导图 data.config 一起保存，缺省为开启。
  let richTextEnabled = true;

  // ---------- DOM 结构（顶栏 + 工具条在画布外）----------

  // 顶栏
  const header = el('header', { class: 'editor-head mindmap-editor-head' }, [
    el('button', {
      class: 'pane-back icon-btn', type: 'button', 'aria-label': '返回列表',
      onclick: () => {
        if (typeof opts.onBack === 'function') opts.onBack();
      },
    }, [icon('bi-chevron-left')]),
    el('input', {
      class: 'note-title-input mindmap-title', type: 'text',
      placeholder: '无标题', 'aria-label': '思维导图标题', maxlength: '200',
      value: initialTitle,
    }),
    el('span', { class: 'editor-head-spacer' }),
    el('span', { class: 'save-status mindmap-save-status', title: '保存状态' }, [
      el('span', { class: 'dot' }),
      el('span', { class: 'save-text' }),
    ]),
    el('span', { class: 'editor-tools-sep' }),
    el('button', {
      class: 'icon-btn', type: 'button', title: '保存（Ctrl/⌘+S）', 'aria-label': '保存',
      id: 'mindmap-btn-save',
      onclick: () => requestSave(),
    }, [icon('bi-check2-circle')]),
  ]);

  // 工具条（画布外，不随画布缩放滚动）；控件引用由 buildToolbar 返回
  const toolbarHost = el('div', { id: 'mindmap-toolbar-host', class: 'mindmap-toolbar-host' });
  const ctrl = buildToolbar(toolbarHost, {
    exec,
    setLayout,
    setTheme,
    view,
    openSearch,
    toggleMinimap,
    openExportMenu,
    openImport: () => openImport(importCtx()),
    fullscreen,
    toggleReadonly,
    toggleMouseAction,
    openShortcut,
    insertImage: () => insertImage(importCtx()),
    removeImage: () => removeImage(importCtx()),
    openFormulaDialog: () => openFormulaDialog(importCtx()),
    openIconPanel,
    openHyperlinkDialog: () => openHyperlinkDialog(importCtx()),
    openNoteDialog: () => openNoteDialog(importCtx()),
    openTagDialog: () => openTagDialog(importCtx()),
    openAttachmentDialog: () => openAttachmentDialog(importCtx()),
    addGeneralization: () => addGeneralization(importCtx()),
    removeGeneralization: () => removeGeneralization(importCtx()),
    enterAssociativeLine: () => enterAssociativeLine(importCtx(), (on) => {
      if (ctrl.associativeLine) ctrl.associativeLine.classList.toggle('is-on', on);
    }),
    cancelAssociativeLine: () => cancelAssociativeLine(importCtx(), (on) => {
      if (ctrl.associativeLine) ctrl.associativeLine.classList.toggle('is-on', on);
    }),
    addOuterFrame: () => addOuterFrame(importCtx()),
    removeOuterFrame: () => removeOuterFrame(importCtx()),
    openBatchInsert: () => openBatchInsert(importCtx()),
    enterPainter: () => enterPainter(importCtx()),
    exitPainter: () => exitPainter(importCtx()),
    setPainterActive,
    isPainterActive: () => painterActive,
    moveToNode: () => openNodeTreePicker(importCtx(), lastActiveNode),
    toggleOutline: () => toggleOutline(),
    toggleDemonstrate: () => toggleDemonstrate(importCtx()),
  });

  // 画布容器（唯一挂载点）
  const editorMain = el('div', { class: 'editor-main mindmap-editor-main' });
  const canvas = el('div', { id: 'mindmap-canvas', class: 'mindmap-canvas' });
  editorMain.appendChild(canvas);

  clear(container);
  container.appendChild(header);
  container.appendChild(toolbarHost);
  container.appendChild(editorMain);

  const titleInput = header.querySelector('.mindmap-title');
  const saveStatus = header.querySelector('.mindmap-save-status');
  const saveDot = saveStatus.querySelector('.dot');
  const saveText = saveStatus.querySelector('.save-text');
  const saveBtn = header.querySelector('#mindmap-btn-save');

  // ---------- 外观适配（实现见 appearance.js，状态在此持有）----------

  // 用户显式改过的主题配置（不含外观适配色）。库把 setThemeConfig 的入参写回
  // opt.themeConfig，而 getData(true) 又原样取它，故适配色必须单独存放，
  // 渲染时临时合并、取数前还原，避免把站点外观色写进同步数据。
  let userThemeConfig = {};
  // 主题模板原值（未叠加适配与用户自定义）。库的 getThemeConfig() 返回的是
  // 「模板 + opt.themeConfig」的合并结果，会随适配漂移，故单独缓存模板原值。
  let themeBaseConfig = null;

  // 刷新主题模板原值：需在 render 之后调用（initTheme 在 render 内合并模板）
  function refreshThemeBase() {
    if (!mindMap || !mindMap.getThemeConfig) return;
    themeBaseConfig = mindMap.getThemeConfig();
  }

  // 合并用户当前选中主题配置与外观适配表，notRender=true 避免首屏二次整树渲染
  function syncAppearance(notRender = true) {
    if (!mindMap) return;
    // 以主题模板原值为基准改写各层填充色，保留主题品牌色相
    const merged = buildAdaptConfig(isDark(), userThemeConfig, themeBaseConfig);
    mindMap.setThemeConfig(merged, notRender);
    // 先把画布容器底色设为目标底色，避免中间一帧旧底色闪烁
    canvas.style.backgroundColor = merged.backgroundColor || '';
  }

  // 取数前把 opt.themeConfig 还原为用户配置，保证导出不带外观适配色
  function collectData() {
    if (!mindMap) return null;
    const current = mindMap.getCustomThemeConfig ? mindMap.getCustomThemeConfig() : null;
    if (current) mindMap.setThemeConfig(userThemeConfig, true);
    const data = mindMap.getData ? mindMap.getData(true) : null;
    if (current) mindMap.setThemeConfig(current, true);
    // 手动添加实例级配置到导出数据（外框内边距等）
    if (data && mindMap.opt) {
      data.config = data.config || {};
      data.config.outerFramePaddingX = mindMap.opt.outerFramePaddingX;
      data.config.outerFramePaddingY = mindMap.opt.outerFramePaddingY;
      // 富文本开关随导图保存：显式 false 才关闭，缺省视为开启。
      data.config.enableRichTextEdit = richTextEnabled;
    }
    return data;
  }

  // ---------- 工具条回调（分派给库）----------

  // 节点类命令：库的这些命令以激活列表为默认目标，激活态被清空时（如刚执行过
  // 移动操作）会静默失败，这里显式传入最近选中的节点。
  // 注意各命令首参语义不同：插入类首参是 openEdit 布尔，删除/移动类首参就是节点。
  const NODE_CMD_WITH_OPENEDIT = ['INSERT_NODE', 'INSERT_CHILD_NODE', 'INSERT_PARENT_NODE'];
  const NODE_CMD_WITH_NODE = ['REMOVE_CURRENT_NODE', 'REMOVE_NODE', 'UP_NODE', 'DOWN_NODE'];
  // 库中硬依赖激活列表、无法显式传节点的命令：调用前先把选中节点激活。
  const NODE_CMD_NEED_ACTIVE = ['ADD_GENERALIZATION'];

  function exec(cmd, arg) {
    if (!mindMap) return;
    try {
      if (arg !== undefined) {
        mindMap.execCommand(cmd, arg);
      } else if (NODE_CMD_WITH_OPENEDIT.includes(cmd) && lastActiveNode) {
        mindMap.execCommand(cmd, true, lastActiveNode);
      } else if (NODE_CMD_WITH_NODE.includes(cmd) && lastActiveNode) {
        mindMap.execCommand(cmd, lastActiveNode);
      } else {
        if (NODE_CMD_NEED_ACTIVE.includes(cmd) && lastActiveNode) {
          mindMap.execCommand('SET_NODE_ACTIVE', lastActiveNode, true);
        }
        mindMap.execCommand(cmd);
      }
    } catch (err) {
      // 库命令对某些状态（如无选中节点）可能抛错，静默忽略并由按钮 disabled 兜底
      console.warn('mindmap command failed', cmd, err);
      return;
    }
    markDirty();
  }

  // ---------- 节点富文本编辑：按开关动态装卸 RichText 插件 ----------
  // 库不静态注册 RichText，插件类挂在构造器 .RichText 上，由应用层 addPlugin/removePlugin；
  // 浮动格式条的生命周期与插件实例严格绑定，避免出现「插件在、工具条不在」的状态。

  // 库内 package.json 的 version（bundle 内置），用于补齐数据版本标记。
  // 库 RichText 插件初始化时用 renderer.renderTree 顶层的 smmVersion 判断数据是否旧版：
  // 缺失或低于 0.13.0 就判定为旧版数据，给富文本节点打 resetRichText 并剥除内联格式。
  // 渲染树由 opt.data 深拷贝而来，顶层会保留该字段；这里兜底补齐，
  // 否则重新加载导图会丢失加粗/下划线等内联格式。bundle 升级时需同步此值。
  const SMM_VERSION = '0.14.0-fix.3';

  // 给渲染树与原始数据补齐版本标记，避免被库判为旧版数据。
  function markDataVersion() {
    if (!mindMap) return;
    const tree = mindMap.renderer && mindMap.renderer.renderTree;
    if (tree && !tree.smmVersion) tree.smmVersion = SMM_VERSION;
    const optData = mindMap.opt && mindMap.opt.data;
    if (optData && !optData.smmVersion) optData.smmVersion = SMM_VERSION;
  }

  // 挂载/重建行内格式条（依赖 richText 实例，插件缺失时 createRichTextToolbar 返回 null）
  function mountRichTextToolbar() {
    if (richtextToolbar) { richtextToolbar.destroy(); richtextToolbar = null; }
    try {
      richtextToolbar = createRichTextToolbar(mindMap);
    } catch (err) {
      // 工具条失败不应拖垮插件挂载与编辑器主流程
      richtextToolbar = null;
      toastError(err, '富文本格式条初始化失败');
    }
  }

  // 开启富文本：动态注册 RichText 插件并确保行内格式条挂载。
  function addRichTextPlugin() {
    if (!mindMap) return;
    const Ctor = getMindMapCtor();
    if (!Ctor || !Ctor.RichText) return;
    if (!mindMap.richText) {
      // 版本标记必须在插件初始化之前补齐：插件 init 读不到就会剥除内联格式。
      markDataVersion();
      mindMap.addPlugin(Ctor.RichText);
    }
    if (!richtextToolbar) mountRichTextToolbar();
  }

  // 关闭富文本：先退出正在进行的文本编辑，再移除插件与格式条
  function removeRichTextPlugin() {
    if (!mindMap || !mindMap.richText) return;
    const Ctor = getMindMapCtor();
    if (!Ctor || !Ctor.RichText) return;
    if (mindMap.renderer && mindMap.renderer.textEdit) {
      mindMap.renderer.textEdit.hideEditTextBox();
    }
    mindMap.removePlugin(Ctor.RichText);
    if (richtextToolbar) { richtextToolbar.destroy(); richtextToolbar = null; }
  }

  // 应用富文本开关状态：显式 false 才关闭，缺省一律开启。
  function applyRichTextEnabled(enabled) {
    richTextEnabled = enabled !== false;
    try {
      if (richTextEnabled) addRichTextPlugin();
      else removeRichTextPlugin();
    } catch (err) {
      toastError(err, '富文本编辑器初始化失败');
    }
  }

  function isRichTextEnabled() {
    return richTextEnabled;
  }

  // 切换富文本开关：改动插件与格式条，并把状态写进导图 data.config 随导图保存。
  function setRichTextEnabled(enabled) {
    applyRichTextEnabled(enabled);
    markDirty();
  }

  function setLayout(v) {
    if (!mindMap) return;
    mindMap.setLayout(v);
    markDirty();
  }

  function setTheme(v) {
    if (!mindMap) return;
    // 换主题：setTheme 内部会 render，render 时 initTheme 合并模板与 opt.themeConfig。
    // 先设置新主题（此时 opt.themeConfig 仍是旧值，但不影响模板合并），
    // 再清空用户自定义，最后刷新模板基线。
    mindMap.setTheme(v);
    // 清空用户自定义：新主题下旧的自定义不再适用，
    // 必须在 refreshThemeBase 之前清掉，否则模板原值里仍带着旧主题的底色。
    userThemeConfig = {};
    // 清空 opt.themeConfig，避免 syncAppearance 时旧配置污染新主题
    mindMap.setThemeConfig({}, true);
    refreshThemeBase();
    syncAppearance(false);
    markDirty();
    renderThemeList();
  }

  function view(name) {
    if (!mindMap || !mindMap.view) return;
    mindMap.view[name]();
  }

  // 主题包元数据清单填充下拉（保留「默认」主题项，主题包内不含 default）
  function renderThemeList() {
    if (!ctrl.themeSelect) return;
    const themes = themeMeta();
    const cur = mindMap && mindMap.getTheme ? mindMap.getTheme() : 'default';
    const all = [...themes.light, ...themes.dark];
    // 自定义下拉：选项以 [value, text, group] 数组形式设置（主题按亮/暗分组）
    const opts = [
      ['default', '默认主题'],
      ...themes.light.map((t) => [t.value, t.name, '亮色主题']),
      ...themes.dark.map((t) => [t.value, t.name, '暗色主题']),
    ];
    ctrl.themeSelect.setOptions(opts);
    ctrl.themeSelect.value = all.some((t) => t.value === cur) ? cur : 'default';
  }

  // ---------- 节点搜索与替换（库 Search 插件） ----------

  let searchPanel = null;

  function openSearch() {
    if (!mindMap || !mindMap.search) {
      toastError('搜索插件未加载');
      return;
    }
    if (searchPanel) {
      searchPanel.remove();
      searchPanel = null;
      return;
    }
    const input = el('input', {
      class: 'mindmap-search-input', type: 'text',
      placeholder: '搜索节点文本', 'aria-label': '搜索节点',
    });
    const replaceInput = el('input', {
      class: 'mindmap-search-input', type: 'text',
      placeholder: '替换为', 'aria-label': '替换为',
    });
    const hint = el('span', { class: 'mindmap-search-hint', text: '' });
    // 匹配计数：库维护 matchNodeList 与 currentIndex，供显示「第 n / 共 m 个」
    const counter = el('span', { class: 'mindmap-search-counter', text: '' });
    const close = () => {
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = null;
      }
      if (searchPanel) searchPanel.remove();
      searchPanel = null;
      if (mindMap && mindMap.search) {
        mindMap.search.endSearch();
        mindMap.off('search_match_node_list_change', onMatchListChange);
      }
    };
    // 刷新匹配计数显示
    const updateCounter = () => {
      if (!mindMap || !mindMap.search) return;
      const list = mindMap.search.matchNodeList || [];
      if (!list.length) {
        counter.textContent = '';
        return;
      }
      const idx = mindMap.search.currentIndex;
      counter.textContent = (idx >= 0 ? idx + 1 : 1) + ' / ' + list.length;
    };
    const run = () => {
      const text = input.value.trim();
      if (!text) {
        close();
        return;
      }
      // 库的 search 回调不传节点，匹配结果在 matchNodeList 里
      mindMap.search.search(text, () => {
        const list = mindMap.search.matchNodeList || [];
        if (!list.length) {
          hint.textContent = '未找到匹配节点';
          updateCounter();
          return;
        }
        const cur = list[mindMap.search.currentIndex] || list[0];
        const nodeData = cur && cur.getData ? cur.getData() : (cur && cur.data) || {};
        hint.textContent = '已定位：' + (nodeData.text || '');
        updateCounter();
      });
    };
    // 跳到上/下一个匹配（库的 searchNext 第二个参数可直接指定目标索引）
    const jumpTo = (index) => {
      if (!mindMap || !mindMap.search) return;
      const list = mindMap.search.matchNodeList || [];
      if (!list.length) return;
      const target = ((index % list.length) + list.length) % list.length;
      mindMap.search.searchNext(() => {
        const cur = list[mindMap.search.currentIndex] || list[0];
        const nodeData = cur && cur.getData ? cur.getData() : (cur && cur.data) || {};
        hint.textContent = '已定位：' + (nodeData.text || '');
        updateCounter();
      }, target);
    };
    const gotoNext = () => {
      if (!mindMap || !mindMap.search) return;
      const list = mindMap.search.matchNodeList || [];
      if (!list.length) return;
      jumpTo(mindMap.search.currentIndex + 1);
    };
    const gotoPrev = () => {
      if (!mindMap || !mindMap.search) return;
      const list = mindMap.search.matchNodeList || [];
      if (!list.length) return;
      jumpTo(mindMap.search.currentIndex - 1);
    };
    // 库在匹配列表变化时派发事件，计数需同步刷新
    const onMatchListChange = () => updateCounter();
    mindMap.on('search_match_node_list_change', onMatchListChange);
    // 替换：当前匹配节点替换为 replaceInput 的内容
    const doReplace = (all) => {
      const rep = replaceInput.value;
      if (!mindMap.search.isSearching) {
        run();
      }
      if (all) {
        mindMap.search.replaceAll(rep);
      } else {
        mindMap.search.replace(rep, true);
      }
      markDirty();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); run(); }
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    // 输入即搜（防抖 300ms）：用户键入后无需再点「搜索」，
    // 否则只能命中第一个匹配，无法边输入边定位。
    let searchTimer = null;
    input.addEventListener('input', () => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        searchTimer = null;
        if (input.value.trim()) run();
      }, 300);
    });
    replaceInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); doReplace(false); }
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    const panel = el('div', { class: 'mindmap-search-panel' }, [
      input,
      replaceInput,
      hint,
      counter,
      el('button', {
        class: 'btn btn-outline-secondary btn-sm mindmap-search-nav', type: 'button',
        text: '上一个', title: '跳到上一个匹配节点', onclick: gotoPrev,
      }),
      el('button', {
        class: 'btn btn-outline-secondary btn-sm mindmap-search-nav', type: 'button',
        text: '下一个', title: '跳到下一个匹配节点', onclick: gotoNext,
      }),
      el('button', {
        class: 'btn btn-primary btn-sm', type: 'button', text: '搜索',
        onclick: run,
      }),
      el('button', {
        class: 'btn btn-outline-secondary btn-sm', type: 'button', text: '替换',
        onclick: () => doReplace(false),
      }),
      el('button', {
        class: 'btn btn-outline-secondary btn-sm', type: 'button', text: '全部替换',
        onclick: () => doReplace(true),
      }),
      el('button', {
        class: 'btn btn-outline-secondary btn-sm', type: 'button', text: '关闭',
        onclick: close,
      }),
    ]);
    canvas.appendChild(panel);
    searchPanel = panel;
    input.focus();
  }

  // ---------- 小地图（库 MiniMap 插件） ----------
  //
  // 库插件能力：
  //   calculationMiniMap(w,h) → {svgHTML, viewBoxStyle, miniMapBoxScale, ...}
  //     viewBoxStyle 是内容区域在小地图坐标系里的四边（left/top/right/bottom）
  //   onMousedown/onMousemove/onMouseup            拖小地图本体 → 平移主画布
  //   onViewBoxMousedown/onViewBoxMousemove        拖视口框 → 平移主画布
  //   'mini_map_view_box_position_change' 事件     拖动视口框时回传框的新四边
  //
  // 视口框的语义：表示当前画布视口在小地图中的位置。内容完全落在视口内时，
  // 库算出的四边会重合（宽高为 0），故加最小尺寸兜底，保证框可见。
  const MINI_MAP_MIN_VIEWBOX = 12; // 视口框最小边长（px）

  let miniMapBox = null;
  let miniMapViewbox = null; // 视口框元素
  let miniMapSvgWrap = null; // SVG 容器
  let miniMapBoxSize = { width: 180, height: 180 };
  let miniMapUnbind = null; // 解绑函数

  // 更新视口框：入参为库给的四边（left/top/right/bottom，px）
  function applyMiniMapViewBox(style) {
    if (!miniMapViewbox) return;
    const left = parseFloat(style.left) || 0;
    const top = parseFloat(style.top) || 0;
    const right = parseFloat(style.right) || 0;
    const bottom = parseFloat(style.bottom) || 0;
    let width = right - left;
    let height = bottom - top;
    // 宽高为 0 说明内容全在视口内，给出最小可见尺寸
    if (width < MINI_MAP_MIN_VIEWBOX) {
      width = MINI_MAP_MIN_VIEWBOX;
    }
    if (height < MINI_MAP_MIN_VIEWBOX) {
      height = MINI_MAP_MIN_VIEWBOX;
    }
    miniMapViewbox.style.left = left + 'px';
    miniMapViewbox.style.top = top + 'px';
    miniMapViewbox.style.width = width + 'px';
    miniMapViewbox.style.height = height + 'px';
  }

  // 重新计算小地图：画布缩放/平移/内容变化后调用，刷新 SVG 与视口框
  function refreshMiniMap() {
    if (!miniMapBox || !mindMap || !mindMap.miniMap) return;
    try {
      const data = mindMap.miniMap.calculationMiniMap(
        miniMapBoxSize.width, miniMapBoxSize.height
      );
      applyMiniMapSvg(data);
      applyMiniMapViewBox(data.viewBoxStyle || {});
    } catch (err) {
      // 刷新失败不打断交互（如画布尚未布局完成）
      console.warn('mindmap minimap refresh failed', err);
    }
  }

  // 写入小地图 SVG：库给出的是内容原始尺寸的 SVG，需按 miniMapBoxScale 缩放，
  // 并按 miniMapBoxLeft/Top 居中定位，才能与 viewBoxStyle 的坐标系对齐。
  function applyMiniMapSvg(data) {
    if (!miniMapSvgWrap) return;
    miniMapSvgWrap.innerHTML = data.svgHTML || '';
    const svg = miniMapSvgWrap.querySelector('svg');
    if (!svg) return;
    const origW = parseFloat(svg.getAttribute('width')) || 0;
    const origH = parseFloat(svg.getAttribute('height')) || 0;
    const scale = data.miniMapBoxScale || 1;
    if (!origW || !origH) return;
    svg.style.position = 'absolute';
    svg.style.left = (data.miniMapBoxLeft || 0) + 'px';
    svg.style.top = (data.miniMapBoxTop || 0) + 'px';
    svg.style.width = origW * scale + 'px';
    svg.style.height = origH * scale + 'px';
  }

  // 绑定小地图交互：拖小地图本体平移画布、拖视口框平移画布
  // 返回解绑函数，统一清理 DOM 事件与库事件监听
  function bindMiniMapInteraction(box) {
    const mini = mindMap.miniMap;
    // 拖视口框
    miniMapViewbox.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      mini.onViewBoxMousedown(e);
    });
    // 拖小地图本体
    box.addEventListener('mousedown', (e) => {
      if (e.target === miniMapViewbox || miniMapViewbox.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      mini.onMousedown(e);
    });
    const onMove = (e) => {
      mini.onMousemove(e);
      mini.onViewBoxMousemove(e);
    };
    const onUp = (e) => {
      mini.onMouseup(e);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);

    // 库拖动视口框时回传新四边，据此同步矩形位置
    const onViewBoxChange = (style) => applyMiniMapViewBox(style || {});
    mindMap.on('mini_map_view_box_position_change', onViewBoxChange);

    // 画布缩放/平移后视口框要跟着变；内容重绘后小地图内容也要重算
    const onViewChange = () => refreshMiniMap();
    mindMap.on('scale', onViewChange);
    mindMap.on('translate', onViewChange);
    mindMap.on('node_tree_render_end', onViewChange);

    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      mindMap.off('mini_map_view_box_position_change', onViewBoxChange);
      mindMap.off('scale', onViewChange);
      mindMap.off('translate', onViewChange);
      mindMap.off('node_tree_render_end', onViewChange);
    };
  }

  // 关闭小地图：移除 DOM、解绑事件与库监听
  function closeMiniMap() {
    if (miniMapUnbind) {
      miniMapUnbind();
      miniMapUnbind = null;
    }
    if (miniMapBox) {
      miniMapBox.remove();
      miniMapBox = null;
    }
    miniMapViewbox = null;
    miniMapSvgWrap = null;
    if (ctrl.minimap) ctrl.minimap.classList.remove('is-on');
  }

  async function toggleMinimap() {
    if (!mindMap || !mindMap.miniMap) {
      toastError('小地图插件未加载');
      return;
    }
    if (miniMapBox) {
      closeMiniMap();
      return;
    }
    try {
      const rect = canvas.getBoundingClientRect();
      const boxWidth = 180;
      const boxHeight = Math.max(100, Math.min(180, Math.round(rect.height * 0.25)));
      miniMapBoxSize = { width: boxWidth, height: boxHeight };

      const data = mindMap.miniMap.calculationMiniMap(boxWidth, boxHeight);
      const svgWrap = el('div', { class: 'mindmap-minimap-svg' });
      const viewbox = el('div', { class: 'mindmap-minimap-viewbox' });
      const box = el('div', {
        class: 'mindmap-minimap-box',
        style: `width:${boxWidth}px;height:${boxHeight}px;`,
      }, [svgWrap, viewbox]);

      canvas.appendChild(box);
      miniMapBox = box;
      miniMapSvgWrap = svgWrap;
      miniMapViewbox = viewbox;
      applyMiniMapSvg(data);
      applyMiniMapViewBox(data.viewBoxStyle || {});
      miniMapUnbind = bindMiniMapInteraction(box);

      if (ctrl.minimap) ctrl.minimap.classList.add('is-on');
    } catch (err) {
      toastError(err, '小地图生成失败');
    }
  }

  // ---------- 保存状态 ----------

  function markDirty() {
    revision += 1;
    dirty = true;
    saveDot.classList.remove('is-saved');
    saveDot.classList.add('is-saving');
    saveDot.style.animation = 'save-pulse 1.2s ease-in-out infinite';
    saveText.textContent = '未保存';
    saveBtn.classList.remove('is-saved');
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      void requestSave();
    }, 1500);
  }

  function markSaved() {
    dirty = false;
    saveDot.classList.remove('is-saving');
    saveDot.classList.add('is-saved');
    saveDot.style.animation = '';
    saveText.textContent = '已保存';
    saveBtn.classList.add('is-saved');
    setTimeout(() => {
      saveText.textContent = '';
      saveBtn.classList.remove('is-saved');
      saveDot.classList.remove('is-saved');
    }, 2000);
  }

  function markSaving() {
    saveDot.classList.remove('is-saved');
    saveDot.classList.add('is-saving');
    saveDot.style.animation = 'save-pulse 1.2s ease-in-out infinite';
    saveText.textContent = '保存中…';
  }

  function markSaveFailed() {
    saveDot.classList.remove('is-saving', 'is-saved');
    saveDot.classList.add('is-error');
    saveDot.style.animation = '';
    saveText.textContent = '保存失败';
    saveBtn.classList.remove('is-saved');
  }

  async function requestSave() {
    if (!mindMap) return false;
    if (savePromise) return savePromise;
    const savingRevision = revision;
    savePromise = (async () => {
      try {
        const data = collectData();
        const title = (titleInput.value || '').trim() || '无标题';
        markSaving();
        if (onSave) {
          await onSave({
            title,
            data: JSON.stringify(data || {}),
            folderPid: currentFolderPid,
            thumbnail: await buildThumbnail(),
          });
        }
        if (revision === savingRevision) markSaved();
        return true;
      } catch (error) {
        dirty = true;
        markSaveFailed();
        toastError(error);
        return false;
      } finally {
        savePromise = null;
        if (dirty && !autoSaveTimer) {
          autoSaveTimer = setTimeout(() => {
            autoSaveTimer = null;
            void requestSave();
          }, 1500);
        }
      }
    })();
    return savePromise;
  }

  // 生成缩略图：导出 PNG 后在离屏 canvas 缩放到宽 320px 并以 JPEG 0.7 压缩，
  // 返回 dataURL 供随保存提交。生成失败不影响保存本身（缩略图非关键数据）。
  const THUMBNAIL_WIDTH = 320;
  async function buildThumbnail() {
    if (!mindMap || typeof mindMap.export !== 'function') return '';
    // 大纲、隐藏或零尺寸画布不能执行 SVG/PNG 测量，正文保存仍继续并沿用旧缩略图。
    if (canvas.hidden || !canvas.offsetWidth || !canvas.offsetHeight) return '';
    try {
      const pngURL = await mindMap.export('png', false, '', false);
      if (!pngURL || typeof pngURL !== 'string') return '';
      const img = await loadImage(pngURL);
      if (!img.width || !img.height) return '';
      const ratio = img.height / img.width;
      const w = THUMBNAIL_WIDTH;
      const h = Math.max(1, Math.round(w * ratio));
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx2d = cv.getContext('2d');
      if (!ctx2d) return '';
      ctx2d.fillStyle = '#ffffff';
      ctx2d.fillRect(0, 0, w, h);
      ctx2d.drawImage(img, 0, 0, w, h);
      return cv.toDataURL('image/jpeg', 0.7);
    } catch (err) {
      console.warn('生成思维导图缩略图失败', err);
      return '';
    }
  }

  // 载入图片 dataURL
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片载入失败'));
      img.src = src;
    });
  }

  // ---------- 导出/导入/视图辅助的上下文（供 exporter/import/settings 模块取用）----------

  // 侧栏顶部偏移：贴边抽屉若从页面顶部开始会盖住顶栏与工具栏，
  // 返回画布区顶部，使其只覆盖画布区域。
  function getSidebarTop() {
    const main = editorMain;
    if (!main || !main.getBoundingClientRect) return 0;
    const r = main.getBoundingClientRect();
    return Math.max(0, Math.round(r.top));
  }

  // 格式刷激活态统一入口：更新模块状态并同步按钮外观。
  // 工具栏与 painter 模块共用同一个实现，避免两处状态不一致。
  function setPainterActive(a) {
    painterActive = a;
    if (ctrl.painter) ctrl.painter.classList.toggle('is-on', a);
  }

  function importCtx() {
    return {
      getMindMap: () => mindMap,
      getTitle: () => (titleInput.value || '思维导图').trim(),
      getThemeState: () => ({ userThemeConfig, themeBaseConfig }),
      // 背景与设置面板改动背景样式时同步用户配置：
      // 用户的显式设置优先级最高，必须写进 userThemeConfig，
      // 否则随后的 syncAppearance 会用主题底色把它覆盖掉。
      setUserThemeConfig: (patch) => {
        userThemeConfig = { ...userThemeConfig, ...(patch || {}) };
      },
      // 客户端配置快照（导入文件上限等），供导入预检等模块读取。
      getClientConfig: () => clientConfig,
      setExportBusy,
      getActiveNode: () => lastActiveNode,
      markDirty,
      save: () => requestSave(),
      syncAppearance: () => syncAppearance(false),
      confirmDialog,
      // painter 模块需要它来同步格式刷激活态；缺了会导致「再次点击无法退出刷模式」。
      setPainterActive,
      isPainterActive: () => painterActive,
      // 节点富文本编辑开关（设置面板读写）
      isRichTextEnabled,
      setRichTextEnabled,
      // 侧栏顶部偏移（避免遮挡工具栏）
      getSidebarTop,
    };
  }

  // 覆盖确认弹窗（简单 Promise 形态，供导入使用）
  function confirmDialog(msg) {
    return new Promise((resolve) => {
      const dlg = createDialog({ title: '请确认', size: 'sm' });
      dlg.content.appendChild(el('p', { class: 'mindmap-dialog-hint', text: msg }));
      const ok = () => { dlg.close(); resolve(true); };
      const cancel = () => { dlg.close(); resolve(false); };
      addDialogActions(dlg, [
        el('button', { class: 'btn btn-outline-secondary btn-sm', type: 'button', text: '取消', onclick: cancel }),
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', text: '确定', onclick: ok }),
      ]);
    });
  }

  function openExportMenu() {
    openExportMenuImpl(importCtx());
  }

  // ---------- 视图辅助：全屏/只读/鼠标动作/速查 ----------

  async function fullscreen(mode) {
    if (!mindMap) return;
    try {
      if (mode === 'show') {
        // 全屏查看：画布区域全屏 + 只读
        mindMap.setMode('readonly');
        await canvas.requestFullscreen();
      } else {
        await document.body.requestFullscreen();
      }
      // 全屏后 resize 一次（库画布尺寸需跟上）
      setTimeout(() => {
        if (!mindMap || typeof mindMap.resize !== 'function') return;
        // 容器隐藏时尺寸为 0，此时 resize 会让库测量到零宽高并抛错。
        if (!canvas.offsetWidth || !canvas.offsetHeight) return;
        mindMap.resize();
      }, 300);
    } catch (err) {
      toastError('全屏失败');
    }
  }

  let readonly = false;
  function toggleReadonly() {
    if (!mindMap) return;
    readonly = !readonly;
    mindMap.setMode(readonly ? 'readonly' : 'edit');
    // 只读态置灰保存与标题
    if (saveBtn) saveBtn.disabled = readonly;
    if (titleInput) titleInput.disabled = readonly;
    if (ctrl.readonly) ctrl.readonly.classList.toggle('is-on', readonly);
  }

  function toggleMouseAction() {
    if (!mindMap) return;
    const next = !mindMap.opt.useLeftKeySelectionRightKeyDrag;
    mindMap.updateConfig({ useLeftKeySelectionRightKeyDrag: next });
    if (ctrl.mouseAction) ctrl.mouseAction.classList.toggle('is-on', next);
  }

  // 打开侧栏（图标/设置面板）
  function openIconPanel() {
    sidebarHandle = openSidebar(importCtx());
  }

  function openShortcut() {
    const rows = SHORTCUT_ROWS;
    const dlg = createDialog({
      title: '快捷键速查',
      subtitle: 'Ctrl=⌘，Mac 下同',
      size: 'lg',
    });
    const table = el('div', { class: 'mindmap-shortcut-table' });
    table.appendChild(el('div', { class: 'mindmap-shortcut-row mindmap-shortcut-head' }, [
      el('span', { text: '功能' }), el('span', { text: '快捷键' }),
    ]));
    rows.forEach(([name, keys]) => {
      table.appendChild(el('div', { class: 'mindmap-shortcut-row' }, [
        el('span', { text: name }), el('span', { class: 'mindmap-shortcut-key', text: keys }),
      ]));
    });
    dlg.content.appendChild(table);
    addDialogActions(dlg, [
      el('button', { class: 'btn btn-outline-secondary btn-sm', type: 'button', text: '取消', onclick: dlg.close }),
    ]);
  }

  let exportBusy = false;
  function setExportBusy(b) {
    exportBusy = b;
    if (ctrl.export) ctrl.export.disabled = b;
  }

  // ---------- 字数/节点统计（画布左下角常驻角标） ----------

  let statsEl = null;
  let statsTimer = null;

  function bindStats() {
    if (!mindMap) return;
    statsEl = el('div', { class: 'mindmap-stats', 'aria-label': '字数与节点统计' }, [
      el('span', { class: 'mindmap-stats-item' }, [el('span', { class: 'mindmap-stats-name', text: '字数' }), el('span', { class: 'mindmap-stats-value', text: '0' })]),
      el('span', { class: 'mindmap-stats-item' }, [el('span', { class: 'mindmap-stats-name', text: '节点' }), el('span', { class: 'mindmap-stats-value', text: '0' })]),
    ]);
    canvas.appendChild(statsEl);
    mindMap.on('data_change', updateStats);
    mindMap.on('data_change', syncPainterState);
    mindMap.on('data_change', syncAssociativeLineState);
    // 库的 Painter 插件在点画布空白结束刷模式时派发 painter_end，
    // 但主动调用 endPainter() 不派发事件，故两边都监听：painter_end 复位，
    // painter_start 补齐状态。
    mindMap.on('painter_end', () => setPainterActive(false));
    mindMap.on('painter_start', () => setPainterActive(true));
    updateStats(mindMap.getData());
  }

  // 库在格式刷复制完成后自行结束刷模式且不派发事件，
  // 这里借 data_change 同步按钮激活态，避免按钮停留在「已开启」外观。
  function syncPainterState() {
    if (!painterActive || !mindMap || !mindMap.painter) return;
    if (!mindMap.painter.isInPainter) {
      setPainterActive(false);
    }
  }

  // 同理：关联线创建完成后库自行结束，按钮激活态一并清理。
  function syncAssociativeLineState() {
    if (!mindMap || !mindMap.associativeLine) return;
    if (!mindMap.associativeLine.isCreatingLine && ctrl.associativeLine) {
      ctrl.associativeLine.classList.remove('is-on');
    }
  }

  function updateStats() {
    if (!mindMap) return;
    // 节流 500ms
    if (statsTimer) return;
    statsTimer = setTimeout(() => {
      statsTimer = null;
      if (!statsEl) return;
      const data = mindMap.getData();
      let words = 0;
      let nodes = 0;
      const walk = (node) => {
        if (!node) return;
        nodes++;
        const parsed = new DOMParser().parseFromString(
          String(node.data && node.data.text) || '', 'text/html',
        );
        words += (parsed.documentElement.textContent || '').length;
        (node.children || []).forEach(walk);
      };
      walk(data);
      const vals = statsEl.querySelectorAll('.mindmap-stats-value');
      if (vals[0]) vals[0].textContent = String(words);
      if (vals[1]) vals[1].textContent = String(nodes);
    }, 500);
  }

  // ---------- 节点选中状态驱动按钮禁用 ----------

  // ---------- 节点内容交互（附件/备注/图标/标签） ----------
  //
  // 库在节点上渲染附件、备注、图标、标签角标并派发对应事件，但事件本身不带行为：
  //   node_attachmentClick(node, event, iconEl)
  //   node_note_click(node, event, noteEl)
  //   node_icon_click(node, iconKey, event, iconEl)
  //   node_tag_click(node, tagData, index, el)
  // 不接管的话，点击附件角标、备注角标都没有任何反应，看起来像「插入了但没用」。
  function bindNodeContentEvents() {
    if (!mindMap) return;

    // 点击附件角标：桌面适配层经 Tauri 下载并弹出原生保存框。
    mindMap.on('node_attachmentClick', (node) => {
      const url = node && node.getData ? (node.getData('attachmentUrl') || '') : '';
      if (!url) return;
      const name = (node.getData('attachmentName') || '导图附件');
      void downloadAttachment(url, name);
    });

    // 点击备注角标：弹框展示备注全文（hover 只是浮动提示，点击可明确查看）
    mindMap.on('node_note_click', (node) => {
      const note = node && node.getData ? (node.getData('note') || '') : '';
      if (!note) return;
      const dlg = createDialog({
        title: '备注',
        subtitle: node.getData('text') || '',
        size: 'sm',
      });
      const body = el('div', { class: 'mindmap-note-view', text: note });
      dlg.content.appendChild(body);
      addDialogActions(dlg, [
        el('button', {
          class: 'btn btn-outline-secondary btn-sm', type: 'button',
          text: '关闭', onclick: dlg.close,
        }),
      ]);
    });
  }

  function bindNodeActive() {
    if (!mindMap) return;
    // 库的 node_active 事件签名为 (node, activeNodeList)。
    // 首参 node 是「本次被激活的那个节点」，程序化改动激活列表时（如删除节点后
    // 自动激活相邻节点）会传 null，权威状态是第二参 activeNodeList，
    // 因此按钮禁用态必须以 activeNodeList 为准，不能只看首参。
    mindMap.on('node_active', (node, activeNodeList) => {
      const list = Array.isArray(activeNodeList) ? activeNodeList : [];
      const enabled = list.length > 0;
      // 记录最近选中的节点：优先用首参，退化时取激活列表末项（库以列表末项为
      // 当前节点），删除后落回相邻节点时也能拿到有效节点而非已删除的旧节点。
      const current = node || list[list.length - 1] || null;
      if (current) lastActiveNode = current;
      // 依赖选中节点的操作才置灰：节点组、内容组（图片/公式/超链接/备注/标签/
      // 附件/概要/关联线/外框）、编辑组（批量插入/格式刷/移动到）均需节点上下文。
      for (const c of [ctrl.addChild, ctrl.addSibling, ctrl.deleteNode, ctrl.moveUp, ctrl.moveDown,
        ctrl.image, ctrl.formula, ctrl.hyperlink, ctrl.note, ctrl.tag, ctrl.attachment,
        ctrl.generalization, ctrl.associativeLine, ctrl.outerFrame,
        ctrl.batchInsert, ctrl.painter, ctrl.moveTo]) {
        if (c) c.disabled = !enabled;
      }
      // 撤销/重做由库的历史栈自行判空，不随节点选中状态变化
      // 视图/辅助/导入导出与节点无关，始终可用
      for (const c of [ctrl.undo, ctrl.redo, ctrl.fit, ctrl.zoomOut, ctrl.zoomIn, ctrl.reset,
        ctrl.search, ctrl.minimap, ctrl.export, ctrl.import, ctrl.fullscreenShow, ctrl.fullscreenEdit,
        ctrl.readonly, ctrl.mouseAction, ctrl.shortcut, ctrl.icon]) {
        if (c) c.disabled = false;
      }
      // 布局/主题始终可用（无节点时也可切整体布局/主题）
      if (ctrl.layoutSelect) ctrl.layoutSelect.disabled = false;
      if (ctrl.themeSelect) ctrl.themeSelect.disabled = false;
    });
  }

  // ---------- 实例化库 ----------

  // 退出全屏时恢复编辑态；销毁时须解绑，避免离开路由后监听残留叠加。
  function onFullscreenChange() {
    if (!document.fullscreenElement && mindMap) {
      // 退出全屏恢复编辑态
      mindMap.setMode('edit');
      // 容器隐藏时尺寸为 0，此时 resize 会让库测量到零宽高并抛错。
      if (canvas.offsetWidth && canvas.offsetHeight && typeof mindMap.resize === 'function') {
        mindMap.resize();
      }
    }
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);

  // 画布尺寸观察器（窗口/容器尺寸变化时调 resize），销毁时须断开。
  let resizeObserver = null;

  async function init() {
    // UMD 产物导出为 {default: 构造器}，取 default 才是真正的类
    const MindMap = getMindMapCtor();
    if (!MindMap) {
      toastError('思维导图库未加载，请刷新页面重试');
      return;
    }
    // initialData 允许传对象（接口已解析）或 JSON 字符串，统一成对象再交给库
    let doc = null;
    try {
      doc = typeof initialData === 'string' ? JSON.parse(initialData) : initialData;
    } catch {
      doc = null;
    }
    if (!doc || typeof doc !== 'object' || !doc.root) {
      doc = {
        root: { data: { text: '中心主题' }, children: [] },
        layout: 'logicalStructure',
        theme: { template: 'default', config: {} },
      };
    }
    // 库的 data 选项接收的是根节点对象本身（getData(true) 才返回 {root,...} 包装）
    const rootNode = doc.root;
    const layout = doc.layout || 'logicalStructure';
    const themeTemplate = (doc.theme && doc.theme.template) || 'default';
    userThemeConfig = (doc.theme && doc.theme.config) || {};
    // 库把 smmVersion 打在 root 节点（getCopyData 返回的渲染树副本），
    // 但 getData(true) 里 root 是包装后的字段；若 smmVersion 落到顶层，
    // 加载时 init 只取 doc.root，root 上缺失该字段，RichText 插件会判定为
    // 旧版数据并剥掉全部内联格式（下划线等丢失）。这里归一化回 root。
    if (doc.smmVersion !== undefined && rootNode.smmVersion === undefined) {
      rootNode.smmVersion = doc.smmVersion;
    }
    delete doc.smmVersion;
    // 老数据（其它客户端创建）可能完全没有版本标记，补齐后 RichText 插件
    // 不会把富文本节点判为旧版数据而剥除内联格式。
    if (!rootNode.smmVersion) rootNode.smmVersion = SMM_VERSION;
    try {
      canvas.style.backgroundColor = '';
      mindMap = new MindMap({
        el: canvas,
        data: rootNode,
        layout,
        theme: themeTemplate,
        // 构造时不透传用户自定义：先渲染出干净的主题模板原值，
        // 再由适配流程叠加用户配置，避免把适配色混进模板基线。
        themeConfig: {},
        readOnly: false,
        fit: false,
        initRootNodePosition: ['center', 'center'],
        openPerformance: true,
        // 撤销历史栈深度取站点设置 mindmap.max_history_count。
        maxHistoryCount: Number(clientConfig.max_history_count) > 0
          ? Number(clientConfig.max_history_count)
          : undefined,
        // katex 公式字体同源（见 vendor README）
        katexFontPath: opts.katexFontPath || '/vendor/katex/0.16.11/dist/',
        // 超链接由桌面桥交给系统浏览器，避免 WebView 内导航或泄露会话上下文。
        customHyperlinkJump: (url) => {
          if (!url) return;
          openExternal(url);
        },
      });
      bindStats();
      // 构造后即可取到主题模板原值（构造函数内已执行 initTheme 合并模板）
      refreshThemeBase();
      // 恢复实例级配置（外框内边距等）
      if (doc.config) {
        if (doc.config.outerFramePaddingX !== undefined) {
          mindMap.updateConfig({ outerFramePaddingX: doc.config.outerFramePaddingX });
        }
        if (doc.config.outerFramePaddingY !== undefined) {
          mindMap.updateConfig({ outerFramePaddingY: doc.config.outerFramePaddingY });
        }
      }
      // 叠加外观适配（notRender=true，避免二次整树渲染）；随后首次 render 会应用
      syncAppearance(true);
      mindMap.render();
      // 库的关联线插件在起点为空时仍会调用 checkOverlapNode（读 .uid 抛错），
      // 初始化时统一打空值保护，覆盖所有触发路径。
      guardAssociativeLineOverlap(mindMap.associativeLine);
      // 富文本开关：决定 RichText 插件与浮动格式条是否挂载。缺省为开启。
      applyRichTextEnabled(doc.config ? doc.config.enableRichTextEdit : undefined);
      // 数据变更统一标脏：文本编辑结束（库内部 SET_NODE_TEXT）、行内格式、公式等
      // 不经过工具条 exec() 的库命令也走 data_change，必须接到自动保存，
      // 否则双击改文字的内容永远不会落库。
      mindMap.on('data_change', markDirty);
      bindNodeActive();
      bindNodeContentEvents();
      initOutline(importCtx());
      renderThemeList();
      if (ctrl.layoutSelect) ctrl.layoutSelect.value = layout;
      markSaved();
      // 画布右键菜单（节点右键 + 画布空白右键）
      // 右键不改变库的选中态，用 DOM 元素反查节点实例定位右键目标。
      // 必须用捕获阶段监听：库在节点上会 stopPropagation，冒泡阶段收不到事件。
      //
      // 右键在库里同时是「框选」手势（按住右键拖动画选框）。逻辑如下：
      //   contextmenu 记录右键按下位置与目标节点；
      //   mousemove 移动超过阈值即判定为框选手势，标记 isRightDragging；
      //   mouseup 若未拖动则立即弹出相应位置的菜单；若拖动则不弹（框选由库接管）。
      // 不再使用定时器延迟弹菜单，避免定时器与 mouseup 竞争导致"偶尔可用"。
      const CONTEXT_MENU_DRAG_THRESHOLD = 10; // 与库 select 插件的拖动判定阈值一致
      let rightDownPos = null;
      let rightDownTarget = null;
      let isRightDragging = false;

      const cancelRightDrag = () => {
        rightDownPos = null;
        rightDownTarget = null;
        isRightDragging = false;
      };

      // 右键按下：记录位置与目标节点（捕获阶段，库 stopPropagation 不影响）
      canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 2) return;
        const domNode = e.target.closest && e.target.closest('.smm-node');
        rightDownPos = { x: e.clientX, y: e.clientY };
        rightDownTarget = domNode
          ? (nodeInstanceByDom(mindMap, domNode) || lastActiveNode)
          : null;
        isRightDragging = false;
      }, true);

      // 右键按下后的移动：超过阈值即判定为框选手势，取消菜单
      const onCanvasMouseMove = (e) => {
        if (!rightDownPos || (e.buttons & 2) === 0) return;
        const dx = Math.abs(e.clientX - rightDownPos.x);
        const dy = Math.abs(e.clientY - rightDownPos.y);
        if (dx > CONTEXT_MENU_DRAG_THRESHOLD || dy > CONTEXT_MENU_DRAG_THRESHOLD) {
          isRightDragging = true;
        }
      };
      canvas.addEventListener('mousemove', onCanvasMouseMove);

      // 右键释放：若未拖动则立即显示菜单；拖动则不弹（框选手势）
      const onCanvasMouseUp = (e) => {
        if (!(e.button === 2)) return;
        if (!rightDownPos) return;
        if (!isRightDragging) {
          if (rightDownTarget) {
            openNodeMenu(importCtx(), e, rightDownTarget);
          } else {
            openCanvasMenu(importCtx(), e);
          }
        }
        cancelRightDrag();
      };
      canvas.addEventListener('mouseup', onCanvasMouseUp);

      // contextmenu：只阻止浏览器原生右键菜单，不立即弹自绘菜单。
      // 自绘菜单在 mouseup 中根据是否拖动决定是否弹出。
      canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      }, true);
      titleInput.addEventListener('change', () => markDirty());
      titleInput.addEventListener('input', () => markDirty());
      // 窗口/容器尺寸变化时调整画布
      resizeObserver = new ResizeObserver(() => {
        if (!mindMap || typeof mindMap.resize !== 'function') return;
        // 容器隐藏时尺寸为 0，此时调用 resize 会让库测量到零宽高并抛错；
        // 隐藏期间无需调整，等重新显示时 ResizeObserver 会再次触发。
        if (!canvas.offsetWidth || !canvas.offsetHeight) return;
        mindMap.resize();
      });
      resizeObserver.observe(canvas);
    } catch (err) {
      toastError(err, '编辑器初始化失败');
      throw err;
    }
  }

  const ready = init();

  // ---------- 对外 API ----------

  return {
    container,
    ready() { return ready; },
    destroy() {
      if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
      if (searchPanel) { searchPanel.remove(); searchPanel = null; }
      if (miniMapBox) { miniMapBox.remove(); miniMapBox = null; }
      if (statsEl) { statsEl.remove(); statsEl = null; }
      if (statsTimer) { clearTimeout(statsTimer); statsTimer = null; }
      // 悬停说明浮层挂在 body 上，不随容器清空，需单独移除避免切导图后残留。
      if (ctrl.outerFrameTipEl) { ctrl.outerFrameTipEl.remove(); ctrl.outerFrameTipEl = null; }
      // 富文本格式条与各级弹层同样挂在 body 上，需显式销毁并解绑 document 监听。
      if (richtextToolbar) { richtextToolbar.destroy(); richtextToolbar = null; }
      // 断开画布尺寸观察器并解绑全屏监听，避免离开路由后残留叠加。
      if (resizeObserver) { resizeObserver.disconnect(); resizeObserver = null; }
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      destroyDemonstrate();
      destroyOutline();
      // 关闭已打开的侧栏：侧栏 ctx 依赖当前实例的 mindMap，实例销毁后侧栏会读到 null 导致面板清空。
      if (sidebarHandle && typeof sidebarHandle.close === 'function') {
        try { sidebarHandle.close(); } catch { /* 忽略 */ }
      }
      sidebarHandle = null;
      if (mindMap) {
        try { mindMap.destroy(); } catch { /* 忽略 */ }
        mindMap = null;
      }
      clear(container);
      if (typeof onDestroy === 'function') onDestroy();
    },
    save() { return requestSave(); },
    hasUnsavedChanges() { return dirty; },
    markSaved,
    markSaving,
    markSaveFailed,
    markDirty,
    syncAppearance() { syncAppearance(false); },
    setFolderPid(pid) { currentFolderPid = pid; },
    getData() { return collectData(); },
  };
}

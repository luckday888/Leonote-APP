/* Web 功能对齐：工具与面板清单直接对照服务端 Web 实现，不引入第三方运行时 */
(function () {
  const icon = window.icon;

  const RICH_TEXT_TOOLS = [
    { name: 'undo', label: '撤销', icon: 'undo' },
    { name: 'redo', label: '重做', icon: 'redo' },
    { name: 'blocks', label: '段落样式', kind: 'select', text: '正文' },
    { name: 'fontfamily', label: '字体', kind: 'select', text: '默认字体' },
    { name: 'fontsize', label: '字号', kind: 'select', text: '16px' },
    { name: 'bold', label: '加粗', icon: 'bold' },
    { name: 'italic', label: '斜体', icon: 'italic' },
    { name: 'underline', label: '下划线', icon: 'underline' },
    { name: 'strikethrough', label: '删除线', icon: 'strike' },
    { name: 'superscript', label: '上标', glyph: 'x²' },
    { name: 'subscript', label: '下标', glyph: 'x₂' },
    { name: 'forecolor', label: '文字颜色', glyph: 'A', kind: 'split', color: true },
    { name: 'backcolor', label: '背景色', glyph: 'A', kind: 'split', highlight: true },
    { name: 'removeformat', label: '清除格式', glyph: 'Tx' },
    { name: 'lealign', label: '对齐方式', icon: 'alignLeft', kind: 'split' },
    { name: 'bullist', label: '无序列表', icon: 'list' },
    { name: 'numlist', label: '有序列表', icon: 'orderedList' },
    { name: 'outdent', label: '减少缩进', icon: 'outdent' },
    { name: 'indent', label: '增加缩进', icon: 'indent' },
    { name: 'lequote', label: '引用块', icon: 'quote' },
    { name: 'lecode', label: '代码块', icon: 'code' },
    { name: 'hr', label: '水平线', glyph: '―' },
    { name: 'link', label: '插入链接', icon: 'link' },
    { name: 'unlink', label: '取消链接', icon: 'unlink' },
    { name: 'leimage', label: '上传图片（支持粘贴 / 拖拽）', icon: 'image' },
    { name: 'leattachment', label: '上传附件', icon: 'paperclip' },
    { name: 'table', label: '表格（含单元格浮动工具条）', icon: 'table' },
    { name: 'searchreplace', label: '查找替换', icon: 'search' },
    { name: 'charmap', label: '特殊字符', glyph: 'Ω' },
    { name: 'insertdatetime', label: '日期时间', icon: 'calendar' },
    { name: 'nonbreaking', label: '不间断空格', glyph: '␣' },
    { name: 'visualblocks', label: '显示区块', icon: 'grid' },
    { name: 'preview', label: '预览', icon: 'eye' },
    { name: 'fullscreen', label: '全屏', icon: 'maximize' },
    { name: 'help', label: '帮助（快捷键与键盘导航）', icon: 'help' }
  ];

  const DEFAULT_TOOLBAR_ITEMS = [
    'undo', 'redo', '|',
    'blocks', 'fontfamily', 'fontsize',
    'bold', 'italic', 'underline', 'strikethrough', 'superscript', 'subscript',
    'forecolor', 'backcolor', 'removeformat', 'lealign',
    'bullist', 'numlist', 'outdent', 'indent', 'lequote', 'lecode', 'hr',
    'link', 'unlink', 'leimage', 'leattachment', 'table',
    'searchreplace', 'charmap', 'insertdatetime', 'nonbreaking',
    'visualblocks', 'preview', 'fullscreen', 'help'
  ];

  const LAYOUTS = [
    ['logicalStructure', '逻辑结构图'], ['logicalStructureLeft', '逻辑结构图（左）'],
    ['mindMap', '思维导图'], ['organizationStructure', '组织结构图'],
    ['catalogOrganization', '目录组织'], ['timeline', '时间线'], ['timeline2', '时间线 2'],
    ['verticalTimeline', '纵向时间线'], ['fishbone', '鱼骨图'], ['rightFishbone', '右鱼骨图']
  ];

  const LIGHT_THEMES = [
    'skyGreen', 'classicGreen', 'classicBlue', 'blueSky', 'brainImpairedPink', 'earthYellow',
    'freshGreen', 'freshRed', 'romanticPurple', 'pinkGrape', 'mint', 'gold', 'vitalityOrange',
    'greenLeaf', 'minions', 'simpleBlack', 'courseGreen', 'coffee', 'redSpirit', 'avocado',
    'autumn', 'oreo', 'shallowSea', 'lemonBubbles', 'rose', 'seaBlueLine', 'morandi', 'cactus',
    'classic2', 'classic3', 'classic4', 'classic5', 'classic6', 'classic7', 'classic8', 'classic9',
    'classic10', 'classic11', 'classic12', 'classic13', 'classic14', 'classic15', 'classic',
    'blackHumour', 'lateNightOffice', 'blackGold', 'orangeJuice', 'neonLamp'
  ];
  const DARK_THEMES = ['darkNightLceBlade', 'dark', 'dark2', 'dark3', 'dark4', 'dark5', 'dark6', 'dark7'];

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  }

  function richToolButton(tool) {
    const visual = tool.glyph
      ? `<span class="toolbar-glyph ${tool.color ? 'is-color' : ''} ${tool.highlight ? 'is-highlight' : ''}" aria-hidden="true">${tool.glyph}</span>`
      : icon(tool.icon, 16);
    return `<button class="icon-button ${tool.kind === 'split' ? 'toolbar-split' : ''}" type="button" data-action="rich-tool" data-tool="${tool.name}" aria-label="${tool.label}" title="${tool.label}">${visual}${tool.kind === 'split' ? icon('chevronDown', 10) : ''}</button>`;
  }

  function richSelect(tool) {
    const options = tool.name === 'blocks'
      ? ['正文', '标题 1', '标题 2', '标题 3', '标题 4']
      : tool.name === 'fontfamily'
        ? ['默认字体', '宋体', '黑体', '微软雅黑', '苹方', '楷体', '仿宋', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Consolas', 'Menlo', 'Monaco']
        : ['10px', '12px', '14px', '16px', '18px', '24px', '32px', '48px'];
    return `<select class="toolbar-text-select toolbar-select-${tool.name}" aria-label="${tool.label}" title="${tool.label}" data-rich-select="${tool.name}">${options.map((option) => `<option>${option}</option>`).join('')}</select>`;
  }

  function richToolbar() {
    const byName = new Map(RICH_TEXT_TOOLS.map((tool) => [tool.name, tool]));
    return `<div class="editor-toolbar editor-toolbar-full" role="toolbar" aria-label="富文本完整工具栏">${DEFAULT_TOOLBAR_ITEMS.map((name) => {
      if (name === '|') return '<span class="toolbar-separator"></span>';
      const tool = byName.get(name);
      return tool.kind === 'select' ? richSelect(tool) : richToolButton(tool);
    }).join('')}</div>`;
  }

  function richToolbarConfig() {
    return `<div class="toolbar-config-toolbar">
      <div class="row wrap"><button class="button button-small" type="button" data-action="configure-toolbar">${icon('arrowLeft', 13)}左移</button><button class="button button-small" type="button" data-action="configure-toolbar">右移${icon('arrowRight', 13)}</button><button class="button button-small danger-text" type="button" data-action="configure-toolbar">${icon('close', 13)}移除</button><button class="button button-small" type="button" data-action="configure-toolbar">插入分隔线</button><button class="button button-small" type="button" data-action="reset-toolbar">恢复默认 35 项</button></div>
      <div class="field"><span class="field-label">已启用工具（点击选中，拖拽或键盘按钮排序）</span><div class="toolbar-config">${RICH_TEXT_TOOLS.map((tool) => `<button class="toolbar-tool" type="button" data-action="configure-toolbar" aria-pressed="false" title="${tool.label}">${tool.glyph ? `<span class="toolbar-glyph">${tool.glyph}</span>` : icon(tool.icon, 14)}<span>${tool.label.replace(/（.*?）/g, '')}</span></button>`).join('')}</div><p class="field-hint">共 35 项，与 Web 默认工具栏一致；分隔线可重复添加，允许清空工具栏。</p></div>
      <div class="field"><span class="field-label">可添加工具</span><div class="toolbar-config"><span class="muted">全部工具均已加入工具栏；移除后会出现在这里，可点击或拖拽加回。</span></div></div>
      <div class="retention-note" style="margin:0">${icon('info', 16)}<span>同时保留 Web 的选中文字浮动工具条（加粗、斜体、下划线、链接、H2、H3、引用）和表格单元格浮动工具条。</span></div>
    </div>`;
  }

  function noteTypeTabs(state) {
    const markdown = state.editorMode === 'markdown';
    return `<div class="segmented editor-type-tabs" role="tablist" aria-label="编辑器类型"><button class="${!markdown ? 'active' : ''}" type="button" role="tab" aria-selected="${!markdown}" data-action="switch-note-type" data-type="html" title="切换为富文本">${icon('edit', 13)}富文本</button><button class="${markdown ? 'active' : ''}" type="button" role="tab" aria-selected="${markdown}" data-action="switch-note-type" data-type="markdown" title="切换为 Markdown">${icon('code', 13)}Markdown</button></div>`;
  }

  function markdownToolbar(state) {
    const mode = state.mdViewMode || 'split';
    return `<div class="editor-toolbar" role="toolbar" aria-label="Markdown 编辑工具"><button class="button button-small" type="button" data-action="upload-note-image">${icon('image', 15)}上传图片</button><button class="button button-small" type="button" data-action="upload-note-attachment">${icon('paperclip', 15)}上传附件</button><span class="toolbar-separator"></span><span class="muted" style="font-size:11px">支持粘贴 / 拖拽图片，上传失败可重试</span><span class="spacer"></span><div class="segmented" aria-label="Markdown 视图">${[['edit', '编写'], ['split', '分栏'], ['preview', '预览']].map(([value, label]) => `<button class="${mode === value ? 'active' : ''}" type="button" data-action="set-md-view-mode" data-mode="${value}" aria-pressed="${mode === value}">${label}</button>`).join('')}</div></div>`;
  }

  function markdownWorkspaceClass(state) {
    return `markdown-workspace mode-${state.mdViewMode || 'split'}`;
  }

  function mmButton(action, label, iconName, extra) {
    return `<button class="icon-button" type="button" data-action="${action}" aria-label="${label}" title="${label}" ${extra || ''}>${icon(iconName, 16)}</button>`;
  }

  function mmGroup(content) {
    return `<div class="mindmap-tool-group">${content}</div>`;
  }

  function mmSelect(label, options, value) {
    return `<label class="mm-field"><span>${label}</span><select class="select" aria-label="${label}" data-preference>${options.map((option) => {
      const pair = Array.isArray(option) ? option : [option, option];
      return `<option value="${pair[0]}" ${pair[0] === value ? 'selected' : ''}>${pair[1]}</option>`;
    }).join('')}</select></label>`;
  }

  function mmColor(label, value) {
    return `<label class="mm-field mm-color-field"><span>${label}</span><span class="mm-color-control"><input type="color" value="${value || '#855807'}" aria-label="${label}" data-preference><code>${value || '#855807'}</code></span></label>`;
  }

  function mmSlider(label, value, min, max, suffix) {
    return `<label class="mm-field"><span>${label}</span><span class="mm-slider-control"><input type="range" min="${min}" max="${max}" value="${value}" aria-label="${label}" data-preference><output>${value}${suffix || ''}</output></span></label>`;
  }

  function panelSection(title, content) {
    return `<section class="mm-panel-section"><h4>${title}</h4>${content}</section>`;
  }

  function iconPanel() {
    const groups = [['优先级图标', 'P', 10], ['进度图标', '进度', 8], ['表情图标', '表情', 20], ['标记图标', '标记', 23]];
    return `${groups.map(([label, prefix, count]) => panelSection(label, `<div class="mindmap-icon-grid">${Array.from({ length: count }, (_, index) => `<button class="mindmap-icon-cell" type="button" data-action="mindmap-node-icon" data-icon="${prefix}-${index + 1}" aria-label="${label}${index + 1}" title="${label}${index + 1}"><span class="mindmap-icon-symbol type-${prefix}">${prefix === 'P' ? index + 1 : prefix === '进度' ? ['○','◐','●','◔','◑','◕','◒','◓'][index] : icon(prefix === '表情' ? 'user' : 'tag', 15)}</span></button>`).join('')}</div>`)).join('')}<button class="button button-secondary button-wide" type="button" data-action="mindmap-clear-icons">清除全部图标</button>`;
  }

  function nodeStylePanel() {
    return `
      ${panelSection('文字', `${mmSelect('字体', ['宋体', '微软雅黑', '楷体', '黑体', '隶书', 'Andale Mono', 'Arial', 'Arial Black', 'Comic Sans Ms', 'Impact', 'Times New Roman', 'Sans-Serif', 'Serif'], '微软雅黑')}${mmSelect('字号', [10, 12, 14, 16, 18, 24, 32, 48].map((n) => [String(n), `${n}px`]), '14')}${mmSelect('对齐', [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']], 'left')}${mmColor('文字颜色', '#1f211e')}<div class="row"><button class="button button-small" type="button" data-action="mindmap-panel-action" aria-pressed="true"><strong>B</strong> 加粗</button><button class="button button-small" type="button" data-action="mindmap-panel-action" aria-pressed="false"><em>I</em> 斜体</button></div>${mmSelect('文字装饰', [['none', '无'], ['underline', '下划线'], ['line-through', '删除线'], ['overline', '上划线']], 'none')}`)}
      ${panelSection('边框', `${mmColor('边框颜色', '#c4c8bd')}${mmSelect('边框宽度', [0,1,2,3,4,5,6,7,8,9,10].map(String), '1')}${mmSelect('边框样式', [['none','实线'],['5,5','虚线1'],['10,10','虚线2'],['20,10,5,5,5,10','虚线3'],['5,5,1,5','虚线4'],['15,10,5,10,15','虚线5'],['1,5','虚线6'],['6,4','虚线7']], 'none')}${mmSelect('圆角（矩形）', [0,1,2,3,4,5,6,7,8,9,10].map(String), '5')}`)}
      ${panelSection('背景与形状', `${mmColor('填充色', '#ffffff')}<label class="checkbox-row"><input type="checkbox" data-preference><span>启用渐变背景</span></label>${mmColor('渐变起始色', '#549688')}${mmColor('渐变结束色', '#ffffff')}${mmSelect('渐变方向', ['从左到右','从右到左','从上到下','从下到上','从左上到右下','从左下到右上','从右上到左下','从右下到左上'], '从左到右')}${mmSelect('节点形状', [['rectangle','矩形'],['diamond','菱形'],['parallelogram','平行四边形'],['roundedRectangle','圆角矩形'],['octagonalRectangle','八角矩形'],['outerTriangularRectangle','外三角矩形'],['innerTriangularRectangle','内三角矩形'],['ellipse','椭圆'],['circle','圆']], 'rectangle')}`)}
      ${panelSection('节点连线', `${mmColor('线条颜色', '#c4c8bd')}${mmSelect('线条宽度', [0,1,2,3,4,5,6,7,8,9,10].map(String), '2')}${mmSelect('线条样式', ['实线','虚线1','虚线2','虚线3','虚线4','虚线5','虚线6','虚线7'], '实线')}${mmSelect('箭头方向', [['start','起点'],['end','终点']], 'end')}`)}
      ${panelSection('节点内边距', `${mmSlider('水平内边距', 15, 0, 50, 'px')}${mmSlider('垂直内边距', 5, 0, 50, 'px')}`)}
      ${panelSection('图片与标签布局', `${mmSelect('图片布局', [['top','上'],['bottom','下'],['left','左'],['right','右']], 'top')}${mmSelect('标签布局', [['right','右'],['bottom','下']], 'right')}`)}
      ${panelSection('清除样式', '<div class="row wrap"><button class="button button-small button-secondary" type="button" data-action="mindmap-clear-node-style">清除当前节点样式</button><button class="button button-small button-secondary" type="button" data-action="mindmap-clear-all-styles">清除全部节点样式</button></div>')}`;
  }

  function globalStylePanel() {
    return `
      ${panelSection('背景', `${mmColor('画布背景色', '#f5f5f2')}<div class="row"><button class="button button-small button-secondary" type="button" data-action="mindmap-background-image">选择背景图片</button><button class="button button-small" type="button" data-action="mindmap-background-clear">清除</button></div>${mmSelect('背景平铺', [['no-repeat','不重复'],['repeat','重复'],['repeat-x','水平重复'],['repeat-y','垂直重复']], 'no-repeat')}${mmSelect('图片位置', ['默认','左上','左中','左下','右上','右中','右下','中上','居中','中下'], '默认')}${mmSelect('图片大小', [['auto','自动'],['cover','覆盖'],['contain','保持']], 'auto')}`)}
      ${panelSection('连线', `${mmColor('连线颜色', '#c4c8bd')}${mmSelect('宽度', [0,1,2,3,4,5,6,7,8,9,10].map(String), '2')}${mmSelect('风格', [['straight','直线'],['curve','曲线'],['direct','直连']], 'curve')}${mmSelect('虚线', ['实线','虚线1','虚线2','虚线3','虚线4','虚线5','虚线6','虚线7'], '实线')}${mmSelect('圆角', [0,2,5,7,10,12,15].map(String), '5')}<label class="checkbox-row"><input type="checkbox" checked data-preference><span>显示箭头</span></label><label class="checkbox-row"><input type="checkbox" data-preference><span>曲线时根节点连线与其他节点一致</span></label>${mmSelect('根节点起始位置', ['中心','边缘'], '中心')}`)}
      ${panelSection('彩虹线条', mmSelect('配色方案', ['不使用','配色1','配色2','配色3','配色4','配色5','配色6'], '不使用'))}
      ${panelSection('概要', `${mmSelect('概要线宽', [0,1,2,3,4,5,6,7,8,9,10].map(String), '1')}${mmColor('概要线颜色', '#855807')}`)}
      ${panelSection('关联线', `${mmColor('关联线颜色', '#555b52')}${mmSelect('宽度', [0,1,2,3,4,5,6,7,8,9,10].map(String), '2')}${mmSelect('激活宽度', [0,1,2,3,4,5,6,7,8,9,10].map(String), '8')}${mmColor('激活颜色', '#855807')}${mmSelect('虚线', ['实线','虚线1','虚线2','虚线3','虚线4','虚线5','虚线6','虚线7'], '虚线7')}${mmSelect('文字字号', [10,12,14,16,18,24,32,48].map(String), '14')}${mmColor('文字颜色', '#555b52')}${mmSelect('文字字体', ['宋体','微软雅黑','楷体','黑体','Arial','Sans-Serif','Serif'], '微软雅黑')}`)}
      ${panelSection('节点与图片', '<label class="checkbox-row"><input type="checkbox" data-preference><span>子节点使用横线样式</span></label>' + mmSlider('全局水平内边距', 15, 0, 100, 'px') + mmSlider('全局垂直内边距', 5, 0, 100, 'px') + mmSlider('图片最大宽度', 200, 0, 500, 'px') + mmSlider('图片最大高度', 100, 0, 500, 'px') + mmSlider('节点图标大小', 20, 12, 40, 'px'))}
      ${panelSection('外框与节点外边距', `${mmSlider('外框水平内边距', 0, 0, 50, 'px')}${mmSlider('外框垂直内边距', 0, 0, 50, 'px')}${mmSelect('外边距层级', [['second','二级节点'],['node','三级及以下']], 'second')}${mmSlider('水平外边距', 100, 0, 200, 'px')}${mmSlider('垂直外边距', 40, 0, 200, 'px')}`)}`;
  }

  function settingsPanel() {
    return `${panelSection('渲染', '<label class="checkbox-row"><input type="checkbox" checked data-preference><span>文本实时渲染</span></label><label class="checkbox-row"><input type="checkbox" data-preference><span>彩虹线条开关</span></label>')}<p class="field-hint">背景颜色、背景图片、平铺、位置与大小位于“全局样式”分组。</p>`;
  }

  function mindmapPanel(state) {
    const tab = state.mindmapPanelTab || 'nodeStyle';
    const content = tab === 'icons' ? iconPanel() : tab === 'global' ? globalStylePanel() : tab === 'settings' ? settingsPanel() : nodeStylePanel();
    return `<aside class="mindmap-inspector" aria-label="节点面板"><div class="mindmap-panel-head"><div><h3>节点面板</h3><p>节点样式针对选中节点，全局样式作用于整图</p></div><button class="icon-button small" type="button" data-action="mindmap-close-panel" aria-label="关闭节点面板">${icon('close', 15)}</button></div><div class="mindmap-panel-tabs" role="tablist">${[['icons','图标'],['nodeStyle','节点样式'],['global','全局样式'],['settings','设置']].map(([value,label]) => `<button class="${tab === value ? 'active' : ''}" type="button" role="tab" aria-selected="${tab === value}" data-action="mindmap-panel-tab" data-tab="${value}">${label}</button>`).join('')}</div><div class="mindmap-panel-content">${content}</div></aside>`;
  }

  function mindmapToolbar(state) {
    return `<div class="mindmap-toolbar mindmap-toolbar-full" role="toolbar" aria-label="思维导图完整工具栏">
      ${mmGroup(`<label class="mindmap-tb-select"><span class="sr-only">布局</span><select class="select" aria-label="布局" data-preference>${LAYOUTS.map(([value,label]) => `<option value="${value}">${label}</option>`).join('')}</select></label><label class="mindmap-tb-select"><span class="sr-only">主题</span><select class="select" aria-label="主题，含默认主题与 56 套主题包" title="主题选项支持搜索与悬停预览" data-preference><option value="default">默认主题</option><optgroup label="亮色主题">${LIGHT_THEMES.map((name) => `<option value="${name}">${name}</option>`).join('')}</optgroup><optgroup label="暗色主题">${DARK_THEMES.map((name) => `<option value="${name}">${name}</option>`).join('')}</optgroup></select></label>`)}
      ${mmGroup(mmButton('add-child-node', '添加子节点（Tab / Insert）', 'nodePlus') + mmButton('mindmap-simple-command', '添加同级节点（Enter）', 'plus', 'data-command="添加同级节点"') + mmButton('delete-node', '删除节点', 'trash') + mmButton('mindmap-simple-command', '上移节点', 'arrowLeft', 'data-command="上移节点"') + mmButton('mindmap-simple-command', '下移节点', 'arrowRight', 'data-command="下移节点"'))}
      ${mmGroup(mmButton('mindmap-simple-command', '撤销（Ctrl+Z）', 'undo', 'data-command="撤销"') + mmButton('mindmap-simple-command', '重做（Ctrl+Y）', 'redo', 'data-command="重做"'))}
      ${mmGroup(mmButton('zoom-fit', '适应画布（Ctrl+I）', 'maximize') + mmButton('zoom-out', '缩小', 'zoomOut') + mmButton('zoom-in', '放大', 'zoomIn') + mmButton('zoom-fit', '重置视图 / 回到根节点', 'home') + mmButton('mindmap-search', '搜索和替换节点（Ctrl+F）', 'search') + mmButton('mindmap-minimap', '小地图', 'map', `aria-pressed="${!!state.showMinimap}"`))}
      ${mmGroup(mmButton('mindmap-image', '插入图片', 'image') + mmButton('mindmap-hyperlink', '超链接', 'link') + mmButton('mindmap-note', '备注', 'note') + mmButton('mindmap-tag', '标签', 'tag') + mmButton('mindmap-attachment', '附件（上传 / 外链）', 'paperclip') + mmButton('mindmap-generalization', '概要（Ctrl+G）', 'generalization') + mmButton('mindmap-associative', '关联线', 'relation') + mmButton('mindmap-outer-frame', '外框（支持多选）', 'frame'))}
      ${mmGroup(mmButton('mindmap-batch-insert', '批量插入', 'batch') + mmButton('mindmap-painter', '格式刷', 'palette', `aria-pressed="${!!state.painterActive}"`) + mmButton('mindmap-move-to', '移动到指定节点', 'move'))}
      ${mmGroup(mmButton('mindmap-fullscreen', '全屏查看', 'fullscreen') + mmButton('mindmap-readonly', '只读模式', 'lock', `aria-pressed="${!!state.mindmapReadonly}"`) + mmButton('mindmap-mouse-action', '鼠标动作：左键框选 / 右键拖拽切换', 'mouse') + mmButton('mindmap-shortcuts', '快捷键速查', 'keyboard') + mmButton('mindmap-node-panel', '节点图标与样式面板', 'settings', `aria-pressed="${state.mindmapPanelOpen !== false}"`))}
      ${mmGroup(mmButton('mindmap-import', '导入 SMM / JSON / XMind / Markdown', 'import') + mmButton('mindmap-export', '导出九种格式', 'download'))}
      ${mmGroup(mmButton('mindmap-outline', '大纲视图（支持双向编辑）', 'outline', `aria-pressed="${state.mindmapView === 'outline'}"`) + mmButton('mindmap-demonstrate', '演示模式（支持填空）', 'play'))}
    </div>`;
  }

  function mindmapSearchPanel() {
    return `<div class="mindmap-search-panel"><div class="row"><input class="input" type="search" placeholder="搜索节点文本" aria-label="搜索节点文本" value="同步"><input class="input" type="text" placeholder="替换为" aria-label="替换为"></div><div class="row wrap"><span class="badge">1 / 3</span><button class="button button-small" type="button" data-action="mindmap-search-run">上一个</button><button class="button button-small" type="button" data-action="mindmap-search-run">下一个</button><button class="button button-small button-secondary" type="button" data-action="mindmap-search-run">搜索</button><button class="button button-small" type="button" data-action="mindmap-search-run">替换</button><button class="button button-small" type="button" data-action="mindmap-search-run">全部替换</button><button class="icon-button small" type="button" data-action="close-mindmap-search" aria-label="关闭搜索">${icon('close', 14)}</button></div></div>`;
  }

  function mindmapOutline() {
    const rows = [
      [0, '桌面客户端 2.0'], [1, '体验目标'], [2, '更少跳转'], [2, '明确反馈'],
      [1, '功能模块'], [2, '笔记与格式转换'], [2, '完整思维导图'],
      [1, '设计系统'], [2, '设计 token'], [2, '组件规范'], [1, '离线同步'], [1, '验收标准']
    ];
    return `<div class="mindmap-outline-view" aria-label="可编辑导图大纲"><div class="retention-note">${icon('info', 16)}<span>Enter 插入子节点，Shift+Enter 插入同级；拖拽可移动节点，失焦后同步回画布。</span></div><ul>${rows.map(([depth,text]) => `<li style="--outline-depth:${depth}"><button class="icon-button small" type="button" aria-label="展开或收起${text}">${icon('chevronDown', 13)}</button><span class="mindmap-outline-text" contenteditable="true" role="textbox" aria-label="编辑节点${text}">${text}</span><span class="mindmap-outline-drag" title="拖拽移动，也可用“移动到”按钮">${icon('menu', 14)}</span><button class="icon-button small" type="button" data-action="outline-delete" aria-label="删除节点${text}">${icon('close', 13)}</button></li>`).join('')}</ul></div>`;
  }

  function mindmapCanvas(state) {
    if (state.mindmapView === 'outline') return mindmapOutline();
    const selected = state.selectedMindNode || '桌面客户端 2.0';
    const nodes = [
      ['桌面客户端 2.0',44,48,'root'], ['体验目标',24,21.7,''], ['功能模块',21,50,''],
      ['交付计划',25,77.5,''], ['设计系统',67,24.2,''], ['离线同步',70,50,''], ['验收标准',68,75.8,''],
      ['更少跳转',12,11.7,''], ['明确反馈',12,29.2,''], ['设计 token',81,14.2,''], ['组件规范',82,32.5,'']
    ];
    return `<div class="mindmap-canvas" data-mindmap-canvas><svg class="mindmap-edges" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true"><path d="M440 290 C340 290 340 130 240 130M440 290 C330 290 330 300 210 300M440 290 C340 290 340 465 250 465M440 290 C550 290 560 145 670 145M440 290 C560 290 570 300 700 300M440 290 C550 290 560 455 680 455M240 130 120 70M240 130 120 175M670 145 810 85M670 145 820 195"/></svg>${nodes.map(([text,left,top,kind]) => `<button class="mindmap-node ${kind} ${selected === text ? 'selected' : ''}" style="left:${left}%;top:${top}%" type="button" data-action="select-mindnode" data-node="${text}">${text}${text === '离线同步' ? '<span class="mindmap-node-badges" title="含备注、标签与附件">3</span>' : ''}</button>`).join('')}<span class="mindmap-generalization-demo" style="left:73%;top:61%">协作与数据一致性</span></div>`;
  }

  function mindmapMinimap() {
    return `<div class="mindmap-minimap" aria-label="小地图，可拖动视口框"><svg viewBox="0 0 180 120" aria-hidden="true"><g fill="none" stroke="var(--border-strong)"><path d="M90 60 40 30M90 60 40 90M90 60l50-30M90 60l50 30"/></g><g fill="var(--bg-surface)" stroke="var(--accent)"><rect x="70" y="50" width="40" height="20" rx="3"/><rect x="15" y="20" width="45" height="18" rx="3"/><rect x="15" y="82" width="45" height="18" rx="3"/><rect x="120" y="20" width="45" height="18" rx="3"/><rect x="120" y="82" width="45" height="18" rx="3"/></g><rect x="25" y="12" width="125" height="92" fill="none" stroke="var(--info)" stroke-dasharray="4 3"/></svg><span>拖动视口框平移画布</span></div>`;
  }

  function mindmapEditorContent(state) {
    return `<div class="mindmap-editor">
      <div class="mindmap-editor-head"><a class="icon-button" href="#/mindmaps" data-nav aria-label="返回导图库">${icon('arrowLeft', 18)}</a><input class="mindmap-title-input" type="text" value="${escapeHtml(state.mindmapTitle || '桌面客户端 2.0')}" aria-label="导图标题" ${state.mindmapReadonly ? 'disabled' : ''}><span class="badge ${state.mindmapReadonly ? 'badge-warning' : 'badge-success'}">${icon(state.mindmapReadonly ? 'lock' : 'check', 12)}${state.mindmapReadonly ? '只读模式' : '已保存到本地'}</span><button class="button button-small button-primary" type="button" data-action="save-mindmap" ${state.mindmapReadonly ? 'disabled' : ''}>${icon('save', 14)}保存</button><button class="icon-button" type="button" data-action="delete-mindmap" aria-label="删除当前导图">${icon('trash', 17)}</button></div>
      ${mindmapToolbar(state)}
      <div class="mindmap-canvas-wrap">
        ${state.showMindmapSearch ? mindmapSearchPanel() : ''}
        ${mindmapCanvas(state)}
        ${state.mindmapPanelOpen !== false && state.mindmapView !== 'outline' ? mindmapPanel(state) : ''}
        ${state.showMinimap ? mindmapMinimap() : ''}
        <div class="mindmap-stats" aria-label="字数与节点统计"><span>字数 <strong>86</strong></span><span>节点 <strong>11</strong></span></div>
        <div class="mindmap-zoom"><button class="icon-button small" type="button" data-action="zoom-out" aria-label="缩小">${icon('zoomOut', 16)}</button><span id="zoom-value">${state.zoom || 100}%</span><button class="icon-button small" type="button" data-action="zoom-in" aria-label="放大">${icon('zoomIn', 16)}</button><button class="icon-button small" type="button" data-action="zoom-fit" aria-label="适应画布">${icon('maximize', 16)}</button></div>
        ${state.demonstrate ? `<div class="mindmap-demo-controls"><span>演示 1 / 6 · 填空模式已开启</span><button class="button button-small button-secondary" type="button" data-action="exit-demonstrate">退出演示（Esc）</button></div>` : ''}
      </div>
      <footer class="mindmap-status"><span>完整 simple-mind-map 工具链</span><span>选中：${escapeHtml(selectedLabel(state))}</span><span class="spacer"></span><span>右键查看完整菜单 · Ctrl/⌘+S 保存 · 多选支持外框</span></footer>
    </div>`;
  }

  function selectedLabel(state) {
    return state.selectedMindNode || '根节点';
  }

  window.WebParity = {
    RICH_TEXT_TOOLS,
    DEFAULT_TOOLBAR_ITEMS,
    LAYOUTS,
    LIGHT_THEMES,
    DARK_THEMES,
    richToolbar,
    richToolbarConfig,
    noteTypeTabs,
    markdownToolbar,
    markdownWorkspaceClass,
    mindmapEditorContent
  };
})();

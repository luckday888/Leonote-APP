# simple-mind-map vendor 产物

| 项 | 内容 |
|---|---|
| 名称 | simple-mind-map（全插件集） |
| 版本 | 0.14.0-fix.3 |
| 主题包 | simple-mind-map-plugin-themes 1.0.0（42 浅色 + 14 暗色 = 56 主题） |
| 来源 | mind-map 仓库 `/Users/yangli/DevCoding/AICoding/mind-map/simple-mind-map` |
| 许可证 | MIT（主题包同 MIT） |
| 产物 | `simpleMindMap.umd.min.js`（IIFE，`window.simpleMindMap`） |
| 实测体积 | 1.5 MB（210 测试机 esbuild 打包，已 minify；F7 H3 全插件集重建） |
| 体积预算 | 原 < 1.5 MB 预算已废止（F7 方案 §10.3.2），全插件集实测为准 |
| 加载方式 | `/static/v1/vendor/simple-mind-map/0.14.0/simpleMindMap.umd.min.js`，CSP `script-src 'self'` 同源加载 |
| 加载位置 | `template/workspace/workspace.html`（G6）以普通 `<script src>` 先于业务 module 加载 |

## 插件清单（F7 H3 起为全插件集，仍排除 Cooperate/Watermark）

Drag、Select、Export、ExportPDF、ExportXMind、Scrollbar、Search、KeyboardNavigation、
TouchEvent、MiniMap、Formula、RichText、Demonstrate、OuterFrame、AssociativeLine、
Painter、RainbowLines、NodeImgAdjust、NodeBase64ImageStorage（共 19 个）。

同时挂载供 H5 导入使用：
- `MindMap.leonoteParseXmind` = xmind 解析器 `parseXmindFile`
- `MindMap.leonoteParseMarkdown` = markdown 转导图 `transformMarkdownTo`

FormulaStyle 不是插件（Formula 内部辅助模块），不 usePlugin。

## 外部 npm 依赖（构建时锁定，产物不再联网）

- `@svgdotjs/svg.js` 3.2.0
- `deepmerge` ^1.5.2
- `eventemitter3` ^4.0.7
- `uuid` ^9.0.0
- `simple-mind-map-plugin-themes` 1.0.0
- `katex` ^0.16.8（Formula）
- `quill` ^2.0.3（RichText 富文本编辑器 + Formula 公式格式）
- `pdf-lib` ^1.17.1（ExportPDF）
- `jszip` ^3.10.1（ExportXMind/xmind 解析）
- `xml-js` ^1.6.11（xmind 解析）
- `mdast-util-from-markdown` ^2.0.1（markdown 导入）

库 package.json 声明的 `tern` 实际未被本子集源码引用，未安装。

## katex 字体（同源加载）

- 字体目录：`static/vendor/katex/0.16.11/dist/fonts/`（60 个 woff2/woff/ttf，随本目录一并入库）
- 公式字体路径由实例化 opt `katexFontPath` 控制，业务编辑器实例化时传
  `/static/v1/vendor/katex/0.16.11/dist/`（H5 接线时落点；产物默认值为 unpkg CDN，
  不使用即不请求）。
- 路径约定：`${katexFontPath}fonts/KaTeX_*.woff2`，故 `katexFontPath` 以 `/dist/` 结尾、
  字体位于 `dist/fonts/`（贴合 katex 官方 dist 目录结构）。
- 默认输出 mathml 不请求字体；启用 html 输出（`getKatexOutputType: () => 'html'`）
  才注入 `@font-face` 并加载字体文件。
- CSP `font-src 'self'` 已放行同源字体，无远程 CDN 请求。

## CSP 合规性

产物业务代码不含 `eval(` / `new Function`。jszip 内置的 setImmediate polyfill
（老 IE fallback）含一处 `new Function`，现代浏览器走 MessageChannel 分支永不执行；
升级 jszip 或收紧 CSP 至 `without unsafe-eval` 出现控制台告警时再评估替换 jszip 打包形态。

## 复现构建命令（在 210 测试机执行）

```bash
# 1. 构建工程（leonote.entry.js + package.json + 库 src/ index.js，均在本地 tmp/mindmap-build 留档）
mkdir -p ~/leonote-mindmap-build && cd ~/leonote-mindmap-build
#    放入 leonote.entry.js / package.json / index.js / src/
npm install --no-audit --no-fund
# 2. 打包
npx esbuild leonote.entry.js --bundle --format=iife --global-name=simpleMindMap \
  --minify --outfile=simpleMindMap.umd.min.js
ls -lh simpleMindMap.umd.min.js
# 3. 字体拷出（供入库 static/vendor/katex/0.16.11/dist/fonts/）
cp -r node_modules/katex/dist/fonts ./fonts
# 4. scp 回本机放入本目录
```

构建入口 `leonote.entry.js` 与 `package.json` 留档于本仓库 `tmp/mindmap-build/`
（tmp 不入库，仅工作会话内保留）。

**关键坑**：`package.json` 必须有 `"version": "0.14.0-fix.3"` 字段。库 `Command.getCopyData()`
每次保存都写 `smmVersion = pkg.version`；缺此字段时 `smmVersion` 为 undefined，
RichText 插件加载时判定为「旧版数据」（`!data.smmVersion`），对每个富文本节点打
`resetRichText = true`，渲染时 `removeRichTextStyes` 剥掉全部内联标签（下划线/加粗等），
**重载即丢富文本格式**。补 version 后重新打包即可闭环。

**动态装卸插件时的第二个坑**：RichText 插件的 `handleDataToRichTextOnInit()` 判断用哪个对象
判定版本——`renderer.renderTree` 已存在时用 `renderTree`，否则用 `opt.data`。而
`renderTree` 顶层本身没有 `smmVersion`（库只在 `getCopyData()` 的副本上补），
于是**动态 `addPlugin(RichText)` 时会判定为旧版数据并剥除内联格式**。
业务侧须在 `addPlugin` 之前给 `renderer.renderTree.smmVersion` 与 `opt.data.smmVersion`
补上版本号（客户端见 `public/vendor/mindmap-editor/index.js` 的 `markDataVersion()`）。
bundle 升级时 `SMM_VERSION` 常量需同步。

## katex / quill 样式（同源加载）

RichText 与 Formula 依赖 quill、katex 的样式，均由业务 HTML 以 `<link>` 同源引入：
- `static/vendor/quill/2.x/quill.snow.min.css`（富文本行内编辑器的 Snow 主题）
- `static/vendor/katex/0.16.11/dist/katex.min.css`（公式渲染）

两者条目见对应 vendor 目录 README；CSP 已放行同源 `style-src`/`font-src`。

## 与库升级脱节的对策

vendor README 记录入口、插件清单与主题清单及依赖清单；升级库时按本清单重新核对。

## 注意

- 此目录只放打包产物，不放源码、不放 node_modules。
- 构建过程不进 CI、不进 Docker 镜像、不在本机安装 npm 依赖（本机只允许 gofmt）。

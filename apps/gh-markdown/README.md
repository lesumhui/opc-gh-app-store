# gh-markdown · marked Markdown 编辑器

把 Markdown 实时渲染为 HTML（GFM 表格、代码块、换行）——由 [marked](https://github.com/markedjs/marked) 开源库经 ghstore `js-lib` 适配器转换成的双底座工具插件（Studio PI 宿主 / DSH NEXT 均可安装），并附带一个左右分栏的 Markdown 编辑器界面。

## 基本信息

| 字段 | 值 |
| --- | --- |
| 条目 id / 插件包名 | `gh-markdown` |
| 上游仓库 | https://github.com/markedjs/marked |
| 上游版本 | `v18.4.5`（npm：`marked@18.4.5`） |
| 许可证 | MIT |
| 作者 | markedjs |
| 适配器 | `js-lib`（JS/TS 库 → 工具插件） |
| 插件版本 | `1.0.0` |
| 分类 / 标签 | 办公 / Markdown、文档、编辑器 |

## 提供的工具

### `gh_markdown`

把 Markdown 文本渲染为 HTML（支持 GFM 表格、代码块与换行）。

- 风险：`read-only`，审批：`none`
- 参数（JSON Schema，仅使用 DSH 支持的子集）：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `markdown` | string | 是 | 要渲染的 Markdown 文本 |

- 输出：`{ "html": string }`；文本渲染为渲染后的 HTML 字符串本身。

示例：

```json
// 入参
{ "markdown": "# Hi" }
// 出参
{ "html": "<h1>Hi</h1>\n" }
// invokeTool 文本
"<h1>Hi</h1>\n"
```

实现上调用 `marked.parse(String(args.markdown), { gfm: true, breaks: true })`（兼容同步/异步返回，统一 `await` 后转字符串）。marked 默认不对输出做 HTML 清洗（与上游默认行为一致），请勿把不可信输入直接渲染到敏感页面。

## 应用界面

插件通过 Studio 的 `ctx.webServer` 注册了一个应用界面路由（`inject = ['tools', 'webServer']`）：

```js
ctx.webServer.register({
  kind: 'prefix',
  path: '/ghapps/gh-markdown',
  handler(req, res) { /* API + 单页 HTML */ }
})
```

- **浏览器直接打开**：`/ghapps/gh-markdown/` 显示中文 Markdown 编辑器——左右两栏（窄屏自动上下堆叠）：左侧 textarea 预置示例文案（含标题、列表、代码块、表格、链接），右侧预览区实时渲染（输入后 300ms 防抖请求 `api?md=` 并填入 `innerHTML`）；顶部工具栏有字数统计（`字数：N / 8000`）、「转换」按钮与「下载 HTML」按钮（导出带内联样式的完整 HTML 文档）；`Ctrl / ⌘ + Enter` 可立即转换。
- **JSON 接口**：`GET /ghapps/gh-markdown/api?md=...`（也接受 `markdown` 参数）返回 `{ "ok": true, "html": "<h1>Hello</h1>\n" }`（`content-type: application/json; charset=utf-8`，`cache-control: no-store`）。空参数返回 `{ "ok": true, "html": "" }`；渲染异常返回 HTTP 500 `{ "ok": false, "error": "..." }`。
- **GET 传参限制**：页面通过查询串把 Markdown 传给接口，受 HTTP 请求头大小限制；界面在超过 8000 字符或 URL 编码后超过约 12000 字符时会提示「内容过长」并停止请求（中文约 1500 字以内较稳妥）。
- **token 透传**：若页面 URL 的 `location.search` 带有 `token`，前端请求 `api` 时会自动附上 `&token=...`。
- 页面底部标注 `gh-markdown v1.0.0 · 界面由插件路由 /ghapps/gh-markdown 提供`。

> 安全说明：预览区直接渲染 `marked` 输出的 HTML（`innerHTML`），未做客户端消毒——与「只做 markdown 渲染、保持简单演示」的约定一致，页面与 README 均已提示不要粘贴不可信内容。

## 文件

- `app.json`：商店条目清单（schema：`schema/app.schema.json`）。
- `recipe.json`：构建配方（schema：`schema/recipe.schema.json`）——依赖 `marked@18.4.5`，入口源码内联在 `entrySource`，esbuild 打包为单文件 ESM。`smoke` 使用 `markdown: "# Hi"`，`expectText` 为严格相等结果 `"<h1>Hi</h1>\n"`（worker 的 `expectText` 不支持 contains 语义）。
- `qa.json`：worker 产出的质检记录（tgz 大小 / sha256 / Ed25519 签名 / 静态体检 scan / 冒烟 smoke / 产物地址）。由 `opc-library-site/ghstore-worker/build.mjs` 生成，请勿手工编辑。

## 本地构建 / 发布

```powershell
# 只构建并写 qa.json + worker/dist，不改 index.json / catalog.json（推荐本地验证）
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-markdown --skip-publish

# 完整构建并发布（复制产物到 opc-library-site/data/ghstore、重建 index.json、同步 catalog.json）
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-markdown
```

流程：临时目录 `npm install --ignore-scripts` → esbuild 打包为单文件 ESM（无外部 import）→ `npm pack` → 计算 sha256 并用 Ed25519 私钥签名 → 静态体检（无 high 才 pass）→ 用 Studio 插件宿主安装 tgz 并冒烟 `gh_markdown` → 写入 `qa.json`、复制 tgz 到 `opc-library-site/ghstore-worker/dist/gh-markdown/1.0.0/`（完整发布时再复制到 `opc-library-site/data/ghstore/gh-markdown/1.0.0/` 并重建索引与目录）。

> 构建注意：worker 的外部依赖检查用正则扫描 bundle 文本中的 `import … from '…'`。页面默认示例里的代码块若写成 `import { marked } from 'marked'` 会被误判为外部 import 而构建失败，因此示例只保留 `await marked.parse('# Hello')` 等不含 `import … from` 字样的代码。

## 产物

- 文件：`gh-markdown-1.0.0.tgz`（npm pack 结构，`package/` 前缀：`package.json`、`cordis.patch.yml`、`index.js`）
- 相对地址：`ghstore/gh-markdown/1.0.0/gh-markdown-1.0.0.tgz`
- 校验值见 `qa.json`（`sha256` / `size` / `signature`）。

# gh-qrcode · qrcode 二维码生成器

把任意文本或链接生成二维码（PNG Data URL / SVG，支持自定义尺寸）——由 [node-qrcode](https://github.com/soldair/node-qrcode) 开源库经 ghstore `js-lib` 适配器转换成的双底座工具插件（Studio PI 宿主 / DSH NEXT 均可安装）。

## 基本信息

| 字段 | 值 |
| --- | --- |
| 条目 id / 插件包名 | `gh-qrcode` |
| 上游仓库 | https://github.com/soldair/node-qrcode |
| 上游版本 | `v1.5.4`（npm：`qrcode@1.5.4`） |
| 许可证 | MIT |
| 作者 | soldair |
| 适配器 | `js-lib`（JS/TS 库 → 工具插件） |
| 插件版本 | `1.0.0` |
| 分类 / 标签 | 工具 / 二维码、QR、生成 |

## 提供的工具

### `gh_qrcode`

把任意文本或链接生成二维码 SVG（支持自定义边长，默认 256）。

- 风险：`read-only`，审批：`none`
- 参数（JSON Schema，仅使用 DSH 支持的子集）：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `text` | string | 是 | 要编码到二维码中的文本或链接 |
| `size` | integer | 否 | 二维码边长（像素），默认 `256` |

- 输出：`{ "svg": string, "size": string }`；文本渲染为 SVG 字符串本身（`size` 为实际使用的边长，字符串形式，如 `"256"`）。

示例：

```json
// 入参
{ "text": "https://opc.gz009.com", "size": 256 }
// 出参（节选）
{ "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"256\" ...>...</svg>\n", "size": "256" }
// invokeTool 文本：即 svg 字段（完整 SVG 文本）
```

实现上调用 `qrcode@1.5.4` 的核心编码器与 SVG 渲染器：`QRCodeCore.create(text, { type: 'svg', margin: 2, width })` → `SvgRenderer.render(data, opts)`，输出与上游 `QRCode.toString(text, { type: 'svg', margin: 2, width })` 逐字节一致。

> 实现说明（与直接 `import QRCode from 'qrcode'` 的差异）：`qrcode` 的 Node 主入口会连带引入 `lib/renderer/png.js`（顶层 `require('fs')`、`fs.createWriteStream`）以及 `pngjs`。打成 ESM 单文件后既会命中 worker 静态体检的 `fs-write` high 规则，也会在运行期依赖 `require`。因此入口改为从同一 npm 包 `qrcode@1.5.4` 导入纯 JS 子模块 `qrcode/lib/core/qrcode.js`、`qrcode/lib/renderer/svg-tag.js`、`qrcode/lib/renderer/utils.js`，PNG Data URL 由内置的极简 PNG 编码器（`node:zlib` 的 `deflateSync` + CRC32）对同一份 QR 矩阵与像素布局编码生成；像素结果已与上游 `QRCode.toDataURL(text, { width, margin: 2 })` 逐像素比对一致。产物依赖 `qrcode@1.5.4` 未变，bundle 唯一引用的内置模块是 `node:zlib`。

## 应用界面

插件通过 Studio 的 `ctx.webServer` 注册了一个应用界面路由（`inject = ['tools', 'webServer']`）：

```js
ctx.webServer.register({
  kind: 'prefix',
  path: '/ghapps/gh-qrcode',
  handler(req, res) { /* API + 单页 HTML */ }
})
```

- **浏览器直接打开**：`/ghapps/gh-qrcode/` 显示中文二维码生成界面——输入文本、选择尺寸（256 / 320 / 512）、点「生成二维码」（或按 `Enter` / `Ctrl / ⌘ + Enter`，`Shift + Enter` 换行），结果区显示二维码图片与「下载 PNG」按钮。
- **JSON 接口**：`GET /ghapps/gh-qrcode/api?text=...&size=...`（`size` 也可写作 `w`；未传或非法时默认 `256`，上限截断到 `4096`）返回：

  ```json
  {
    "ok": true,
    "dataUrl": "data:image/png;base64,iVBORw0KGgo...",
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" ...>...</svg>\n",
    "size": 256
  }
  ```

  （`content-type: application/json; charset=utf-8`，`cache-control: no-store`；接口返回的 `size` 为数字边长。）空 `text` 返回 HTTP 400 `{ "ok": false, "error": "请输入要生成二维码的文本" }`；上游编码失败返回 HTTP 500 `{ "ok": false, "error": "..." }`。
- **嵌入 Studio**：在 Studio 插件中心的「管理」页选中本应用（已安装且启用）时，会直接以 iframe 嵌入显示 `/ghapps/gh-qrcode/` 这个界面，无需另开浏览器。
- `dataUrl` 为 `image/png` 的 Base64 Data URL（`QRCode.toDataURL(text, { width, margin: 2 })` 等价结果），`svg` 与工具输出一致；页面底部标注 `gh-qrcode v1.0.0 · 界面由插件路由 /ghapps/gh-qrcode 提供`。

## 文件

- `app.json`：商店条目清单（schema：`schema/app.schema.json`）。
- `recipe.json`：构建配方（schema：`schema/recipe.schema.json`）——依赖 `qrcode@1.5.4`，入口源码内联在 `entrySource`，esbuild 打包为单文件 ESM。`smoke` 使用 `text: "OPC"`（默认 256）并断言 `gh_qrcode` 返回的完整 SVG 文本（worker 的 `expectText` 为严格相等，SVG 对固定输入是确定性的）。
- `qa.json`：worker 产出的质检记录（tgz 大小 / sha256 / Ed25519 签名 / 静态体检 scan / 冒烟 smoke / 产物地址）。由 `opc-library-site/ghstore-worker/build.mjs` 生成，请勿手工编辑。

## 本地构建 / 发布

```powershell
# 只构建并写 qa.json + worker/dist，不改 index.json / catalog.json（推荐本地验证）
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-qrcode --skip-publish

# 完整构建并发布（复制产物到 opc-library-site/data/ghstore、重建 index.json、同步 catalog.json）
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-qrcode
```

流程：临时目录 `npm install --ignore-scripts` → esbuild 打包为单文件 ESM（无外部 import）→ `npm pack` → 计算 sha256 并用 Ed25519 私钥签名 → 静态体检（无 high 才 pass）→ 用 Studio 插件宿主安装 tgz 并冒烟 `gh_qrcode` → 写入 `qa.json`、复制 tgz 到 `opc-library-site/ghstore-worker/dist/gh-qrcode/1.0.0/`（完整发布时再复制到 `opc-library-site/data/ghstore/gh-qrcode/1.0.0/` 并重建索引与目录）。

## 产物

- 文件：`gh-qrcode-1.0.0.tgz`（npm pack 结构，`package/` 前缀：`package.json`、`cordis.patch.yml`、`index.js`）
- 相对地址：`ghstore/gh-qrcode/1.0.0/gh-qrcode-1.0.0.tgz`
- 校验值见 `qa.json`（`sha256` / `size` / `signature`）。

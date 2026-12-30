# gh-slugify · slugify 文本转 URL Slug

把任意文本转成 URL 友好的 slug（支持中文、自定义分隔符）——由 [slugify](https://github.com/simov/slugify) 开源库经 ghstore `js-lib` 适配器转换成的双底座工具插件（Studio PI 宿主 / DSH NEXT 均可安装）。

## 基本信息

| 字段 | 值 |
| --- | --- |
| 条目 id / 插件包名 | `gh-slugify` |
| 上游仓库 | https://github.com/simov/slugify |
| 上游版本 | `v1.6.9`（npm：`slugify@1.6.9`） |
| 许可证 | MIT |
| 作者 | simov |
| 适配器 | `js-lib`（JS/TS 库 → 工具插件） |
| 插件版本 | `1.1.0` |
| 分类 / 标签 | 文本处理 / 文本、slug、URL |

## 提供的工具

### `gh_slugify`

把任意文本转换成 URL 友好的 slug（转小写、严格模式、保留中文等 locale 字符）。

- 风险：`read-only`，审批：`none`
- 参数（JSON Schema，仅使用 DSH 支持的子集）：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `text` | string | 是 | 需要转换成 slug 的原始文本 |

- 输出：`{ "slug": string }`；文本渲染为 slug 字符串本身。

示例：

```json
// 入参
{ "text": "Hello World 双底座 2026!" }
// 出参
{ "slug": "hello-world-2026" }
// invokeTool 文本
"hello-world-2026"
```

实现上调用 `slugify(args.text, { lower: true, strict: true, locale: 'zh' })`。

## 应用界面

自 `1.1.0` 起，插件同时通过 Studio 的 `ctx.webServer` 注册了一个应用界面路由（`inject = ['tools', 'webServer']`）：

```js
ctx.webServer.register({
  kind: 'prefix',
  path: '/ghapps/gh-slugify',
  handler(req, res) { /* API + 单页 HTML */ }
})
```

- **浏览器直接打开**：`/ghapps/gh-slugify/` 显示中文输入界面（输入文本 → 点「生成 Slug」或按 `Ctrl / ⌘ + Enter` → 大号等宽结果区展示 slug）。
- **JSON 接口**：`/ghapps/gh-slugify/api?text=Hello%20World%202026!` 返回 `{ "ok": true, "slug": "hello-world-2026" }`（`content-type: application/json; charset=utf-8`，`cache-control: no-store`）。
- **嵌入 Studio**：在 Studio 插件中心的「管理」页选中本应用（已安装且启用）时，会直接以 iframe 嵌入显示 `/ghapps/gh-slugify/` 这个界面，无需另开浏览器。
- 界面与接口仅使用 Node / 浏览器内置能力，不引入任何额外依赖；页面底部标注 `gh-slugify v1.1.0 · 界面由插件路由 /ghapps/gh-slugify 提供`。

## 文件

- `app.json`：商店条目清单（schema：`schema/app.schema.json`）。
- `recipe.json`：构建配方（schema：`schema/recipe.schema.json`）——依赖 `slugify@1.6.9`，入口源码内联在 `entrySource`，esbuild 打包为单文件 ESM。
- `qa.json`：worker 产出的质检记录（tgz 大小 / sha256 / Ed25519 签名 / 静态体检 scan / 冒烟 smoke / 产物地址）。由 `opc-library-site/ghstore-worker/build.mjs` 生成，请勿手工编辑。

## 本地构建 / 发布

```powershell
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-slugify
```

流程：临时目录 `npm install --ignore-scripts` → esbuild 打包为单文件 ESM（无外部 import）→ `npm pack` → 计算 sha256 并用 Ed25519 私钥签名 → 静态体检（无 high 才 pass）→ 用 Studio 插件宿主安装 tgz 并冒烟 `gh_slugify` → 写入 `qa.json`、复制 tgz 到 `opc-library-site/data/ghstore/gh-slugify/1.1.0/`、重建 `index.json` 并同步 `opc-library-site/data/catalog.json` 的 `gh-apps` 库。

## 产物

- 文件：`gh-slugify-1.1.0.tgz`（npm pack 结构，`package/` 前缀）
- 相对地址：`ghstore/gh-slugify/1.1.0/gh-slugify-1.1.0.tgz`
- 校验值见 `qa.json`（`sha256` / `size` / `signature`）。

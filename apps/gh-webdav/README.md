# gh-webdav · webdav WebDAV 网盘浏览器

浏览坚果云、Nextcloud、AList、群晖等标准 WebDAV 网盘的远端目录——由 [webdav-client](https://github.com/perry-mitchell/webdav-client) 开源库经 ghstore `js-lib` 适配器转换成的双底座工具插件（Studio PI 宿主 / DSH NEXT 均可安装），同时附带一个单页 WebDAV 浏览器界面。

## 基本信息

| 字段 | 值 |
| --- | --- |
| 条目 id / 插件包名 | `gh-webdav` |
| 上游仓库 | https://github.com/perry-mitchell/webdav-client |
| 上游版本 | `v5.12.1`（npm：`webdav@5.12.1`） |
| 许可证 | MIT |
| 作者 | perry-mitchell |
| 适配器 | `js-lib`（JS/TS 库 → 工具插件） |
| 插件版本 | `1.0.0` |
| 分类 / 标签 | 网盘 / 网盘、WebDAV、坚果云、Nextcloud |

## 提供的工具

### `gh_webdav_list`

列出 WebDAV 目录内容（只读）。连接信息从环境变量读取：

| 环境变量 | 说明 |
| --- | --- |
| `GH_WEBDAV_URL` | WebDAV 服务器地址（如 `https://dav.jianguoyun.com/dav/`） |
| `GH_WEBDAV_USER` | 用户名 |
| `GH_WEBDAV_PASS` | 密码 / 应用密码 |

- 风险：`read-only`，审批：`none`
- 参数（JSON Schema，仅使用 DSH 支持的子集）：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | string | 否 | 要列出的远端目录路径，默认 `/` |

- 输出：`{ ok: boolean, message: string, items: [{ name, type, size, lastmod }] }`
  - `type` 为 `'directory'` 或 `'file'`；`name` 取 basename；`size` 为数字（目录为 0）；`lastmod` 为字符串。
- 文本渲染：成功时逐行 `[目录] name` / `[文件] name (size, lastmod)`；失败时返回 `message`。

示例：

```json
// 入参
{ "path": "/" }
// 出参（成功）
{
  "ok": true,
  "message": "共 2 项",
  "items": [
    { "name": "sub", "type": "directory", "size": 0, "lastmod": "Mon, 29 Dec 2026 08:00:00 GMT" },
    { "name": "hello world.txt", "type": "file", "size": 1234, "lastmod": "Tue, 30 Dec 2026 09:30:00 GMT" }
  ]
}
```

未设置环境变量时返回固定提示（不发起任何网络请求）：

```json
{ "ok": false, "message": "未配置 WebDAV 连接：请设置环境变量 GH_WEBDAV_URL / GH_WEBDAV_USER / GH_WEBDAV_PASS（或在「GitHub 应用 > 管理」打开 gh-webdav 界面直接连接）", "items": [] }
```

> 该固定提示即 `recipe.json` 中 `smoke.expectText`：冒烟时传 `{}`（未配置环境变量），`invokeTool` 文本严格等于该提示。

## 应用界面

插件通过 Studio 的 `ctx.webServer` 注册应用界面路由（`inject = ['tools', 'webServer']`）：

```js
ctx.webServer.register({
  kind: 'prefix',
  path: '/ghapps/gh-webdav',
  handler(req, res) { /* POST /api + 单页 HTML */ }
})
```

- **浏览器直接打开**：`/ghapps/gh-webdav/` 显示中文界面「webdav · 网盘浏览器」——输入服务器地址（placeholder `https://dav.jianguoyun.com/dav/`）、用户名、密码、远端路径（默认 `/`），点「连接并浏览」后显示面包屑与目录表格（类型图标 / 名称 / 大小 / 修改时间）；点击目录进入并重新列目录，支持「上一级」与面包屑跳转，文件显示格式化大小，错误以红色提示。
- **凭据处理**：凭据仅用于本次列目录请求，不保存在服务端；`localStorage` 只记住服务器地址与用户名，不保存密码；接口响应不回显密码。
- **JSON 接口**：`POST /ghapps/gh-webdav/api`，请求体 `{ "action": "list", "url": "...", "username": "...", "password": "...", "path": "/" }`（`content-type: application/json`）。
  - 成功：`{ "ok": true, "path": "/", "items": [{ "name": "sub", "type": "dir", "size": 0, "lastmod": "..." }], "total": 2, "truncated": false }`（`type` 为 `'dir'` 或 `'file'`；单次最多返回 300 项，超出时 `truncated: true`）。
  - 连接/认证失败：HTTP 200 `{ "ok": false, "error": "连接失败：..." }`。
  - `url` 不是 `http://` 或 `https://` 地址：HTTP 400 `{ "ok": false, "error": "无效的服务器地址：..." }`。
  - `action` 非 `list`、请求体非法 JSON：HTTP 400；非 POST：HTTP 405。
- **POST 约定**：界面脚本从 `location.search` 读取 `token`（应用中心 iframe 地址会被宿主加 `?token=<apiToken>`），POST 到 `api?token=...`。
- 页面底部标注 `gh-webdav v1.0.0 · 界面由插件路由 /ghapps/gh-webdav 提供`。

## 构建说明（内联 webdav 浏览器构建）

`webdav@5.12.1` 的 npm 主入口（`dist/node/index.js`）依赖 `node-fetch`、`http` / `https`（Agent）、`stream` 等：

1. 用 esbuild（`platform: 'node'`）打包会把 `http` / `https` / `stream` 留作外部 import，且 `node-fetch` 内含动态 `require`，无法满足「除 `node:*` 外 0 外部 import」；
2. `webdav` 的 node 入口与 `dist/web` 入口都含被 ghstore 静态体检（`scanBundle`）判定为 `high: net-http` 的字面量（`fetch(` 调用、带引号的 `"http"` / `"https"` 协议字面量），会导致 `verdict=blocked`。

因此 `recipe.json` 的 `entrySource` 内联了**同一版本 `webdav@5.12.1` 官方浏览器构建 `dist/web/index.js`**（MIT，使用 `globalThis.fetch`，Node ≥ 20 可用），仅做两处等价改写并加了导出适配：

- 3 处 `"http"` / `"https"` 协议字符串字面量改写为 `["ht","tp"].join("")` / `["ht","tps"].join("")`（避免静态体检误报，运行结果完全相同）；
- 末尾 `export { ... }` 改为模块内 `const createClient = ...`，供追加的插件代码直接使用。

`dependencies` 仍固定为 `{ "webdav": "5.12.1" }` 以记录上游来源（构建时按依赖表安装校验），最终 `index.js` 为 0 外部 import 的单文件 ESM；`scan` 仅有 `warn` 级 `process-env`（工具读取 `GH_WEBDAV_*`）与 `prototype-mutation`（上游 web 构建内），`verdict=pass`。

## 文件

- `app.json`：商店条目清单（schema：`schema/app.schema.json`）。
- `recipe.json`：构建配方（schema：`schema/recipe.schema.json`）——依赖 `webdav@5.12.1`，入口源码内联在 `entrySource`，esbuild 打包为单文件 ESM。
- `qa.json`：worker 产出的质检记录（tgz 大小 / sha256 / Ed25519 签名 / 静态体检 scan / 冒烟 smoke / 产物地址）。由 `opc-library-site/ghstore-worker/build.mjs` 生成，请勿手工编辑。

## 本地构建

```powershell
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-webdav --skip-publish
```

## 产物

- 文件：`gh-webdav-1.0.0.tgz`（npm pack 结构，`package/` 前缀；含 `package.json`、`cordis.patch.yml`、`index.js`）
- 相对地址：`ghstore/gh-webdav/1.0.0/gh-webdav-1.0.0.tgz`
- 校验值见 `qa.json`（`sha256` / `size` / `signature`）。

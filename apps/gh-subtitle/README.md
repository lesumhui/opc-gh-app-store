# gh-subtitle · subtitle 字幕转换与时间轴

解析 SRT / WebVTT 字幕、互转输出格式并按秒平移时间轴——由 [subtitle.js](https://github.com/gsantiago/subtitle.js) 开源库经 ghstore `js-lib` 适配器转换成的双底座工具插件（Studio PI 宿主 / DSH NEXT 均可安装）。

## 基本信息

| 字段 | 值 |
| --- | --- |
| 条目 id / 插件包名 | `gh-subtitle` |
| 上游仓库 | https://github.com/gsantiago/subtitle.js |
| 上游版本 | npm：`subtitle@4.2.2`（`source.ref`：`v4.2.2`，上游仓库未打该 tag，`sourceCommit` 回退为 ref 字符串） |
| 许可证 | MIT |
| 作者 | gsantiago |
| 适配器 | `js-lib`（JS/TS 库 → 工具插件） |
| 插件版本 | `1.0.0` |
| 分类 / 标签 | 剪辑 / 字幕、SRT、VTT、剪辑 |

## 提供的工具

### `gh_subtitle_convert`

解析 SRT / WebVTT 字幕并转换输出格式（srt / vtt），可按秒平移时间轴（负值提前，时间戳下限为 0）。

- 风险：`read-only`，审批：`none`
- 参数（JSON Schema，仅使用 DSH 支持的子集）：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `content` | string | 是 | 字幕原文（SRT 或 WebVTT，自动识别） |
| `to` | string（`srt` / `vtt`） | 否 | 输出格式；默认 `vtt`（WebVTT） |
| `shiftSeconds` | number | 否 | 时间轴偏移秒数，可正可负（如 `0.5` / `-1`），默认 `0` |

- 输出：`{ "content": string, "cues": integer, "format": string }`；文本渲染为转换后的字幕文本本身。
- 实现：`parseSync(content)` 自动识别 SRT / WebVTT → 对每条 cue 的 `data.start` / `data.end`（毫秒）加上 `Math.round(shiftSeconds * 1000)`，结果小于 0 时夹到 0 → `stringifySync(nodes, { format: 'WebVTT' | 'SRT' })`。`format` 为 `SRT` 或 `WebVTT`，`cues` 为实际 cue 节点数（不含 WebVTT 头节点）。

示例：

```json
// 入参
{
  "content": "1\n00:00:01,000 --> 00:00:02,000\n你好，subtitle\n\n2\n00:00:03,000 --> 00:00:04,000\n第二句\n",
  "to": "vtt",
  "shiftSeconds": 0.5
}
// 出参
{
  "content": "WEBVTT\n\n1\n00:00:01.500 --> 00:00:02.500\n你好，subtitle\n\n2\n00:00:03.500 --> 00:00:04.500\n第二句\n",
  "cues": 2,
  "format": "WebVTT"
}
```

> 格式说明：`subtitle@4.2.2` 仅支持 `SRT` 与 `WebVTT` 两种格式（`Format = 'SRT' | 'WebVTT'`），不支持 LRC / SubStationAlpha，因此 `to` 的 enum 只保留 `['srt', 'vtt']`，界面输出格式也只有 WebVTT / SRT。`cues` 统计实际 `type === 'cue'` 的节点（WebVTT 输入里的 `header` 头节点不计入）。

> 打包说明：`subtitle@4.2.2` 的入口是 CJS 构建（依赖链在加载时 `require('stream')` 等 Node 内置模块；esbuild 的 `module` 字段 ESM 构建也会拖入 `multipipe` / `readable-stream` 的 CJS `require('stream')`）。直接静态 import 打成 ESM 后，首次加载会抛 `Dynamic require of "stream" is not supported`。入口源码因此在首次工具调用 / API 请求时动态 `import('subtitle')`：加载瞬间临时把 `globalThis.require` 设为 `createRequire(import.meta.url)`，加载完成后在 `finally` 中恢复全局状态（唯一额外内置模块为 `node:module`）；之后解析 / 序列化均为纯同步调用。

## 应用界面

插件通过 Studio 的 `ctx.webServer` 注册应用界面路由（`inject = ['tools', 'webServer']`）：

```js
ctx.webServer.register({
  kind: 'prefix',
  path: '/ghapps/gh-subtitle',
  handler(req, res) { /* API + 单页 HTML */ }
})
```

- **浏览器直接打开**：`/ghapps/gh-subtitle/` 显示中文界面——左侧输入 SRT / WebVTT（默认示例为 3 条字幕的 SRT，建议 6000 字以内），右侧选择输出格式（WebVTT / SRT）与时间轴偏移秒数（可正负，如 `0.5` / `-1`），点击「转换」后结果区显示转换后的字幕，支持「复制结果」「下载」（按输出格式保存为 `.vtt` / `.srt`）。亦可按 `Ctrl / ⌘ + Enter` 触发转换。
- **JSON 接口（GET）**：`/ghapps/gh-subtitle/api?content=<URL 编码的字幕>&to=vtt|srt&shift=<秒>` 返回 `{ "ok": true, "content": "...", "cues": 2, "format": "WebVTT" }`（`content-type: application/json; charset=utf-8`，`cache-control: no-store`）；解析失败返回 HTTP 400 `{ "ok": false, "error": "字幕解析失败：..." }`。`to` 省略默认 `vtt`，`shift` 省略默认 `0`。
- **嵌入 Studio**：在 Studio 插件中心的「GitHub 商店」/应用中心选中本应用（已安装且启用）时，会以 iframe 嵌入显示 `/ghapps/gh-subtitle/` 界面。
- **POST token 约定**：界面脚本会读取 iframe 地址上的 `?token=<apiToken>`，并通过 `apiUrl()` 把 token 附加到 `api` 请求的查询串（当前字幕转换使用 GET，无需 POST）。GET/HEAD 本身免 token。
- 界面与接口仅使用 Node / 浏览器内置能力与已打包的 `subtitle@4.2.2`；页面底部标注 `gh-subtitle v1.0.0 · 界面由插件路由 /ghapps/gh-subtitle 提供`。

## 文件

- `app.json`：商店条目清单（schema：`schema/app.schema.json`）。
- `recipe.json`：构建配方（schema：`schema/recipe.schema.json`）——依赖 `subtitle@4.2.2`，入口源码内联在 `entrySource`，esbuild 打包为单文件 ESM。
- `qa.json`：worker 产出的质检记录（tgz 大小 / sha256 / Ed25519 签名 / 静态体检 scan / 冒烟 smoke / 产物地址）。由 `opc-library-site/ghstore-worker/build.mjs --skip-publish` 生成，请勿手工编辑。

## 本地构建（仅构建，不改索引/目录）

```powershell
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-subtitle --skip-publish
```

流程：临时目录 `npm install --ignore-scripts` → esbuild 打包为单文件 ESM（除 `node:*` 外 0 外部 import）→ `npm pack` → `sha256` + Ed25519 签名 → 静态体检 scan → 用 Studio 插件宿主安装 tgz 并冒烟 `gh_subtitle_convert` → 写入 `qa.json` 与 `ghstore-worker/dist/gh-subtitle/1.0.0/gh-subtitle-1.0.0.tgz`。`--skip-publish` 不复制到 `opc-library-site/data/ghstore/`、不改 `index.json` / `catalog.json`。

## 产物

- 文件：`gh-subtitle-1.0.0.tgz`（npm pack 结构，`package/` 前缀）
- 相对地址（正式发布后）：`ghstore/gh-subtitle/1.0.0/gh-subtitle-1.0.0.tgz`
- 校验值见 `qa.json`（`sha256` / `size` / `signature`）。

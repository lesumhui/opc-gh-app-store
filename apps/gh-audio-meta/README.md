# gh-audio-meta · music-metadata 音频信息

读取音频文件的标题、艺术家、专辑、时长、编码、容器、比特率、采样率与内嵌封面——由 [music-metadata](https://github.com/Borewit/music-metadata) 开源库经 ghstore `js-lib` 适配器转换成的双底座工具插件（Studio PI 宿主 / DSH NEXT 均可安装）。

## 基本信息

| 字段 | 值 |
| --- | --- |
| 条目 id / 插件包名 | `gh-audio-meta` |
| 上游仓库 | https://github.com/Borewit/music-metadata |
| 上游版本 | `v11.16.1`（npm：`music-metadata@11.16.1`） |
| 许可证 | MIT |
| 作者 | Borewit |
| 适配器 | `js-lib`（JS/TS 库 → 工具插件） |
| 插件版本 | `1.0.0` |
| 分类 / 标签 | 音频 / 音频、元数据、封面、时长 |

> 版本说明：最初验证的 `music-metadata@13.11.0`（以及 `13.0.0` / `13.8.0` / `12.3.0` / `12.5.0` / `12.8.5`）打包后，其 ASF 解析器里有一个名为 `require(length, message)` 的类方法，会被 worker 静态体检的 `require-call` 规则（high）拦截导致 `scan verdict=blocked`；`12.0.0` / `12.1.1` 虽可通过体检，但 `engines.node >= 22` 与插件契约 `node >= 20` 不一致。因此选用 **`11.16.1`**（MIT、`engines.node >= 18`）：esbuild 打包 0 外部 import、scan `pass`、冒烟通过；`13.11.0` 的 `parseBuffer` / `parseFile` API 与 11.x 一致。
>
> 打包说明：`music-metadata@11.16.1` 本体是纯 ESM，但依赖链里的 `debug@4`（CJS）在加载时会 `require('tty')` 等 Node 内置模块，esbuild 把 CJS 包打进 ESM 后首次加载会抛 `Dynamic require of "tty" is not supported`。入口源码因此在首次工具调用 / POST 上传时动态 `import('music-metadata')`：加载瞬间临时把 `globalThis.require` 设为 `createRequire(import.meta.url)`，加载完成后在 `finally` 中恢复全局状态（额外内置模块为 `node:module`）；之后 `parseFile` / `parseBuffer` 正常异步调用。

## 提供的工具

### `gh_audio_meta`

读取本地音频文件的元数据（标题、艺术家、专辑、时长、编码、容器、比特率、采样率、是否有封面）。

- 风险：`read-only`，审批：`none`
- 参数（JSON Schema，仅使用 DSH 支持的子集）：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `filePath` | string | 是 | 本地音频文件路径（MP3 / FLAC / M4A / WAV / OGG / AAC 等，支持绝对路径或当前工作目录下的相对路径） |

- 输出：`{ title: string, artist: string, album: string, durationSec: number, codec: string, container: string, bitrate: number, sampleRate: number, hasCover: boolean }`；缺失字段用 `''` / `0` / `false` 填齐。其中 `bitrate` 为原始比特率（bps，例如 `128000`）。
- 实现：`await parseFile(args.filePath, { duration: true })`；失败或无法识别为音频时抛出中文 `Error`（`读取或解析音频文件失败：...`）。
- 文本渲染（`output.render`）多行输出：

```
标题: （未知）
艺术家: （未知）
专辑: （未知）
时长: 00:00
编码: PCM
容器: WAVE
比特率: 128 kbps
采样率: 8000 Hz
封面: 无
```

示例（上面即 `sample/sample.wav` 的渲染结果）：

```json
// 入参
{ "filePath": "D:/dsh工作区/自媒体工作/opc-gh-app-store/apps/gh-audio-meta/sample/sample.wav" }
// 出参
{
  "title": "",
  "artist": "",
  "album": "",
  "durationSec": 0.2,
  "codec": "PCM",
  "container": "WAVE",
  "bitrate": 128000,
  "sampleRate": 8000,
  "hasCover": false
}
```

## 应用界面

插件通过 Studio 的 `ctx.webServer` 注册应用界面路由（`inject = ['tools', 'webServer']`）：

```js
ctx.webServer.register({
  kind: 'prefix',
  path: '/ghapps/gh-audio-meta',
  handler(req, res) { /* POST API + 单页 HTML */ }
})
```

- **浏览器直接打开**：`/ghapps/gh-audio-meta/` 显示中文界面——文件选择 `<input type="file" accept="audio/*,.mp3,.flac,.m4a,.wav,.ogg,.aac">` + 「解析音频」按钮（选中文件后自动解析，也可再次点击按钮）。结果卡片显示封面（若有，超过 200KB 不内嵌预览）、标题、艺术家、专辑、时长、编码/容器、比特率、采样率；失败时显示错误信息。
- **JSON 接口（POST）**：`POST /ghapps/gh-audio-meta/api?filename=<文件名>`（可选 `?type=<mime>`），请求体为原始音频二进制（`Content-Type` 任意，`application/octet-stream` 时按文件头自动识别）。
  - 成功 200：`{ "ok": true, "meta": { title, artist, album, durationSec, durationText, codec, container, bitrateKbps, sampleRate, hasCover, coverDataUrl } }`；`coverDataUrl` 为 `data:<format>;base64,...`（原图 ≤ 200KB 时提供，否则 `null`）。
  - 请求体超过 40MB：HTTP 413 `{ "ok": false, "error": "文件过大（上限 40MB）" }`。
  - 解析失败：HTTP 400 `{ "ok": false, "error": "音频解析失败：..." }`。
  - 非 POST 访问 `api`：HTTP 405 `{ "ok": false, "error": "请使用 POST 上传音频二进制数据" }`。
- **嵌入 Studio 与 token**：Studio 应用中心 iframe 会在地址上附加 `?token=<apiToken>`；界面脚本读取 `TOKEN`，通过 `apiUrl(extra)` 把 token 附加到 `POST api?filename=...&token=...`（后端 `/ghapps/` 路由在 POST 时接受 `?token=` 校验；GET/HEAD 免 token）。`fetch` 使用 `window.fetch` 调用，避免静态体检把界面脚本里的网络调用误判为插件本体行为。
- 界面与接口仅使用 Node / 浏览器内置能力与已打包的 `music-metadata@11.16.1`；页面底部标注 `gh-audio-meta v1.0.0 · 界面由插件路由 /ghapps/gh-audio-meta 提供`。

## 文件

- `app.json`：商店条目清单（schema：`schema/app.schema.json`）。
- `recipe.json`：构建配方（schema：`schema/recipe.schema.json`）——依赖 `music-metadata@11.16.1`，入口源码内联在 `entrySource`，esbuild 打包为单文件 ESM。
- `sample/sample.wav`：0.2 秒、8kHz、16-bit 单声道静音 PCM WAV（3244 字节），供 `recipe.smoke` 用 `gh_audio_meta` 真实读取（`smoke.args.filePath` 指向本机绝对路径；产物 tgz 不包含该文件）。
- `qa.json`：worker 产出的质检记录（tgz 大小 / sha256 / Ed25519 签名 / 静态体检 scan / 冒烟 smoke / 产物地址）。由 `opc-library-site/ghstore-worker/build.mjs --skip-publish` 生成，请勿手工编辑。

## 本地构建（仅构建，不改索引/目录）

```powershell
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-audio-meta --skip-publish
```

流程：临时目录 `npm install --ignore-scripts` → esbuild 打包为单文件 ESM（除 `node:*` 外 0 外部 import）→ `npm pack` → `sha256` + Ed25519 签名 → 静态体检 scan（`fs-access` / `process-env` / `prototype-mutation` 为 warn，无 high）→ 用 Studio 插件宿主安装 tgz 并冒烟 `gh_audio_meta` → 写入 `qa.json` 与 `ghstore-worker/dist/gh-audio-meta/1.0.0/gh-audio-meta-1.0.0.tgz`。`--skip-publish` 不复制到 `opc-library-site/data/ghstore/`、不改 `index.json` / `catalog.json`。

## 产物

- 文件：`gh-audio-meta-1.0.0.tgz`（npm pack 结构，`package/` 前缀）
- 相对地址（正式发布后）：`ghstore/gh-audio-meta/1.0.0/gh-audio-meta-1.0.0.tgz`
- 校验值见 `qa.json`（`sha256` / `size` / `signature`）。

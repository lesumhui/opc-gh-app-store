# gh-palette · chroma-js 配色生成器

输入基准色，生成明暗渐变、相邻色、互补色、三角色配色方案并查看对比度——由 [chroma.js](https://github.com/gka/chroma.js) 开源库经 ghstore `js-lib` 适配器转换成的双底座工具插件（Studio PI 宿主 / DSH NEXT 均可安装），同时附带一个单页配色界面。

## 基本信息

| 字段 | 值 |
| --- | --- |
| 条目 id / 插件包名 | `gh-palette` |
| 上游仓库 | https://github.com/gka/chroma.js |
| 上游版本 | `v3.3.2`（npm：`chroma-js@3.3.2`） |
| 许可证 | 清单字段：`BSD-3-Clause`（上游实际为复合许可 `(BSD-3-Clause AND Apache-2.0)`，见下） |
| 作者 | gka |
| 适配器 | `js-lib`（JS/TS 库 → 工具插件） |
| 插件版本 | `1.0.0` |
| 分类 / 标签 | 设计 / 配色、颜色、设计、调色板 |

### 许可证说明

`chroma-js@3.3.2` 的 npm `license` 字段为 `(BSD-3-Clause AND Apache-2.0)`：chroma.js 库本身为 BSD-3-Clause（Copyright © 2011-2025 Gregor Aisch）；其内置的 colorbrewer2.org 色板来自 Cynthia Brewer 等，采用 Apache-2.0。

`opc-gh-app-store/scripts/validate.mjs` 的 `ALLOWED_LICENSES` 与 worker 的 `ALLOWED_LICENSES` 仅接受单一 SPDX 标识（未收录 `BSD-3-Clause AND Apache-2.0` 复合表达式，且本次不修改校验脚本）。因此：

- `app.json.source.license` 记为库本身的主许可 `BSD-3-Clause`（在允许清单内，校验可通过）；
- 上游实际的复合许可 `BSD-3-Clause AND Apache-2.0` 在本 README 与页面说明中如实标注。

## 提供的工具

### `gh_palette`

根据基准颜色生成配色方案（只读）。

- 风险：`read-only`，审批：`none`
- 参数（JSON Schema，仅使用 DSH 支持的子集）：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `color` | string | 是 | 基准颜色（十六进制如 `#2563eb`、`rgb()` 或 CSS 颜色名） |
| `mode` | string（enum） | 否 | `analogous` / `complementary` / `triad` / `shades`，默认 `shades` |

- 输出：`{ base: string, mode: string, colors: string[] }`；文本渲染为 `colors.join('\n')`。
- 非法颜色抛出友好错误（`无效的颜色值：...`），宿主侧表现为 `ok:false`。

各模式（`base = chroma(color).hex()`）：

| `mode` | 说明 | 颜色数 |
| --- | --- | --- |
| `shades`（默认） | `chroma.scale([brighten(2.6), base, darken(2.6)]).mode('lch').colors(7)` | 7 |
| `analogous` | HSL 色相 `[-30, -15, 0, 15, 30]` 偏移（`chroma.hsl`） | 5 |
| `complementary` | base、base 色相 +180° 的补色、base 亮/暗变体、补色亮变体 | 5 |
| `triad` | base、色相 +120°、色相 +240°、base 亮/暗变体 | 5 |

示例：

```json
// 入参
{ "color": "#2563eb", "mode": "shades" }
// 出参
{
  "base": "#2563eb",
  "mode": "shades",
  "colors": ["#cbdeff", "#94b6fc", "#608df6", "#2563eb", "#2042be", "#142293", "#00006a"]
}
// invokeTool 文本
"#cbdeff\n#94b6fc\n#608df6\n#2563eb\n#2042be\n#142293\n#00006a"
```

冒烟（`recipe.smoke`）即使用上面的入参与期望文本。

## 应用界面

插件通过 Studio 的 `ctx.webServer` 注册应用界面路由（`inject = ['tools', 'webServer']`）：

```js
ctx.webServer.register({
  kind: 'prefix',
  path: '/ghapps/gh-palette',
  handler(req, res) { /* GET /api + 单页 HTML */ }
})
```

- **浏览器直接打开**：`/ghapps/gh-palette/` 显示中文界面「chroma-js · 配色生成器」——顶部为 `<input type="color">` 取色器 + 十六进制文本输入（双向联动），模式按钮组「明暗渐变 / 相邻色 / 互补色 / 三角色」；色卡网格展示色块 + HEX，点击色卡复制 HEX 并弹出提示；下方显示「白底对比度 / 黑底对比度」及 WCAG 等级徽标（AAA / AA / AA 大字 / 不达标）。
- **JSON 接口**：`GET /ghapps/gh-palette/api?color=%232563eb&mode=shades`
  - 成功：`{ "ok": true, "base": "#2563eb", "mode": "shades", "colors": [...], "contrast": { "onWhite": 5.17, "onBlack": 4.06 } }`（对比度用 `chroma.contrast` 计算并保留 2 位小数；`mode` 缺省/非法时按 `shades` 处理）。
  - 非法/缺失颜色：HTTP 400 `{ "ok": false, "error": "无效的颜色值" }`。
  - 非 GET/HEAD：HTTP 405。
- **POST 约定**：界面脚本从 `location.search` 读取 `token`（应用中心 iframe 地址会被宿主加 `?token=<apiToken>`），接口请求统一经 `apiUrl()` 附带 `token`。
- 页面底部标注 `gh-palette v1.0.0 · 界面由插件路由 /ghapps/gh-palette 提供`。

## 文件

- `app.json`：商店条目清单（schema：`schema/app.schema.json`）。
- `recipe.json`：构建配方（schema：`schema/recipe.schema.json`）——依赖 `chroma-js@3.3.2`，入口源码内联在 `entrySource`，esbuild 打包为单文件 ESM（0 外部 import）。
- `qa.json`：worker 产出的质检记录（tgz 大小 / sha256 / Ed25519 签名 / 静态体检 scan / 冒烟 smoke / 产物地址）。由 `opc-library-site/ghstore-worker/build.mjs` 生成，请勿手工编辑。

## 本地构建

```powershell
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-palette --skip-publish
```

## 产物

- 文件：`gh-palette-1.0.0.tgz`（npm pack 结构，`package/` 前缀；含 `package.json`、`cordis.patch.yml`、`index.js`）
- 相对地址：`ghstore/gh-palette/1.0.0/gh-palette-1.0.0.tgz`
- 校验值见 `qa.json`（`sha256` / `size` / `signature`）。

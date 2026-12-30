# OPC GitHub 开源应用商店 · 索引仓（opc-gh-app-store）

把 GitHub 上的开源项目（JS/TS 库、MCP 服务、CLI、技能包等）登记、转换、体检、签名后，以**双底座可安装插件**（Studio PI 宿主 + DSH NEXT）的形式分发给用户的**索引仓库**。

- 主仓：GitHub `opc-gh-app-store`（PR 校验、Issues 收集新应用需求）
- 镜像：Gitee `opc-gh-app-store`（国内访问加速，内容与主仓保持一致，由镜像脚本 / 手动 fork-sync 同步）
- opc 站点：`opc-library-site`（读取本仓 `index.json` 后同步到 `data/catalog.json` 的 `gh-apps` 库，并通过 `/api/market/gh-apps`、`/library/gh-apps` 提供目录 API 与页面）
- 产物（`.tgz`）**不入本仓**，发布到 GitHub Releases / Gitee 附件 / 对象存储 CDN / 本地站点静态通道，由 `qa.json` 与 `index.json` 的 `artifact.urls[]` 给出地址

契约：`ai-staff-studio-core/deliverables/ghstore-contract-v1.md`（签名 §2、产物 §3、索引仓 §4）。

## 目录结构

```
opc-gh-app-store/
├─ README.md                      本文件
├─ schema/
│  ├─ app.schema.json             条目清单 apps/<id>/app.json 的 JSON Schema（draft-07）
│  ├─ recipe.schema.json          构建配方 apps/<id>/recipe.json 的 JSON Schema
│  └─ index.schema.json           根 index.json 的 JSON Schema
├─ apps/
│  └─ <id>/
│     ├─ app.json                 商店条目清单（元数据、来源、工具声明、插件版本）
│     ├─ recipe.json              构建配方（适配器、依赖、入口源码、冒烟用例）
│     ├─ README.md                应用说明（给用户看）
│     └─ qa.json                  worker 产出的质检记录（sha256 / 签名 / 体检 / 冒烟）
├─ index.json                     汇总索引（由 apps/*/qa.json + app.json 生成）
├─ scripts/
│  ├─ validate.mjs                零依赖校验脚本（CI 用）
│  └─ build-index.mjs             从 apps/* 重建 index.json（支持 --check）
└─ .github/workflows/validate.yml PR / push 时校验清单、配方、许可证与索引一致性
```

## 容量规则（重要）

本仓**只放清单 / 配方 / README / qa.json / index.json**：

- ❌ 不放任何 `.tgz` 产物、`node_modules`、`dist`、截图、大体积样例文件
- 单个 `apps/<id>/*.json` 建议 < 64 KB（`entrySource` 内联源码控制在几百行内，复杂逻辑应拆成上游依赖）
- 单个 `.tgz` 产物上限 **5 MB**（worker 体检硬限制；超过即判定 blocked）
- 产物放 Releases / CDN（见 `artifact.urls[]`），本仓只保存校验元数据（`sha256` / `size` / `signature`）

## 如何新增一个应用（以 `js-lib` 为例）

1. 确认上游仓库有明确的开源许可证，且在 `scripts/validate.mjs` 的 `ALLOWED_LICENSES` 清单内（MIT / ISC / Apache-2.0 / BSD-2/3-Clause / MPL-2.0 / LGPL / GPL / AGPL / Unlicense / CC0 等）。
2. 新建目录 `apps/<id>/`，`<id>` 即插件包名：小写 `[a-z0-9-_]`，建议 `gh-<短名>`，全仓唯一。
3. 写 `app.json`（字段见 `schema/app.schema.json`）：
   - `id`、`name`、`title`、`summary`、`category`、`adapter`（`js-lib | mcp | cli | skill | external-app`）
   - `source`: `{ repo: "https://github.com/<owner>/<repo>", ref: "<tag/commit>", npm?: "<pkg>@<version>", license, author }`
   - `tags`、`tools`（`name` 匹配 `/^[A-Za-z][A-Za-z0-9_-]{0,63}$/`，建议 `gh_` 前缀，不得为 `run_code`；`risk: read-only | side-effect`；`approval: none | required`）
   - `status: "published"`、`pluginVersion`（semver）
4. 写 `recipe.json`（字段见 `schema/recipe.schema.json`）：
   - `adapter: "js-lib"`、`pluginVersion`（与 app.json 一致）
   - `esbuild: { format: "esm", target: "node20", minify: false }`
   - `dependencies: { "<npm 包>": "<版本>" }`
   - `entrySource`：入口源码字符串。必须 `import <lib> from '<pkg>'`、`export const inject = ['tools']`、`export function apply(ctx, config)`；在 `apply` 里 `ctx.tools.register({ name, description, parameters, output: { schema, render }, execute, risk, approval })`。
     - `parameters` / `output.schema` 只用 DSH 支持的 JSON Schema 子集：`type` / `oneOf` / `properties` / `required` / `additionalProperties`（仅 boolean）/ `items` / `enum` / `const` + annotations（`description` / `title` / `default` / `examples`）；不要用 `anyOf` / `allOf` / `$ref` / `$defs` / `patternProperties` / `minimum` / `maxLength` / `pattern` / `format` / `nullable`。
   - `tools`：与 `app.json` 的 `tools` 一一对应（name / risk / approval 必须一致）
   - `smoke`: `{ tool, args, expectText }`，worker 会用 Studio 插件宿主真实安装 tgz 并调用工具，`invokeTool` 的文本必须等于 `expectText`
   - `config: []`
5. 写 `apps/<id>/README.md`（用途、工具参数/输出、示例、许可证）。
6. 本地构建 + 质检 + 发布（见下节），worker 会写出 `qa.json`、复制产物、重建 `index.json` 并同步 `catalog.json`。
7. 提交 PR：只提交 `apps/<id>/{app.json,recipe.json,README.md,qa.json}` 与更新后的 `index.json`；CI 运行 `node scripts/validate.mjs` 与 `node scripts/build-index.mjs --check`。

## 本地构建 / 发布

构建 worker 位于 `opc-library-site/ghstore-worker/`（Node ESM；esbuild 复用 `dsh-media-desk/node_modules/esbuild`）：

```powershell
# 构建单个应用：临时目录 npm install → esbuild 打包 → npm pack → sha256 + Ed25519 签名
# → 静态体检 → 宿主冒烟 → 写 qa.json / 复制 tgz / 重建 index.json / 同步 catalog.json
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --app gh-slugify

# 构建全部 apps/*
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\build.mjs --all

# 仅发布（复用已构建的 tgz 与 qa.json，重新复制产物 / 重建 index.json / 同步 catalog.json）
node D:\dsh工作区\自媒体工作\opc-library-site\ghstore-worker\publish.mjs --app gh-slugify
```

产物落盘位置：

- 本仓：`apps/<id>/qa.json`、`index.json`
- 本地镜像：`opc-library-site/data/ghstore/<id>/<version>/<id>-<version>.tgz`（站点以 `GET /ghstore/<id>/<version>/<file>.tgz` 静态提供）
- 站点目录：`opc-library-site/data/catalog.json` 的 `libraries["gh-apps"]` 与顶层 `updatedAt`

发布到生产（Releases / CDN）后，把绝对 URL 放到 `qa.json` 与 `index.json` 的 `urls[]` 前面、本地 `ghstore/...` 相对路径保留在后面即可（客户端按顺序尝试）。

更多细节（环境变量 `GHSTORE_SIGN_KEY` / `GITHUB_TOKEN`、签名消息格式、体检规则、冒烟流程）见 `opc-library-site/ghstore-worker/README.md`。

## 签名与校验（契约 §2）

- 私钥：`opc-library-site/ghstore-worker/keys/ghstore-signing-key.pem`（PKCS8 PEM，Ed25519，**仅开发用**；生产应放密钥托管 / CI Secret）
- 公钥写死在 `ai-staff-studio-core/src/ghstore.js`；客户端下载后同时校验 `sha256` 与签名，任一不过拒绝安装
- 待签名消息（UTF-8，`\n` 换行，末尾带 `\n`）：

```
ghstore-v1
<id>@<version>
<sha256 小写 hex>
<sourceCommit>
```

## Gitee / GitHub 双镜像说明

- **GitHub 为主仓**：所有 PR、Issue、Actions 校验以 GitHub 为准；Releases 托管 `.tgz` 产物（主地址）。
- **Gitee 为只读镜像**：同步主仓的 `main` 分支（含 `apps/`、`schema/`、`index.json`、`scripts/`），供国内用户直连拉取索引与文档；不要求 Gitee 跑 PR 校验。
- 同步方式：在 Gitee 仓库「管理 → 仓库镜像管理」配置 pull 镜像（从 GitHub 定时拉取），或由维护者在本地 `git push gitee main --force` / CI 定时同步；同步后核对两边 `index.json` 内容一致（可用 `node scripts/build-index.mjs --check`）。
- 产物地址：`urls[]` 中同时列出 GitHub Releases 绝对地址、Gitee 附件/镜像 CDN 绝对地址，最后放本地/opc 的 `ghstore/...` 相对路径；客户端按顺序回退。
- 本仓任何脚本不依赖 GitHub 专有 API，Gitee 镜像上的 README / schema / scripts 可直接使用。

## 校验规则摘要（CI）

`node scripts/validate.mjs` 校验：

1. `apps/*/app.json` 符合 `schema/app.schema.json`
2. `apps/*/recipe.json` 符合 `schema/recipe.schema.json`
3. `id` 全仓唯一且等于目录名
4. `source.license` 在允许清单内（`ALLOWED_LICENSES`）
5. `adapter` / `pluginVersion` 在 app 与 recipe 间一致；工具名唯一、risk/approval 一致；`smoke.tool` 在工具清单内
6. `js-lib` 的 `entrySource` 导出 `inject` 与 `apply`；裸模块 import 必须已在 `dependencies` 声明
7. `qa.json`（若存在）：id/version/sourceRef 与 app 对应、`sha256` 为 64 位小写 hex、`scan.verdict === "pass"` 且无 high、`smoke.ok === true`、artifact 字段自洽
8. `index.json`（若存在）：符合 `schema/index.schema.json`，条目 id 唯一，`versionInfo` 与对应 `qa.json` 一致，包含所有已发布且有 qa.json 的应用

零外部依赖：CI 不执行 `npm install`，只用 `actions/checkout` + `actions/setup-node` + Node 内置模块。

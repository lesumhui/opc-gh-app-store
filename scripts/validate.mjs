#!/usr/bin/env node
/**
 * ghstore 索引仓校验脚本（零外部依赖，仅用 Node 内置模块）
 *
 * 用法：node scripts/validate.mjs
 * CI：.github/workflows/validate.yml 在 PR / push 时调用。
 *
 * 校验内容：
 *  1. apps/<dir>/app.json 符合 schema/app.schema.json
 *  2. apps/<dir>/recipe.json 符合 schema/recipe.schema.json
 *  3. app.id 全仓唯一，且与目录名一致
 *  4. source.license 在允许清单 ALLOWED_LICENSES 内
 *  5. adapter / pluginVersion 在 app.json 与 recipe.json 间一致；工具名唯一、risk/approval 一致；冒烟工具在工具清单内
 *  6. js-lib 配方：入口源码导出 inject 与 apply；裸模块 import 必须声明在 dependencies 中
 *  7. apps/<dir>/qa.json（存在时）：字段完整、id/version 与 app 对应、sha256 为 64 位小写 hex、scan.verdict 必须为 pass
 *  8. index.json（存在时）：符合 schema/index.schema.json，条目 id 唯一，版本信息与 qa.json 一致，不包含 apps/ 中不存在的条目
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** 允许进入商店的上游许可证（SPDX 标识，比较时忽略大小写）。 */
export const ALLOWED_LICENSES = [
  'MIT',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'BlueOak-1.0.0',
  'Unlicense',
  'CC0-1.0',
  'CC-BY-4.0',
  'CC-BY-SA-4.0',
  'Zlib',
  'BSL-1.0',
  'Python-2.0',
  'Artistic-2.0',
  'MPL-2.0',
  'EPL-2.0',
  'LGPL-2.1-only',
  'LGPL-2.1-or-later',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'GPL-2.0-only',
  'GPL-2.0-or-later',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
]

const ADAPTER_LABELS = {
  'js-lib': 'JS/TS 库 → 工具插件',
  mcp: 'MCP 服务 → 工具插件',
  cli: 'CLI 工具 → 工具插件',
  skill: '技能包 → 插件',
  'external-app': '外部应用 → 下载/启动',
}

// ---------------------------------------------------------------------------
// JSON Schema draft-07 子集校验器（覆盖本仓 schema 用到的关键字）
// ---------------------------------------------------------------------------
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function resolveRef(ref, root) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) throw new Error(`仅支持本地 $ref：${ref}`)
  let cur = root
  for (const seg of ref.slice(2).split('/')) {
    cur = cur?.[seg.replace(/~1/g, '/').replace(/~0/g, '~')]
    if (cur === undefined) throw new Error(`$ref 无法解析：${ref}`)
  }
  return cur
}

function typeMatches(expected, value) {
  const actual = typeOf(value)
  if (expected === 'integer') return actual === 'number' && Number.isInteger(value)
  if (expected === 'number') return actual === 'number' && Number.isFinite(value)
  return actual === expected
}

function validateSchema(schema, value, root = schema, path = '$') {
  const errors = []
  if (schema === true || schema === undefined || schema === null) return errors
  if (schema === false) return [`${path}: 不允许出现`]
  if (schema.$ref) {
    errors.push(...validateSchema(resolveRef(schema.$ref, root), value, root, path))
    return errors
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type]
    if (!types.some((t) => typeMatches(t, value))) {
      errors.push(`${path}: 类型应为 ${types.join('|')}，实际为 ${typeOf(value)}`)
      return errors
    }
  }
  if (schema.const !== undefined && !eq(schema.const, value)) errors.push(`${path}: 必须等于 ${JSON.stringify(schema.const)}`)
  if (Array.isArray(schema.enum) && !schema.enum.some((item) => eq(item, value))) {
    errors.push(`${path}: 必须是 ${schema.enum.map((x) => JSON.stringify(x)).join(' / ')} 之一，实际为 ${JSON.stringify(value)}`)
  }
  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && [...value].length < schema.minLength) errors.push(`${path}: 长度不能小于 ${schema.minLength}`)
    if (typeof schema.maxLength === 'number' && [...value].length > schema.maxLength) errors.push(`${path}: 长度不能大于 ${schema.maxLength}`)
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${path}: 不匹配模式 ${schema.pattern}`)
    if (schema.format === 'date-time' && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
      errors.push(`${path}: 不是合法 date-time`)
    }
  }
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) errors.push(`${path}: 不能小于 ${schema.minimum}`)
    if (typeof schema.maximum === 'number' && value > schema.maximum) errors.push(`${path}: 不能大于 ${schema.maximum}`)
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) errors.push(`${path}: 元素个数不能少于 ${schema.minItems}`)
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) errors.push(`${path}: 元素个数不能多于 ${schema.maxItems}`)
    if (schema.uniqueItems === true) {
      const seen = new Set(value.map((x) => JSON.stringify(x)))
      if (seen.size !== value.length) errors.push(`${path}: 元素必须唯一`)
    }
    if (schema.items !== undefined && !Array.isArray(schema.items)) {
      value.forEach((item, i) => errors.push(...validateSchema(schema.items, item, root, `${path}[${i}]`)))
    }
  }
  if (isObj(value)) {
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) errors.push(`${path}: 缺少必填字段 "${key}"`)
    }
    const props = isObj(schema.properties) ? schema.properties : {}
    for (const [key, val] of Object.entries(value)) {
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        errors.push(...validateSchema(props[key], val, root, `${path}.${key}`))
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}: 不允许额外字段 "${key}"`)
      } else if (isObj(schema.additionalProperties)) {
        errors.push(...validateSchema(schema.additionalProperties, val, root, `${path}.${key}`))
      }
    }
  }
  if (schema.allOf) for (const sub of schema.allOf) errors.push(...validateSchema(sub, value, root, path))
  if (schema.anyOf) {
    if (!schema.anyOf.some((sub) => validateSchema(sub, value, root, path).length === 0)) errors.push(`${path}: 不满足 anyOf 中任一分支`)
  }
  if (schema.oneOf) {
    const hits = schema.oneOf.filter((sub) => validateSchema(sub, value, root, path).length === 0).length
    if (hits !== 1) errors.push(`${path}: 必须恰好满足 oneOf 中一个分支（实际 ${hits} 个）`)
  }
  if (schema.not && validateSchema(schema.not, value, root, path).length === 0) errors.push(`${path}: 命中了禁止的 not 分支`)
  if (schema.if) {
    const hit = validateSchema(schema.if, value, root, path).length === 0
    if (hit && schema.then) errors.push(...validateSchema(schema.then, value, root, path))
    if (!hit && schema.else) errors.push(...validateSchema(schema.else, value, root, path))
  }
  return errors
}

// ---------------------------------------------------------------------------
function readJson(file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  return JSON.parse(text)
}

function main() {
  const errors = []
  const warnings = []
  const schemaDir = join(ROOT, 'schema')
  const appSchema = readJson(join(schemaDir, 'app.schema.json'))
  const recipeSchema = readJson(join(schemaDir, 'recipe.schema.json'))
  const indexPath = join(ROOT, 'index.json')
  const indexSchemaPath = join(schemaDir, 'index.schema.json')
  const appsDir = join(ROOT, 'apps')
  const allowedLower = new Set(ALLOWED_LICENSES.map((x) => x.toLowerCase()))

  const appDirs = existsSync(appsDir)
    ? readdirSync(appsDir).filter((name) => statSync(join(appsDir, name)).isDirectory())
    : []
  if (appDirs.length === 0) errors.push('apps/ 下没有任何应用目录')

  const seenIds = new Map()
  const apps = []

  for (const dir of appDirs.sort()) {
    const base = join(appsDir, dir)
    const appFile = join(base, 'app.json')
    const recipeFile = join(base, 'recipe.json')
    if (!existsSync(appFile)) { errors.push(`apps/${dir}: 缺少 app.json`); continue }
    if (!existsSync(recipeFile)) { errors.push(`apps/${dir}: 缺少 recipe.json`); continue }
    if (!existsSync(join(base, 'README.md'))) warnings.push(`apps/${dir}: 缺少 README.md`)

    let app
    let recipe
    try { app = readJson(appFile) } catch (err) { errors.push(`apps/${dir}/app.json: 不是合法 JSON（${err.message}）`); continue }
    try { recipe = readJson(recipeFile) } catch (err) { errors.push(`apps/${dir}/recipe.json: 不是合法 JSON（${err.message}）`); continue }

    for (const msg of validateSchema(appSchema, app, appSchema, 'app')) errors.push(`apps/${dir}/app.json ${msg}`)
    for (const msg of validateSchema(recipeSchema, recipe, recipeSchema, 'recipe')) errors.push(`apps/${dir}/recipe.json ${msg}`)

    const isExternalApp = Boolean(app && typeof app === 'object' && app.adapter === 'external-app')
    if (app && typeof app === 'object') {
      if (app.id !== dir) errors.push(`apps/${dir}: 目录名必须等于 app.id（${JSON.stringify(app.id)}）`)
      if (typeof app.id === 'string') {
        if (seenIds.has(app.id)) errors.push(`app.id 重复：${app.id}（${seenIds.get(app.id)} 与 ${dir}）`)
        else seenIds.set(app.id, dir)
      }
      if (app.source && typeof app.source.license === 'string' && !allowedLower.has(app.source.license.toLowerCase())) {
        errors.push(`apps/${dir}: 许可证 ${JSON.stringify(app.source.license)} 不在允许清单内（见 scripts/validate.mjs ALLOWED_LICENSES）`)
      }
      const toolNames = new Set()
      for (const tool of Array.isArray(app.tools) ? app.tools : []) {
        if (toolNames.has(tool.name)) errors.push(`apps/${dir}: app.json 工具名重复 ${tool.name}`)
        toolNames.add(tool.name)
      }
      // external-app（外部桌面 GUI 应用：只做下载/启动条目，不自动转换、不打 tgz、不注册工具/网页路由）
      if (isExternalApp) {
        if (toolNames.size > 0) errors.push(`apps/${dir}: adapter=external-app 不声明工具（tools 必须为空数组）`)
        if (app.webRoute) errors.push(`apps/${dir}: adapter=external-app 不应声明 webRoute（不注册网页路由）`)
        const ext = app.externalApp
        if (!ext || typeof ext !== 'object' || Array.isArray(ext)) {
          errors.push(`apps/${dir}: adapter=external-app 必须在 app.json 声明 externalApp（homepage / repo / platforms）`)
        } else {
          for (const key of ['homepage', 'repo', 'releasesPage', 'releaseApi']) {
            if (ext[key] !== undefined && !/^https?:\/\//i.test(String(ext[key]))) errors.push(`apps/${dir}: externalApp.${key} 必须是 http(s) 地址`)
          }
          const plats = Array.isArray(ext.platforms) ? ext.platforms : []
          if (plats.length === 0) errors.push(`apps/${dir}: externalApp.platforms 至少 1 个平台下载地址`)
          plats.forEach((p, i) => {
            if (!p || !/^https?:\/\//i.test(String(p.url || ''))) errors.push(`apps/${dir}: externalApp.platforms[${i}].url 必须是 http(s) 地址`)
            if (!p || !p.os || !p.label) errors.push(`apps/${dir}: externalApp.platforms[${i}] 缺少 os 或 label`)
          })
          if (ext.launch && ext.launch.url !== undefined && !/^https?:\/\//i.test(String(ext.launch.url))) errors.push(`apps/${dir}: externalApp.launch.url 必须是 http(s) 地址`)
        }
      } else if (toolNames.size === 0) {
        errors.push(`apps/${dir}: ${app.adapter} 应用至少声明 1 个工具（tools 不能为空）`)
      }
    }

    if (app && recipe && typeof app === 'object' && typeof recipe === 'object') {
      if (app.adapter !== recipe.adapter) errors.push(`apps/${dir}: app.adapter（${app.adapter}）与 recipe.adapter（${recipe.adapter}）不一致`)
      if (app.pluginVersion !== recipe.pluginVersion) errors.push(`apps/${dir}: app.pluginVersion（${app.pluginVersion}）与 recipe.pluginVersion（${recipe.pluginVersion}）不一致`)
      const appTools = new Map((app.tools || []).map((t) => [t.name, t]))
      const recTools = new Set()
      for (const tool of Array.isArray(recipe.tools) ? recipe.tools : []) {
        if (recTools.has(tool.name)) errors.push(`apps/${dir}: recipe.json 工具名重复 ${tool.name}`)
        recTools.add(tool.name)
        const at = appTools.get(tool.name)
        if (!at) errors.push(`apps/${dir}: recipe.json 工具 ${tool.name} 未在 app.json tools 中声明`)
        else if (at.risk !== tool.risk || at.approval !== tool.approval) errors.push(`apps/${dir}: 工具 ${tool.name} 的 risk/approval 在 app.json 与 recipe.json 中不一致`)
      }
      for (const name of appTools.keys()) if (!recTools.has(name)) errors.push(`apps/${dir}: app.json 工具 ${name} 未在 recipe.json tools 中声明`)
      if (recipe.smoke && !recTools.has(recipe.smoke.tool)) errors.push(`apps/${dir}: recipe.smoke.tool（${recipe.smoke.tool}）不在工具清单内`)
      if (!isExternalApp) {
        if (!recipe.smoke || typeof recipe.smoke !== 'object') errors.push(`apps/${dir}: 非 external-app 的 recipe.json 必须提供 smoke 冒烟用例`)
        if (!Array.isArray(recipe.tools) || recipe.tools.length === 0) errors.push(`apps/${dir}: 非 external-app 的 recipe.json 必须提供 tools`)
      }

      if (recipe.adapter === 'js-lib' && typeof recipe.entrySource === 'string') {
        const src = recipe.entrySource
        if (!/export\s+(?:const|let|var)\s+inject\s*=/.test(src)) errors.push(`apps/${dir}: entrySource 必须导出 inject（export const inject = ['tools']）`)
        if (!/export\s+(?:async\s+)?function\s+apply\s*\(|export\s+const\s+apply\s*=/.test(src)) errors.push(`apps/${dir}: entrySource 必须导出 apply 函数（export function apply(ctx, config)）`)
        const deps = recipe.dependencies && typeof recipe.dependencies === 'object' ? recipe.dependencies : {}
        const importRe = /(?:^|[\n;])\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g
        for (const m of src.matchAll(importRe)) {
          const spec = m[1]
          if (spec.startsWith('node:') || spec.startsWith('.') || spec.startsWith('/')) continue
          const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]
          if (!Object.prototype.hasOwnProperty.call(deps, pkg)) errors.push(`apps/${dir}: entrySource 导入了未在 dependencies 中声明的模块 ${spec}`)
        }
        if (!/\bctx\.tools\.register\s*\(/.test(src)) warnings.push(`apps/${dir}: entrySource 中没有找到 ctx.tools.register(...) 调用`)
      }
    }

    // qa.json（worker 产出，存在时校验；external-app 不打包 tgz / 不签名 / 不应有 qa.json）
    const qaFile = join(base, 'qa.json')
    let qa = null
    if (isExternalApp && existsSync(qaFile)) errors.push(`apps/${dir}: adapter=external-app 不应提交 qa.json（外部应用不转换、不打包 tgz、不签名）`)
    if (existsSync(qaFile)) {
      try { qa = readJson(qaFile) } catch (err) { errors.push(`apps/${dir}/qa.json: 不是合法 JSON（${err.message}）`) }
      if (qa && typeof qa === 'object') {
        if (qa.id !== app.id) errors.push(`apps/${dir}/qa.json: id（${qa.id}）与 app.id 不一致`)
        if (qa.version !== app.pluginVersion || qa.pluginVersion !== app.pluginVersion) errors.push(`apps/${dir}/qa.json: version/pluginVersion 与 app.pluginVersion 不一致`)
        if (qa.sourceRef !== app.source?.ref) errors.push(`apps/${dir}/qa.json: sourceRef 与 app.source.ref 不一致`)
        if (!/^[0-9a-f]{64}$/.test(String(qa.sha256 || ''))) errors.push(`apps/${dir}/qa.json: sha256 必须是 64 位小写 hex`)
        if (!Number.isInteger(qa.size) || qa.size <= 0) errors.push(`apps/${dir}/qa.json: size 必须是正整数`)
        if (typeof qa.signature !== 'string' || qa.signature.length < 40) errors.push(`apps/${dir}/qa.json: 缺少 Ed25519 base64 签名`)
        if (!qa.scan || qa.scan.verdict !== 'pass') errors.push(`apps/${dir}/qa.json: scan.verdict 必须为 pass（blocked 的产物不得提交）`)
        if (Array.isArray(qa.scan?.findings) && qa.scan.findings.some((f) => f.level === 'high')) errors.push(`apps/${dir}/qa.json: scan.findings 含 high，不得提交`)
        if (!qa.smoke || qa.smoke.ok !== true) errors.push(`apps/${dir}/qa.json: smoke.ok 必须为 true`)
        const art = qa.artifact || {}
        if (art.sha256 !== qa.sha256 || art.size !== qa.size || art.signature !== qa.signature) errors.push(`apps/${dir}/qa.json: artifact 的 sha256/size/signature 必须与顶层一致`)
        if (art.file !== `${app.id}-${app.pluginVersion}.tgz`) errors.push(`apps/${dir}/qa.json: artifact.file 应为 ${app.id}-${app.pluginVersion}.tgz`)
        if (!Array.isArray(art.urls) || art.urls.length === 0) errors.push(`apps/${dir}/qa.json: artifact.urls 不能为空`)
        if (!Array.isArray(qa.tools)) errors.push(`apps/${dir}/qa.json: 缺少 tools 数组`)
      }
    }

    apps.push({ dir, app, qa })
  }

  // index.json（存在时校验与 qa 一致）
  if (existsSync(indexPath)) {
    if (!existsSync(indexSchemaPath)) {
      errors.push('缺少 schema/index.schema.json')
    } else {
      const indexSchema = readJson(indexSchemaPath)
      let index = null
      try { index = readJson(indexPath) } catch (err) { errors.push(`index.json: 不是合法 JSON（${err.message}）`) }
      if (index) {
        for (const msg of validateSchema(indexSchema, index, indexSchema, 'index')) errors.push(`index.json ${msg}`)
        const idxIds = new Set()
        const byId = new Map(apps.map((x) => [x.app?.id, x]))
        for (const entry of Array.isArray(index.apps) ? index.apps : []) {
          if (idxIds.has(entry.id)) errors.push(`index.json: 条目 id 重复 ${entry.id}`)
          idxIds.add(entry.id)
          const found = byId.get(entry.id)
          if (!found) { errors.push(`index.json: 条目 ${entry.id} 在 apps/ 中不存在`); continue }
          if (found.app?.adapter === 'external-app') {
            if (JSON.stringify(entry.externalApp ?? null) !== JSON.stringify(found.app.externalApp ?? null)) errors.push(`index.json: ${entry.id}.externalApp 与 app.json 不一致（请重新 publish --reindex）`)
            if (entry.adapter !== 'external-app' || entry.adapterLabel !== ADAPTER_LABELS['external-app']) errors.push(`index.json: ${entry.id} 的 adapter/adapterLabel 应为 external-app / ${ADAPTER_LABELS['external-app']}`)
            if (entry.version !== found.app.pluginVersion || entry.pluginVersion !== found.app.pluginVersion) errors.push(`index.json: ${entry.id} 的 version/pluginVersion 与 app.json 不一致`)
            if (Array.isArray(entry.tools) && entry.tools.length > 0) errors.push(`index.json: ${entry.id} 是 external-app，不应带 tools`)
            if (entry.versionInfo !== undefined) errors.push(`index.json: ${entry.id} 是 external-app，不应带 versionInfo`)
            continue
          }
          if (!found.qa) { errors.push(`index.json: 条目 ${entry.id} 缺少对应的 apps/${found.dir}/qa.json`); continue }
          if (!entry.versionInfo || typeof entry.versionInfo !== 'object') { errors.push(`index.json: ${entry.id} 缺少 versionInfo`); continue }
          if (!Array.isArray(entry.versions)) { errors.push(`index.json: ${entry.id} 缺少 versions`); continue }
          const qa = found.qa
          const v = entry.versionInfo || {}
          for (const key of ['version', 'sha256', 'size', 'signature', 'sourceRef', 'sourceCommit']) {
            if (v[key] !== qa[key]) errors.push(`index.json: ${entry.id}.versionInfo.${key} 与 qa.json 不一致`)
          }
          if (entry.version !== qa.version || entry.pluginVersion !== qa.pluginVersion) errors.push(`index.json: ${entry.id} 的 version/pluginVersion 与 qa.json 不一致`)
          if (entry.adapter !== found.app.adapter) errors.push(`index.json: ${entry.id} 的 adapter 与 app.json 不一致`)
          if (entry.adapterLabel !== ADAPTER_LABELS[found.app.adapter]) errors.push(`index.json: ${entry.id} 的 adapterLabel 应为 ${ADAPTER_LABELS[found.app.adapter]}`)
          if (v.scan?.verdict !== 'pass') errors.push(`index.json: ${entry.id}.versionInfo.scan.verdict 必须为 pass`)
          if (!Array.isArray(entry.versions) || !entry.versions.some((x) => x.version === qa.version && x.sha256 === qa.sha256)) errors.push(`index.json: ${entry.id}.versions 缺少当前版本`)
        }
        for (const { app, dir, qa } of apps) {
          if (!app || app.status !== 'published') continue
          if (!qa && app.adapter !== 'external-app') continue
          if (!idxIds.has(app.id)) errors.push(`index.json: 已发布的 ${app.id}（apps/${dir}）未出现在索引中；请运行 worker 或 scripts/build-index.mjs`)
        }
      }
    }
  } else {
    warnings.push('index.json 不存在（首次发布前可忽略）')
  }

  for (const w of warnings) console.warn(`WARN  ${w}`)
  if (errors.length > 0) {
    for (const e of errors) console.error(`ERROR ${e}`)
    console.error(`\nvalidate: 失败（${errors.length} 个错误，${warnings.length} 个警告）`)
    process.exit(1)
  }
  const qaCount = apps.filter((x) => x.qa).length
  console.log(`validate: 通过（${apps.length} 个应用，其中 ${qaCount} 个已有 qa.json；${warnings.length} 个警告）`)
  for (const { app, qa } of apps) {
    if (!app) continue
    console.log(`  - ${app.id}@${app.pluginVersion}  adapter=${app.adapter}  license=${app.source?.license}  qa=${qa ? 'yes' : 'no'}`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (err) {
    console.error(`validate: 未预期错误：${err?.stack || err}`)
    process.exit(1)
  }
}

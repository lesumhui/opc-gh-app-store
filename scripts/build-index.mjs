#!/usr/bin/env node
/**
 * 从 apps/<id>/{app.json,qa.json} 生成索引仓根 index.json（契约 §4.4）。零外部依赖。
 *
 * 用法：
 *   node scripts/build-index.mjs           生成并写回 index.json
 *   node scripts/build-index.mjs --check   只检查 index.json 是否已是最新（CI 可用）
 *
 * 说明：正式发布由 opc-library-site/ghstore-worker/build.mjs 完成（构建 → 质检 → 写 qa.json → 调同一套索引/目录同步逻辑）。
 *       本脚本供索引仓独立维护 / PR 时重建 index.json；逻辑与 worker 内的 buildIndex 保持一致。
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ADAPTER_LABELS = {
  'js-lib': 'JS/TS 库 → 工具插件',
  mcp: 'MCP 服务 → 工具插件',
  cli: 'CLI 工具 → 工具插件',
  skill: '技能包 → 插件',
  'external-app': '外部应用 → 插件',
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))

export function versionInfoFromQa(qa) {
  return {
    version: qa.version,
    sourceRef: qa.sourceRef,
    sourceCommit: qa.sourceCommit,
    sha256: qa.sha256,
    size: qa.size,
    signature: qa.signature,
    builtAt: qa.builtAt,
    urls: [...(qa.artifact?.urls || [])],
    engines: { ...(qa.artifact?.engines || {}) },
    scan: qa.scan,
  }
}

/** 生成 index 对象（不写文件）。previous 用于保留同一 app 的历史版本列表。 */
export function buildIndexObject({ storeDir, previous = null, now = new Date() }) {
  const appsDir = join(storeDir, 'apps')
  const dirs = existsSync(appsDir)
    ? readdirSync(appsDir).filter((name) => statSync(join(appsDir, name)).isDirectory()).sort()
    : []
  const prevById = new Map((previous?.apps || []).map((a) => [a.id, a]))
  const apps = []
  for (const dir of dirs) {
    const appFile = join(appsDir, dir, 'app.json')
    const qaFile = join(appsDir, dir, 'qa.json')
    if (!existsSync(appFile) || !existsSync(qaFile)) continue
    const app = readJson(appFile)
    const qa = readJson(qaFile)
    if (app.status !== 'published') continue
    const current = versionInfoFromQa(qa)
    const prev = prevById.get(app.id)
    const older = (Array.isArray(prev?.versions) ? prev.versions : [])
      .filter((v) => v && v.version !== current.version)
      .sort((a, b) => String(b.builtAt || '').localeCompare(String(a.builtAt || '')))
    apps.push({
      id: app.id,
      kind: 'gh-apps',
      name: app.name,
      title: app.title,
      summary: app.summary,
      category: app.category,
      adapter: app.adapter,
      adapterLabel: ADAPTER_LABELS[app.adapter] || app.adapter,
      author: app.source.author,
      license: app.source.license,
      repoUrl: app.source.repo,
      sourceUrl: app.source.repo,
      version: qa.version,
      pluginVersion: qa.pluginVersion,
      tags: [...app.tags],
      tools: app.tools.map((t) => ({ name: t.name, description: t.description, risk: t.risk, approval: t.approval })),
      versionInfo: current,
      versions: [current, ...older],
    })
  }
  return { schemaVersion: 1, updatedAt: now.toISOString(), apps }
}

function main() {
  const storeDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const indexFile = join(storeDir, 'index.json')
  const check = process.argv.includes('--check')
  const previous = existsSync(indexFile) ? readJson(indexFile) : null
  const index = buildIndexObject({ storeDir, previous, now: new Date() })
  const text = `${JSON.stringify(index, null, 2)}\n`
  if (check) {
    const current = existsSync(indexFile) ? readFileSync(indexFile, 'utf8') : ''
    const stableCurrent = current.replace(/"updatedAt":\s*"[^"]*"/, '"updatedAt": "__IGNORED__"')
    const stableNext = text.replace(/"updatedAt":\s*"[^"]*"/, '"updatedAt": "__IGNORED__"')
    if (stableCurrent !== stableNext) {
      console.error('index.json 与 apps/*/qa.json 不一致，请运行 node scripts/build-index.mjs')
      process.exit(1)
    }
    console.log(`index.json 已是最新（${index.apps.length} 个应用）`)
    return
  }
  writeFileSync(indexFile, text, 'utf8')
  console.log(`已写入 ${indexFile}（${index.apps.length} 个应用）`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}

// check-deps.mjs 자체 검사. 사례마다 도구를 돌려 종료 코드와 출력 줄 전체를 비교한다.
import { spawnSync } from 'node:child_process'
import { lstatSync, rmdirSync, symlinkSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const tool = join(here, 'check-deps.mjs')

// stdout: 기대하는 출력 전체. 줄은 \n 으로 잇는다.
const NON_TS = '(.ts 가 아닌 코드 파일)'
const cases = [
  { name: 'ok', exit: 0, stdout: 'deps ok: 파일 13개' },
  { name: 'layer-reverse', exit: 1, stdout: 'layer: shared/a.ts -> domain/b.ts' },
  { name: 'formats-ports', exit: 1, stdout: 'formats-ports: formats/f.ts -> ports/p.ts' },
  {
    name: 'adapters-misuse',
    exit: 1,
    stdout: ['adapters-import: adapters/ad.ts -> engine/contracts/e.ts', 'adapters-use: web/w.ts -> adapters/ad.ts'].join('\n'),
  },
  { name: 'main-import', exit: 1, stdout: 'main-import: app/a.ts -> main.ts' },
  // main.test.ts 는 main.ts 의 테스트라서 main.ts 와 무엇이든 가져다 쓸 수 있다. 다른 계층이 main.test.ts 를 가져오는 것은 main-import 이다.
  { name: 'main-test', exit: 0, stdout: 'deps ok: 파일 3개' },
  { name: 'main-test-import', exit: 1, stdout: 'main-import: app/a.ts -> main.test.ts' },
  { name: 'cycle', exit: 1, stdout: 'cycle: domain/a.ts -> domain/b.ts -> domain/a.ts' },
  { name: 'type-cycle', exit: 1, stdout: 'cycle: domain/a.ts -> domain/b.ts -> domain/a.ts' },
  { name: 'unresolved', exit: 1, stdout: 'unresolved: domain/a.ts -> ./missing.ts' },
  {
    name: 'toplevel',
    exit: 1,
    stdout: ['toplevel: junk/x.ts -> (허용되지 않은 위치)', 'toplevel: stray.ts -> (허용되지 않은 위치)'].join('\n'),
  },
  // engine 하위 폴더끼리는 순서와 무관하게 가져올 수 없다. 목록이 비어 있으면 engine 검사를 모두 건너뛴다.
  {
    name: 'engine-order',
    exit: 1,
    stdout: [
      'engine-order: engine/a/a.ts -> engine/b/b.ts',
      'engine-unlisted: engine/a -> (ENGINE_ORDER 에 없는 폴더)',
      'engine-unlisted: engine/b -> (ENGINE_ORDER 에 없는 폴더)',
    ].join('\n'),
  },
  { name: 'engine-order', args: ['--engine-order=a,b'], exit: 1, stdout: 'engine-order: engine/a/a.ts -> engine/b/b.ts' },
  { name: 'engine-order', args: ['--engine-order=b,a'], exit: 1, stdout: 'engine-order: engine/a/a.ts -> engine/b/b.ts' },
  { name: 'engine-order', args: ['--engine-order='], exit: 0, stdout: 'deps ok: 파일 2개' },
  { name: 'dynamic-layer', exit: 1, stdout: 'layer: domain/d.ts -> engine/contracts/e.ts' },
  {
    name: 'export-from-layer',
    exit: 1,
    stdout: ['layer: shared/s1.ts -> engine/contracts/e.ts', 'layer: shared/s2.ts -> engine/contracts/e.ts'].join('\n'),
  },
  { name: 'ports-formats', exit: 1, stdout: 'formats-ports: ports/p.ts -> formats/f.ts' },
  {
    name: 'external',
    exit: 1,
    stdout: [
      'external: domain/a.ts -> #alias/x',
      'external: domain/a.ts -> #alias/y',
      'external: domain/a.ts -> /abs/path.ts',
      'external: domain/a.ts -> @nope/pkg',
      'external: domain/a.ts -> file:///C:/x.ts',
      'external: domain/a.ts -> fs',
      'external: domain/a.ts -> left-pad',
    ].join('\n'),
  },
  {
    name: 'dynamic-template',
    exit: 1,
    stdout: [
      'dynamic-template: domain/t.ts -> ./${n}.ts',
      'external: domain/t.ts -> #alias/z',
      'layer: domain/t.ts -> engine/contracts/e.ts',
    ].join('\n'),
  },
  {
    name: 'non-ts',
    exit: 1,
    stdout: ['b.tsx', 'c.mts', 'd.cts', 'e.js', 'f.mjs', 'g.cjs', 'h.jsx'].map((f) => `non-ts: domain/${f} -> ${NON_TS}`).join('\n'),
  },
  {
    name: 'dynamic-expr',
    exit: 1,
    stdout: [
      "dynamic-expr: domain/d.ts -> './' + 'u.ts'",
      "dynamic-expr: domain/d.ts -> './u.ts' as string",
      "dynamic-expr: domain/d.ts -> ('./u.ts')",
      'dynamic-expr: domain/d.ts -> String.raw`./u.ts`',
      'dynamic-expr: domain/d.ts -> name',
    ].join('\n'),
  },
  {
    name: 'require',
    exit: 1,
    stdout: [
      'reference: domain/r.ts -> ./u.ts',
      'reference: domain/r.ts -> node',
      'require: domain/r.ts -> ./u.ts',
      'require: domain/r.ts -> createRequire',
      'require: domain/r.ts -> node:fs',
      'require: domain/r.ts -> node:module',
    ].join('\n'),
  },
  {
    name: 'case',
    exit: 1,
    stdout: [
      'case: domain/a.ts -> ./B',
      'case: domain/c.ts -> ../Engine/contracts/e',
      'case: domain/d.ts -> ./Sub',
      'case: engine/cbs/x.ts -> ../Regex/r',
      'cycle: domain/a.ts -> domain/b.ts -> domain/a.ts',
      'engine-order: engine/cbs/x.ts -> engine/regex/r.ts',
      'layer: domain/c.ts -> engine/contracts/e.ts',
    ].join('\n'),
  },
  {
    name: 'module-access',
    exit: 1,
    stdout: [
      'require: domain/ga.ts -> getBuiltinModule',
      'require: domain/gb.ts -> getBuiltinModule',
      'require: domain/gc.ts -> getBuiltinModule',
      'require: domain/gd.ts -> getBuiltinModule',
      'require: domain/ge.ts -> getBuiltinModule',
      'require: domain/gf.ts -> getBuiltinModule',
      'require: domain/m.ts -> ./u.ts',
      'require: domain/m.ts -> createRequire',
      'require: domain/m.ts -> getBuiltinModule',
      'require: domain/m.ts -> module',
      'require: domain/m.ts -> node:module',
      'require: domain/m.ts -> require',
      'require: domain/ra.ts -> fs',
      'require: domain/rb.ts -> fs',
      'require: domain/rc.ts -> fs',
      'require: domain/rd.ts -> fs',
      'require: domain/re.ts -> fs',
      'require: domain/rf.ts -> fs',
      'require: domain/rg.ts -> fs',
      'require: domain/rh.ts -> fs',
      'require: domain/ri.ts -> fs',
    ].join('\n'),
  },
  { name: 'module-access-ok', exit: 0, stdout: 'deps ok: 파일 1개' },
  {
    name: 'directives',
    exit: 1,
    stdout: ['reference: domain/a.ts -> amd:./x', 'reference: domain/a.ts -> lib:dom'].join('\n'),
  },
  {
    name: 'subpath',
    exit: 1,
    stdout: [
      'subpath: domain/a.ts -> crc/../crc32',
      'subpath: domain/a.ts -> crc/./crc32',
      'subpath: domain/a.ts -> crc/sub\\x',
      'subpath: domain/a.ts -> rfdc/..',
    ].join('\n'),
  },
  {
    name: 'non-ts-case',
    exit: 1,
    stdout: ['B.TS', 'c.Ts', 'd.JS', 'e.MJS'].map((f) => `non-ts: domain/${f} -> ${NON_TS}`).join('\n'),
  },
  {
    name: 'symlink',
    exit: 1,
    stdout: 'symlink: domain/loop -> (심볼릭 링크)',
    // 돌리기 직전에 symlink/domain/loop 를 symlink/domain 을 가리키는 정션으로 만들고, 돌린 뒤 정션만 지운다.
    setup: () => {
      const link = join(here, 'check-deps.fixtures', 'symlink', 'domain', 'loop')
      removeLink(link)
      symlinkSync(join(here, 'check-deps.fixtures', 'symlink', 'domain'), link, 'junction')
    },
    cleanup: () => removeLink(join(here, 'check-deps.fixtures', 'symlink', 'domain', 'loop')),
  },
  {
    name: 'engine-layout',
    exit: 1,
    stdout: [
      'engine-file: engine/stray.ts -> (engine 바로 아래의 파일)',
      'engine-unlisted: engine/extra -> (ENGINE_ORDER 에 없는 폴더)',
    ].join('\n'),
  },
  {
    name: 'engine-rules',
    exit: 1,
    stdout: [
      'engine-order: engine/cbs/a.ts -> engine/regex/r.ts',
      'engine-order: engine/contracts/bad.ts -> engine/regex/r.ts',
      'engine-order: engine/llm/l.ts -> engine/prompt/p.ts',
      'engine-order: engine/lorebook/b.ts -> engine/cbs/a.ts',
    ].join('\n'),
  },
  {
    name: 'module-access-more',
    exit: 1,
    stdout: [
      'require: domain/ba.ts -> getBuiltinModule',
      'require: domain/bb.ts -> getBuiltinModule',
      'require: domain/bc.ts -> getBuiltinModule',
      'require: domain/bd.ts -> getBuiltinModule',
      'require: domain/va.ts -> module.require',
      'require: domain/vb.ts -> module.require',
      'require: domain/vc.ts -> module.require',
      'require: domain/vd.ts -> module.require',
      'require: domain/ve.ts -> module.require',
      'require: domain/vf.ts -> module.require',
      'require: domain/vg.ts -> module.require',
      'require: domain/vg.ts -> require',
      'require: domain/vh.ts -> module.require',
      'require: domain/vi.ts -> module.require',
    ].join('\n'),
  },
  { name: 'module-access-more-ok', exit: 0, stdout: 'deps ok: 파일 1개' },
  { name: 'module-access-array-ok', exit: 0, stdout: 'deps ok: 파일 1개' },
  {
    name: 'browser-global',
    exit: 1,
    stdout: [
      'browser-global: domain/bad.ts:1 -> document',
      'browser-global: domain/bad.ts:10 -> requestAnimationFrame',
      'browser-global: domain/bad.ts:2 -> window',
      'browser-global: domain/bad.ts:3 -> globalThis.document',
      'browser-global: domain/bad.ts:4 -> localStorage',
      'browser-global: domain/bad.ts:5 -> DOMParser',
      'browser-global: domain/bad.ts:6 -> location',
      'browser-global: domain/bad.ts:7 -> HTMLElement',
      'browser-global: domain/bad.ts:8 -> navigator',
      'browser-global: domain/bad.ts:9 -> globalThis.sessionStorage',
    ].join('\n'),
  },
  { name: 'browser-global-ok', exit: 0, stdout: 'deps ok: 파일 1개' },
  {
    name: 'browser-global-cast',
    exit: 1,
    stdout: [
      'browser-global: domain/cast.ts:1 -> globalThis.window',
      'browser-global: domain/cast.ts:2 -> globalThis.document',
      'browser-global: domain/cast.ts:3 -> globalThis.localStorage',
      'browser-global: domain/cast.ts:4 -> globalThis.navigator',
      'browser-global: domain/cast.ts:5 -> globalThis.DOMParser',
      'browser-global: domain/cast.ts:6 -> globalThis.location',
      'browser-global: domain/cast.ts:7 -> globalThis.sessionStorage',
      'browser-global: domain/cast.ts:8 -> globalThis.requestAnimationFrame',
    ].join('\n'),
  },
  { name: 'browser-global-cast-ok', exit: 0, stdout: 'deps ok: 파일 1개' },
  {
    name: 'browser-global-escape',
    exit: 1,
    stdout: ['browser-global: domain/esc.ts:1 -> document', 'browser-global: domain/esc.ts:2 -> globalThis.document'].join('\n'),
  },
  {
    name: 'raw-invisible-char',
    exit: 1,
    stdout: [
      'raw-invisible-char: domain/inv.ts:1 -> U+E000',
      'raw-invisible-char: domain/inv.ts:2 -> U+F8FF',
      'raw-invisible-char: domain/inv.ts:3 -> U+F0000',
      'raw-invisible-char: domain/inv.ts:4 -> U+10FFFF',
      'raw-invisible-char: domain/inv.ts:5 -> U+FFFD',
    ].join('\n'),
  },
  {
    name: 'testkit',
    exit: 1,
    stdout: [
      'layer: shared/s.test.ts -> domain/m.ts',
      'testkit-use: adapters/ad2.ts -> domain/kit.testkit.ts',
      'testkit-use: domain/prod.ts -> domain/kit.testkit.ts',
    ].join('\n'),
  },
]

// 정션(심볼릭 링크)만 지운다. 대상 폴더는 건드리지 않는다.
function removeLink(p) {
  let st
  try { st = lstatSync(p) } catch { return }
  if (!st.isSymbolicLink()) throw new Error(`링크가 아닌 것은 지우지 않는다: ${p}`)
  try { unlinkSync(p) } catch { rmdirSync(p) }
}

let failed = 0
for (const c of cases) {
  const dir = join(here, 'check-deps.fixtures', c.name)
  let r
  const problems = []
  try {
    c.setup?.()
    r = spawnSync(process.execPath, [tool, dir, ...(c.args ?? [])], { encoding: 'utf8' })
  } catch (e) {
    problems.push(`준비 실패: ${e.message}`)
    r = { status: null, stdout: '' }
  } finally {
    c.cleanup?.()
  }
  const out = (r.stdout ?? '').trim()
  const label = `${c.name}${c.args ? ' ' + c.args.join(' ') : ''}`
  if (r.status !== c.exit) problems.push(`종료 코드 ${r.status} (기대 ${c.exit})`)
  if (out !== c.stdout) problems.push(`출력 "${out}" (기대 "${c.stdout}")`)
  if (problems.length > 0) {
    failed++
    console.log(`FAIL ${label}: ${problems.join('; ')}\n${out}`)
  } else {
    console.log(`pass ${label}`)
  }
}

if (failed > 0) {
  console.log(`selftest 실패: ${failed}개`)
  process.exit(1)
}
console.log(`selftest ok: 사례 ${cases.length}개`)

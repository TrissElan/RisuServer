// 원본 svelte 컴포넌트의 <style> 블록 CSS 를 뽑아 client/components.css 하나로, 범위 class 표를 src/view/core/scopeClasses.ts 로 쓴다. 사용법: npm run gen:css
// 근거: AGENTS.md "화면을 만드는 방식"의 컴포넌트 CSS 규칙, 원본 컴파일 방식 reference/vite.config.ts:10-23.
//
// 하는 일
//  1. reference/src 의 .svelte 파일을 경로 순서로 하나씩 설치된 svelte 의 컴파일러로 컴파일해 CSS 만 얻는다.
//     원본 옵션: generate 'client', css 'external'(vite 가 CSS 를 따로 묶는다), experimental.async(reference/vite.config.ts:17-21).
//     vitePreprocess() 는 lang 이 없는 <style> 에는 하는 일이 없다(원본의 <style> 35개는 모두 lang 이 없다).
//  2. svelte 가 선택자에 붙인 범위 class(.svelte-<해시>, 첫 요소 선택자에는 .svelte-<해시>, 그 다음 요소 선택자에는 :where(.svelte-<해시>))는
//     바꾸지 않고 컴파일 결과 그대로 둔다. 그 컴포넌트의 화면 함수가 자기가 그리는 요소에 같은 class 를 단다(src/view/core/scopeClass.ts).
//     그래서 규칙은 그 class 를 단 요소에만 걸린다(원본과 같다). @keyframes 이름(svelte-<해시>-이름)도 그대로 둔다.
//     원본의 HTML·style·class 어디에도 이 이름을 쓰는 곳이 없어(시험이 확인한다) 표에 넣지 않는다.
//  3. 컴포넌트마다 범위 class 이름을 모아 표(원본 경로 'lib/UI/GUI/SegmentedControl.svelte' → 'svelte-1ya4ehj')를 만든다. <style> 이 없는 컴포넌트는 표에 없다.
//  4. 제외하는 기능의 컴포넌트(EXCLUDED)는 뺀다.
//
// 해시: svelte 의 기본 cssHash 는 hash(filename)이다(filename 이 있을 때. node_modules/svelte/src/compiler/validate-options.js 의 cssHash).
// 이 도구는 filename 을 저장소 기준 슬래시 경로('reference/src/lib/....svelte')로 준다. 그래서 해시는 그 경로 글만으로 정해진다
// (절대 경로, OS, 실행 위치, 파일의 줄바꿈에 기대지 않는다. svelte 는 filename 의 \ 를 / 로 바꿔 쓴다). 운용 서버(리눅스)에서도 같다.
// 확인한 것: svelte 는 filename 이 절대 경로이고 rootDir(기본값은 svelte 를 불러온 때의 process.cwd()) 아래에 있을 때만 그 경로를 rootDir 기준으로 바꾼다(svelte 의 state.js adjust, validate-options.js 의 rootDir).
// 상대 경로는 그대로라 이 도구의 해시는 실행 위치와 상관없다. 원본을 vite 로 컴파일하는 parity 환경은 filename 이 절대 경로라, 프로젝트 루트에서 돌릴 때는 해시가 같고
// 다른 곳에서 돌리면 다르다. 견줄 때는 parity/helpers/viewCompare.ts 가 같은 컴포넌트의 해시끼리 짝지어 바꿔 견준다.
//
// 같은 입력에서 늘 같은 바이트를 낸다. 프로젝트 밖에는 아무것도 쓰지 않는다(client/components.css, src/view/core/scopeClasses.ts 만 쓴다).
// 컴포넌트에서 svelte 가 class 를 다는 요소를 보려면: node tools/gen-component-css.mjs --show lib/UI/GUI/SegmentedControl.svelte
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

// svelte 컴파일러는 Node 가 직접 불러온다(require 조건의 묶음 파일). 테스트(vitest)가 불러와도 변환을 거치지 않아 같은 결과가 나온다.
const { compile } = createRequire(import.meta.url)('svelte/compiler')

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// 원본: reference/vite.config.ts:10-23 (svelte 플러그인 옵션 중 컴파일에 쓰이는 것)
export const COMPILE_OPTIONS = { generate: 'client', css: 'external', experimental: { async: true } }

// 제외하는 기능(AGENTS.md "원본과 다르게 가는 것 > 제외하는 기능")의 컴포넌트. 경로 → 이유.
export const EXCLUDED = new Map([
  ['reference/src/lib/Setting/Pages/ThanksPage.svelte', 'AGENTS.md 제외하는 기능 > 후원자 목록'],
])

export const HEADER = '/* 이 파일은 tools/gen-component-css.mjs 가 만든다(npm run gen:css). 직접 고치지 않는다. */\n'
export const TABLE_HEADER = [
  '// 이 파일은 tools/gen-component-css.mjs 가 만든다(npm run gen:css). 직접 고치지 않는다.',
  '// 원본 svelte 컴포넌트(reference/src 기준 경로) → svelte 가 그 컴포넌트의 <style> 범위용으로 붙이는 class. 쓰는 방법은 scopeClass.ts 에 있다.',
  "// <style> 이 없거나 제외하는 기능(AGENTS.md '제외하는 기능')의 컴포넌트는 표에 없다. 이름의 해시는 'reference/src/...' 경로 글로 정해진다(tools/gen-component-css.mjs 머리 주석).",
  '',
].join('\n')

const SRC_PREFIX = 'reference/src/'

// reference/src 아래의 .svelte 파일 경로(저장소 기준 슬래시 경로)를 코드 순서로 돌려준다.
export function listSvelteFiles(root = ROOT) {
  const out = []
  const walk = (dir) => {
    for (const name of readdirSync(join(root, dir))) {
      const rel = `${dir}/${name}`
      if (statSync(join(root, rel)).isDirectory()) walk(rel)
      else if (name.endsWith('.svelte')) out.push(rel)
    }
  }
  walk('reference/src')
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}

// 컴포넌트 하나를 컴파일한다. filename 이 해시를 정한다.
export function compileComponent(source, filename) {
  return compile(source.replace(/\r\n/g, '\n'), { ...COMPILE_OPTIONS, filename })
}

// 컴포넌트 하나를 컴파일해 svelte 가 만든 CSS(범위 class 가 붙은 것)를 돌려준다. <style> 이 없으면 null.
export function compileStyle(source, relPath) {
  const result = compileComponent(source, relPath)
  const code = result.css ? result.css.code : ''
  return code.trim() === '' ? null : code
}

// CSS 에서 범위 class 의 이름들(.svelte-<해시> 와 @keyframes 이름의 svelte-<해시>-이름에서 나온 해시)을 모아 돌려준다.
export function scopeHashesOf(css) {
  const classes = new Set()
  for (const m of css.matchAll(/\.(svelte-[a-z0-9]+)(?![\w-])/g)) classes.add(m[1])
  const keyframes = new Set()
  for (const m of css.matchAll(/(?<![\w.-])(svelte-[a-z0-9]+)-[\w-]+/g)) keyframes.add(m[1])
  return { classes: [...classes], keyframes: [...keyframes] }
}

// 컴포넌트의 범위 class 이름. <style> 이 있어도 범위가 붙는 선택자가 하나도 없으면(전부 :global) null 이다.
export function scopeClassOf(css, file) {
  const { classes, keyframes } = scopeHashesOf(css)
  if (classes.length > 1) throw new Error(`${file}: 범위 class 가 둘 이상이다: ${classes.join(', ')}`)
  for (const k of keyframes) {
    if (classes.length === 1 && k !== classes[0]) throw new Error(`${file}: @keyframes 의 해시(${k})가 범위 class(${classes[0]})와 다르다`)
  }
  return classes.length === 1 ? classes[0] : null
}

// client/components.css 와 scopeClasses.ts 의 내용과, 조사한 결과를 돌려준다.
export function buildComponentCss(root = ROOT) {
  const files = []
  const excluded = []
  const empty = []
  const unscoped = []
  const table = new Map()
  const parts = [HEADER]
  for (const rel of listSvelteFiles(root)) {
    const source = readFileSync(join(root, rel), 'utf8')
    if (!source.includes('<style')) continue
    if (EXCLUDED.has(rel)) {
      excluded.push({ file: rel, reason: EXCLUDED.get(rel) })
      continue
    }
    const css = compileStyle(source, rel)
    if (css === null) {
      empty.push(rel)
      continue
    }
    const key = rel.slice(SRC_PREFIX.length)
    const scope = scopeClassOf(css, rel)
    if (scope === null) unscoped.push(rel)
    else table.set(key, scope)
    files.push({ file: rel, key, css, scope })
    parts.push(`\n/* 원본: ${rel} */\n${css.replace(/^\n+/, '').replace(/\s+$/, '')}\n`)
  }
  const rows = [...table].map(([k, v]) => `    '${k}': '${v}',\n`).join('')
  const tableTs = `${TABLE_HEADER}export const SCOPE_CLASSES: Readonly<Record<string, string>> = {\n${rows}}\n`
  return { css: parts.join(''), tableTs, table, files, excluded, empty, unscoped }
}

// 컴파일한 JS 에서 해시가 붙은 줄(svelte 가 class 를 다는 요소)을 돌려준다. 정적 class 는 $.from_html 의 템플릿에, 동적인 것은 $.set_class 에 있다.
export function showScopedLines(source, key) {
  const rel = SRC_PREFIX + key
  const result = compileComponent(source, rel)
  const css = result.css ? result.css.code : ''
  const scope = css ? scopeClassOf(css, rel) : null
  if (scope === null) return { scope, lines: [] }
  return { scope, lines: result.js.code.split('\n').filter((l) => l.includes(scope)) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--show') {
    const key = process.argv[3]
    const { scope, lines } = showScopedLines(readFileSync(join(ROOT, SRC_PREFIX + key), 'utf8'), key)
    console.log(`${key}: ${scope ?? '(범위 class 없음)'}`)
    for (const l of lines) console.log(l.trim())
  } else {
    const { css, tableTs, table, files, excluded, empty, unscoped } = buildComponentCss(ROOT)
    writeFileSync(join(ROOT, 'client', 'components.css'), css, 'utf8')
    writeFileSync(join(ROOT, 'src', 'view', 'core', 'scopeClasses.ts'), tableTs, 'utf8')
    console.log(`client/components.css: 컴포넌트 ${files.length}개, ${css.length}자`)
    console.log(`src/view/core/scopeClasses.ts: 표 ${table.size}개`)
    for (const e of excluded) console.log(`제외: ${e.file} (${e.reason})`)
    for (const e of empty) console.log(`CSS 없음: ${e}`)
    for (const e of unscoped) console.log(`범위 class 없음(<style> 이 전부 :global): ${e}`)
  }
}

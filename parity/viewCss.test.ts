// 원본 컴포넌트 <style> 블록 CSS 뽑기(tools/gen-component-css.mjs, client/components.css, src/view/core/scopeClasses.ts) 교차 확인.
// AGENTS.md "화면을 만드는 방식"의 컴포넌트 CSS 규칙, 원본 컴파일 방식 reference/vite.config.ts:10-23.
// - client/components.css 와 범위 class 표가 원본에서 다시 뽑은 결과와 바이트까지 같다(낡지 않았다).
// - CSS 는 svelte 가 컴파일한 그대로다(범위 class 를 바꾸지 않았다).
// - 범위 class 의 해시는 'reference/src/...' 경로 글만으로 정해진다(실행 위치, OS, 줄바꿈, 절대 경로에 기대지 않는다).
// - parity 환경(vite)이 컴파일한 원본의 범위 class 가 표의 이름으로 짝지어진다.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SCOPE_CLASSES } from '../src/view/core/scopeClasses'
import { scopeClass } from '../src/view/core/scopeClass'
import { diffHtml, scopeMap } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
// @ts-expect-error 도구는 .mjs 이고 타입 선언이 없다.
import * as tool from '../tools/gen-component-css.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const built = tool.buildComponentCss(root) as {
  css: string
  tableTs: string
  table: Map<string, string>
  files: { file: string; key: string; css: string; scope: string | null }[]
  excluded: { file: string; reason: string }[]
  empty: string[]
  unscoped: string[]
}
const SRC = 'reference/src/'

// svelte 의 해시 글(node_modules/svelte/src/utils.js 의 hash)과 같은 계산. 이름이 filename 글에서만 나오는지 따로 확인하려고 이 시험에서 다시 적었다.
function svelteHash(str: string): string {
  str = str.replace(/\r/g, '')
  let h = 5381
  let i = str.length
  while (i--) h = ((h << 5) - h) ^ str.charCodeAt(i)
  return (h >>> 0).toString(36)
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(path.join(root, dir))) {
    const rel = `${dir}/${name}`
    if (statSync(path.join(root, rel)).isDirectory()) walk(rel, out)
    else out.push(rel)
  }
  return out
}

describe('client/components.css 와 범위 class 표가 낡지 않았다', () => {
  it('client/components.css 가 원본에서 다시 뽑은 결과와 바이트까지 같다', () => {
    const onDisk = readFileSync(path.join(root, 'client', 'components.css'))
    expect(Buffer.compare(onDisk, Buffer.from(built.css, 'utf8'))).toBe(0)
  })
  it('src/view/core/scopeClasses.ts 가 원본에서 다시 뽑은 결과와 바이트까지 같다', () => {
    const onDisk = readFileSync(path.join(root, 'src', 'view', 'core', 'scopeClasses.ts'))
    expect(Buffer.compare(onDisk, Buffer.from(built.tableTs, 'utf8'))).toBe(0)
  })
  it('같은 입력에서 늘 같은 글을 낸다', () => {
    const again = tool.buildComponentCss(root)
    expect(again.css).toBe(built.css)
    expect(again.tableTs).toBe(built.tableTs)
  })
  it('파일 머리는 원본 경로 순서다', () => {
    const heads = [...built.css.matchAll(/^\/\* 원본: (.+) \*\/$/gm)].map((m) => m[1])
    expect(heads).toEqual(built.files.map((f) => f.file))
    expect(heads).toEqual([...heads].sort())
    expect(heads.length).toBeGreaterThan(25)
  })
  it('<style> 이 있는 원본 컴포넌트는 CSS 가 있는 것 + 제외 + CSS 없음으로 나뉜다', () => {
    const withStyle = (tool.listSvelteFiles(root) as string[]).filter((f) => readFileSync(path.join(root, f), 'utf8').includes('<style'))
    const all = [...built.files.map((f) => f.file), ...built.excluded.map((e) => e.file), ...built.empty].sort()
    expect(all).toEqual([...withStyle].sort())
  })
  it('제외하는 기능의 컴포넌트는 들어 있지 않다', () => {
    expect(built.excluded.map((e) => e.file)).toEqual(['reference/src/lib/Setting/Pages/ThanksPage.svelte'])
    expect(built.css).not.toContain('ThanksPage')
    expect(built.css).not.toContain('prism-font')
    expect(Object.keys(SCOPE_CLASSES)).not.toContain('lib/Setting/Pages/ThanksPage.svelte')
  })
  it('원본 컴파일 옵션을 쓴다(reference/vite.config.ts:10-23)', () => {
    const vite = readFileSync(path.join(root, 'reference', 'vite.config.ts'), 'utf8')
    expect(vite).toMatch(/vitePreprocess\(\)/)
    expect(vite).toMatch(/experimental:\s*\{\s*async:\s*true\s*\}/)
    expect(vite).not.toMatch(/cssHash|customElement|css:\s*['"]injected/)
    expect(tool.COMPILE_OPTIONS).toEqual({ generate: 'client', css: 'external', experimental: { async: true } })
  })
  it('원본 <style> 은 전부 lang 속성이 없는 일반 CSS 다(@apply 같은 Tailwind 지시어도 없다)', () => {
    for (const f of built.files) {
      const source = readFileSync(path.join(root, f.file), 'utf8')
      const m = source.match(/<style([^>]*)>/)
      expect(m, f.file).not.toBeNull()
      expect(m![1].trim(), f.file).toBe('')
      expect(f.css, f.file).not.toMatch(/@apply|@theme|@layer|@reference|theme\(/)
    }
  })
})

describe('CSS 는 svelte 가 컴파일한 그대로다', () => {
  it('컴포넌트마다 컴파일 결과가 한 글자도 바뀌지 않고 들어 있다', () => {
    for (const f of built.files) {
      const body = f.css.replace(/^\n+/, '').replace(/\s+$/, '')
      expect(built.css, f.file).toContain(`/* 원본: ${f.file} */\n${body}\n`)
    }
  })
  it('범위 class 가 그대로 남아 있다(바꿔 넣은 class 가 없다)', () => {
    expect(built.css).not.toContain('component-css-scope')
    expect(built.css).toMatch(/\.segmented-btn\.svelte-1ya4ehj:hover:not\(\.segmented-btn-active\)/)
    // 첫 요소 선택자에는 .svelte-해시, 그 다음 요소 선택자에는 :where(.svelte-해시) 가 붙는다(svelte 5).
    expect(built.css).toMatch(/\.[\w-]+\.svelte-[a-z0-9]+ [\w.-]+:where\(\.svelte-[a-z0-9]+\)/)
    expect(built.css).toContain(':where(.svelte-')
  })
  it('컴포넌트마다 범위 class 는 하나이고, @keyframes 이름의 해시도 같다(scopeClassOf 가 아니면 던진다)', () => {
    let keyframes = 0
    for (const f of built.files) {
      const { classes, keyframes: ks } = tool.scopeHashesOf(f.css) as { classes: string[]; keyframes: string[] }
      expect(classes.length, f.file).toBeLessThanOrEqual(1)
      if (classes.length === 1) for (const k of ks) expect(k, f.file).toBe(classes[0])
      keyframes += [...f.css.matchAll(/@keyframes\s+svelte-[a-z0-9]+-/g)].length
    }
    expect(keyframes).toBe(20)
  })
})

describe('범위 class 이름은 경로 글만으로 정해진다', () => {
  it("표의 이름은 hash('reference/src/...' 경로)이다", () => {
    expect(built.table.size).toBeGreaterThan(25)
    for (const f of built.files) {
      if (f.scope === null) continue
      expect(f.scope, f.file).toBe('svelte-' + svelteHash(f.file))
    }
  })
  it('실행 위치, 줄바꿈, 경로 구분자(\\)와 상관없고, 다른 경로 글이면 다른 이름이다', () => {
    const rel = 'reference/src/lib/UI/GUI/SegmentedControl.svelte'
    const source = readFileSync(path.join(root, rel), 'utf8')
    const same = tool.compileStyle(source, rel) as string
    expect(tool.scopeClassOf(same, rel)).toBe('svelte-1ya4ehj')
    expect(tool.scopeClassOf(tool.compileStyle(source.replace(/\n/g, '\r\n'), rel), rel)).toBe('svelte-1ya4ehj')
    expect(tool.scopeClassOf(tool.compileStyle(source, rel.replace(/\//g, '\\')), rel)).toBe('svelte-1ya4ehj')
    const cwd = process.cwd()
    try {
      process.chdir(path.join(root, 'client'))
      expect(tool.scopeClassOf(tool.compileStyle(source, rel), rel)).toBe('svelte-1ya4ehj')
    } finally {
      process.chdir(cwd)
    }
    // 절대 경로는 svelte 가 실행 위치(svelte 를 불러온 때의 process.cwd()) 기준으로 바꾼다. 그래서 도구는 상대 경로를 준다.
    if (path.resolve(process.cwd()) === root) expect(tool.scopeClassOf(tool.compileStyle(source, path.join(root, rel)), rel)).toBe('svelte-1ya4ehj')
    expect(tool.scopeClassOf(tool.compileStyle(source, '/elsewhere/' + rel), rel)).not.toBe('svelte-1ya4ehj')
  })
  it('표의 키는 원본 src 기준 경로이고 파일이 있다. 표에 없는 <style> 컴포넌트는 CSS 가 없는 것뿐이다', () => {
    for (const key of Object.keys(SCOPE_CLASSES)) {
      expect(key).toMatch(/^lib\/.+\.svelte$/)
      expect(statSync(path.join(root, SRC, key)).isFile(), key).toBe(true)
      expect(SCOPE_CLASSES[key]).toMatch(/^svelte-[a-z0-9]+$/)
    }
    expect(Object.keys(SCOPE_CLASSES)).toEqual(Object.keys(SCOPE_CLASSES).sort())
    expect(new Set(Object.values(SCOPE_CLASSES)).size).toBe(Object.keys(SCOPE_CLASSES).length)
    expect(built.unscoped).toEqual([])
    expect(Object.keys(SCOPE_CLASSES).length).toBe(built.files.length)
  })
  it('scopeClass 는 표의 이름을 돌려주고, 표에 없으면 빈 글이다', () => {
    expect(scopeClass('lib/UI/GUI/SegmentedControl.svelte')).toBe('svelte-1ya4ehj')
    for (const [k, v] of Object.entries(SCOPE_CLASSES)) expect(scopeClass(k)).toBe(v)
    expect(scopeClass('lib/UI/GUI/CheckInput.svelte')).toBe('')
    expect(scopeClass('constructor')).toBe('')
    expect(scopeClass('__proto__')).toBe('')
  })
})

describe('@keyframes 이름은 HTML 에서 쓰이지 않는다(표에 넣지 않는다)', () => {
  it('해시가 붙은 이름이 같은 파일의 @keyframes 와 짝이 맞고 컴포넌트끼리 겹치지 않는다', () => {
    const seen = new Map<string, string>()
    for (const f of built.files) {
      const defined = [...f.css.matchAll(/@keyframes\s+([^\s{]+)/g)].map((m) => m[1])
      for (const name of defined) {
        expect(name, f.file).toMatch(/^svelte-[a-z0-9]+-/)
        expect(seen.has(name), `${name} 이 ${seen.get(name)} 와 ${f.file} 에서 겹친다`).toBe(false)
        seen.set(name, f.file)
      }
      for (const m of f.css.matchAll(/animation(?:-name)?\s*:\s*([^;}]+)/g)) {
        for (const word of m[1].split(/[\s,]+/)) {
          if (word.startsWith('svelte-')) expect(defined, `${f.file}: ${m[0]}`).toContain(word)
        }
      }
    }
    expect(seen.size).toBe(20)
  })
  it('원본 템플릿(<style> 밖)이 그 컴포넌트의 @keyframes 이름을 animation 으로 쓰지 않는다', () => {
    let checked = 0
    for (const f of built.files) {
      const source = readFileSync(path.join(root, f.file), 'utf8')
      const names = [...source.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1])
      const template = source.replace(/<style[\s\S]*?<\/style>/g, '')
      for (const n of names) {
        checked++
        // style 속성·글 안의 animation: 이름, Tailwind 의 animate-[이름 ...]
        expect(template, `${f.file}: ${n}`).not.toMatch(new RegExp(`animation(?:-name)?\\s*:[^;"'\`]*(?<![\\w-])${n}(?![\\w-])`))
        expect(template, `${f.file}: ${n}`).not.toMatch(new RegExp(`animate-\\[[^\\]]*(?<![\\w-])${n}(?![\\w-])`))
      }
    }
    expect(checked).toBe(20)
  })
  it('쓰이지 않는 class 를 바꿔 넣던 지난 방식의 흔적이 원본 템플릿에도 없다', () => {
    for (const f of walk('reference/src').filter((x) => x.endsWith('.svelte'))) {
      expect(readFileSync(path.join(root, f), 'utf8'), f).not.toContain('component-css-scope')
    }
  })
})

describe('parity 환경(vite)이 컴파일한 원본의 범위 class', () => {
  let mounted: MountedOriginal | null = null
  afterEach(() => {
    mounted?.destroy()
    mounted = null
  })

  it('scopeMap 이 컴포넌트마다 원본 쪽 이름을 표의 이름으로 짝짓는다(프로젝트 루트에서 돌리면 같은 이름이다)', () => {
    const map = scopeMap()
    expect(map.size).toBe(built.files.length)
    for (const [parityName, tableName] of map) {
      expect(Object.values(SCOPE_CLASSES), parityName).toContain(tableName)
      if (path.resolve(process.cwd()) === root) expect(parityName).toBe(tableName)
    }
    expect(new Set(map.values()).size).toBe(map.size)
  })
  it('원본 SegmentedControl 을 mount 한 DOM 의 범위 class 가 표의 이름으로 짝지어진다', async () => {
    const Original = await loadOriginalComponent('lib/UI/GUI/SegmentedControl.svelte')
    mounted = await mountOriginal(Original, { value: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] })
    const tokens = new Set<string>()
    for (const el of Array.from(mounted.host.querySelectorAll('[class]'))) {
      for (const c of el.getAttribute('class')!.split(/\s+/)) if (/^svelte-[a-z0-9]+$/.test(c)) tokens.add(c)
    }
    expect(tokens.size).toBe(1)
    const [parityName] = [...tokens]
    expect(scopeMap().get(parityName)).toBe(SCOPE_CLASSES['lib/UI/GUI/SegmentedControl.svelte'])
  })
})

describe('화면 비교(viewCompare)의 범위 class 규칙', () => {
  const A = SCOPE_CLASSES['lib/UI/GUI/SegmentedControl.svelte']
  const B = SCOPE_CLASSES['lib/Others/AlertComp.svelte']
  it('이쪽에 범위 class 가 달린 컴포넌트는 그 class 까지 견준다', () => {
    expect(diffHtml(`<div class="a ${A}"></div>`, `<div class="a ${A}"></div>`).same).toBe(true)
    expect(diffHtml(`<div class="a ${A}"></div>`, `<div class="a ${A}"><i></i></div>`).same).toBe(false)
    const missing = diffHtml(`<p class="a ${A}"></p><p class="a ${A}"></p>`, `<p class="a ${A}"></p><p class="a"></p>`)
    expect(missing.same).toBe(false)
    expect(missing.diffs[0].kind).toBe('attribute')
    expect(diffHtml(`<p class="a ${A}"></p>`, `<p class="a ${B}"></p>`).same).toBe(false)
  })
  it('이쪽 HTML 어디에도 없는 해시는 원본 쪽에서 지우고 견주며, 지운 수를 센다', () => {
    const r = diffHtml(`<p class="a ${A}"></p><p class="b ${A}"></p>`, '<p class="a"></p><p class="b"></p>')
    expect(r.same).toBe(true)
    expect(r.ignored.original['scope-class-not-applied']).toBe(2)
    expect(diffHtml('<div class="svelte-abc123"></div>', '<div></div>').same).toBe(true)
  })
  it('해시마다 따로 본다: 단 컴포넌트는 견주고 아직 안 단 컴포넌트는 지운다', () => {
    const original = `<div class="x ${A}"><i class="y ${B}"></i></div>`
    const r = diffHtml(original, `<div class="x ${A}"><i class="y"></i></div>`)
    expect(r.same).toBe(true)
    expect(r.ignored.original['scope-class-not-applied']).toBe(1)
    expect(diffHtml(original, '<div class="x"><i class="y"></i></div>').ignored.original['scope-class-not-applied']).toBe(2)
    expect(diffHtml(original, `<div class="x"><i class="y"></i></div>`).same).toBe(true)
    expect(diffHtml(original, `<div class="x ${B}"><i class="y"></i></div>`).same).toBe(false)
  })
})

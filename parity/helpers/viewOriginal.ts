// 화면 교차 확인: 원본 svelte 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 을 얻는다.
// 원본은 브라우저에서 mount 로 돌았으므로 mount 결과(onMount·$effect 가 돈 뒤의 모습)가 기준이다.
// 원본의 스토어(reference/src/ts/stores.svelte.ts 등)와 DB 는 원본 모듈 그대로 쓰고 값만 맞춘다(원본 함수를 가짜로 바꾸지 않는다).
import { flushSync, mount, tick, unmount } from 'svelte'
import { PropertySymbol } from 'happy-dom'
import { vi } from 'vitest'
import { RAW_STYLE } from './viewCompare'

export interface MountedOriginal {
  host: HTMLElement
  // 지금 mount 된 모습의 HTML
  html(): string
  // 다음 비동기 일(기다리던 Promise, $effect)이 끝나기를 기다린다
  settle(): Promise<void>
  destroy(): void
}

// 비동기 일이 끝나도록 마이크로태스크와 타이머를 몇 번 돌려 준다.
export async function settle(rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    flushSync()
    await tick()
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
  flushSync()
}

// happy-dom 은 style.cssText 에 넣은 글을 속성 묶음으로 줄여 일부를 덜어 낸다(background 뒤의 background-size 등). 실제 브라우저는 그대로 둔다.
// 그래서 cssText 로 넣어진 글을 요소에 적어 두고, 비교는 그 글로 한다(viewCompare.ts 규칙 9). svelte 가 style 속성에 쓰는 길이 이것뿐이다(svelte/src/internal/client/dom/operations.js:729-735).
let cssTextPatched = false
// jsdom 에서는 건너뛴다. 규칙 9 는 happy-dom 의 결함(cssText 를 속성 묶음으로 줄임) 때문이고, jsdom 은 happy-dom 내부(PropertySymbol)가 없어 이 가로채기가 던진다.
function recordCssText(): void {
  if (cssTextPatched || navigator.userAgent.includes('jsdom')) {
    return
  }
  const sample = document.createElement('div')
  const proto = Object.getPrototypeOf(sample.style) as object
  const desc = Object.getOwnPropertyDescriptor(proto, 'cssText')
  const elementSymbol = PropertySymbol.element
  if (!desc?.set || !desc.get || !elementSymbol) {
    throw new Error('happy-dom 의 style.cssText 를 가로채지 못했다(내부 구조가 바뀌었다)')
  }
  cssTextPatched = true
  const { get, set } = desc
  Object.defineProperty(proto, 'cssText', {
    configurable: true,
    get() {
      return get.call(this)
    },
    set(value: string) {
      set.call(this, value)
      const owner = (this as Record<symbol, unknown>)[elementSymbol] as Record<symbol, unknown> | undefined
      if (owner) {
        owner[RAW_STYLE] = value
      }
    },
  })
}

// 원본 컴포넌트를 mount 한다. 한 시험이 끝나면 destroy() 로 내려야 다음 시험에 남지 않는다.
export async function mountOriginal(component: unknown, props: Record<string, unknown> = {}): Promise<MountedOriginal> {
  recordCssText()
  const host = document.createElement('div')
  document.body.appendChild(host)
  const instance = mount(component as never, { target: host, props } as never)
  const self: MountedOriginal = {
    host,
    html: () => host.innerHTML,
    settle: () => settle(),
    destroy: () => {
      unmount(instance as never)
      host.remove()
    },
  }
  await self.settle()
  return self
}

// 원본 컴포넌트를 그리고 HTML 글을 돌려준 뒤 내린다.
export async function renderOriginalComponent(component: unknown, props: Record<string, unknown> = {}): Promise<string> {
  const m = await mountOriginal(component, props)
  try {
    return m.html()
  } finally {
    m.destroy()
  }
}

// 원본 컴포넌트 파일을 불러온다(경로는 reference/src 기준, 예: 'lib/Others/AlertComp.svelte').
// 설치되지 않은 패키지 source-map 은 parity 의 플러그인이 빈 모듈로 바꾸므로(plugins/stubMissingPackages.ts) 원본 sourcemap.ts 의 SourceMapConsumer.initialize 호출이 터진다.
// 바깥 세계(설치되지 않은 패키지)만 가짜로 바꾸며, 스택 번역 함수(translateStackTrace) 자체는 원본 그대로 돈다.
// 가짜 SourceMapConsumer 는 원본 쓰임새만 따른다(reference/src/ts/sourcemap.ts:5 import, :70 initialize, :115-118 new SourceMapConsumer(소스맵 JSON), :135 originalPositionFor, destroy).
// 소스맵 JSON 에 parityPositions({ '줄:열': { source, line, column, name } })가 있으면 그 위치로 되돌리고, 없으면 못 찾은 것(source null)으로 돌려준다.
export async function loadOriginalComponent(file: string): Promise<unknown> {
  class FakeSourceMapConsumer {
    map: { parityPositions?: Record<string, unknown> } | undefined
    static initialize(): void {}
    constructor(map: { parityPositions?: Record<string, unknown> }) {
      this.map = map
    }
    originalPositionFor({ line, column }: { line: number, column: number }): unknown {
      return this.map?.parityPositions?.[`${line}:${column}`] ?? { source: null, line: null, column: null, name: null }
    }
    destroy(): void {}
  }
  vi.doMock('source-map', () => ({ SourceMapConsumer: FakeSourceMapConsumer }))
  const mod = await import(/* @vite-ignore */ 'src/' + file)
  return mod.default
}

// 자식 컴포넌트를 '표시만 그리는 대역'으로 바꾼 컴포넌트를 불러온다. 아직 src/view 로 옮겨지지 않은 자식을 가진 원본 컴포넌트(App 등)를 그릴 때 쓴다.
// 대역은 <i data-parity-stub="이름">[이름]</i> 하나만 그린다. 원본에서 어느 분기가 어느 자식을 그리는지 확인하는 용도이다. 비교 대상인 컴포넌트 자신은 대역으로 바꾸지 않는다.
// keep 에 든 자식은 대역으로 바꾸지 않고 원본 그대로 그린다.
// 바꿀 자식은 원본 파일의 import 줄에서 읽는다(손으로 적지 않는다).
import fs from 'node:fs'

export function stubChildNames(file: string, keep: string[] = []): { name: string, path: string }[] {
  const source = fs.readFileSync(`D:/project999/reference/src/${file}`, 'utf8')
  const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : ''
  const out: { name: string, path: string }[] = []
  for (const m of source.matchAll(/^\s*import\s+(\w+)\s+from\s+['"](\.{1,2}\/[^'"]+\.svelte)['"]/gm)) {
    if (keep.includes(m[1])) {
      continue
    }
    // 상대 경로를 reference/src 기준 경로로 푼다
    const parts = (dir + m[2]).split('/')
    const stack: string[] = []
    for (const p of parts) {
      if (p === '.' || p === '') continue
      if (p === '..') stack.pop()
      else stack.push(p)
    }
    out.push({ name: m[1], path: stack.join('/') })
  }
  return out
}

export function stubComponent(name: string): { default: unknown } {
  const component = (anchor: Comment, props?: unknown) => {
    const el = document.createElement('i')
    el.setAttribute('data-parity-stub', name)
    el.textContent = `[${name}]`
    // 원본 부모가 넘긴 진짜 props(콜백 포함)를 시험이 꺼내 부를 수 있게 단다
    ;(el as unknown as Record<string, unknown>).__parityProps = props
    anchor.before(el)
  }
  return { default: component }
}

export async function loadOriginalWithStubChildren(file: string, keep: string[] = []): Promise<{ component: unknown, stubbed: string[] }> {
  const children = stubChildNames(file, keep)
  for (const c of children) {
    vi.doMock('src/' + c.path, () => stubComponent(c.name))
  }
  const component = await loadOriginalComponent(file)
  return { component, stubbed: children.map((c) => c.name) }
}

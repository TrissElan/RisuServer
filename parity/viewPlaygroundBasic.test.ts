// 화면의 원본 교차 확인: PlaygroundTokenizer, PlaygroundSyntax, PlaygroundJinja, PlaygroundParser, PlaygroundDocs.
// 원본 Svelte 를 mount 하고 같은 입력 이벤트를 양쪽에 본다. 처리 함수도 원본 모듈의 것을 이쪽 동작에 그대로 넣어 화면 차이만 본다.
import { Template } from '@huggingface/jinja'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerPlaygroundActions } from '../src/app/actions/Playground'
import type { PlaygroundActionDeps } from '../src/app/actions/Playground'
import { createIds } from '../src/app/session/session.testkit'
import { detectPromptJSONType } from '../src/engine/prompt/promptJson'
import type { Component } from '../src/view/core'
import { PlaygroundDocs } from '../src/view/Playground/PlaygroundDocs'
import { PlaygroundJinja } from '../src/view/Playground/PlaygroundJinja'
import { PlaygroundParser } from '../src/view/Playground/PlaygroundParser'
import { PlaygroundSyntax } from '../src/view/Playground/PlaygroundSyntax'
import { PlaygroundTokenizer } from '../src/view/Playground/PlaygroundTokenizer'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

// 원본 tokenizer.ts 의 동적 import 가 브라우저용 모듈을 그대로 받으면 Tokenizer 가 비어 있다. 같은 진짜 라이브러리 파일을 Node 에서 평가하게만 바꾼다.
vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const NOW = 1_700_000_000_000

// happy-dom 의 select.querySelector(':checked') 결함만 실제 브라우저처럼 보정한다. 원본 컴포넌트와 바인딩 코드는 그대로다.
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector
beforeAll(() => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realQuerySelector.call(this, selector)
  }
})

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

interface Pair {
  original: MountedOriginal
  render: () => Promise<string>
  press: ReturnType<typeof createProjectPress>
  diff: (ignoreTime?: boolean) => Promise<string>
}

async function pair(file: string, component: Component, dbExtra: Record<string, unknown> = {}): Promise<Pair> {
  const Original = await loadOriginalComponent(file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...dbExtra })
  mounted = await mountOriginal(Original)
  const t = await createProjectView({ db, now: NOW })
  const press = createProjectPress(t)
  const tokenizer = await import('src/ts/tokenizer')
  const parser = await import('src/ts/parser/parser.svelte')
  const deps: PlaygroundActionDeps = {
    logger: t.logger,
    getDatabase: () => db,
    clock: t.clock,
    ids: createIds(),
    encodeWithTokenizer: tokenizer.encodeWithTokenizer,
    risuChatParser: parser.risuChatParser,
    createJinjaTemplate: (template) => new Template(template),
    renderJinja: (template, values) => template.render(values),
    parseMarkdown: (data) => parser.ParseMarkdown(data) as Promise<string>,
    parseMarkdownSafe: parser.parseMarkdownSafe,
    createEmbeddingProcessor: () => { throw new Error('이 시험에서는 임베딩을 부르지 않는다') },
    pickFiles: async () => [],
    detectPromptJSONType,
    promptConvertion: () => { throw new Error('이 시험에서는 프롬프트 변환을 부르지 않는다') },
    mcp: {
      initializeMCPs: async () => { throw new Error('이 시험에서는 MCP 를 부르지 않는다') },
      getMCPMeta: async () => ({}),
      getMCPTools: async () => [],
      callMCPTool: async () => [],
    },
    generateAIImage: async () => false,
    runTranslator: async () => { throw new Error('이 시험에서는 번역을 부르지 않는다') },
    clearLLMCache: async () => { throw new Error('이 시험에서는 번역 캐시를 부르지 않는다') },
    tokenize: tokenizer.tokenize,
    getLanguage: () => { throw new Error('이 시험에서는 언어 표를 부르지 않는다') },
    listInlayAssets: async () => { throw new Error('이 시험에서는 인레이를 부르지 않는다') },
    removeInlayAsset: async () => { throw new Error('이 시험에서는 인레이를 부르지 않는다') },
    getInlayPreviewUrl: () => { throw new Error('이 시험에서는 인레이를 부르지 않는다') },
    requestChatData: async () => { throw new Error('이 시험에서는 AI 요청을 부르지 않는다') },
    image: {
      getSize: async () => { throw new Error('이 시험에서는 그림을 부르지 않는다') },
      reencodeImage: async () => { throw new Error('이 시험에서는 그림을 부르지 않는다') },
    },
    getHttp: () => { throw new Error('이 시험에서는 HTTP 를 부르지 않는다') },
    download: () => { throw new Error('이 시험에서는 내려받기를 부르지 않는다') },
    playSendSound: async () => { throw new Error('이 시험에서는 소리를 부르지 않는다') },
  }
  registerPlaygroundActions(press.registry, deps)
  const render = async () => (await component({}, t.ctx)).html
  return {
    original: mounted,
    render,
    press,
    diff: async (ignoreTime = false) => formatDiffs(diffMounted(mounted!.host, await render(), {
      // performance.now(원본)와 Clock(이쪽)의 측정값은 다를 수 있으므로 시간 칸만 뺀다. 토큰 결과와 개수는 그대로 견준다.
      skip: ignoreTime ? (el) => el.tagName === 'SPAN' && (el.textContent ?? '').trim().endsWith('ms') : undefined,
    })),
  }
}

async function pressBoth(p: Pair, target: PressTarget, event: 'input' | 'change', value: string, nth = 0) {
  pressOriginal(p.original, target, { event, value, nth })
  await p.original.settle()
  await pressProject(p.press, await p.render(), target, { event, value, nth })
}

const textarea = (el: Element) => el.tagName === 'TEXTAREA'
const textInput = (el: Element) => el.tagName === 'INPUT'
const select = (el: Element) => el.tagName === 'SELECT'

describe('PlaygroundTokenizer', () => {
  it('초기 모습과 tik 토큰화 결과가 원본과 같다', async () => {
    const p = await pair('lib/Playground/PlaygroundTokenizer.svelte', PlaygroundTokenizer)
    expect(await p.diff()).toBe('')
    await pressBoth(p, textarea, 'input', 'abc')
    expect(await p.diff(true)).toBe('')
    await pressBoth(p, select, 'change', 'claude')
    expect(await p.diff(true)).toBe('')
  })
})

describe('PlaygroundSyntax', () => {
  it('CBS 입력 결과가 원본과 같다', async () => {
    const p = await pair('lib/Playground/PlaygroundSyntax.svelte', PlaygroundSyntax)
    expect(await p.diff()).toBe('')
    await pressBoth(p, textarea, 'input', '{{user}}\n{{#if true}}yes{{/if}}')
    expect(await p.diff()).toBe('')
  })
})

describe('PlaygroundJinja', () => {
  it('초기 JSON 과 템플릿 렌더 결과가 원본과 같다', async () => {
    const p = await pair('lib/Playground/PlaygroundJinja.svelte', PlaygroundJinja)
    expect(await p.diff()).toBe('')
    await pressBoth(p, textarea, 'change', '{{ messages[0].content }}')
    expect(await p.diff()).toBe('')
    await pressBoth(p, textarea, 'change', '{bad', 1)
    expect(await p.diff()).toBe('')
    await pressBoth(p, textarea, 'change', '{{', 0)
    expect(await p.diff()).toBe('')
  })
})

describe('PlaygroundParser', () => {
  it('마크다운 입력의 출력 HTML 이 원본과 같다', async () => {
    const p = await pair('lib/Playground/PlaygroundParser.svelte', PlaygroundParser)
    expect(await p.diff()).toBe('')
    await pressBoth(p, textarea, 'input', '**bold**')
    expect(await p.diff()).toBe('')
  })
})

describe('PlaygroundDocs', () => {
  it('등록한 CBS 문서와 검색 결과가 원본과 같다', async () => {
    const p = await pair('lib/Playground/PlaygroundDocs.svelte', PlaygroundDocs)
    await p.press.run('lib/Playground/PlaygroundDocs.svelte#load')
    expect(await p.diff()).toBe('')
    await pressBoth(p, textInput, 'input', 'time')
    expect(await p.diff()).toBe('')
  })
})

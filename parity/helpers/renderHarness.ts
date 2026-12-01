// 본문 렌더 교차 확인 도우미. 원본(reference/src/ts/parser/parser.svelte.ts)과 이 프로젝트의 createRenderer 를 같은 입력으로 돌린다.
// 이 파일을 쓰는 테스트는 첫 줄에 `// @vitest-environment jsdom` 을 둔다(원본 DOMPurify 가 jsdom 의 window 에서만 동작한다).
// 바깥 세계(DB 상태, 언어 문구, 시계, 로그)만 준비하고 비교 대상인 원본 함수는 가짜로 바꾸지 않는다.
import { createCbsParser } from '../../src/engine/cbs/parser'
import type { CbsContext } from '../../src/engine/cbs/types'
import { createRenderer } from '../../src/engine/render/renderer'
import type { Renderer } from '../../src/engine/render/renderer'
import type { RenderContext, RenderSettings } from '../../src/engine/render/types'
import { createJsdomWindow } from '../../src/adapters/render/jsdomWindow'
import { findCharacterbyId } from '../../src/domain/characterLookup'
import type { HtmlDomWindow } from '../../src/ports/htmlDom'
import { prepareOriginalDb } from './originalDb'
import { projectGetModuleLorebooks, projectGetModules } from './renderModules'

// 원본: reference/src/ts/parser/parser.svelte.ts 가 읽는 DB 설정(RenderSettings 의 9개 키)
export const RENDER_SETTING_KEYS = [
  'hideAllImages',
  'customQuotes',
  'customQuotesData',
  'unformatQuotes',
  'blockquoteStyling',
  'assetWidth',
  'legacyMediaFindings',
  'assetMaxDifference',
  'returnCSSError',
] as const

export type RenderMode = 'normal' | 'back' | 'pretranslate' | 'notrim'

export interface OriginalRender {
  ParseMarkdown: (data: string, charArg?: any, mode?: RenderMode, chatID?: number, cbsConditions?: any) => Promise<string>
  parseOnboardingHTML: (data: string, char: any) => Promise<string>
  trimMarkdown: (data: string) => string
  postTranslationParse: (data: string) => Promise<string>
  parseMarkdownSafe: (data: string, arg?: { forbidTags?: string[] }) => string
  applyMarkdownToNode: (node: any) => void
  addMetadataToElement: (data: string, modelShortName: string) => string
  resetAssetsCache: (charAssets: string[][], emoAssets: string[][], moduleAssets: string[][]) => void
  DOMPurify: any
}

export interface Pair {
  orig: string
  proj: string
}

export interface RenderHarness {
  readonly original: OriginalRender
  readonly renderer: Renderer
  readonly jsdomWindow: HtmlDomWindow
  readonly ctx: RenderContext
  // 기록만 하는 가짜 logger 가 받은 호출
  readonly logCalls: { level: string; args: unknown[] }[]
  // 원본 DB 를 기본값으로 다시 채운 뒤 overrides 를 얹고, 이 프로젝트의 설정도 같은 값으로 맞춘다.
  setSettings(overrides?: Record<string, any>): Promise<void>
  parseMarkdown(data: string, mode: RenderMode): Promise<Pair>
  trimMarkdown(data: string): Pair
  parseMarkdownSafe(data: string, forbidTags?: string[]): Pair
  postTranslationParse(data: string): Promise<Pair>
  addMetadataToElement(data: string, modelShortName: string): Pair
  sanitize(html: string, config?: Record<string, any>): Pair
  // 같은 HTML 로 원본 쪽은 환경(jsdom) document, 이 프로젝트 쪽은 createJsdomWindow 의 document 에 div 를 만들어 함수를 부르고 outerHTML 을 돌려준다.
  applyMarkdownToNode(html: string, style?: string): Pair
}

function boom(name: string): never {
  throw new Error(`캐릭터 없는 사례에서 불리면 안 되는 ${name} 가 불렸다(사례 설계 오류)`)
}

export async function createRenderHarness(): Promise<RenderHarness> {
  await prepareOriginalDb({})
  const parser: any = await import('src/ts/parser/parser.svelte')
  const purify: any = (await import('dompurify')).default
  const lang: any = (await import('src/lang')).language
  const original: OriginalRender = {
    ParseMarkdown: parser.ParseMarkdown,
    parseOnboardingHTML: parser.parseOnboardingHTML,
    trimMarkdown: parser.trimMarkdown,
    postTranslationParse: parser.postTranslationParse,
    parseMarkdownSafe: parser.parseMarkdownSafe,
    applyMarkdownToNode: parser.applyMarkdownToNode,
    addMetadataToElement: parser.addMetadataToElement,
    resetAssetsCache: parser.resetAssetsCache,
    DOMPurify: purify,
  }

  const jsdomWindow = createJsdomWindow()
  const renderer = createRenderer({ window: jsdomWindow })
  const logCalls: { level: string; args: unknown[] }[] = []
  const logger = {
    debug: (...args: unknown[]) => void logCalls.push({ level: 'debug', args }),
    info: (...args: unknown[]) => void logCalls.push({ level: 'info', args }),
    warn: (...args: unknown[]) => void logCalls.push({ level: 'warn', args }),
    error: (...args: unknown[]) => void logCalls.push({ level: 'error', args }),
  }
  const clientInfo = {
    screenWidth: 1280,
    screenHeight: 720,
    language: new Intl.DateTimeFormat().resolvedOptions().locale,
    timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
  }

  const state: { db: any; cbs: any } = { db: null, cbs: null }
  const ctx = {
    settings: {} as RenderSettings,
    strings: { error: lang.error, cot: lang.cot, toolCalled: lang.toolCalled },
    clientInfo,
    logger,
    parseCbs: (...a: any[]) => state.cbs(...a),
    findCharacterById: (id: string) => findCharacterbyId(state.db, id, () => 'unknown-id'),
    get currentCharacter(): any { return boom('currentCharacter') },
    getUserIcon: () => boom('getUserIcon'),
    getModuleAssets: () => boom('getModuleAssets'),
    getFileSrc: () => boom('getFileSrc'),
    inlays: { get: () => boom('inlays.get'), createUrl: () => boom('inlays.createUrl') },
    runDisplayScripts: () => boom('runDisplayScripts'),
  } as unknown as RenderContext

  async function setSettings(overrides: Record<string, any> = {}): Promise<void> {
    const db = await prepareOriginalDb(overrides)
    state.db = JSON.parse(JSON.stringify(db))
    const settings: any = {}
    for (const k of RENDER_SETTING_KEYS) settings[k] = db[k]
    ;(ctx as any).settings = settings
    const cbsCtx = {
      db: state.db,
      selectedCharID: 0,
      clock: { now: () => Date.UTC(2024, 0, 15, 23, 5, 9) },
      random: { random: () => 0.5 },
      clientInfo,
      currentTriggerId: null,
      appVer: '2026.10.295',
      getUserName: () => state.db.username ?? 'User',
      getPersonaPrompt: () => '',
      getModules: () => projectGetModules(state.db),
      getModuleLorebooks: () => projectGetModuleLorebooks(state.db),
      getModelInfo: (model: string) => ({ id: model, format: 0, provider: 0, tokenizer: 0, flags: [] }),
      findCharacterById: (id: string) => findCharacterbyId(state.db, id, () => 'unknown-id'),
    } as unknown as CbsContext
    state.cbs = createCbsParser(cbsCtx).risuChatParser
  }
  await setSettings({})

  return {
    original,
    renderer,
    jsdomWindow,
    ctx,
    logCalls,
    setSettings,
    async parseMarkdown(data, mode) {
      const orig = await original.ParseMarkdown(data, null, mode)
      const proj = await renderer.parseMarkdown(ctx, data, null, mode)
      return { orig, proj }
    },
    trimMarkdown(data) {
      return { orig: original.trimMarkdown(data), proj: renderer.trimMarkdown(ctx, data) }
    },
    parseMarkdownSafe(data, forbidTags) {
      const arg = forbidTags ? { forbidTags } : undefined
      return { orig: original.parseMarkdownSafe(data, arg), proj: renderer.parseMarkdownSafe(ctx, data, arg) }
    },
    async postTranslationParse(data) {
      return { orig: await original.postTranslationParse(data), proj: await renderer.postTranslationParse(ctx, data) }
    },
    addMetadataToElement(data, modelShortName) {
      return { orig: original.addMetadataToElement(data, modelShortName), proj: renderer.addMetadataToElement(ctx, data, modelShortName) }
    },
    sanitize(html, config) {
      return { orig: purify.sanitize(html, config), proj: renderer.sanitizeHtml(ctx.settings, html, config) }
    },
    applyMarkdownToNode(html, style) {
      const build = (doc: any) => {
        const div = doc.createElement('div')
        if (style) div.setAttribute('style', style)
        div.innerHTML = html
        return div
      }
      const a = build((globalThis as any).document)
      original.applyMarkdownToNode(a)
      const b = build(jsdomWindow.document)
      renderer.applyMarkdownToNode(ctx, b)
      return { orig: a.outerHTML, proj: b.outerHTML }
    },
  }
}

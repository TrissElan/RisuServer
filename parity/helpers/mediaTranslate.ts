// 이 프로젝트의 번역 묶음(src/engine/translate)을 교차 확인용으로 만든다. TTS 와 번역 비교가 함께 쓴다.
// 가짜인 것은 바깥 세계뿐이다: 네트워크(진짜 HttpClient 를 전역 가짜 fetch 위에), 알림, 시계, 화면 쪽 DOM(원본이 쓰는 happy-dom 과 같은 DOMParser, XMLSerializer),
// 다른 영역의 함수(AI 요청, 정규식 후처리, 마크다운 적용)는 인자로 받은 함수를 그대로 쓴다.
import type { Database } from '../../src/domain/database'
import type { OpenAIChat } from '../../src/domain/chat'
import type { character, groupChat } from '../../src/domain/character'
import type { RequestChatData } from '../../src/engine/contracts/llmRequest'
import type { ApplyMarkdownToNode } from '../../src/engine/contracts/render'
import { findCharacterbyId } from '../../src/domain/characterLookup'
import { createCbsParser } from '../../src/engine/cbs/parser'
import type { CbsContext } from '../../src/engine/cbs/types'
import { parseChatML } from '../../src/engine/prompt/chatML'
import { createTranslator } from '../../src/engine/translate/createTranslator'
import type { HtmlDocumentCodec, ProcessScriptFull, TranslateHtmlDocument } from '../../src/engine/translate/types'
import type { TranslateService } from '../../src/engine/contracts/translate'
import type { BlobStore } from '../../src/ports/blobStore'
import type { HttpClient } from '../../src/ports/http'
import type { UserDialog } from '../../src/ports/userDialog'
import type { ProjectNotices } from './mediaCommon'

export function makeMemoryBlobStore(): BlobStore & { map: Map<string, Uint8Array> } {
  const map = new Map<string, Uint8Array>()
  return {
    map,
    async get(key) {
      return map.get(key) ?? null
    },
    async set(key, data) {
      map.set(key, data)
    },
    async remove(key) {
      map.delete(key)
    },
    async keys(prefix) {
      return [...map.keys()].filter((k) => !prefix || k.startsWith(prefix))
    },
  }
}

// 원본은 브라우저의 DOMParser, XMLSerializer 를 쓴다. 원본 쪽 시험 환경(happy-dom)과 같은 것을 써서 DOM 구현 차이를 비교에서 뺀다.
export function makeHappyDomCodec(): HtmlDocumentCodec {
  return {
    parse: (html) => new DOMParser().parseFromString(html, 'text/html') as unknown as TranslateHtmlDocument,
    serialize: (doc) => new XMLSerializer().serializeToString(doc as unknown as Node),
  }
}

export interface ProjectTranslatorOptions {
  getDatabase: () => Database
  http: HttpClient
  notices: ProjectNotices
  blobStore?: BlobStore
  requestChat?: RequestChatData
  getSelectedCharacter?: () => character | groupChat | undefined
  isDoingChat?: () => boolean
  processScriptFull?: ProcessScriptFull
  applyMarkdownToNode?: ApplyMarkdownToNode
  playSound?: () => void
}

export function makeProjectTranslator(o: ProjectTranslatorOptions): TranslateService {
  const dialog = new Proxy({ alertError: (m: string | Error) => o.notices.alertError(m) } as Record<string, unknown>, {
    get(t, k) {
      if (k in t) return t[k as string]
      return () => {
        throw new Error('예상하지 못한 알림 호출: ' + String(k))
      }
    },
  }) as unknown as UserDialog
  const logger = { debug() {}, info() {}, warn() {}, error() {} }
  const clock = { now: () => Date.now() }
  const clientInfo = { screenWidth: 0, screenHeight: 0, language: navigator.language, timeZone: 'UTC' }
  // 이 프로젝트의 CBS 해석기(원본 해석기를 쓰지 않는다). 부를 때마다 지금 DB 를 읽는다. 시각·난수를 쓰는 CBS 는 사례에 넣지 않는다.
  const cbsCtx = {
    get db() { return o.getDatabase() },
    selectedCharID: 0,
    clock,
    random: { random: () => Math.random() },
    clientInfo,
    currentTriggerId: null,
    appVer: '2026.10.295',
    // 원본: reference/src/ts/util.ts:110-133 (checkPersonaBinded, getUserName)
    getUserName: () => {
      const db: any = o.getDatabase()
      try {
        const character = db.characters[0]
        const chat = character.chats[character.chatPage]
        if (chat.bindedPersona) {
          const persona = db.personas.find((v: any) => v.id === chat.bindedPersona)
          if (persona) return persona.name as string
        }
      } catch {}
      return (db.username ?? 'User') as string
    },
    getPersonaPrompt: () => '',
    getModules: () => [],
    getModuleLorebooks: () => [],
    getModelInfo: (model: string) => ({ id: model, format: 0, provider: 0, tokenizer: 0, flags: [] }),
    findCharacterById: (id: string) => findCharacterbyId(o.getDatabase(), id, () => 'unknown-id'),
  } as CbsContext
  const parseCbs = createCbsParser(cbsCtx).risuChatParser
  return createTranslator({
    getDatabase: o.getDatabase,
    getSelectedCharacter: o.getSelectedCharacter ?? (() => undefined),
    isDoingChat: o.isDoingChat ?? (() => false),
    clock,
    sleep: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
    clientInfo,
    getUserAgent: () => navigator.userAgent,
    http: o.http,
    dialog,
    logger,
    blobStore: o.blobStore ?? makeMemoryBlobStore(),
    requestChatData: o.requestChat ?? (async () => ({ type: 'fail', result: 'no requestChat' }) as any),
    parseCbs,
    parseChatML: (data: string): OpenAIChat[] | null => parseChatML({ chatParser: parseCbs }, data),
    getModuleRegexScripts: () => [],
    processScriptFull: o.processScriptFull ?? (async (_c, data) => ({ data })),
    applyMarkdownToNode: o.applyMarkdownToNode ?? (() => {}),
    htmlCodec: makeHappyDomCodec(),
    playTranslateEndSound: () => o.playSound?.(),
  })
}

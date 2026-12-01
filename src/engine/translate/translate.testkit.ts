// 테스트 전용. 제품 코드에서 가져오지 않는다.
// 번역 단위 테스트용 가짜 TranslatorDeps. 바깥 호출은 기록만 한다.
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import type { Database } from '../../domain/database'
import type { BlobStore } from '../../ports/blobStore'
import type { GlobalFetchArgs, GlobalFetchResult, HttpClient } from '../../ports/http'
import type { UserDialog } from '../../ports/userDialog'
import type { requestDataArgument, requestDataResponse } from '../contracts/llmRequest'
import type { HtmlDocumentCodec, TranslateHtmlDocument, TranslatorDeps } from './types'

export interface TranslateTestCalls {
    globalFetch: { url: string, arg: GlobalFetchArgs | undefined }[]
    fetchNative: { url: string, arg: unknown }[]
    errors: unknown[]
    sleeps: number[]
    requests: { arg: requestDataArgument, model: string }[]
    markdownNodes: string[]
    sounds: number
    scriptCalls: { data: string, mode: string, chatID?: number }[]
}

export interface TranslateTestHandlers {
    globalFetch?: (url: string, arg: GlobalFetchArgs | undefined) => GlobalFetchResult
    fetchNative?: (url: string) => unknown
    requestChatData?: (arg: requestDataArgument) => requestDataResponse
    processScriptFull?: (data: string) => string
}

export function makeMemoryBlobStore(): BlobStore & { map: Map<string, Uint8Array> } {
    const map = new Map<string, Uint8Array>()
    return {
        map,
        async get(key) { return map.get(key) ?? null },
        async set(key, data) { map.set(key, data) },
        async remove(key) { map.delete(key) },
        async keys(prefix) { return [...map.keys()].filter((k) => !prefix || k.startsWith(prefix)) },
    }
}

// 원본이 브라우저에서 쓰는 DOMParser 와 XMLSerializer 를 jsdom 으로 대신하는 가짜 codec
export function makeJsdomCodec(): HtmlDocumentCodec {
    const win = createJsdomWindow() as unknown as { DOMParser: new () => { parseFromString(s: string, t: string): unknown }, XMLSerializer: new () => { serializeToString(d: unknown): string } }
    return {
        parse: (html) => new win.DOMParser().parseFromString(html, 'text/html') as TranslateHtmlDocument,
        serialize: (doc) => new win.XMLSerializer().serializeToString(doc),
    }
}

export function makeDatabase(overrides: Partial<Database> = {}): Database {
    return {
        translatorType: 'google',
        translator: 'ko',
        translatorInputLanguage: 'en',
        aiModel: 'gpt4',
        deeplOptions: { key: 'KEY', freeApi: false },
        deeplXOptions: { url: 'http://localhost:1188', token: '' },
        noWaitForTranslate: false,
        combineTranslation: false,
        useExperimentalGoogleTranslator: false,
        playMessageOnTranslateEnd: false,
        presetRegex: [],
        characters: [],
        ...overrides,
    } as unknown as Database
}

export function makeTranslatorDeps(
    db: Database,
    handlers: TranslateTestHandlers = {},
    overrides: Partial<TranslatorDeps> = {},
): { deps: TranslatorDeps, calls: TranslateTestCalls, blobStore: ReturnType<typeof makeMemoryBlobStore> } {
    const calls: TranslateTestCalls = { globalFetch: [], fetchNative: [], errors: [], sleeps: [], requests: [], markdownNodes: [], sounds: 0, scriptCalls: [] }
    const blobStore = makeMemoryBlobStore()
    const http: HttpClient = {
        async globalFetch(url, arg) {
            calls.globalFetch.push({ url, arg })
            if (handlers.globalFetch) {
                return handlers.globalFetch(url, arg)
            }
            return { ok: true, data: '', headers: {}, status: 200 }
        },
        async fetchNative(url, arg) {
            calls.fetchNative.push({ url, arg })
            const body = handlers.fetchNative ? handlers.fetchNative(url) : []
            return new Response(JSON.stringify(body))
        },
    }
    const dialog = {
        alertError(msg: unknown) { calls.errors.push(msg) },
    } as unknown as UserDialog
    const deps: TranslatorDeps = {
        getDatabase: () => db,
        getSelectedCharacter: () => undefined,
        isDoingChat: () => false,
        clock: { now: () => 1000 },
        sleep: async (ms) => { calls.sleeps.push(ms) },
        clientInfo: { screenWidth: 0, screenHeight: 0, language: 'en-US', timeZone: 'UTC' },
        getUserAgent: () => 'UA',
        http,
        dialog,
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        blobStore,
        requestChatData: async (arg, model) => {
            calls.requests.push({ arg, model })
            if (handlers.requestChatData) {
                return handlers.requestChatData(arg)
            }
            return { type: 'success', result: 'LLM' }
        },
        parseCbs: (text) => text,
        parseChatML: () => null,
        getModuleRegexScripts: () => [],
        processScriptFull: async (_char, data, mode, chatID) => {
            calls.scriptCalls.push({ data, mode, chatID })
            return { data: handlers.processScriptFull ? handlers.processScriptFull(data) : data }
        },
        applyMarkdownToNode: (node) => { calls.markdownNodes.push(node.nodeName) },
        htmlCodec: makeJsdomCodec(),
        playTranslateEndSound: () => { calls.sounds++ },
        ...overrides,
    }
    return { deps, calls, blobStore }
}

// 구글 번역(translate_a/single)의 응답 모양. 글 앞에 T( 를 붙이고 ) 로 닫는다.
export function googleReply(url: string): unknown {
    const q = decodeURIComponent(url.split('&q=')[1])
    return [[[`T(${q})`]]]
}

// 원본: reference/src/lib/ChatScreens/ChatBody.svelte (markParsing 69-182, checkImg 184-259, getCbsCondition 51-65)
//       + reference/src/lib/ChatScreens/Chat.svelte:255-257 (displaya: risuChatParser)
//
// 옮긴 방식
// - markParsing(본문 파싱: 번역 가지·재시도)과 checkImg(본문 안 그림 주소 해석)를 화면에서 떼어 여기에 둔다.
//   화면(ChatBody.ts)은 이 함수들을 부르고 결과 HTML 만 그린다. 부수 효과(상태 쓰기, 알림, 지연된 쓰기)는 이 파일에 있다.
// - 원본 Chat.svelte 의 displaya (msgDisplay = risuChatParser(message)) 도 여기에 옮겼다. 서버에서는 ChatBody 가
//   risuChatParser 를 거친다(같은 폴더 Chat.ts 가 원본 글을 msgDisplay 로 넘긴다). 그 결과는 chatState.msgDisplay 에
//   쓴다(번역 캐시 열쇠가 같은 값을 쓴다 — src/app/chat/messages.ts getTranslationCacheKey).
// - 원본 markParsing 안의 자동 번역 결정(원본 77-112)은 옮기지 않는다. AGENTS.md 제외하는 기능 > 자동 번역에 따라
//   화면이 그려질 때 번역하지도, 번역 캐시를 조회하지도 않는다. translated·retranslate 는 사용자가 번역 단추를 눌러
//   켜거나 재번역을 요청했을 때만 바뀌고, 번역 가지는 그때만 돈다.
//   번역 가지 안의 캐시 동작(translateHTML 의 regenerate 인자와 LLM 번역 캐시)과 재시도(tries > 2)는 원본대로다.
// - 원본의 setTimeout(() => { retranslate = false }, 10) 은 defer 로 옮겼다(그리는 동안이 아니라 그 뒤에 쓴다).
//   translating 은 원본과 같이 번역 요청 앞뒤로 바로 쓴다.
// - checkImg 는 브라우저 DOM 대신 본문 HTML 글을 대상으로 같은 규칙을 돈다(서버에는 bodyRoot 요소가 없다).
//   그림 이름 대소문자는 AGENTS.md 규칙대로 ClientInfo 언어의 localeLowerCase 로 바꾼다(원본은 toLocaleLowerCase()).
import type { Database } from '../../../domain/database'
import type { simpleCharacterArgument } from '../../../domain/simpleCharacter'
import type { CbsConditions, RisuChatParser } from '../../../engine/contracts/cbs'
import type { TranslateHTML } from '../../../engine/contracts/translate'
import { getDistance } from '../../../engine/render/assets'
import { localeLowerCase } from '../../../shared/locale'
import { chatState } from '../../chat/state'
import type { LocalStateAccess } from '../../session/localState'

// 원본: ChatBody.svelte 컴포넌트 자체. 지역 상태 키로 쓴다.
export const CHAT_BODY = 'lib/ChatScreens/ChatBody.svelte'

// 원본: ChatBody.svelte:36 ($bindable translating). 이 컴포넌트만 쓰는 상태라 shared state.ts 가 아니라 여기에 둔다.
// 원본에서 translating 은 Chat.svelte 의 번역 단추(class:translating)가 읽는다.
export function chatBodyState(local: LocalStateAccess, idx: number) {
    const item = String(idx)
    return {
        translating: local.store(CHAT_BODY, 'translating', () => false, item),
        // 원본: ChatBody.svelte:47-48 의 lastCharArg·lastChatId(지역 변수). 마지막으로 그린 캐릭터·채팅의 열쇠다.
        lastChatKey: local.store<string | null>(CHAT_BODY, 'lastChatKey', () => null, item),
    }
}
export type ChatBodyState = ReturnType<typeof chatBodyState>

// 원본: ChatBody.svelte:69 의 markParsing 인자와 Chat.svelte:256 의 displaya 인자.
export interface MessageBodyInput {
    // 원본의 message/displayMessage. risuChatParser 를 거치기 전의 글이다.
    data: string
    // 원본: Chat.svelte:256 의 {chara: name}
    name: string
    charArg: simpleCharacterArgument | string | null
    chatID: number
    // 원본 ChatBody 의 되돌림 열쇠(Chat.svelte:552 의 {#key}) 재료. chatId 는 지금 채팅의 id, reloadPointer 는 $ReloadGUIPointer + $ReloadChatPointer[idx] 이다.
    chatId: string
    reloadPointer: number
    // 원본 Chat.svelte:537 의 totalLengthPointer = (idx > totalLength - 6) ? totalLength : 0. 마지막 6개 메시지는 메시지 수가 바뀌면 번역 표시를 되돌린다(원본 {#key}).
    totalLengthPointer: number
    requestedRevision: number
    firstMessage: boolean
    role: string | null
}

// 원본 markParsing·displaya 가 바깥에서 읽고 부르는 것.
export interface MessageBodyDeps {
    // 원본: risuChatParser (parser.svelte.ts:1599)
    risuChatParser: RisuChatParser
    // 원본: ParseMarkdown (parser.svelte.ts:740). mode 는 markParsing 이 쓰는 'notrim'·'pretranslate' 를 그대로 받는다.
    parseMarkdown(data: string, charArg: simpleCharacterArgument | string | null, mode: 'normal' | 'back' | 'pretranslate' | 'notrim', chatID: number, cbsConditions: CbsConditions): Promise<string>
    // 원본: postTranslationParse (parser.svelte.ts:933-945)
    postTranslationParse(data: string): Promise<string>
    // 원본: translateHTML (translator.ts:257)
    translateHTML: TranslateHTML
    // 원본: DBState.db 중 markParsing 이 읽는 것. 쓸 때마다 읽는다(백업 복원 뒤 값이 바뀌기 때문).
    getDb(): Pick<Database, 'translatorType' | 'translateBeforeHTMLFormatting' | 'legacyTranslation'>
    // 원본: alertError (alert.ts). 재시도를 다 썼을 때 알린다.
    alertError(error: Error): void
    // 원본: sleep (util.ts)
    sleep(ms: number): Promise<void>
    // 원본: setTimeout. 그리는 동안이 아니라 그 뒤에 상태를 쓸 때 쓴다.
    defer(fn: () => void, ms: number): void
}

// 원본: ChatBody.svelte:51-65 (getCbsCondition)
function cbsConditionsOf(input: MessageBodyInput): CbsConditions {
    return {
        firstmsg: input.firstMessage ?? false,
        chatRole: input.role ?? undefined,
    }
}

// 원본 ChatBody.svelte:77 의 비교 열쇠(캐릭터, 채팅)와 Chat.svelte:552 의 {#key} 열쇠(되돌림 값). 바뀌면 번역 표시를 되돌린다.
// 원본은 채팅이 바뀌면 ReloadGUIPointer 도 올라가 컴포넌트가 새로 만들어진다. 그래서 채팅 id 와 되돌림 값을 함께 본다.
export type ChatBodyKeyInput = Pick<MessageBodyInput, 'charArg' | 'chatId' | 'reloadPointer' | 'totalLengthPointer'>

export function chatKeyOf(input: ChatBodyKeyInput): string {
    return JSON.stringify([input.charArg ?? null, input.chatId, input.reloadPointer, input.totalLengthPointer])
}

// 원본 ChatBody.svelte:77-112 중 되돌림 부분: 캐릭터, 채팅, 되돌림 값이 바뀌면 translated 를 번역 결정값으로 되돌린다.
// 자동 번역을 옮기지 않았으므로 결정값은 언제나 꺼짐이다. 번역 요청·캐시 조회는 하지 않는다.
// 열쇠가 마지막으로 그린 것과 같으면 아무것도 하지 않는다. 화면(ChatBody)은 그리기 전에 이것을 먼저 부른다.
export function syncChatBodyKey(local: LocalStateAccess, idx: number, input: ChatBodyKeyInput): void {
    const st = chatState(local, idx)
    const chatKey = chatKeyOf(input)
    const body = chatBodyState(local, idx)
    if (body.lastChatKey.get() !== chatKey) {
        body.lastChatKey.set(chatKey)
        st.translated.set(false)
    }
}

// 원본: Chat.svelte:255-257 (displaya) + ChatBody.svelte:69-182 (markParsing).
// 원본 글을 risuChatParser 로 훑어 chatState.msgDisplay 에 쓴 뒤, markParsing 규칙으로 본문 HTML 을 돌려준다.
// tries 는 재시도 횟수(원본 markParsing 의 다섯 번째 인자). translated·retranslate 는 chatState 에서 읽는다.
export async function parseMessageBody(
    local: LocalStateAccess,
    idx: number,
    input: MessageBodyInput,
    deps: MessageBodyDeps,
    tries?: number,
): Promise<string> {
    const st = chatState(local, idx)
    const cbs = cbsConditionsOf(input)
    // 되돌림은 syncChatBodyKey 가 한다(화면이 그리기 전에 먼저 부른다. 이 호출은 같은 값이면 아무것도 하지 않는다).
    syncChatBodyKey(local, idx, input)
    // 원본 Chat.svelte:256 (displaya)
    const display = deps.risuChatParser(input.data, {
        chara: input.name,
        chatID: input.chatID,
        rmVar: true,
        visualize: true,
        cbsConditions: cbs,
    })
    // 원본: msgDisplay 는 Chat.svelte 의 $state. 번역 캐시 열쇠가 같은 값을 쓴다.
    st.msgDisplay.set(display)
    return markParsing(local, idx, { ...input, data: display }, deps, cbs, tries)
}

// 원본: ChatBody.svelte:69-182 (markParsing)
async function markParsing(
    local: LocalStateAccess,
    idx: number,
    input: MessageBodyInput,
    deps: MessageBodyDeps,
    cbs: CbsConditions,
    tries?: number,
): Promise<string> {
    const st = chatState(local, idx)
    const body = chatBodyState(local, idx)
    const translated = st.translated.get()
    const retranslate = st.retranslate.get()
    // 원본: let mode = 'notrim' as const (75). trimMarkdown 은 화면 템플릿이 따로 돈다.
    const mode = 'notrim' as const
    let data = input.data
    try {
        // 원본 77-112 의 자동 번역 결정(autoTranslate)은 옮기지 않았다(위 머리 주석).
        if (retranslate || translated) {
            let transResult: string
            const db = deps.getDb()
            if (db.translatorType === 'llm' && db.translateBeforeHTMLFormatting) {
                // 원본 120-129
                await deps.sleep(100)
                body.translating.set(true)
                data = await deps.translateHTML(data, false, input.charArg ?? '', input.chatID, retranslate)
                body.translating.set(false)
                transResult = await deps.parseMarkdown(data, input.charArg, mode, input.chatID, cbs)
            }
            else if (!db.legacyTranslation) {
                // 원본 130-138
                const marked = await deps.parseMarkdown(data, input.charArg, 'pretranslate', input.chatID, cbs)
                body.translating.set(true)
                transResult = await deps.postTranslationParse(await deps.translateHTML(marked, false, input.charArg ?? '', input.chatID, retranslate))
                body.translating.set(false)
            }
            else {
                // 원본 139-147
                const marked = await deps.parseMarkdown(data, input.charArg, mode, input.chatID, cbs)
                body.translating.set(true)
                transResult = await deps.translateHTML(marked, false, input.charArg ?? '', input.chatID, retranslate)
                body.translating.set(false)
            }
            // 원본 149-151: setTimeout(() => { retranslate = false }, 10)
            deps.defer(() => { st.retranslate.set(false) }, 10)
            return transResult
        }
        // 원본 155-160
        return await deps.parseMarkdown(data, input.charArg, mode, input.chatID, cbs)
    } catch (error) {
        // 원본 161-176 (재시도)
        if ((tries ?? 0) > 2) {
            const wrapped = new Error(`Error while parsing chat message: ${error instanceof Error ? error.message : String(error)}`)
            if (error instanceof Error) {
                wrapped.stack = error.stack
            }
            deps.alertError(wrapped)
            return data
        }
        return await markParsing(local, idx, { ...input, data }, deps, cbs, (tries ?? 0) + 1)
    }
}

// ---- checkImg (원본 184-259) ----

// 원본: bodyRoot.querySelectorAll('img:not([src^="data:"])...:not([noimage])') (188)
const SKIPPED_SRC_PREFIXES = ['data:', 'http:', 'https:', 'blob:', 'file:', 'tauri:'] as const

export interface BodyImageDeps {
    // 원본: DBState.db.newImageHandlingBeta (185)
    newImageHandlingBeta: boolean
    // 원본: getCurrentCharacter() (191). prebuiltAssetStyle 와 additionalAssets 만 쓴다.
    currentCharacter: { prebuiltAssetStyle?: string, additionalAssets?: [string, string, string][] }
    // 원본: getModuleAssets() (193)
    getModuleAssets(): [string, string, string][]
    // 원본: getFileSrc (globalApi.svelte.ts:117-203)
    getFileSrc(path: string): Promise<string>
    // 원본: toLocaleLowerCase() 자리. AGENTS.md 규칙대로 브라우저 언어로 바꾼다.
    language: string
}

// <img ...> 태그. DOMPurify 출력은 속성이 따옴표로 묶여 있어 따옴표 안의 > 도 태그 안에 있다.
const IMG_TAG = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi
const ATTR = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g

function readAttrs(tag: string): Map<string, string> {
    const out = new Map<string, string>()
    ATTR.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = ATTR.exec(tag)) !== null) {
        out.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '')
    }
    return out
}

function writeAttr(tag: string, name: string, value: string | null): string {
    const pattern = new RegExp(`\\s${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+)`, 'i')
    const has = pattern.test(tag)
    if (value === null) {
        return has ? tag.replace(pattern, '') : tag
    }
    const plain = ` ${name}="${value.replace(/"/g, '&quot;')}"`
    return has ? tag.replace(pattern, plain) : tag.replace(/\s*\/?>$/, (m) => `${plain}${m}`)
}

// 원본 classList.add 는 이미 있는 class 에 더한다.
function joinClass(existing: string | undefined, add: readonly string[]): string {
    const list = (existing ?? '').split(/\s+/).filter((s) => s.length > 0)
    for (const cls of add) {
        if (!list.includes(cls)) {
            list.push(cls)
        }
    }
    return list.join(' ')
}

// 원본: checkImg (184-259). 본문 HTML 안의 그림 src 를 모듈·캐릭터 에셋으로 바꾸거나 noimage 를 단다.
// 원본은 DOM 요소를 고치고 forEach(async) 로 각 그림을 따로 처리한다. 여기서는 HTML 글을 같은 규칙으로 고치고
// getFileSrc 를 기다린 뒤 결과를 한 번에 되돌린다(그림마다 독립이라 끝 상태는 같다).
export async function resolveBodyImages(html: string, deps: BodyImageDeps): Promise<string> {
    // 원본 185-187
    if (!deps.newImageHandlingBeta) {
        return html
    }
    const language = deps.language
    // 원본 191-200
    const styl = deps.currentCharacter.prebuiltAssetStyle
    const assets = deps.getModuleAssets().concat(deps.currentCharacter.additionalAssets ?? [])
    const normalizedAssets = assets.map((asset) => ({
        name: localeLowerCase(asset[0], language),
        path: asset[1],
    }))
    const exactAssets = new Map(normalizedAssets.map((asset) => [asset.name, asset.path]))

    const pending: { tag: string, done: Promise<string> }[] = []
    const seen = new Set<string>()
    IMG_TAG.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = IMG_TAG.exec(html)) !== null) {
        const tag = match[0]
        if (seen.has(tag)) {
            continue
        }
        seen.add(tag)
        pending.push({ tag, done: resolveOne(tag) })
    }
    if (pending.length === 0) {
        return html
    }
    const resolved = new Map<string, string>()
    for (const item of pending) {
        resolved.set(item.tag, await item.done)
    }
    return html.replace(IMG_TAG, (tag) => resolved.get(tag) ?? tag)

    // 원본 202-257 (imgs.forEach 안쪽)
    async function resolveOne(tag: string): Promise<string> {
        const attrs = readAttrs(tag)
        const src = attrs.get('src') ?? ''
        // 원본 188의 선택자: data:/http:/https:/blob:/file:/tauri: 로 시작하는 그림과 noimage 가 붙은 그림은 건드리지 않는다.
        if (attrs.has('noimage') || SKIPPED_SRC_PREFIXES.some((p) => src.startsWith(p))) {
            return tag
        }
        // 원본 203: img.getAttribute('src')?.toLocaleLowerCase() || ''
        const name = localeLowerCase(src, language)
        // 원본 206-212
        if (name.length > 200 || name.includes(':')) {
            return writeAttr(tag, 'noimage', 'true')
        }
        // 원본 214-221 (정확히 같은 이름)
        const foundAsset = exactAssets.get(name)
        if (foundAsset !== undefined) {
            let out = writeAttr(tag, 'class', joinClass(attrs.get('class'), ['root-loaded-image', 'root-loaded-image-' + String(styl)]))
            out = writeAttr(out, 'src', await deps.getFileSrc(foundAsset))
            return out
        }
        // 원본 223-226
        if (name.length < 3) {
            return writeAttr(tag, 'noimage', 'true')
        }
        // 원본 227-240 (가장 가까운 이름)
        const prefixLoc = name.lastIndexOf('.')
        const prefix = prefixLoc > 0 ? name.substring(0, prefixLoc) : ''
        let currentDistance = 1000
        let currentFound = ''
        for (const asset of normalizedAssets) {
            if (!asset.name.startsWith(prefix)) {
                continue
            }
            const distance = getDistance(name, asset.name)
            if (distance < currentDistance) {
                currentDistance = distance
                currentFound = asset.path
            }
        }
        // 원본 241-256
        if (currentFound) {
            const got = await deps.getFileSrc(currentFound)
            let out = tag
            // 원본 243-247: 기다리는 동안 src 가 바뀌지 않았을 때만 바꾼다(여기서는 한 번만 처리하므로 그대로다).
            const name2 = localeLowerCase(readAttrs(out).get('src') ?? '', language)
            if (name === name2) {
                out = writeAttr(out, 'src', got)
            }
            // 원본 248-251: class 가 하나도 없을 때만 붙인다.
            if (!(readAttrs(out).get('class') ?? '')) {
                out = writeAttr(out, 'class', joinClass(undefined, ['root-loaded-image', 'root-loaded-image-' + String(styl)]))
            }
            // 원본 252
            return writeAttr(out, 'noimage', null)
        }
        return writeAttr(tag, 'noimage', 'true')
    }
}

// 원본: reference/src/lib/ChatScreens/ChatBody.svelte
//
// 옮긴 방식
// - 본문을 HTML 로 만드는 처리(원본 markParsing 69-182, displaya)와 그림 주소 해석(checkImg 184-259)은
//   src/app/actions/ChatScreens/ChatBodyActions.ts 에 있고, 이 화면은 그 결과를 원본 템플릿(273-281)대로 그린다.
// - 원본의 {#await} 는 서버가 기다렸다가 then 쪽만 그린다(규약: core/context.ts). 그래서 lastParsed 로 보이는
//   대기 표시(번역 로딩 원, 이전 파싱 결과)는 그리지 않는다.
// - shouldRenderRawStreaming(원본 67)일 때는 rawStreamingText 를 글자 그대로(이스케이프) span 안에 넣는다(원본 274).
// - translated·retranslate 는 chatState(src/app/chat/state.ts)에서 읽는다. 번역 켜기·재번역 동작이 쓴 값이다.
//   renderRevision 은 인자로 받고, 없으면 chatState.chatBodyRevision 을 쓴다. msgDisplay 는 인자로 받은 원본 글이다
//   (risuChatParser 는 ChatBodyActions 가 거친다).
// - <style> 블록이 없는 컴포넌트라 범위 class 를 달지 않는다(K2 보고의 표).
import { chatState } from '../../app/chat'
import { parseMessageBody, resolveBodyImages, syncChatBodyKey } from '../../app/actions/ChatScreens/ChatBodyActions'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import type { CbsConditions, RisuChatParserArg } from '../../engine/contracts/cbs'
import type { TranslateHTML } from '../../engine/contracts/translate'
import { html, raw } from '../core'
import type { Component, ViewContext, ViewServices } from '../core'

// 원본: reference/src/lib/ChatScreens/ChatBody.svelte:12-27 (Props).
// 같은 폴더 ChatParts/types.ts 의 ChatBodyProps 와 같은 모양이다(그쪽 Chat.ts 가 이 인자를 넘긴다).
// msgDisplay 는 서버에서 risuChatParser 를 거치기 전의 원본 글이다(위 머리 주석).
export interface ChatBodyProps {
    character?: simpleCharacterArgument | string | null
    firstMessage?: boolean
    idx?: number
    // 원본 Chat.svelte 의 totalLength(Chats.svelte 가 주는 메시지 수). 되돌림 열쇠의 totalLengthPointer 를 계산한다.
    totalLength?: number
    msgDisplay?: string
    name?: string
    role: string | null
    translated: boolean
    translating: boolean
    retranslate: boolean
    renderRevision?: number
    // 원본은 checkImg 가 이 요소에서 그림을 찾는다. 서버에는 요소가 없어 HTML 글을 대상으로 한다.
    bodyRoot?: unknown
    modelShortName: string
    renderRawStreaming?: boolean
    rawStreamingText?: string
}

// 원본 ChatBody 가 쓰는 것 가운데 기존 ViewServices 에 아직 없는 것. DefaultChat/services.ts 와 같이
// 기존 서비스를 부분 형변환으로 읽는다(core/context.ts 는 고치지 않는다).
export interface ChatBodyServiceExtension {
    // 원본: risuChatParser (parser.svelte.ts:1599)
    risuChatParser(text: string, arg?: RisuChatParserArg): string
    // 원본: ParseMarkdown (parser.svelte.ts:740). 인자 모양은 원본 그대로다.
    parseMarkdown(data: string, charArg?: simpleCharacterArgument | string | null, mode?: 'normal' | 'back' | 'pretranslate' | 'notrim', chatID?: number, cbsConditions?: CbsConditions): Promise<string>
    // 원본: postTranslationParse (parser.svelte.ts:933-945)
    postTranslationParse(data: string): Promise<string>
    // 원본: trimMarkdown (parser.svelte.ts:809-856)
    trimMarkdown(data: string): string
    // 원본: addMetadataToElement (parser.svelte.ts:917-931)
    addMetadataToElement(data: string, modelShortName: string): string
    // 원본: translateHTML (translator.ts:257)
    translateHTML: TranslateHTML
    // 원본: getModuleAssets (process/modules.ts:449)
    getModuleAssets(): [string, string, string][]
}

const REQUIRED: (keyof ChatBodyServiceExtension)[] = [
    'risuChatParser', 'parseMarkdown', 'postTranslationParse', 'trimMarkdown',
    'addMetadataToElement', 'translateHTML', 'getModuleAssets',
]

// 기존 ViewServices 를 ChatBody 가 쓰는 서비스로 읽는다. 없으면 이름을 밝혀 던진다.
export function chatBodyServices(ctx: ViewContext): ViewServices & ChatBodyServiceExtension {
    const services = ctx.services as ViewServices & Partial<ChatBodyServiceExtension>
    const missing = REQUIRED.filter((name) => services[name] === undefined)
    if (missing.length > 0) {
        throw new Error(`ChatBody 서비스가 연결되지 않았다: ${missing.join(', ')}`)
    }
    return services as ViewServices & ChatBodyServiceExtension
}

// 원본: ChatBody.svelte:273-281 (템플릿)
export const ChatBody: Component<ChatBodyProps> = async (props, ctx) => {
    const idx = props.idx ?? 0
    const db = ctx.getDatabase()!
    // 원본 ChatBody.svelte:77 과 Chat.svelte:552 의 열쇠: 캐릭터, 지금 채팅의 id, $ReloadGUIPointer + $ReloadChatPointer[idx].
    const selectedChar = db.characters[ctx.stores.selectedCharID.get()]
    const chatId = selectedChar?.chats?.[selectedChar.chatPage]?.id ?? ''
    const reloadPointer = ctx.stores.ReloadGUIPointer.get() + (ctx.stores.ReloadChatPointer.get()[idx] ?? 0)
    // 원본: 캐릭터·채팅·메시지가 바뀌면 되돌림이 먼저 일어난다(markParsing 77-112). 되돌리기 전의 값으로 원시 스트리밍을 고르지 않도록 그리기 전에 먼저 한다.
    // 원본 Chat.svelte:537 의 totalLengthPointer: 마지막 6개 메시지(idx > totalLength - 6)는 메시지 수를 열쇠에 넣어, 메시지 수가 바뀌면 번역 표시를 되돌린다.
    const totalLength = props.totalLength ?? 0
    const totalLengthPointer = idx > totalLength - 6 ? totalLength : 0
    syncChatBodyKey(ctx.local, idx, { charArg: props.character ?? null, chatId, reloadPointer, totalLengthPointer })
    const st = chatState(ctx.local, idx)
    // 원본 71-72: markParsing 이 translated·retranslate 를 따라 다시 돈다. 서버에서는 지금 값을 읽는다.
    const translated = st.translated.get()
    const retranslate = st.retranslate.get()
    // 원본 261: markParsing(msgDisplay, character, idx, renderRevision)
    const renderRevision = props.renderRevision ?? st.chatBodyRevision.get()

    // 원본 67, 273-274
    const shouldRenderRawStreaming = (props.renderRawStreaming ?? false) && !translated && !retranslate
    if (shouldRenderRawStreaming) {
        return html`<span class="whitespace-pre-wrap">${props.rawStreamingText ?? ''}</span>`
    }

    const services = chatBodyServices(ctx)
    // 원본 69-182 (markParsing) + 255-257 (displaya)
    const parsed = await parseMessageBody(ctx.local, idx, {
        data: props.msgDisplay ?? '',
        name: props.name ?? '',
        charArg: props.character ?? null,
        chatID: idx,
        chatId,
        reloadPointer,
        totalLengthPointer,
        requestedRevision: renderRevision,
        firstMessage: props.firstMessage ?? false,
        role: props.role,
    }, {
        risuChatParser: (text, arg) => services.risuChatParser(text, arg),
        parseMarkdown: (data, charArg, mode, chatID, cbs) => services.parseMarkdown(data, charArg, mode, chatID, cbs),
        postTranslationParse: (data) => services.postTranslationParse(data),
        translateHTML: (h, reverse, charArg, chatID, regenerate) => services.translateHTML(h, reverse, charArg, chatID, regenerate),
        // AGENTS.md 제외하는 기능 > 자동 번역: autoTranslate 는 읽지 않는다(화면이 그려질 때 번역하지 않는다).
        getDb: () => ({
            translatorType: db.translatorType,
            translateBeforeHTMLFormatting: db.translateBeforeHTMLFormatting,
            legacyTranslation: db.legacyTranslation,
        }),
        alertError: (error) => { ctx.session.dialog.alertError(error) },
        sleep: (ms) => new Promise<void>((resolve) => { setTimeout(resolve, ms) }),
        defer: (fn, ms) => { setTimeout(fn, ms) },
    })

    // 원본 277-279: {@html addMetadataToElement(trimMarkdown(md), modelShortName)}
    const body = services.addMetadataToElement(services.trimMarkdown(parsed), props.modelShortName ?? '')

    // 원본 263-270 ($effect 의 checkImg). 서버에서는 그려진 HTML 글을 대상으로 같은 규칙을 돈다.
    const withImages = await resolveBodyImages(body, {
        newImageHandlingBeta: db.newImageHandlingBeta ?? false,
        currentCharacter: db.characters[ctx.stores.selectedCharID.get()] ?? {},
        getModuleAssets: () => services.getModuleAssets(),
        getFileSrc: (path) => ctx.services.getFileSrc(path),
        language: ctx.clientInfo.language,
    })

    return html`${raw(withImages)}`
}

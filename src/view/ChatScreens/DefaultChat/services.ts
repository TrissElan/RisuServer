// ChatScreens 가 원본의 전역 처리를 부르는 자리. 기존 ViewServices 에 아직 없는 것만 선택 의존으로 읽는다.
// 조립하는 쪽은 이 의존을 같은 세션의 선택된 캐릭터·채팅에 묶어 넘긴다.
import type { character, groupChat } from '../../../domain/character'
import { findCharacterbyId } from '../../../domain/characterLookup'
import { getEmotion } from '../../../domain/emotionImages'
import type { RisuChatParserArg } from '../../../engine/contracts/cbs'
import type { InlayAssetDataUri } from '../../../engine/contracts/inlay'
import type { HtmlDomElement } from '../../../ports/htmlDom'
import type { ViewContext, ViewServices } from '../../core'

export interface ChatScreenServiceExtension {
    // 원본: reference/src/ts/parser/parser.svelte.ts:1599-1873 (risuChatParser)
    risuChatParser(text: string, arg?: RisuChatParserArg): string
    // 원본: reference/src/lib/ChatScreens/Chat.svelte:297-298 (new DOMParser().parseFromString(글, 'text/html').body).
    // 서버에는 DOM 이 없어, HTML 을 읽는 방법은 조립하는 쪽이 넘긴다(jsdom 등 어댑터). 읽지 못하면 던진다.
    parseHtmlBody(text: string): HtmlDomElement
    // 원본: reference/src/ts/process/files/inlays.ts:207-221 (getInlayAsset)
    getInlayAsset(id: string): Promise<InlayAssetDataUri | null>
    // 원본 ParseMarkdown 의 charArg·mode. 기존 ViewServices 의 한 인자 모양과 같은 자리다.
    parseMarkdown(data: string, charArg?: character | groupChat | null, mode?: 'normal' | 'back'): Promise<string>
}

export function chatScreenServices(ctx: ViewContext): ViewServices & Partial<ChatScreenServiceExtension> {
    return ctx.services as ViewServices & Partial<ChatScreenServiceExtension>
}

export function requireRisuChatParser(ctx: ViewContext): ChatScreenServiceExtension['risuChatParser'] {
    const fn = chatScreenServices(ctx).risuChatParser
    if (!fn) {
        throw new Error('ChatScreens 서비스 risuChatParser 가 연결되지 않았다')
    }
    return fn
}

export function requireParseHtmlBody(ctx: ViewContext): ChatScreenServiceExtension['parseHtmlBody'] {
    const fn = chatScreenServices(ctx).parseHtmlBody
    if (!fn) {
        throw new Error('ChatScreens 서비스 parseHtmlBody 가 연결되지 않았다')
    }
    return fn
}

export function requireInlayAsset(ctx: ViewContext): ChatScreenServiceExtension['getInlayAsset'] {
    const fn = chatScreenServices(ctx).getInlayAsset
    if (!fn) {
        throw new Error('ChatScreens 서비스 getInlayAsset 가 연결되지 않았다')
    }
    return fn
}

// 원본: reference/src/ts/util.ts:291-360 (getEmotion). 선택된 캐릭터는 세션 스토어에서 읽는다.
export async function currentEmotion(ctx: ViewContext, type: 'contain' | 'plain' | 'css'): Promise<string[]> {
    const db = ctx.getDatabase()!
    return getEmotion(db.characters, ctx.stores.selectedCharID.get(), ctx.stores.CharEmotion.get(), type, {
        findCharacterbyId: (id) => findCharacterbyId(db, id, () => ''),
        getCharImage: async (loc, imageType) => (await ctx.services.getCharImage(loc, imageType)) ?? '',
    })
}

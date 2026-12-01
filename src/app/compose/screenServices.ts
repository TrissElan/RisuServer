// 채팅 본문(ChatBody)과 플러그인 메뉴 아이콘(PluginDefinedIcon)이 쓰는 서비스 가운데 기존 ViewServices 에 없는 것을 세션마다 만든다.
// 본문 렌더러는 세션의 것 하나를 쓴다(사용자 글의 규약 속성 지우기가 걸린 그 렌더러다). 따로 만들지 않는다(AGENTS.md "연결할 때 지킬 것").
// 모양은 src/view/ChatScreens/ChatBody.ts 의 ChatBodyServiceExtension 과 src/view/Others/PluginDefinedIcon.ts 의 PluginDefinedIconServiceExtension 과 같다(view 를 가져다 쓸 수 없어 여기서 다시 적는다).
import type { CbsConditions } from '../../engine/contracts/cbs'
import type { HtmlSanitizeConfig } from '../../engine/contracts/render'
import type { Session } from '../session/session'
import type { SessionEngine } from './sessionEngine'

export interface ScreenServiceExtras {
    // 원본: ParseMarkdown (parser.svelte.ts:740). 채팅 본문이 메시지마다 부른다.
    parseMarkdown(data: string, charArg?: unknown, mode?: 'normal' | 'back' | 'pretranslate' | 'notrim', chatID?: number, cbsConditions?: CbsConditions): Promise<string>
    // 원본: postTranslationParse (parser.svelte.ts:933-945)
    postTranslationParse(data: string): Promise<string>
    // 원본: trimMarkdown (parser.svelte.ts:809-856)
    trimMarkdown(data: string): string
    // 원본: addMetadataToElement (parser.svelte.ts:917-931)
    addMetadataToElement(data: string, modelShortName: string): string
    // 원본: translateHTML (translator.ts:257). 세션의 번역기 것이다.
    translateHTML(h: string, reverse: boolean, charArg: unknown, chatID: number, regenerate: boolean): Promise<string>
    // 원본: getModuleAssets (process/modules.ts:449)
    getModuleAssets(): [string, string, string][]
    // 원본: DOMPurify.sanitize (PluginDefinedIcon.svelte:18-21). 본문 렌더러의 정제와 같은 인스턴스를 쓴다.
    sanitize(html: string, config?: HtmlSanitizeConfig): string
}

// 세션 엔진은 호출할 때마다 다시 찾는다(세션이 닫힌 뒤에도 이 객체가 오래된 엔진을 붙잡지 않도록).
export function createScreenServiceExtras(session: Session, getEngine: (session: Session) => SessionEngine): ScreenServiceExtras {
    return {
        async parseMarkdown(data, charArg, mode, chatID, cbsConditions) {
            const { renderer, ctx } = getEngine(session).renderer
            return renderer.parseMarkdown(ctx, data, charArg as never, mode ?? 'normal', chatID ?? -1, cbsConditions)
        },
        async postTranslationParse(data) {
            const { renderer, ctx } = getEngine(session).renderer
            return renderer.postTranslationParse(ctx, data)
        },
        trimMarkdown(data) {
            const { renderer, ctx } = getEngine(session).renderer
            return renderer.trimMarkdown(ctx, data)
        },
        addMetadataToElement(data, modelShortName) {
            const { renderer, ctx } = getEngine(session).renderer
            return renderer.addMetadataToElement(ctx, data, modelShortName)
        },
        translateHTML(h, reverse, charArg, chatID, regenerate) {
            return getEngine(session).media.translator.translateHTML(h, reverse, charArg as never, chatID, regenerate)
        },
        getModuleAssets() {
            return getEngine(session).selection.moduleAssets()
        },
        sanitize(html, config) {
            const { renderer, ctx } = getEngine(session).renderer
            return renderer.sanitizeHtml(ctx.settings, html, config)
        },
    }
}

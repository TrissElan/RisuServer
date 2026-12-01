import type { character } from '../../domain/character'
import type { HtmlDomNode, HtmlDomWindow } from '../../ports/htmlDom'
import type { CbsConditions } from '../contracts/cbs'
import type { HtmlSanitizeConfig } from '../contracts/render'
import { createAssetResolver } from './assets'
import { createCodeHighlighter } from './highlight'
import { createInlayRenderer } from './inlays'
import { createMarkdownEngines, renderMarkdown } from './markdown'
import { createMetadataEncoder } from './metadata'
import { applyMarkdownToNode } from './nodeMarkdown'
import { createHtmlSanitizer, ONBOARDING_PURIFY_CONFIG, SAFE_PURIFY_FORBID_ATTR } from './sanitize'
import { encodeStyle } from './style'
import { parseThoughtsAndTools } from './thoughts'
import { trimMarkdown } from './trim'
import type { RenderCharacter, RenderContext, RenderMode, RenderSettings } from './types'

export interface Renderer {
    // 원본: reference/src/ts/parser/parser.svelte.ts:740-781
    parseMarkdown(ctx: RenderContext, data: string, charArg?: RenderCharacter | string | null, mode?: RenderMode, chatID?: number, cbsConditions?: CbsConditions): Promise<string>
    // 원본: reference/src/ts/parser/parser.svelte.ts:801-807
    parseOnboardingHTML(ctx: RenderContext, data: string, char: character): Promise<string>
    // 원본: reference/src/ts/parser/parser.svelte.ts:809-856
    trimMarkdown(ctx: Pick<RenderContext, 'settings' | 'parseCbs'>, data: string): string
    // 원본: reference/src/ts/parser/parser.svelte.ts:933-945
    postTranslationParse(ctx: RenderContext, data: string): Promise<string>
    // 원본: reference/src/ts/parser/parser.svelte.ts:947-954
    parseMarkdownSafe(ctx: Pick<RenderContext, 'settings' | 'logger'>, data: string, arg?: { forbidTags?: readonly string[] }): string
    // 원본: reference/src/ts/parser/parser.svelte.ts:1875-1900
    applyMarkdownToNode(ctx: Pick<RenderContext, 'settings' | 'logger'>, node: HtmlDomNode): void
    // 원본: reference/src/ts/parser/parser.svelte.ts:917-931
    addMetadataToElement(ctx: Pick<RenderContext, 'logger' | 'clientInfo'>, data: string, modelShortName: string): string
    // 원본: reference/src/ts/parser/parser.svelte.ts:455-465
    resetAssetsCache(language: string, charAssets: string[][], emoAssets: string[][], moduleAssets: string[][]): void
    // 원본: 훅이 붙은 DOMPurify.sanitize (reference/src/ts/parser/parser.svelte.ts:46-123, 플러그인 v3 의 sanitize 도 같은 인스턴스를 쓴다)
    sanitizeHtml(settings: Pick<RenderSettings, 'hideAllImages'>, html: string, config?: HtmlSanitizeConfig): string
}

// 원본: reference/src/ts/parser/parser.svelte.ts:24-1029, 1875-1900 의 모듈 전역을 한 객체로 묶는다.
// 마크다운 엔진, 코드 강조, DOMPurify 인스턴스, 에셋·인레이·메타데이터 캐시가 이 객체 안에 있다.
// stripAttrs: 모든 정화에서 지울 속성 이름(화면 규약의 속성. 목록의 기준은 src/view/core 이고 main.ts 가 넘긴다). 주지 않으면 지우지 않는다.
export function createRenderer(deps: { window: HtmlDomWindow, stripAttrs?: readonly string[] }): Renderer {
    const { md, mdHighlight } = createMarkdownEngines()
    const highlighter = createCodeHighlighter()
    const sanitizer = createHtmlSanitizer(deps.window, deps.stripAttrs)
    const assets = createAssetResolver()
    const inlayRenderer = createInlayRenderer()
    const metadata = createMetadataEncoder()

    // 원본: reference/src/ts/parser/parser.svelte.ts:210-410
    function renderHighlightable(ctx: Pick<RenderContext, 'settings' | 'logger' | 'strings'>, data: string): Promise<string> {
        return highlighter.highlightPlaceholders(renderMarkdown(ctx, mdHighlight, data), ctx.strings.error, md.utils.escapeHtml)
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:740-781
    async function parseMarkdown(
        ctx: RenderContext,
        data: string,
        charArg: RenderCharacter | string | null = null,
        mode: RenderMode = 'normal',
        chatID = -1,
        cbsConditions: CbsConditions = {}
    ): Promise<string> {
        let firstParsed = ''
        const additionalAssetMode = (mode === 'back') ? 'back' : 'normal'
        let char = (typeof(charArg) === 'string') ? (ctx.findCharacterById(charArg)) : (charArg)

        if(char && char.type !== 'group'){
            data = await assets.parseAdditionalAssets(ctx, data, char, additionalAssetMode, {
                ch: chatID
            })
            firstParsed = data
        }

        if(char){
            data = (await ctx.runDisplayScripts(char, data, chatID, cbsConditions)).data
        }

        if(firstParsed !== data && char && char.type !== 'group'){
            data = await assets.parseAdditionalAssets(ctx, data, char, additionalAssetMode, {
                ch: chatID
            })
        }

        data = await inlayRenderer.parseInlayAssets(ctx, data ?? '')

        data = parseThoughtsAndTools(ctx.strings, data)

        data = encodeStyle(data)
        if(mode === 'normal' || mode === 'notrim'){
            data = await renderHighlightable(ctx, data)

            if(mode === 'notrim'){
                return data
            }
        }
        return trimMarkdown(sanitizer, ctx, data)
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:801-807
    async function parseOnboardingHTML(ctx: RenderContext, data: string, char: character): Promise<string> {
        data = await assets.parseAdditionalAssets(ctx, data ?? '', char, 'normal', { ch: -1 })
        data = ctx.parseCbs(data, { chara: char })
        data = await inlayRenderer.parseInlayAssets(ctx, data)
        data = encodeStyle(data)
        return trimMarkdown(sanitizer, ctx, data, ONBOARDING_PURIFY_CONFIG)
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:933-945
    async function postTranslationParse(ctx: RenderContext, data: string): Promise<string> {
        let lines = data.split('\n')

        for(let i=0;i<lines.length;i++){
            const trimed = lines[i].trim()
            if(trimed.startsWith('<')){
                lines[i] = trimed
            }
        }

        data = await renderHighlightable(ctx, lines.join('\n'))
        return data
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:947-954
    function parseMarkdownSafe(ctx: Pick<RenderContext, 'settings' | 'logger'>, data: string, arg: { forbidTags?: readonly string[] } = {}): string {
        return sanitizer.sanitize(ctx.settings, renderMarkdown(ctx, md, data), {
            FORBID_TAGS: ["a", "style", ...(arg.forbidTags || [])],
            FORBID_ATTR: SAFE_PURIFY_FORBID_ATTR,
        })
    }

    return {
        parseMarkdown,
        parseOnboardingHTML,
        trimMarkdown: (ctx, data) => trimMarkdown(sanitizer, ctx, data),
        postTranslationParse,
        parseMarkdownSafe,
        applyMarkdownToNode: (ctx, node) => applyMarkdownToNode(ctx, md, node),
        addMetadataToElement: (ctx, data, modelShortName) => metadata.addMetadataToElement(ctx, data, modelShortName),
        resetAssetsCache: (language, charAssets, emoAssets, moduleAssets) => assets.resetAssetsCache(language, charAssets, emoAssets, moduleAssets),
        sanitizeHtml: (settings, html, config) => sanitizer.sanitize(settings, html, config),
    }
}

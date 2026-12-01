// 본문 렌더(마크다운, 에셋, 인레이, 정제)를 이 세션의 선택된 캐릭터·채팅으로 묶는다.
// 렌더러(마크다운 엔진, 에셋·인레이·메타데이터 캐시, DOMPurify)는 세션마다 따로 둔다. 캐시가 선택된 캐릭터에 따라 달라지기 때문이다.
import { createRenderer } from '../../engine/render/renderer'
import type { Renderer } from '../../engine/render/renderer'
import type { DisplayScriptRunner, RenderContext } from '../../engine/render/types'
import type { RisuChatParser } from '../../engine/contracts/cbs'
import type { FindCharacterById } from '../../engine/contracts/character'
import type { Session } from '../session/session'
import type { ServerContext } from './context'
import type { Selection } from './selection'
import type { ServerEngines } from './serverEngines'
import { createFileSrc } from './fileSrc'

export interface SessionRenderer {
    readonly renderer: Renderer
    // 지금 선택된 것으로 묶인 렌더 컨텍스트
    readonly ctx: RenderContext
    // 원본: reference/src/ts/parser/parser.svelte.ts:740 (ParseMarkdown)
    parseMarkdown(data: string, charArg?: Parameters<Renderer['parseMarkdown']>[2], mode?: Parameters<Renderer['parseMarkdown']>[3], chatID?: number): Promise<string>
    getFileSrc(path: string): Promise<string>
}

export function createSessionRenderer(
    server: ServerContext,
    engines: ServerEngines,
    session: Session,
    selection: Selection,
    parseCbs: RisuChatParser,
    findCharacterById: FindCharacterById,
    scripts: { runDisplayScripts: DisplayScriptRunner },
    // 사용자 글 정화에서 지울 화면 규약 속성 이름(src/view/core 의 목록을 main.ts 가 넘긴다)
    stripAttrs: readonly string[],
): SessionRenderer {
    const { deps } = server
    let renderer: Renderer | undefined
    const getRenderer = () => (renderer ??= createRenderer({ window: deps.createHtmlWindow(), stripAttrs }))
    const getFileSrc = createFileSrc({ blobStore: deps.blobStore, logger: deps.logger, mediaUrl: deps.mediaUrl })

    const ctx: RenderContext = {
        get settings() {
            const db = server.getDb()
            return {
                hideAllImages: db.hideAllImages,
                customQuotes: db.customQuotes,
                customQuotesData: db.customQuotesData,
                unformatQuotes: db.unformatQuotes,
                blockquoteStyling: db.blockquoteStyling,
                assetWidth: db.assetWidth,
                legacyMediaFindings: db.legacyMediaFindings,
                assetMaxDifference: db.assetMaxDifference,
                returnCSSError: db.returnCSSError,
            }
        },
        get strings() {
            const language = server.getLanguage()
            return { error: language.error, cot: language.cot, toolCalled: language.toolCalled }
        },
        get clientInfo() {
            return session.clientInfo()
        },
        logger: deps.logger,
        parseCbs,
        findCharacterById,
        get currentCharacter() {
            return selection.character()
        },
        getUserIcon: selection.userIcon,
        getModuleAssets: selection.moduleAssets,
        getFileSrc,
        inlays: {
            get: (id) => engines.inlayStore.getInlayAssetBlob(id),
            // 원본: URL.createObjectURL(blob). 서버는 브라우저의 Blob 주소를 만들 수 없어 웹 계층의 인레이 주소로 바꾼다.
            createUrl: (id) => deps.mediaUrl.inlay(id),
        },
        runDisplayScripts: scripts.runDisplayScripts,
    }

    return {
        get renderer() {
            return getRenderer()
        },
        ctx,
        parseMarkdown: (data, charArg = null, mode = 'normal', chatID = -1) => getRenderer().parseMarkdown(ctx, data, charArg, mode, chatID),
        getFileSrc,
    }
}

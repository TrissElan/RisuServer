// 화면(src/view)이 아래 계층의 일을 부르는 입구를 세션마다 만든다.
// 모양은 src/view/core/context.ts 의 ViewServices 와 같다(app 은 view 를 가져다 쓸 수 없어 모양을 다시 적는다. src/main.ts 가 그대로 넘긴다).
import type { ModelCatalog } from '../../engine/llm/catalog/modelCatalog'
import type { FetchLogEntry } from '../../ports/http'
import type { Session } from '../session/session'
import type { RenderedBranch } from './chatBranches'
import type { BlobStore } from '../../ports/blobStore'
import type { FetchLogStore } from './fetchLog'
import type { RisuChatParser, RisuChatParserArg } from '../../engine/contracts/cbs'
import type { InlayAssetDataUri } from '../../engine/contracts/inlay'
import type { HtmlDomElement } from '../../ports/htmlDom'

// 화면 기능이 서버 전체에서 쓰는 것만 적은 모양(context.ts 를 가져오면 파일이 서로 물린다)
export interface ViewServicesServer {
    fetchLog: FetchLogStore
    deps: { blobStore: BlobStore, config: { appVersion: string }, parseHtmlBody(text: string): HtmlDomElement }
}

// 화면 기능이 세션 엔진에서 쓰는 것만 적은 모양(sessionEngine.ts 를 가져오면 파일이 서로 물린다)
export interface ViewServicesEngine {
    renderer: { parseMarkdown(data: string): Promise<string> }
    tokenizer: { tokenize(data: string): Promise<number>, tokenizeAccurate(data: string, consistantChar?: boolean): Promise<number> }
    getChatBranches(): RenderedBranch[]
    // 세션의 선택된 캐릭터·채팅에 묶인 CBS 처리(원본 risuChatParser)
    parseCbs: RisuChatParser
}

// ChatScreens 가 원본의 전역 처리를 부르는 자리(인레이 읽기)를 세션마다 넘기는 모양
export interface ViewServicesInlays {
    getInlayAsset(id: string): Promise<InlayAssetDataUri | null>
}

// 원본이 플랫폼 정보를 읽던 자리(reference/src/ts/platform.ts, reference/version.json)
export interface AppEnvironmentInfo {
    risuVersion: string
    risuEnvironment: string
    userAgent: string
    fallbackOSLabel: string
    detailedOSLabel: string | null
}

export interface AppViewServices {
    // 원본: reference/src/ts/parser/parser.svelte.ts:740 (ParseMarkdown)
    parseMarkdown(data: string): Promise<string>
    // 원본: reference/src/ts/characters.ts:54-86 (getCharImage)
    getCharImage(loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss'): Promise<string | null>
    // 원본: reference/src/ts/tokenizer.ts 의 tokenize
    tokenize(data: string): Promise<number>
    // 원본: reference/src/ts/tokenizer.ts:399-406 (tokenizeAccurate)
    tokenizeAccurate(data: string, consistantChar?: boolean): Promise<number>
    // 원본: reference/src/ts/globalApi.svelte.ts:117-203 (getFileSrc)
    getFileSrc(loc: string): Promise<string>
    // 원본: reference/src/ts/globalApi.svelte.ts:1320-1322, 700-707
    getFetchLogs(): FetchLogEntry[]
    getFetchData(id: string): FetchLogEntry | null
    // 원본: reference/src/ts/gui/branches.ts:69-91
    getChatBranches(): RenderedBranch[]
    // 원본: reference/src/ts/globalApi.svelte.ts:2532 (aiLawApplies)
    aiLawApplies(): boolean
    // 원본의 브라우저 localStorage.getItem 자리(BlobStore 의 'localStorage/<키>'). 없으면 null.
    readLocalStorage(key: string): Promise<string | null>
    // 원본: reference/src/ts/platform.ts, reference/version.json
    getEnvironmentInfo(): AppEnvironmentInfo
    // 원본: reference/src/ts/model/modellist.ts:877-925 (getModelList), :775-870 (getModelInfo)
    getModelList: ModelCatalog['getModelList']
    getModelInfo: ModelCatalog['getModelInfo']
    // 원본: reference/src/ts/parser/parser.svelte.ts:1599-1873 (risuChatParser). 세션의 선택된 캐릭터·채팅에 묶인다.
    risuChatParser(text: string, arg?: RisuChatParserArg): string
    // 원본: reference/src/lib/ChatScreens/Chat.svelte:297-298 (new DOMParser().parseFromString(글, 'text/html').body)
    parseHtmlBody(text: string): HtmlDomElement
    // 원본: reference/src/ts/process/files/inlays.ts:207-221 (getInlayAsset)
    getInlayAsset(id: string): Promise<InlayAssetDataUri | null>
}

// 원본: reference/src/ts/globalApi.svelte.ts:2532-2538 (aiLawApplies. 원본이 늘 참을 돌려준다)
const aiLawApplies = () => true

export function createViewServices(
    server: ViewServicesServer,
    session: Session,
    getEngine: (session: Session) => ViewServicesEngine,
    getCharImage: (loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss') => Promise<string | null>,
    getFileSrc: (loc: string) => Promise<string>,
    catalog: Pick<ModelCatalog, 'getModelList' | 'getModelInfo'>,
    inlays: ViewServicesInlays,
): AppViewServices {
    const decoder = new TextDecoder()
    return {
        risuChatParser: (text, arg) => getEngine(session).parseCbs(text, arg),
        parseHtmlBody: (text) => server.deps.parseHtmlBody(text),
        getInlayAsset: (id) => inlays.getInlayAsset(id),
        parseMarkdown: (data) => getEngine(session).renderer.parseMarkdown(data),
        getCharImage,
        tokenize: (data) => getEngine(session).tokenizer.tokenize(data),
        tokenizeAccurate: (data, consistantChar) => getEngine(session).tokenizer.tokenizeAccurate(data, consistantChar),
        getFileSrc,
        getFetchLogs: () => [...server.fetchLog.getFetchLogs()],
        getFetchData: (id) => server.fetchLog.getFetchData(id),
        getChatBranches: () => getEngine(session).getChatBranches(),
        aiLawApplies,
        getModelList: catalog.getModelList,
        getModelInfo: catalog.getModelInfo,
        async readLocalStorage(key) {
            const data = await server.deps.blobStore.get(`localStorage/${key}`)
            return data === null ? null : decoder.decode(data)
        },
        getEnvironmentInfo: () => ({
            risuVersion: server.deps.config.appVersion,
            risuEnvironment: 'node',
            // 원본 navigator.userAgent. 브라우저가 알려 준 값이다(없으면 빈 글).
            userAgent: session.clientInfo().userAgent ?? '',
            fallbackOSLabel: 'Unknown',
            detailedOSLabel: null,
        }),
    }
}

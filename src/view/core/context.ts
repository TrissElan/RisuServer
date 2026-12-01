// 컴포넌트 규약과 컨텍스트.
//
// 컴포넌트: 원본 svelte 컴포넌트 하나에 함수 하나. 시그니처는 항상
//   export const Name: Component<Props> = async (props, ctx) => html`...`
// - props: 원본 $props() 의 값. 이름과 기본값은 원본 그대로이다. $bindable 인 prop 과 콜백 prop 은 값이 아니라 동작 참조(ActRef)로 받는다(core/actionAttrs.ts).
//   {@render children?.()} 이던 children 은 이미 그려진 Html 이다(부모가 자식 마크업을 먼저 그려 넘긴다).
// - 반환은 항상 Promise<Html>. 원본의 {#await ...} 은 서버가 기다렸다가 then 쪽 마크업을 그린다(pending 마크업은 쓰지 않는다).
//   자식 컴포넌트는 직접 import 해서 `await Child(props, ctx)` 로 부른다. 같은 처리에서 서로 기다릴 필요가 없는 자식은 Promise.all 로 함께 부른다.
// - 원본의 $derived 는 그 자리에서 계산한다. 원본의 $state 는 ctx.local(아래), 스토어는 ctx.stores 에서 읽는다($store 자동 구독은 .get()).
// - 아직 옮겨지지 않은 자식 컴포넌트는 notMoved('<원본 이름>') 를 부른다(core/notMoved.ts). 던지므로 조용히 비지 않는다. 그 컴포넌트가 옮겨지면 그 줄만 바꾼다.
//
// 부수 효과 규칙(원본의 $effect, $effect.pre, onMount, onDestroy, bind:this, 그리는 중에 DOM 을 만지는 코드, setTimeout·setInterval)
// - view 는 그리기만 한다. 부수 효과는 view 에 두지 않는다. 어디로 갔는지는 아래 셋 가운데 하나이고, 사례마다 보고에 적는다.
//   (1) 스토어·지역 상태가 바뀔 때 다른 상태를 고치는 효과($effect 로 변수를 맞추는 것): src/app/session 의 효과 파일로 간다(예: AlertComp 의 type 이 바뀌면 입력 칸을 비우는 일).
//   (2) 사용자가 한 일에 대한 반응(onclick 안의 일): 동작(src/app/session 의 ActionRegistry)이다.
//   (3) 브라우저 DOM 에서만 되는 일(초점 주기, 커서 옮기기, 클립보드, 소리, 크기 재기, 스크롤): 요소에 data-client verb 를 단다(core/actionAttrs.ts). 구현은 client/ 의 일이다.
// - setTimeout 으로 기다렸다 하는 일(예: 1.5초 뒤에 '복사됨' 표시 지우기)은 동작 안에서 인자로 받은 sleep 으로 기다린다.
//
// 지역 상태(원본 컴포넌트 안의 $state)
// - 원시값: const showDetails = ctx.local.store('lib/Others/AlertComp.svelte', 'showDetails', () => false); 읽기 showDetails.get(), 쓰기(동작 안에서) .set(v).
// - 객체·배열: const rows = ctx.local.reactive(경로, 이름, () => ({...})). 필드를 바로 고치면 바뀜이 알려진다.
// - 목록 항목마다 있는 상태는 네 번째 인자에 항목 식별자를 준다. 키 규칙과 지우는 규칙은 src/app/session/localState.ts 머리 주석에 있다.
// - 동작(핸들러)에서 같은 상태를 고칠 때도 같은 호출(같은 경로·이름·init)로 얻는다. init 은 처음에만 돈다.
// - view 에서 상태를 고치지 않는다. 그리는 중에 set 을 부르면 안 된다(원본의 $state 도 그리는 중에 쓰지 않는다).
// - 'view 가 그린 영역이 마지막으로 쓴 키 가운데 이번에 쓰이지 않은 것'을 지우는 일은 ctx.region 이 한다(가장 바깥 영역이 그리는 동안 beginPass 를 열고, 영역마다 pass.view 로 얻은 입구를 그 영역의 ctx.local 로 준다).
//   그래서 영역 안의 ctx.local 은 '화면 입구'이다. 영역 밖의 뿌리 ctx 와 동작이 쓰는 session.local 은 쓰였다고 적지 않는다(src/app/session/localState.ts).
import type { Session } from '../../app/session/session'
import type { LocalStateAccess, LocalStatePass } from '../../app/session/localState'
import type { SessionStores } from '../../app/session/sessionStores'
import type { Database } from '../../domain/database'
import type { ModelCatalog } from '../../engine/llm/catalog/modelCatalog'
import type { ClientInfo } from '../../ports/clientInfo'
import type { Clock } from '../../ports/clock'
import type { LanguageTable } from '../../shared/lang'
import { Html, esc } from './html'
import { NotMovedError } from './notMoved'
import { createRegionRegistry, regionClose, regionOpen } from './region'
import type { RegionRegistry } from './region'

// 원본: reference/src/ts/globalApi.svelte.ts:55-65 (fetchLog)
export interface FetchLog {
    body: string
    header: string
    response: string
    success: boolean
    date: string
    url: string
    responseType?: string
    chatId?: string
    status?: number
}

// 원본: reference/src/ts/gui/branches.ts:44-53 (RenderedBranch)
export interface RenderedBranch {
    x: number
    y: number
    connectX: number
    connectY: number
    content: string
    multiChild: boolean
    chatId: number
}

// 원본이 플랫폼 정보를 읽던 자리(reference/src/ts/platform.ts, reference/version.json)
export interface EnvironmentInfo {
    risuVersion: string
    risuEnvironment: string
    userAgent: string
    // 원본 getFallbackOSLabel() 에 해당하는 글(브라우저가 알려 준 값으로 만든다)
    fallbackOSLabel: string
    // 원본 getDetailedOSLabel() 에 해당하는 글. 모르면 null.
    detailedOSLabel: string | null
}

// view 가 아래 계층(engine, app)의 일을 부르는 입구. 연결하는 쪽(compose, main.ts)이 세션마다 만들어 넘긴다. 함수는 그 세션의 선택된 캐릭터·채팅을 쓴다.
export interface ViewServices {
    // 원본: reference/src/ts/parser/parser.svelte.ts:740 (ParseMarkdown). 이스케이프가 끝난 HTML 글을 돌려준다.
    parseMarkdown(data: string): Promise<string>
    // 원본: reference/src/ts/characters.ts:54-86 (getCharImage)
    getCharImage(loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss'): Promise<string | null>
    // 원본: reference/src/ts/tokenizer.ts 의 tokenize
    tokenize(data: string): Promise<number>
    // 원본: reference/src/ts/tokenizer.ts:399-406 (tokenizeAccurate). {{slot}} 을 지우고 CBS 를 푼 뒤 센다. consistantChar 는 CBS 에 그대로 간다.
    tokenizeAccurate(data: string, consistantChar?: boolean): Promise<number>
    // 원본: reference/src/ts/globalApi.svelte.ts:117-203 (getFileSrc). 에셋의 주소(서버가 내려 주는 주소)를 돌려준다. 모든 그림 숨기기와 상관없다.
    getFileSrc(loc: string): Promise<string>
    // 원본: reference/src/ts/globalApi.svelte.ts:1320-1322, 700-707
    getFetchLogs(): FetchLog[]
    getFetchData(id: string): FetchLog | null
    // 원본: reference/src/ts/gui/branches.ts:69-91
    getChatBranches(): RenderedBranch[]
    // 원본: reference/src/ts/globalApi.svelte.ts:2532 (aiLawApplies)
    aiLawApplies(): boolean
    // 원본의 브라우저 localStorage.getItem 자리(BlobStore 의 'localStorage/<키>'). 없으면 null.
    readLocalStorage(key: string): Promise<string | null>
    // 원본: reference/src/ts/platform.ts, reference/version.json
    getEnvironmentInfo(): EnvironmentInfo
    // 원본: reference/src/ts/model/modellist.ts:877-925 (getModelList), :775-870 (getModelInfo). 구현은 src/engine/llm/catalog. hf::: 모델은 목록에 없다(AGENTS.md 제외하는 기능).
    getModelList: ModelCatalog['getModelList']
    getModelInfo: ModelCatalog['getModelInfo']
}

// 서버 설정에서 오는 값(원본에서 빌드 때 정해지던 값)
export interface ViewConfig {
    // 원본: import.meta.env.VITE_RISU_LEGAL_CONFIGURED || globalThis.__RISU_LEGAL_CONFIGURED__
    legalConfigured: boolean
}

export interface ViewContext {
    readonly session: Session
    readonly stores: SessionStores
    readonly local: LocalStateAccess
    readonly language: LanguageTable
    readonly clock: Clock
    // 브라우저가 알려 준 값(화면 크기, 언어, 시간대). 원본이 navigator·Date 의 지역 시각을 읽던 자리는 이것으로 계산한다.
    readonly clientInfo: ClientInfo
    readonly config: ViewConfig
    readonly services: ViewServices
    // 원본의 DBState.db. 아직 읽기 전이면 undefined 일 수 있다(원본의 DBState.db?.x).
    getDatabase(): Database | undefined
    // 앞선 영역 목록(웹 계층이 바뀐 영역을 찾을 때 쓴다)
    readonly regions: RegionRegistry<Html>
    // 영역을 만든다. 규약은 core/region.ts. render 에 들어오는 ctx 는 이 영역을 바깥 영역으로 아는 것이다.
    region(id: string, deps: readonly string[], render: (ctx: ViewContext) => Promise<Html>): Promise<Html>
}

export type Component<P = Record<string, never>> = (props: P, ctx: ViewContext) => Promise<Html>

export interface ViewContextDeps {
    session: Session
    // build 때마다(영역을 그릴 때마다) 읽는다. 연결하는 쪽이 `get language() { ... }` 같은 getter 를 넘기면 고른 언어가 바뀐 뒤의 그리기에 반영된다.
    language: LanguageTable
    clock: Clock
    config: ViewConfig
    services: ViewServices
    getDatabase: () => Database | undefined
    regions?: RegionRegistry<Html>
    // 아직 옮겨지지 않은 컴포넌트(NotMovedError)를 만난 영역을 던지지 않고 안내 글로 그린다. 컴포넌트가 다 옮겨지면 지운다.
    // 이 값이 있을 때만 그 영역의 내용이 `<div class="p-4 text-sm text-textcolor2">오류 문구</div>` 로 바뀌고 이 함수가 불린다. 없으면 던진다.
    onNotMoved?: (componentName: string, regionId: string) => void
}

interface Shared {
    pass: LocalStatePass | null
}

function build(deps: ViewContextDeps, regions: RegionRegistry<Html>, shared: Shared, parent: string | null, local: LocalStateAccess): ViewContext {
    const ctx: ViewContext = {
        session: deps.session,
        stores: deps.session.stores,
        local,
        language: deps.language,
        clock: deps.clock,
        clientInfo: deps.session.clientInfo(),
        config: deps.config,
        services: deps.services,
        getDatabase: deps.getDatabase,
        regions,
        async region(id, depNames, render) {
            const run = async (): Promise<Html> => {
                regions.dropChildren(id)
                // 지역 상태의 그리기 구간은 가장 바깥 영역만 연다(안쪽 영역은 바깥 구간에 들어 있다).
                const opened = shared.pass === null ? deps.session.local.beginPass(id) : null
                if (opened) {
                    shared.pass = opened
                }
                const pass = shared.pass as LocalStatePass
                const child = build(deps, regions, shared, id, pass.view(id, parent))
                try {
                    return await render(child)
                } catch (error) {
                    if (deps.onNotMoved && error instanceof NotMovedError) {
                        deps.onNotMoved(error.componentName, id)
                        return new Html(`<div class="p-4 text-sm text-textcolor2">${esc(error.message)}</div>`)
                    }
                    throw error
                } finally {
                    if (opened) {
                        shared.pass = null
                        opened.end()
                    }
                }
            }
            regions.register({ id, deps: depNames, parent, render: run })
            const inner = await run()
            return new Html(regionOpen(id) + inner.html + regionClose(id))
        },
    }
    return ctx
}

// 세션 하나의 그리기 컨텍스트를 만든다. 그리기마다 새로 만들어도 되고(clientInfo 가 그때의 값이 된다), 세션 동안 두고 써도 된다.
export function createViewContext(deps: ViewContextDeps): ViewContext {
    const regions = deps.regions ?? createRegionRegistry<Html>()
    return build(deps, regions, { pass: null }, null, deps.session.local)
}

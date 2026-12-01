// 캐릭터 목록 격자 화면(원본 reference/src/lib/Others/GridCatalog.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 화면이 들고 있는 상태.
//
// 원본 핸들러 → 동작
//   뒤로 단추 onclick (endGrid(). 62행)                                   → endGrid (인자 endGrid: 부모의 동작 참조)
//   검색 칸 TextInput bind:value (search. 68행)                           → setSearch (입력: 새 검색 글)
//   갈래 단추 onclick (selected = 3·0·1·2. 72-81행)                       → selectTab (인자 tab: 0~3)
//   격자·목록·휴지통 캐릭터 그림 BarIcon onClick (changeChar(char.index). 96·98·113·136행) → changeChar (인자 index)
//   목록 고르기 단추 onclick (changeChar(char.index). 118-121행)           → changeChar (인자 index)
//   목록 지우기 단추 onclick (removeChar(char.chaId, char.name). 123-126행) → removeChar (인자 chaId, type: 'normal')
//   휴지통 되살리기 단추 onclick (trashTime 지우고 checkCharOrder(). 141-149행) → restoreChar (인자 chaId)
//   휴지통 영구 지우기 단추 onclick (removeChar(…, 'permanent'). 150-153행)    → removeChar (인자 chaId, type: 'permanent')
//
// 서버판에서 다른 것
// - 브라우저가 보낸 캐릭터 번호는 DB 의 범위 안인지 실행할 때 본다(changeChar). 지우기·되살리기는 chaId 로 DB 에서 찾고,
//   이름은 브라우저가 보낸 것을 믿지 않고 DB 에서 읽는다(removeChar). chaId 가 없으면 아무것도 하지 않는다.
// - 원본의 DBState.db 는 getDatabase() 로 읽는다. 원본의 checkCharOrder 는 src/domain/characterFormat.ts 의 함수다.
// - 원본의 removeChar 는 src/app/characters/removeChar.ts 를 이 세션의 값으로 부른다(확인창 두 번, 저장기 전체 다시 쓰기 요청, 선택 캐릭터 -1).
//
// 잇는 방법(조립 작업자가 읽는다)
// - 등록 함수: registerGridCatalogActions(registry, deps). 조립(src/app/compose)에서 한 번 부른다.
// - deps 와 조립에 이미 있는 것:
//     logger                  조립의 Logger
//     clock                   조립의 Clock (removeChar 의 시각)
//     getDatabase             세션 DB 를 주는 함수(사이드바·CharConfig 의 getDatabase 와 같은 것)
//     getLanguage             언어 표를 주는 함수(사이드바·CharConfig 의 getLanguage 와 같은 것)
//     changeChar              SideBarsActionDeps.changeChar 와 같은 것(src/app/actions/SideBars/SidebarActions.ts). 이 화면은 reseter 를 주지 않으므로 그대로 넘기고 reseter 자리에 빈 함수를 준다
//     requestFullEncoderReload 저장기의 '전체 다시 쓰기' 함수(CharConfig 의 requestFullEncoderReload 와 같은 것)
// - 화면 호출 모양: GridCatalog({ endGrid: ActRef }, ctx). endGrid 는 부모가 등록한 동작 참조({ name, args? })이다. 없으면 null 을 준다.
//   이 화면이 캐릭터 목록 탭(3)을 그릴 때 MobileCharacters 를 쓰므로 src/app/actions/Mobile 의 registerMobileActions 도 함께 등록돼 있어야 한다.
// - 화면 영역 이름은 GRID_CATALOG 이다. 부모는 이 이름과 겹치지 않게 한다.
import { findCharacterIndexbyId } from '../../../domain/characterLookup'
import { checkCharOrder } from '../../../domain/characterFormat'
import type { Database } from '../../../domain/database'
import type { Clock } from '../../../ports/clock'
import type { Logger } from '../../../ports/logger'
import type { LanguageTable } from '../../../shared/lang'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import { removeChar } from '../../characters/removeChar'
import { callActionRef } from '../core/callRef'
import type { ActionRef } from '../core/callRef'
import { isRecord, parseActionRef, parseNone, parseText } from '../core/args'

export const GRID_CATALOG = 'lib/Others/GridCatalog.svelte'

export const GRID_CATALOG_ACTION = {
    endGrid: `${GRID_CATALOG}#endGrid`,
    setSearch: `${GRID_CATALOG}#setSearch`,
    selectTab: `${GRID_CATALOG}#selectTab`,
    changeChar: `${GRID_CATALOG}#changeChar`,
    removeChar: `${GRID_CATALOG}#removeChar`,
    restoreChar: `${GRID_CATALOG}#restoreChar`,
} as const

// 원본: reference/src/lib/Others/GridCatalog.svelte:20-21 의 $state search('')·selected(3). 컴포넌트 하나에 하나이다.
export function gridCatalogLocalState(local: LocalStateAccess) {
    return {
        search: local.store(GRID_CATALOG, 'search', () => ''),
        selected: local.store(GRID_CATALOG, 'selected', () => 3),
    }
}

export interface GridCatalogActionDeps {
    logger: Logger
    clock: Clock
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    // 원본: changeChar(index) (reference/src/ts/characters.ts:876-898). SideBarsActionDeps.changeChar 와 같은 모양이다.
    changeChar(session: Session, index: number, reseter: () => void): Promise<void>
    // 원본: reference/src/ts/characters.ts:838 (requiresFullEncoderReload). AGENTS.md 연결할 때 지킬 것에 따라 저장기의 함수를 받는다.
    requestFullEncoderReload(): void
}

interface IndexArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

interface TabArgs {
    tab: 0 | 1 | 2 | 3
}

// 원본 selected 는 0(격자)·1(목록)·2(휴지통)·3(간단히) 만 가질 수 있다.
function parseTabArgs(raw: unknown): TabArgs {
    if (!isRecord(raw) || typeof raw.tab !== 'number' || !Number.isInteger(raw.tab) || raw.tab < 0 || raw.tab > 3) {
        throw new ActionInputError('tab 이 0~3 의 정수가 아니다')
    }
    return { tab: raw.tab as TabArgs['tab'] }
}

interface ChaIdArgs {
    chaId: string
}

function parseChaIdArgs(raw: unknown): ChaIdArgs {
    if (!isRecord(raw) || typeof raw.chaId !== 'string') {
        throw new ActionInputError('chaId 가 글이 아니다')
    }
    return { chaId: raw.chaId }
}

interface RemoveArgs extends ChaIdArgs {
    type: 'normal' | 'permanent'
}

function parseRemoveArgs(raw: unknown): RemoveArgs {
    const { chaId } = parseChaIdArgs(raw)
    const type = (raw as Record<string, unknown>).type
    if (type !== 'normal' && type !== 'permanent') {
        throw new ActionInputError('type 이 normal 또는 permanent 가 아니다')
    }
    return { chaId, type }
}

interface EndGridArgs {
    endGrid: ActionRef | null
}

function parseEndGridArgs(raw: unknown): EndGridArgs {
    if (raw === null || raw === undefined) {
        return { endGrid: null }
    }
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { endGrid: parseActionRef(raw.endGrid) }
}

// 원본 event handler 들의 등록. 각 동작의 원본 줄은 파일 머리 표를 본다.
export function registerGridCatalogActions(registry: ActionRegistry, deps: GridCatalogActionDeps): void {
    const A = GRID_CATALOG_ACTION

    // 원본 62행. 부모의 endGrid 동작을 부른다.
    registry.register<EndGridArgs, null>({
        name: A.endGrid,
        parseArgs: parseEndGridArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, A.endGrid, args.endGrid, null)
        },
    })

    // 원본 68행(bind:value). 검색 글을 세션의 지역 상태에 넣는다.
    registry.register<null, string>({
        name: A.setSearch,
        parseArgs: parseNone,
        parseInput: parseText,
        touchesDatabase: false,
        run({ session, input }) {
            gridCatalogLocalState(session.local).search.set(input)
        },
    })

    // 원본 72-81행. 갈래를 바꾼다.
    registry.register<TabArgs, null>({
        name: A.selectTab,
        parseArgs: parseTabArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            gridCatalogLocalState(session.local).selected.set(args.tab)
        },
    })

    // 원본 96-98, 113, 118-121, 136행. 캐릭터를 고른다(원본 changeChar(char.index)). 번호가 DB 범위 밖이면 아무것도 하지 않는다.
    registry.register<IndexArgs, null>({
        name: A.changeChar,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            if (args.index >= deps.getDatabase().characters.length) {
                return
            }
            await deps.changeChar(session, args.index, () => {})
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 123-126행(normal, 목록) 과 150-153행(permanent, 휴지통). chaId 로 찾고 이름은 DB 에서 읽는다.
    registry.register<RemoveArgs, null>({
        name: A.removeChar,
        parseArgs: parseRemoveArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const index = findCharacterIndexbyId(db, args.chaId)
            if (index === -1) {
                return
            }
            await removeChar({
                db,
                dialog: session.dialog,
                lang: deps.getLanguage(),
                clock: deps.clock,
                stores: session.stores,
                requestFullEncoderReload: deps.requestFullEncoderReload,
            }, args.chaId, db.characters[index].name, args.type)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 141-149행. 휴지통에서 꺼낸다(trashTime 을 지우고 캐릭터 순서를 맞춘다).
    registry.register<ChaIdArgs, null>({
        name: A.restoreChar,
        parseArgs: parseChaIdArgs,
        parseInput: parseNone,
        async run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const index = findCharacterIndexbyId(db, args.chaId)
            if (index === -1) {
                return
            }
            db.characters[index].trashTime = undefined
            checkCharOrder(db)
            notifyDatabaseChanged('characters')
        },
    })
}

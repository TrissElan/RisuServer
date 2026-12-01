// 첫 화면(가져온 캐릭터 목록·정렬) 및 RisuRealm 검색·다운로드·자동 가져오기 동작.
// AGENTS.md 바꾸는 기능 > 첫 화면(/), RisuRealm(/realm).
import { createNewCharacter } from '../../../domain/characterFormat'
import type { Database } from '../../../domain/database'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import type { hubType } from '../../realm/hubTypes'
import { ActionInputError } from '../../session/actions'
import { isRecord, parseNone } from '../core/args'
import { multiLangDisplayState } from './GUI/MultiLangDisplayActions'

export const MAIN_MENU = 'lib/UI/MainMenu.svelte'

export type HomeSortMode = 'default' | 'name' | 'recent'
// 원본 reference/src/lib/UI/Realm/RealmMain.svelte 의 RisuRealm API 정렬값과 일치시킨다.
export type RealmSortMode = 'recommended' | 'trending' | 'downloads' | '' | 'random'

export const MAIN_MENU_ACTION = {
    openRealm: `${MAIN_MENU}#openRealm`,
    closeRealm: `${MAIN_MENU}#closeRealm`,
    setHomeSearch: `${MAIN_MENU}#setHomeSearch`,
    setHomeSort: `${MAIN_MENU}#setHomeSort`,
    importCharacter: `${MAIN_MENU}#importCharacter`,
    createCharacter: `${MAIN_MENU}#createCharacter`,
    setRealmSearch: `${MAIN_MENU}#setRealmSearch`,
    setRealmSort: `${MAIN_MENU}#setRealmSort`,
    setRealmNsfw: `${MAIN_MENU}#setRealmNsfw`,
    searchRealm: `${MAIN_MENU}#searchRealm`,
    loadRealm: `${MAIN_MENU}#loadRealm`,
    reloadRealm: `${MAIN_MENU}#reloadRealm`,
    realmPagePrev: `${MAIN_MENU}#realmPagePrev`,
    realmPageNext: `${MAIN_MENU}#realmPageNext`,
    openRealmDetail: `${MAIN_MENU}#openRealmDetail`,
    closeRealmDetail: `${MAIN_MENU}#closeRealmDetail`,
    downloadRealmCard: `${MAIN_MENU}#downloadRealmCard`,
} as const

export interface MainMenuDeps {
    getDatabase: () => Database
    ids: IdGenerator
    logger: Logger
    // 파일 선택창을 열어 캐릭터 카드를 바로 가져온다.
    importCharacterFiles: (session: Session) => Promise<void>
    // 캐릭터 선택(인덱스)
    selectCharacter: (session: Session, index: number) => Promise<void>
    // RisuRealm 목록 조회
    fetchRealmList: (session: Session, arg: { search: string, page: number, nsfw: boolean, sort: string }) => Promise<hubType[]>
    // RisuRealm 카드 다운로드 및 자동 import
    downloadRealmCard: (session: Session, id: string, creator?: string) => Promise<void>
}

export function mainMenuLocalState(local: LocalStateAccess) {
    return {
        homeSearch: local.store<string>(MAIN_MENU, 'homeSearch', () => ''),
        homeSort: local.store<HomeSortMode>(MAIN_MENU, 'homeSort', () => 'default'),
        realmSearch: local.store<string>(MAIN_MENU, 'realmSearch', () => ''),
        realmSort: local.store<RealmSortMode>(MAIN_MENU, 'realmSort', () => 'recommended'),
        realmNsfw: local.store<boolean>(MAIN_MENU, 'realmNsfw', () => false),
        realmPage: local.store<number>(MAIN_MENU, 'realmPage', () => 0),
        realmCards: local.store<hubType[]>(MAIN_MENU, 'realmCards', () => []),
        realmLoaded: local.store<boolean>(MAIN_MENU, 'realmLoaded', () => false),
        realmLoading: local.store<boolean>(MAIN_MENU, 'realmLoading', () => false),
        realmError: local.store<string>(MAIN_MENU, 'realmError', () => ''),
        realmDownloadingId: local.store<string | null>(MAIN_MENU, 'realmDownloadingId', () => null),
        // 상세 창에 열린 카드의 id. 화면이 realmCards 에서 찾아 그린다(목록에 없으면 창이 없다).
        realmOpenedCardId: local.store<string | null>(MAIN_MENU, 'realmOpenedCardId', () => null),
    }
}

// 상세 창의 다국어 설명(MultiLangDisplay)이 쓰는 instance. 창은 한 번에 하나라 고정 키 하나를 쓴다.
export const REALM_DETAIL_LANG_INSTANCE = 'realm-popup'

// 상세 창에 열 카드를 정한다(null 이면 닫는다). 카드가 바뀌면 앞 카드에서 고른 설명 언어를 버린다.
function setRealmOpenedCard(session: Session, id: string | null): void {
    mainMenuLocalState(session.local).realmOpenedCardId.set(id)
    multiLangDisplayState(session.local, REALM_DETAIL_LANG_INSTANCE).selection.set(null)
}

// RisuRealm 화면을 떠난다. 상세 창도 닫아, 창을 연 채 나갔다 돌아와도 열려 있지 않게 한다.
// 화면을 떠나는 자리(주소 이동 src/app/session/route.ts, closeRealm, 가져오기 성공)가 모두 이 함수를 부른다.
export function closeRealmScreen(session: Session): void {
    setRealmOpenedCard(session, null)
    session.stores.OpenRealmStore.set(false)
}

function parseStringInput(raw: unknown): string {
    if (typeof raw !== 'string') {
        throw new ActionInputError('글자 입력이 아니다')
    }
    return raw
}

function parseBoolInput(raw: unknown): boolean {
    if (typeof raw !== 'boolean') {
        throw new ActionInputError('참/거짓 입력이 아니다')
    }
    return raw
}

function parseHomeSort(raw: unknown): HomeSortMode {
    if (raw === 'default' || raw === 'name' || raw === 'recent') {
        return raw
    }
    throw new ActionInputError('정렬 방식이 틀렸다')
}

function parseRealmSort(raw: unknown): RealmSortMode {
    if (raw === 'recommended' || raw === 'trending' || raw === 'downloads' || raw === '' || raw === 'random') {
        return raw
    }
    throw new ActionInputError('허브 정렬 방식이 틀렸다')
}

interface CardIdArgs {
    id: string
}

function parseCardIdArgs(raw: unknown): CardIdArgs {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '') {
        throw new ActionInputError('카드 id 가 없다')
    }
    return { id: raw.id }
}

interface DownloadCardArgs {
    id: string
    creator?: string
}

function parseDownloadArgs(raw: unknown): DownloadCardArgs {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '') {
        throw new ActionInputError('카드 id 가 없다')
    }
    const creator = typeof raw.creator === 'string' && raw.creator !== '' ? raw.creator : undefined
    return { id: raw.id, creator }
}

export function registerMainMenuActions(registry: ActionRegistry, deps?: MainMenuDeps): void {
    // 세션마다 마지막으로 보낸 목록 조회의 순번. 조회가 겹치면(정렬을 연달아 바꾸는 등) 마지막 조회의 결과와 로딩 해제만 반영한다.
    const realmFetchSeq = new WeakMap<Session, number>()

    // 목록을 다시 받는다. 목록이 바뀌므로 상세 창은 여기서 닫는다(조회를 부르는 동작마다 따로 닫지 않는다).
    async function runRealmFetch(session: Session): Promise<void> {
        if (!deps) {
            return
        }
        const seq = (realmFetchSeq.get(session) ?? 0) + 1
        realmFetchSeq.set(session, seq)
        const isLatest = () => realmFetchSeq.get(session) === seq
        const st = mainMenuLocalState(session.local)
        setRealmOpenedCard(session, null)
        st.realmLoading.set(true)
        st.realmError.set('')
        try {
            const cards = await deps.fetchRealmList(session, {
                search: st.realmSearch.get(),
                page: st.realmPage.get(),
                nsfw: st.realmNsfw.get(),
                sort: st.realmSort.get(),
            })
            if (isLatest()) {
                st.realmCards.set(cards)
            }
        } catch (error) {
            deps.logger.error('RisuRealm 목록 조회 실패', error)
            if (isLatest()) {
                st.realmError.set(error instanceof Error ? error.message : String(error))
            }
        } finally {
            if (isLatest()) {
                st.realmLoaded.set(true)
                st.realmLoading.set(false)
            }
        }
    }

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.openRealm,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            session.stores.selectedCharID.set(-1)
            session.stores.settingsOpen.set(false)
            session.stores.OpenRealmStore.set(true)
            const st = mainMenuLocalState(session.local)
            if (!st.realmLoaded.get() && !st.realmLoading.get()) {
                await runRealmFetch(session)
            }
        },
    })

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.closeRealm,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            closeRealmScreen(session)
        },
    })

    registry.register<null, string>({
        name: MAIN_MENU_ACTION.setHomeSearch,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseStringInput,
        run({ session, input }) {
            mainMenuLocalState(session.local).homeSearch.set(input)
        },
    })

    registry.register<null, HomeSortMode>({
        name: MAIN_MENU_ACTION.setHomeSort,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseHomeSort,
        run({ session, input }) {
            mainMenuLocalState(session.local).homeSort.set(input)
        },
    })

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.importCharacter,
        touchesDatabase: true,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            if (!deps) {
                return
            }
            const before = deps.getDatabase().characters.length
            await deps.importCharacterFiles(session)
            const after = deps.getDatabase().characters.length
            if (after > before) {
                notifyDatabaseChanged('characters')
                await deps.selectCharacter(session, after - 1)
            }
        },
    })

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.createCharacter,
        touchesDatabase: true,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            if (!deps) {
                return
            }
            const db = deps.getDatabase()
            createNewCharacter(db, () => deps.ids.uuid())
            notifyDatabaseChanged('characters')
            await deps.selectCharacter(session, db.characters.length - 1)
        },
    })

    registry.register<null, string>({
        name: MAIN_MENU_ACTION.setRealmSearch,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseStringInput,
        run({ session, input }) {
            mainMenuLocalState(session.local).realmSearch.set(input)
        },
    })

    registry.register<null, RealmSortMode>({
        name: MAIN_MENU_ACTION.setRealmSort,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseRealmSort,
        async run({ session, input }) {
            const st = mainMenuLocalState(session.local)
            st.realmSort.set(input)
            st.realmPage.set(0)
            await runRealmFetch(session)
        },
    })

    registry.register<null, boolean>({
        name: MAIN_MENU_ACTION.setRealmNsfw,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseBoolInput,
        async run({ session, input }) {
            const st = mainMenuLocalState(session.local)
            st.realmNsfw.set(input)
            st.realmPage.set(0)
            await runRealmFetch(session)
        },
    })

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.searchRealm,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const st = mainMenuLocalState(session.local)
            // 원본 RealmMain.svelte:58-60 — 검색 시 recommended/random 은 최신('')으로 전환해 검색 결과를 받는다.
            const sort = st.realmSort.get()
            if (sort === 'random' || sort === 'recommended') {
                st.realmSort.set('')
            }
            st.realmPage.set(0)
            await runRealmFetch(session)
        },
    })

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.loadRealm,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const st = mainMenuLocalState(session.local)
            if (!st.realmLoaded.get() && !st.realmLoading.get()) {
                await runRealmFetch(session)
            }
        },
    })

    // 빈 목록의 '다시 불러오기': 검색어·정렬·쪽을 그대로 두고 다시 받는다.
    registry.register<null, null>({
        name: MAIN_MENU_ACTION.reloadRealm,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await runRealmFetch(session)
        },
    })

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.realmPagePrev,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const st = mainMenuLocalState(session.local)
            const next = Math.max(0, st.realmPage.get() - 1)
            if (next === st.realmPage.get()) {
                return
            }
            st.realmPage.set(next)
            await runRealmFetch(session)
        },
    })

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.realmPageNext,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const st = mainMenuLocalState(session.local)
            st.realmPage.set(st.realmPage.get() + 1)
            await runRealmFetch(session)
        },
    })

    registry.register<CardIdArgs, null>({
        name: MAIN_MENU_ACTION.openRealmDetail,
        touchesDatabase: false,
        parseArgs: parseCardIdArgs,
        parseInput: parseNone,
        run({ session, args }) {
            setRealmOpenedCard(session, args.id)
        },
    })

    registry.register<null, null>({
        name: MAIN_MENU_ACTION.closeRealmDetail,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            setRealmOpenedCard(session, null)
        },
    })

    registry.register<DownloadCardArgs, null>({
        name: MAIN_MENU_ACTION.downloadRealmCard,
        touchesDatabase: true,
        parseArgs: parseDownloadArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            if (!deps) {
                return
            }
            const st = mainMenuLocalState(session.local)
            if (st.realmDownloadingId.get() !== null) {
                return
            }
            st.realmDownloadingId.set(args.id)
            try {
                const before = deps.getDatabase().characters.length
                await deps.downloadRealmCard(session, args.id, args.creator)
                const after = deps.getDatabase().characters.length
                if (after > before) {
                    notifyDatabaseChanged('characters')
                    closeRealmScreen(session)
                }
            } finally {
                st.realmDownloadingId.set(null)
            }
        },
    })
}

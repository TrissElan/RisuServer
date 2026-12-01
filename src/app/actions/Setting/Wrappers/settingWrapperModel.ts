// 설정 항목 Wrapper(원본 reference/src/lib/Setting/Wrappers/*.svelte)의 동작이 함께 쓰는 틀.
//
// 원본 Wrapper 는 항목(item)이 가리키는 DB 값을 지역 값에 묶었다. 값이 바뀌면 `val !== getSettingValue(item, ctx)` 일 때만 setSettingValue 로 DB 에 썼다(onChange 도 이때 불린다).
// 서버판 Wrapper 는 지역 값을 따로 들지 않고 DB 값을 그대로 그린다. 값이 바뀌면 부모의 bind 동작(이 동작들)이 입력으로 새 값을 받는다.
//
// 브라우저가 보낸 값은 믿지 않는다(AGENTS.md 화면을 만드는 방식 > 입력). 동작의 인자는 항목 번호(id)뿐이고, 어느 DB 값을 고칠지는 서버가 설정 항목 데이터(src/app/setting)에서
// 그 번호의 항목을 찾아 항목이 가리키는 키(bindKey, bindPath, getValue/setValue)로 정한다. 데이터에 없는 번호이거나 그 동작이 다루는 종류(type)가 아닌 항목이면 거절한다.
// 그래서 브라우저가 아무 DB 필드나 고칠 수 없다.
import type { Database } from '../../../../domain/database'
import type { LLMModel } from '../../../../engine/llm/catalog/types'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import type { SettingCatalogs } from '../../../setting/catalog'
import type { SettingEnv } from '../../../setting/env'
import type { SettingContext, SettingItem, SettingType } from '../../../setting/types'
import { getSettingValue, setSettingValue } from '../../../setting/utils'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { isRecord } from '../../core/args'

export interface SettingActionDeps {
    logger: Logger
    // 원본의 DBState.db
    getDatabase: () => Database
    // 원본의 모듈 전역 language(지금 고른 언어 표)
    getLanguage: () => LanguageTable
    // 원본: reference/src/ts/model/modellist.ts:775-870 (getModelInfo). SettingContext 의 modelInfo, subModelInfo 를 만든다.
    getModelInfo: (id?: string | null) => LLMModel
    // 이 동작을 일으킨 세션을 위한 바깥 일 묶음(src/app/setting/env.ts)
    getEnv: (session: Session) => SettingEnv
    // 설정 항목 목록의 언어 표별 캐시. 연결하는 쪽이 createSettingCatalogs() 로 하나 만들어 넘긴다(src/app/setting/catalog.ts).
    catalogs: SettingCatalogs
}

export const SETTING_WRAPPER_PREFIX = 'lib/Setting/Wrappers'

export function settingWrapperAction(component: string, handler: string): string {
    return `${SETTING_WRAPPER_PREFIX}/${component}.svelte#${handler}`
}

export interface SettingItemArgs {
    id: string
}

export function parseSettingItemArgs(raw: unknown): SettingItemArgs {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '') {
        throw new ActionInputError('항목 번호가 틀렸다')
    }
    return { id: raw.id }
}

// 원본: reference/src/lib/Setting/SettingRenderer.svelte:21-26 (ctx). modelInfo 와 subModelInfo 는 고르지 않았을 때의 기본값(DB 의 aiModel, subModel)이다.
export function settingContextFor(deps: SettingActionDeps, session: Session): SettingContext {
    const db = deps.getDatabase()
    return {
        db,
        modelInfo: deps.getModelInfo(db.aiModel),
        subModelInfo: deps.getModelInfo(db.subModel),
        langState: session.stores.langState,
    }
}

// 번호의 항목을 찾는다. 없거나 종류가 다르면 거절한다.
export function findSettingItem(deps: SettingActionDeps, id: string, type: SettingType): SettingItem {
    const item = deps.catalogs.for(deps.getLanguage()).findItem(id)
    if (!item || item.type !== type) {
        throw new ActionInputError(`설정 항목이 아니다: ${id}`)
    }
    return item
}

// 동작의 인자 검사: 번호가 있고 그 번호의 항목이 이 동작이 다루는 종류여야 한다. 아니면 동작을 거절한다.
export function settingItemArgsParser(deps: SettingActionDeps, type: SettingType): (raw: unknown) => SettingItemArgs {
    return (raw) => {
        const args = parseSettingItemArgs(raw)
        findSettingItem(deps, args.id, type)
        return args
    }
}

// 알림에 쓸 DB 필드 이름. 값을 쓰는 길이 bindKey 나 bindPath 뿐이고 onChange 도 없으면 그 필드만 바뀐다. 아니면 모른다(필드 없이 알린다).
function changedField(item: SettingItem): string | undefined {
    if (item.setValue || item.onChange) {
        return undefined
    }
    if (item.bindPath) {
        return item.bindPath.split('.')[0]
    }
    return item.bindKey === undefined ? undefined : String(item.bindKey)
}

interface ValueActionDef<I> {
    handler: string
    // 이 동작이 다루는 항목 종류
    type: SettingType
    parseInput: (raw: unknown) => I
    // 항목 데이터에 비춰 받을 수 없는 입력을 거른다(예: 선택지에 없는 값). 거르면 거절한다.
    check?: (item: SettingItem, input: I) => void
}

// 값을 DB 에 쓰는 동작 하나를 등록한다. 원본 Wrapper 의 write-back effect(`val !== getSettingValue` 일 때 setSettingValue)를 그대로 한다.
export function registerSettingValueAction<I>(registry: ActionRegistry, deps: SettingActionDeps, component: string, def: ValueActionDef<I>): string {
    const name = settingWrapperAction(component, def.handler)
    registry.register<SettingItemArgs, I>({
        name,
        parseArgs: settingItemArgsParser(deps, def.type),
        parseInput: def.parseInput,
        async run({ session, args, input, notifyDatabaseChanged }) {
            const item = findSettingItem(deps, args.id, def.type)
            def.check?.(item, input)
            const ctx = settingContextFor(deps, session)
            if (input === getSettingValue(item, ctx)) {
                return
            }
            const field = changedField(item)
            const notify = () => (field === undefined ? notifyDatabaseChanged() : notifyDatabaseChanged(field))
            let done: void | Promise<void>
            try {
                done = setSettingValue(item, input, ctx, deps.getEnv(session))
            } finally {
                // 값은 onChange 가 시작되기 전에 이미 DB 에 들어갔다. 던졌어도 바뀐 화면을 알린다.
                notify()
            }
            if (done) {
                await done
                // 기다린 뒤의 onChange 가 DB 를 더 고쳤을 수 있다(예: 언어 목록의 language 되돌리기).
                notifyDatabaseChanged()
            }
        },
    })
    return name
}

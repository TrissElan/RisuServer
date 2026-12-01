// 트리거 목록(원본 reference/src/lib/SideBars/Scripts/TriggerList.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   V1 단추 onclick (25-35행: 형식이 V1 이 아니면 확인 뒤 value = [])                       → switchV1
//   V2 단추 onclick (39-63행: 형식이 v2Header 가 아니면 확인 뒤 v2Header+New Event 로)      → switchV2
//   Lua 단추 onclick (64-83행: 형식이 triggerlua 가 아니면 확인 뒤 lua 트리거 하나로)        → switchLua
//   Lua 코드 칸 bind:value (89행: value[0].effect[0].code)                                  → setLuaCode
//   도움말 단추 onclick (90-92행: openURL(hubURL + '/redirect/docs/lua'))                   → 브라우저 일(data-client open-url). 서버 동작 없음.
//
// 원본의 value 는 부모(ModuleMenu, CharConfig)가 bind:value 로 묶은 DB 의 트리거 배열이다. 서버판은 요소의 동작 인자에
// 이 배열이 DB 어디에 있는지(locator)를 싣고, 동작이 DB 에서 그 배열을 찾아 바꾼 뒤 DB 바뀜을 알린다.
// locator 는 캐릭터의 triggerscript({kind:'character', charIndex}) 또는 모듈의 trigger({kind:'module', moduleId})이다.
// 새 배열의 값(필드 이름, 값, 모양)은 원본 핸들러가 넣는 값 그대로이다(카드·모듈 호환).
import type { Database } from '../../../../domain/database'
import type { triggerscript } from '../../../../domain/script'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { isRecord, parseNone, parseText } from '../../core/args'

export const TRIGGER_LIST = 'lib/SideBars/Scripts/TriggerList.svelte'

export const TRIGGER_LIST_ACTION = {
    switchV1: `${TRIGGER_LIST}#switchV1`,
    switchV2: `${TRIGGER_LIST}#switchV2`,
    switchLua: `${TRIGGER_LIST}#switchLua`,
    setLuaCode: `${TRIGGER_LIST}#setLuaCode`,
} as const

// 이 트리거 배열이 DB 어디에 있는지. 캐릭터의 triggerscript 또는 모듈의 trigger.
export type TriggerListLocator =
    | { kind: 'character', charIndex: number }
    | { kind: 'module', moduleId: string }

// locator 가 가리키는 DB 의 트리거 배열. 없으면 undefined.
export function resolveTriggerList(db: Database | undefined, locator: TriggerListLocator): triggerscript[] | undefined {
    if (!db) {
        return undefined
    }
    if (locator.kind === 'character') {
        const char = db.characters[locator.charIndex]
        if (!char || char.type === 'group') {
            return undefined
        }
        return char.triggerscript
    }
    const module = db.modules.find((m) => m.id === locator.moduleId)
    return module?.trigger
}

// locator 가 가리키는 자리에 트리거 배열을 새로 넣는다(원본의 value = [...]).
export function setTriggerList(db: Database, locator: TriggerListLocator, value: triggerscript[]): void {
    if (locator.kind === 'character') {
        const char = db.characters[locator.charIndex]
        if (!char || char.type === 'group') {
            return
        }
        char.triggerscript = value
        return
    }
    const module = db.modules.find((m) => m.id === locator.moduleId)
    if (module) {
        module.trigger = value
    }
}

// 이 트리거 배열이 든 DB 의 최상위 필드 이름(바뀜 알림에 쓴다).
export function triggerListDbField(locator: TriggerListLocator): string {
    return locator.kind === 'character' ? 'characters' : 'modules'
}

export interface TriggerListActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
}

interface LocatorArgs {
    locator: TriggerListLocator
}

function parseLocator(raw: unknown): TriggerListLocator {
    if (!isRecord(raw)) {
        throw new ActionInputError('locator 가 객체가 아니다')
    }
    if (raw.kind === 'character') {
        if (typeof raw.charIndex !== 'number' || !Number.isInteger(raw.charIndex) || raw.charIndex < 0) {
            throw new ActionInputError('charIndex 가 0 이상의 정수가 아니다')
        }
        return { kind: 'character', charIndex: raw.charIndex }
    }
    if (raw.kind === 'module') {
        if (typeof raw.moduleId !== 'string') {
            throw new ActionInputError('moduleId 가 글이 아니다')
        }
        return { kind: 'module', moduleId: raw.moduleId }
    }
    throw new ActionInputError('locator 의 kind 가 틀렸다')
}

function parseLocatorArgs(raw: unknown): LocatorArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { locator: parseLocator(raw.locator) }
}

// 원본: reference/src/lib/SideBars/Scripts/TriggerList.svelte:25-92 (핸들러 전부)
export function registerTriggerListActions(registry: ActionRegistry, deps: TriggerListActionDeps): void {
    const A = TRIGGER_LIST_ACTION

    // 원본 25-35행
    registry.register<LocatorArgs, null>({
        name: A.switchV1,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerList(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const codeType = value[0]?.effect?.[0]?.type
            if (codeType === 'triggercode' || codeType === 'triggerlua' || codeType === 'v2Header') {
                const t = await session.dialog.alertConfirm(deps.getLanguage().triggerSwitchWarn)
                if (!t) {
                    return
                }
                setTriggerList(deps.getDatabase(), args.locator, [])
                notifyDatabaseChanged(triggerListDbField(args.locator))
            }
        },
    })

    // 원본 39-63행
    registry.register<LocatorArgs, null>({
        name: A.switchV2,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerList(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const codeType = value[0]?.effect?.[0]?.type
            if (codeType !== 'v2Header') {
                const t = await session.dialog.alertConfirm(deps.getLanguage().triggerSwitchWarn)
                if (!t) {
                    return
                }
                setTriggerList(deps.getDatabase(), args.locator, [
                    {
                        comment: '',
                        type: 'manual',
                        conditions: [],
                        effect: [{ type: 'v2Header', code: '', indent: 0 }],
                    },
                    {
                        comment: 'New Event',
                        type: 'manual',
                        conditions: [],
                        effect: [],
                    },
                ])
                notifyDatabaseChanged(triggerListDbField(args.locator))
            }
        },
    })

    // 원본 64-83행
    registry.register<LocatorArgs, null>({
        name: A.switchLua,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerList(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            if (value[0]?.effect?.[0]?.type !== 'triggerlua') {
                if (value.length > 0) {
                    const t = await session.dialog.alertConfirm(deps.getLanguage().triggerSwitchWarn)
                    if (!t) {
                        return
                    }
                }
                setTriggerList(deps.getDatabase(), args.locator, [
                    {
                        comment: '',
                        type: 'start',
                        conditions: [],
                        effect: [{ type: 'triggerlua', code: '' }],
                    },
                ])
                notifyDatabaseChanged(triggerListDbField(args.locator))
            }
        },
    })

    // 원본 89행 (bind:value={value[0].effect[0].code})
    registry.register<LocatorArgs, string>({
        name: A.setLuaCode,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseText,
        run({ args, input, notifyDatabaseChanged }) {
            const value = resolveTriggerList(deps.getDatabase(), args.locator)
            const effect = value?.[0]?.effect?.[0]
            if (!effect || effect.type !== 'triggerlua') {
                return
            }
            effect.code = input
            notifyDatabaseChanged(triggerListDbField(args.locator))
        },
    })
}

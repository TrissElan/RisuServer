// 트리거 V1 편집 줄(원본 reference/src/lib/SideBars/Scripts/TriggerV1Data.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   머리 단추 onclick (36-44행: open = !open, 열리면 onOpen, 닫히면 onClose)                       → toggleOpen
//   지우기 단추 onclick (47-55행: alertConfirm 뒤 onClose·onRemove)                               → remove
//   조건 더하기 단추 onclick (72-81행: 기본 조건을 push)                                           → addCondition
//   조건 지우기 단추 onclick (92-96행: splice)                                                     → removeCondition
//   효과 더하기 단추 onclick (170-188행: value.type 에 따라 기본 효과를 push)                       → addEffect
//   효과 지우기 단추 onclick (200-204행: splice)                                                   → removeEffect
//   조건 종류 칸 bind:value + onchange (99-123행: 종류에 맞는 기본 조건으로 바꾼다)                 → setConditionType
//   효과 종류 칸 bind:value + onchange (207-314행: 종류에 맞는 기본 효과로 바꾼다)                  → setEffectType
//   나머지 입력 칸의 bind:value (comment, type, 조건·효과의 각 칸)                                 → setField (경로로 받는다)
//
// 원본의 value 는 부모(TriggerV1List)가 bind:value={value[i]} 로 묶은 DB 의 트리거다. 서버판은 요소의 동작 인자에
// 이 트리거가 DB 어디에 있는지(locator)와 그 배열 안의 순번(idx)을 싣고, 동작이 DB 에서 그 트리거를 찾아 고친 뒤 DB 바뀜을 알린다.
// locator 는 캐릭터의 triggerscript({kind:'character', charIndex}) 또는 모듈의 trigger({kind:'module', moduleId})이다.
//
// 원본의 $state open 은 항목마다 따로이므로 지역 상태의 항목 식별자를 locator+idx 로 준다.
// 새 조건·효과의 기본값(필드 이름, 값, 모양)은 원본 핸들러가 넣는 값 그대로이다(카드·모듈 호환).
import type { Database } from '../../../../domain/database'
import type { triggerscript, triggerCondition, triggerEffectV1 } from '../../../../domain/script'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError, parseJsonValue } from '../../../session/actions'
import type { ActionRegistry, ActionValue } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { callActionRef } from '../../core/callRef'
import type { ActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseNone } from '../../core/args'

export const TRIGGER_V1_DATA = 'lib/SideBars/Scripts/TriggerV1Data.svelte'

export const TRIGGER_V1_DATA_ACTION = {
    toggleOpen: `${TRIGGER_V1_DATA}#toggleOpen`,
    remove: `${TRIGGER_V1_DATA}#remove`,
    addCondition: `${TRIGGER_V1_DATA}#addCondition`,
    removeCondition: `${TRIGGER_V1_DATA}#removeCondition`,
    addEffect: `${TRIGGER_V1_DATA}#addEffect`,
    removeEffect: `${TRIGGER_V1_DATA}#removeEffect`,
    setConditionType: `${TRIGGER_V1_DATA}#setConditionType`,
    setEffectType: `${TRIGGER_V1_DATA}#setEffectType`,
    setField: `${TRIGGER_V1_DATA}#setField`,
} as const

// 이 트리거가 DB 어디에 있는지. 캐릭터의 triggerscript 또는 모듈의 trigger.
export type TriggerV1DataLocator =
    | { kind: 'character', charIndex: number }
    | { kind: 'module', moduleId: string }

// 원본 TriggerV1Data.svelte:31 의 $state open. 항목마다 따로이므로 locator+idx 를 항목 식별자로 쓴다.
export function triggerV1DataItemKey(locator: TriggerV1DataLocator, idx: number): string {
    return locator.kind === 'character' ? `character:${locator.charIndex}:${idx}` : `module:${locator.moduleId}:${idx}`
}

export function triggerV1DataLocalState(local: LocalStateAccess, locator: TriggerV1DataLocator, idx: number) {
    return {
        open: local.store(TRIGGER_V1_DATA, 'open', () => false, triggerV1DataItemKey(locator, idx)),
    }
}

// locator 가 가리키는 DB 의 트리거. 없으면 undefined.
export function resolveTriggerV1Data(db: Database | undefined, locator: TriggerV1DataLocator, idx: number): triggerscript | undefined {
    if (!db) {
        return undefined
    }
    if (locator.kind === 'character') {
        const char = db.characters[locator.charIndex]
        if (!char || char.type === 'group') {
            return undefined
        }
        return char.triggerscript?.[idx]
    }
    const module = db.modules.find((m) => m.id === locator.moduleId)
    return module?.trigger?.[idx]
}

// 이 트리거가 든 DB 의 최상위 필드 이름(바뀜 알림에 쓴다).
export function triggerV1DataDbField(locator: TriggerV1DataLocator): string {
    return locator.kind === 'character' ? 'characters' : 'modules'
}

export interface TriggerV1DataActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
}

// 원본이 SelectInput 의 option 으로 내는 값들(브라우저가 보낼 수 있는 값의 허용 목록).
const TRIGGER_TYPES = ['start', 'output', 'input', 'manual'] as const
const CONDITION_TYPES = ['value', 'exists', 'var', 'chatindex'] as const
const CONDITION_TYPE2 = ['loose', 'strict', 'regex'] as const
const CONDITION_OPERATORS = ['true', '=', '!=', '>', '<', '>=', '<=', 'null'] as const
const EFFECT_TYPES = [
    'setvar', 'impersonate', 'command', 'systemprompt', 'stop', 'runtrigger', 'runLLM', 'checkSimilarity',
    'showAlert', 'sendAIprompt', 'extractRegex', 'runImgGen', 'cutchat', 'modifychat', 'runAxLLM',
] as const
const EFFECT_LOCATIONS = ['start', 'historyend', 'promptend'] as const
const EFFECT_OPERATORS = ['=', '+=', '-=', '*=', '/='] as const
const EFFECT_ALERT_TYPES = ['normal', 'error', 'input', 'select'] as const
const EFFECT_ROLES = ['user', 'char'] as const

type FieldKind = 'text' | 'enum' | 'optNumber'

interface FieldRule {
    // 경로 모양: '.' 로 이은 글. '#' 은 배열 번호.
    path: string
    kind: FieldKind
    options?: readonly string[]
}

// 브라우저가 쓸 수 있는 칸의 목록. 조건·효과의 종류(type)는 setConditionType·setEffectType 이 따로 맡는다(종류가 바뀌면 객체를 새로 만든다).
const FIELD_RULES: readonly FieldRule[] = [
    { path: 'comment', kind: 'text' },
    { path: 'type', kind: 'enum', options: TRIGGER_TYPES },
    { path: 'conditions.#.type2', kind: 'enum', options: CONDITION_TYPE2 },
    { path: 'conditions.#.value', kind: 'text' },
    { path: 'conditions.#.depth', kind: 'optNumber' },
    { path: 'conditions.#.var', kind: 'text' },
    { path: 'conditions.#.operator', kind: 'enum', options: CONDITION_OPERATORS },
    { path: 'effect.#.location', kind: 'enum', options: EFFECT_LOCATIONS },
    { path: 'effect.#.value', kind: 'text' },
    { path: 'effect.#.var', kind: 'text' },
    { path: 'effect.#.operator', kind: 'enum', options: EFFECT_OPERATORS },
    { path: 'effect.#.inputVar', kind: 'text' },
    { path: 'effect.#.source', kind: 'text' },
    { path: 'effect.#.alertType', kind: 'enum', options: EFFECT_ALERT_TYPES },
    { path: 'effect.#.role', kind: 'enum', options: EFFECT_ROLES },
    { path: 'effect.#.regex', kind: 'text' },
    { path: 'effect.#.flags', kind: 'text' },
    { path: 'effect.#.result', kind: 'text' },
    { path: 'effect.#.negValue', kind: 'text' },
    { path: 'effect.#.start', kind: 'text' },
    { path: 'effect.#.end', kind: 'text' },
    { path: 'effect.#.index', kind: 'text' },
]

const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype']

// 원본에는 없다(입력 칸의 경로 검사). AGENTS.md 화면을 만드는 방식
function parseFieldPath(raw: unknown): (string | number)[] {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 3) {
        throw new ActionInputError('경로가 틀렸다')
    }
    return raw.map((seg) => {
        if (typeof seg === 'string' && seg !== '' && !FORBIDDEN_KEYS.includes(seg)) {
            return seg
        }
        if (typeof seg === 'number' && Number.isInteger(seg) && seg >= 0) {
            return seg
        }
        throw new ActionInputError('경로의 한 마디가 틀렸다')
    })
}

function matchesPattern(pattern: string, path: readonly (string | number)[]): boolean {
    const tokens = pattern.split('.')
    if (tokens.length !== path.length) {
        return false
    }
    return tokens.every((token, i) => {
        const seg = path[i]
        if (token === '#') {
            return typeof seg === 'number'
        }
        return String(seg) === token
    })
}

function findFieldRule(path: readonly (string | number)[]): FieldRule | null {
    return FIELD_RULES.find((rule) => matchesPattern(rule.path, path)) ?? null
}

// 경로의 마지막 칸을 가진 객체(또는 배열)와 키. 트리거에 그 자리가 없으면 null.
function resolveSlot(trigger: triggerscript, path: readonly (string | number)[]): { parent: Record<string | number, unknown>, key: string | number } | null {
    let cur: unknown = trigger
    for (let i = 0; i < path.length - 1; i++) {
        if (typeof cur !== 'object' || cur === null) {
            return null
        }
        cur = (cur as Record<string | number, unknown>)[path[i]]
    }
    if (typeof cur !== 'object' || cur === null) {
        return null
    }
    const key = path[path.length - 1]
    if (Array.isArray(cur)) {
        if (typeof key !== 'number' || key >= cur.length) {
            return null
        }
    } else if (typeof key === 'number') {
        return null
    }
    return { parent: cur as Record<string | number, unknown>, key }
}

function convertInput(rule: FieldRule, input: unknown): string | number | null {
    const bad = () => new ActionInputError(`${rule.path} 칸에 맞지 않는 값이다`)
    switch (rule.kind) {
        case 'text':
            if (typeof input !== 'string') throw bad()
            return input
        case 'optNumber':
            if (input === null) return null
            if (typeof input !== 'number' || !Number.isFinite(input)) throw bad()
            return input
        case 'enum':
            if (typeof input !== 'string' || !rule.options?.includes(input)) throw bad()
            return input
    }
}

function parseLocator(raw: unknown): TriggerV1DataLocator {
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

function parseIndex(raw: unknown, name: string): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError(`${name} 가 0 이상의 정수가 아니다`)
    }
    return raw
}

interface LocatorArgs {
    locator: TriggerV1DataLocator
    idx: number
}

function parseLocatorArgs(raw: unknown): LocatorArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { locator: parseLocator(raw.locator), idx: parseIndex(raw.idx, 'idx') }
}

interface ConditionIndexArgs extends LocatorArgs {
    conditionIndex: number
}

function parseConditionIndexArgs(raw: unknown): ConditionIndexArgs {
    const base = parseLocatorArgs(raw)
    return { ...base, conditionIndex: parseIndex((raw as Record<string, unknown>).conditionIndex, 'conditionIndex') }
}

interface EffectIndexArgs extends LocatorArgs {
    effectIndex: number
}

function parseEffectIndexArgs(raw: unknown): EffectIndexArgs {
    const base = parseLocatorArgs(raw)
    return { ...base, effectIndex: parseIndex((raw as Record<string, unknown>).effectIndex, 'effectIndex') }
}

interface ToggleOpenArgs extends LocatorArgs {
    onOpen: ActionRef | null
    onClose: ActionRef | null
}

interface RemoveArgs extends LocatorArgs {
    onRemove: ActionRef | null
    onClose: ActionRef | null
}

interface SetFieldArgs extends LocatorArgs {
    path: (string | number)[]
    rule: FieldRule
}

// 원본 99-123행: 조건 종류가 바뀌면 그 종류에 맞는 기본 조건으로 바꾼다.
function defaultCondition(type: string): triggerCondition {
    if (type === 'exists') {
        return { type: 'exists', value: '', type2: 'loose', depth: 3 }
    }
    if (type === 'var' || type === 'value') {
        return { type, var: '', value: '', operator: '=' }
    }
    if (type === 'chatindex') {
        return { type: 'chatindex', value: '', operator: '=' }
    }
    throw new ActionInputError('조건 종류가 틀렸다')
}

// 원본 207-314행: 효과 종류가 바뀌면 그 종류에 맞는 기본 효과로 바꾼다.
function defaultEffect(type: string): triggerEffectV1 {
    switch (type) {
        case 'systemprompt': return { type: 'systemprompt', value: '', location: 'historyend' }
        case 'setvar': return { type: 'setvar', var: '', value: '', operator: '=' }
        case 'impersonate': return { type: 'impersonate', role: 'char', value: '' }
        case 'command': return { type: 'command', value: '' }
        case 'stop': return { type: 'stop' }
        case 'runtrigger': return { type: 'runtrigger', value: '' }
        case 'runLLM': return { type: 'runLLM', value: '', inputVar: '' }
        case 'checkSimilarity': return { type: 'checkSimilarity', source: '', value: '', inputVar: '' }
        case 'showAlert': return { type: 'showAlert', alertType: 'normal', value: '', inputVar: '' }
        case 'extractRegex': return { type: 'extractRegex', value: '', regex: '', flags: '', inputVar: '', result: '' }
        case 'runImgGen': return { type: 'runImgGen', value: '', negValue: '', inputVar: '' }
        case 'sendAIprompt': return { type: 'sendAIprompt' }
        case 'cutchat': return { type: 'cutchat', start: '', end: '' }
        case 'modifychat': return { type: 'modifychat', value: '', index: '' }
        case 'runAxLLM': return { type: 'runAxLLM', value: '', inputVar: '' }
        default: throw new ActionInputError('효과 종류가 틀렸다')
    }
}

function oneOf<T extends string>(allowed: readonly T[], what: string): (raw: unknown) => T {
    return (raw) => {
        if (typeof raw !== 'string' || !(allowed as readonly string[]).includes(raw)) {
            throw new ActionInputError(`${what} 의 값이 틀렸다`)
        }
        return raw as T
    }
}

// 원본: reference/src/lib/SideBars/Scripts/TriggerV1Data.svelte:36-314 (핸들러 전부)
export function registerTriggerV1DataActions(registry: ActionRegistry, deps: TriggerV1DataActionDeps): void {
    const A = TRIGGER_V1_DATA_ACTION

    // 원본 36-44행
    registry.register<ToggleOpenArgs, null>({
        name: A.toggleOpen,
        touchesDatabase: false,
        parseArgs(raw) {
            const base = parseLocatorArgs(raw)
            return { ...base, onOpen: parseActionRef((raw as Record<string, unknown>).onOpen), onClose: parseActionRef((raw as Record<string, unknown>).onClose) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            const open = triggerV1DataLocalState(session.local, args.locator, args.idx).open
            open.set(!open.get())
            if (open.get()) {
                await callActionRef(registry, deps.logger, session, 'TriggerV1Data', args.onOpen, null)
            } else {
                await callActionRef(registry, deps.logger, session, 'TriggerV1Data', args.onClose, null)
            }
        },
    })

    // 원본 47-55행
    registry.register<RemoveArgs, null>({
        name: A.remove,
        parseArgs(raw) {
            const base = parseLocatorArgs(raw)
            return { ...base, onRemove: parseActionRef((raw as Record<string, unknown>).onRemove), onClose: parseActionRef((raw as Record<string, unknown>).onClose) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            const trigger = resolveTriggerV1Data(deps.getDatabase(), args.locator, args.idx)
            if (!trigger) {
                return
            }
            const d = await session.dialog.alertConfirm(deps.getLanguage().removeConfirm + trigger.comment)
            if (!d) {
                return
            }
            const open = triggerV1DataLocalState(session.local, args.locator, args.idx).open
            if (!open.get()) {
                await callActionRef(registry, deps.logger, session, 'TriggerV1Data', args.onClose, null)
            }
            await callActionRef(registry, deps.logger, session, 'TriggerV1Data', args.onRemove, null)
        },
    })

    // 원본 72-81행
    registry.register<LocatorArgs, null>({
        name: A.addCondition,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const trigger = resolveTriggerV1Data(deps.getDatabase(), args.locator, args.idx)
            if (!trigger) {
                return
            }
            trigger.conditions.push({ type: 'value', value: '', operator: 'true', var: '' })
            notifyDatabaseChanged(triggerV1DataDbField(args.locator))
        },
    })

    // 원본 92-96행
    registry.register<ConditionIndexArgs, null>({
        name: A.removeCondition,
        parseArgs: parseConditionIndexArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const trigger = resolveTriggerV1Data(deps.getDatabase(), args.locator, args.idx)
            if (!trigger || args.conditionIndex >= trigger.conditions.length) {
                return
            }
            trigger.conditions.splice(args.conditionIndex, 1)
            notifyDatabaseChanged(triggerV1DataDbField(args.locator))
        },
    })

    // 원본 170-188행
    registry.register<LocatorArgs, null>({
        name: A.addEffect,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const trigger = resolveTriggerV1Data(deps.getDatabase(), args.locator, args.idx)
            if (!trigger) {
                return
            }
            if (trigger.type === 'start') {
                trigger.effect.push({ type: 'systemprompt', value: '', location: 'historyend' })
            } else {
                trigger.effect.push({ type: 'setvar', var: '', value: '', operator: '=' })
            }
            notifyDatabaseChanged(triggerV1DataDbField(args.locator))
        },
    })

    // 원본 200-204행
    registry.register<EffectIndexArgs, null>({
        name: A.removeEffect,
        parseArgs: parseEffectIndexArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const trigger = resolveTriggerV1Data(deps.getDatabase(), args.locator, args.idx)
            if (!trigger || args.effectIndex >= trigger.effect.length) {
                return
            }
            trigger.effect.splice(args.effectIndex, 1)
            notifyDatabaseChanged(triggerV1DataDbField(args.locator))
        },
    })

    // 원본 99-123행
    registry.register<ConditionIndexArgs, string>({
        name: A.setConditionType,
        parseArgs: parseConditionIndexArgs,
        parseInput: oneOf(CONDITION_TYPES, '조건 종류'),
        run({ args, input, notifyDatabaseChanged }) {
            const trigger = resolveTriggerV1Data(deps.getDatabase(), args.locator, args.idx)
            if (!trigger || !trigger.conditions[args.conditionIndex]) {
                return
            }
            trigger.conditions[args.conditionIndex] = defaultCondition(input)
            notifyDatabaseChanged(triggerV1DataDbField(args.locator))
        },
    })

    // 원본 207-314행
    registry.register<EffectIndexArgs, string>({
        name: A.setEffectType,
        parseArgs: parseEffectIndexArgs,
        parseInput: oneOf(EFFECT_TYPES, '효과 종류'),
        run({ args, input, notifyDatabaseChanged }) {
            const trigger = resolveTriggerV1Data(deps.getDatabase(), args.locator, args.idx)
            if (!trigger || !trigger.effect[args.effectIndex]) {
                return
            }
            trigger.effect[args.effectIndex] = defaultEffect(input)
            notifyDatabaseChanged(triggerV1DataDbField(args.locator))
        },
    })

    // 원본의 bind:value 칸 전부(comment, type, 조건·효과의 각 칸)
    registry.register<SetFieldArgs, ActionValue>({
        name: A.setField,
        parseArgs(raw) {
            const base = parseLocatorArgs(raw)
            const path = parseFieldPath((raw as Record<string, unknown>).path)
            const rule = findFieldRule(path)
            if (!rule) {
                throw new ActionInputError('고칠 수 없는 칸이다')
            }
            return { ...base, path, rule }
        },
        parseInput: (raw) => parseJsonValue(raw),
        run({ args, input, notifyDatabaseChanged }) {
            const trigger = resolveTriggerV1Data(deps.getDatabase(), args.locator, args.idx)
            if (!trigger) {
                return
            }
            const slot = resolveSlot(trigger, args.path)
            if (!slot) {
                return
            }
            slot.parent[slot.key] = convertInput(args.rule, input)
            notifyDatabaseChanged(triggerV1DataDbField(args.locator))
        },
    })
}

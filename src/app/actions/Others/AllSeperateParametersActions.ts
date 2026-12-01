// 따로 쓰는 매개변수 전체 칸(원본 reference/src/lib/Others/AllSeperateParameters.svelte)의 이벤트 핸들러에 해당하는 동작.
// 화면은 src/view/Others/AllSeperateParameters.ts.
//
// 원본 핸들러 → 동작
//   SliderInput 의 bind:value (value.temperature, top_k, repetition_penalty, min_p, top_a, top_p, frequency_penalty, presence_penalty. 75-89행)  → setField
//   SegmentedControl 의 bind:value (value.reasoning_effort 92-93행, value.verbosity 97행)                                                   → setField
//   ClaudeThinkingSeparateParams 가 붙은 자리(90행)의 bind:value                                                                              → CLAUDE_THINKING_ACTION.setField 가 한다(여기서는 값을 쓴 뒤 같은 보정을 부른다)
//   $effect (63-69행: xhigh 를 못 받는 모델의 3 을 2 로, min_medium 모델의 1 미만을 1 로)                                                      → setField 가 값을 쓴 뒤, mount 가 칸이 열릴 때
//   내보내기 단추 onclick (104-105행)                                                                                                         → download
//   가져오기 단추 onclick (108-118행)                                                                                                         → upload
//
// 값의 자리: 부르는 쪽이 주는 위치(key, override)로 DB 의 값 객체를 찾는다(separateParamsModel.ts 의 separateParamsValue).
// override 가 거짓이면 seperateParameters[key], 참이면 seperateParameters.overrides[key](EasyPanel 이 쓴다).
import type { Database } from '../../../domain/database'
import type { LLMModel } from '../../../engine/llm/catalog/types'
import type { Logger } from '../../../ports/logger'
import type { Clock } from '../../../ports/clock'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { Session } from '../../session/session'
import type { SettingEnv } from '../../setting/env'
import { isRecord, parseNone } from '../core/args'
import { callActionRef } from '../core/callRef'
import { CLAUDE_THINKING_ACTION } from '../Setting/Pages/Bot/ClaudeThinkingSeparateParamsActions'
import { registerFieldAction, resolveFieldSlot } from '../Setting/Pages/Bot/fieldAction'
import type { FieldRule } from '../Setting/Pages/Bot/fieldAction'
import {
    applyBindSelectDefaults, effectiveSeparateModel, normalizeAdaptiveEffort, separateParamsPath, separateParamsValue,
} from '../Setting/Pages/Bot/separateParamsModel'
import type { SeparateParamsTarget } from '../Setting/Pages/Bot/separateParamsModel'

// 원본: reference/src/lib/Others/AllSeperateParameters.svelte
export const ALL_SEPARATE_PARAMETERS = 'lib/Others/AllSeperateParameters.svelte'

// 원본: reference/src/lib/Others/AllSeperateParameters.svelte
export const ALL_SEPARATE_PARAMETERS_ACTION = {
    setField: `${ALL_SEPARATE_PARAMETERS}#setField`,
    mount: `${ALL_SEPARATE_PARAMETERS}#mount`,
    download: `${ALL_SEPARATE_PARAMETERS}#download`,
    upload: `${ALL_SEPARATE_PARAMETERS}#upload`,
} as const

// 브라우저가 보낸 위치 글이 객체 원형을 가리키지 못하게 막는다(서버 검사).
const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype']

// 원본 SliderInput 의 bind 칸. 숫자 칸은 원본 슬라이더 값(-1000 은 끔)을 받는다.
const NUMBER_FIELDS = ['temperature', 'top_k', 'repetition_penalty', 'min_p', 'top_a', 'top_p', 'frequency_penalty', 'presence_penalty'] as const

export interface AllSeparateParametersActionDeps {
    logger: Logger
    getDatabase: () => Database
    getModelInfo: (id?: string | null) => LLMModel
    getFiles: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
    clock: Clock
}

// 원본: reference/src/lib/Others/AllSeperateParameters.svelte (값의 위치 인자)
function parseTarget(raw: unknown): SeparateParamsTarget {
    if (!isRecord(raw) || typeof raw.key !== 'string' || raw.key === '' || FORBIDDEN_KEYS.includes(raw.key)) {
        throw new ActionInputError('위치가 틀렸다')
    }
    return { key: raw.key, override: raw.override === true }
}

// 경로에서 값 객체의 위치를 얻는다. 네 마디면 overrides[모델], 세 마디면 seperateParameters[키].
function targetOfPath(path: readonly (string | number)[]): SeparateParamsTarget {
    return path.length === 4 ? { key: String(path[2]), override: true } : { key: String(path[1]) }
}

// 원본 AllSeperateParameters.svelte:63-69 ($effect): xhigh 를 못 받는 모델이면 3 을 2 로, min_medium 모델이면 1 미만을 1 로. 고쳤으면 true.
// 원본: 모델 정보는 원본 getModelInfo 의 parameters 로 본다. 빈 값(undefined)은 원본 비교(< 1)대로 거짓이다.
function normalizeReasoningEffort(db: Database, target: SeparateParamsTarget, getModelInfo: (id?: string | null) => LLMModel): boolean {
    const value = separateParamsValue(db, target)
    if (!value) {
        return false
    }
    const info = getModelInfo(effectiveSeparateModel(db, target.key))
    let changed = false
    if (!info.parameters.includes('reasoning_effort_xhigh') && value.reasoning_effort === 3) {
        value.reasoning_effort = 2
        changed = true
    }
    if (info.parameters.includes('reasoning_effort_min_medium') && (value.reasoning_effort as number) < 1) {
        value.reasoning_effort = 1
        changed = true
    }
    return changed
}

// 값을 쓴 뒤(또는 가져온 뒤, 칸이 열릴 때) 돌리는 보정. Claude 생각 칸의 기본값(select 의 첫 option)과 xhigh 보정, 그리고 이 칸의 reasoning_effort 보정.
// 고쳤으면 true.
function normalizeAfterWrite(db: Database, target: SeparateParamsTarget, getModelInfo: (id?: string | null) => LLMModel): boolean {
    const value = separateParamsValue(db, target)
    const defaulted = value ? applyBindSelectDefaults(value) : false
    const effort = normalizeAdaptiveEffort(db, target, getModelInfo)
    const reasoning = normalizeReasoningEffort(db, target, getModelInfo)
    return defaulted || effort || reasoning
}

// 칸의 숫자·구간 값 칸 하나의 규칙 두 모양(세 마디: seperateParameters.<키>.<칸>, 네 마디: seperateParameters.overrides.<모델>.<칸>).
// allow: 그 위치의 값 객체가 DB 에 실제로 있을 때만 쓴다(브라우저가 보낸 경로로 다른 자리를 고칠 수 없게 한다).
function fieldRules(field: string, kind: FieldRule['kind'], options?: readonly (string | number)[]): FieldRule[] {
    const allow = (db: Database, path: readonly (string | number)[]) => separateParamsValue(db, targetOfPath(path)) !== null
    return [
        { path: `seperateParameters.*.${field}`, kind, options, allow },
        { path: `seperateParameters.overrides.*.${field}`, kind, options, allow },
    ]
}

// 원본 AllSeperateParameters.svelte 의 bind 칸 규칙
export const allSeparateParametersRules: FieldRule[] = [
    ...NUMBER_FIELDS.flatMap((field) => fieldRules(field, 'number')),
    // 원본 92-93행: Minimal·None(-1), Low(0), Medium(1), High(2), XHigh(3)
    ...fieldRules('reasoning_effort', 'intEnum', [-1, 0, 1, 2, 3]),
    // 원본 96-97행: Low(0), Medium(1), High(2)
    ...fieldRules('verbosity', 'intEnum', [0, 1, 2]),
]

// 원본: reference/src/lib/Others/AllSeperateParameters.svelte (AllSeperateParameters 전체 동작 등록)
export function registerAllSeparateParametersActions(registry: ActionRegistry, deps: AllSeparateParametersActionDeps): void {
    registerFieldAction(registry, {
        name: ALL_SEPARATE_PARAMETERS_ACTION.setField,
        rules: allSeparateParametersRules,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
        after: ({ db, args }) => {
            normalizeAfterWrite(db, targetOfPath(args.path), deps.getModelInfo)
            return []
        },
    })

    // 원본 $effect 의 첫 실행(칸이 만들어질 때). 먼저 Claude 생각 칸의 mount 를 부르고(원본 ClaudeThinkingSeparateParams 의 $effect), 이 칸의 reasoning_effort 보정을 한다.
    registry.register<SeparateParamsTarget, null>({
        name: ALL_SEPARATE_PARAMETERS_ACTION.mount,
        parseArgs: parseTarget,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            await callActionRef(registry, deps.logger, session, 'AllSeperateParameters', {
                name: CLAUDE_THINKING_ACTION.mount,
                args: { key: args.key, override: args.override === true },
            }, null)
            if (normalizeReasoningEffort(deps.getDatabase(), args, deps.getModelInfo)) {
                notifyDatabaseChanged('seperateParameters')
            }
        },
    })

    // 원본 104-105행: 값을 JSON 으로 내려받는다. DB 를 고치지 않는다.
    registry.register<SeparateParamsTarget, null>({
        name: ALL_SEPARATE_PARAMETERS_ACTION.download,
        touchesDatabase: false,
        parseArgs: parseTarget,
        parseInput: parseNone,
        async run({ session, args }) {
            const value = separateParamsValue(deps.getDatabase(), args)
            if (!value) {
                return
            }
            const json = JSON.stringify(value, null, 2)
            await deps.getFiles(session).downloadFile({
                name: `parameters-${deps.clock.now()}.json`,
                data: new TextEncoder().encode(json),
            })
        },
    })

    // 원본 108-118행: 고른 JSON 파일의 내용을 그 자리에 그대로 넣는다(원본은 내용을 검사하지 않는다).
    // 원본의 JSON.parse 실패 알림(브라우저의 alert)은 이 서버판에 그 수단이 없어 띄우지 않는다(보고의 남은 것).
    registry.register<SeparateParamsTarget, null>({
        name: ALL_SEPARATE_PARAMETERS_ACTION.upload,
        parseArgs: parseTarget,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const [picked] = await deps.getFiles(session).pickFiles(['json'])
            if (!picked) {
                return
            }
            let json: unknown
            try {
                json = JSON.parse(new TextDecoder().decode(picked.data))
            } catch {
                deps.logger.error('가져오기: 고른 파일이 JSON 이 아니다')
                return
            }
            const db = deps.getDatabase()
            const slot = resolveFieldSlot(db, separateParamsPath(args))
            if (!slot || !separateParamsValue(db, args)) {
                return
            }
            slot.parent[slot.key] = json
            normalizeAfterWrite(db, args, deps.getModelInfo)
            notifyDatabaseChanged('seperateParameters')
        },
    })
}

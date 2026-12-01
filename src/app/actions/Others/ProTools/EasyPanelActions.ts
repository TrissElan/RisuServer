// 쉬운 설정 창(EasyPanel, 원본 reference/src/lib/Others/ProTools/EasyPanel.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 창이 들고 있는 상태.
// 화면은 src/view/Others/ProTools/EasyPanel.ts.
//
// 원본 핸들러 → 동작
//   XIcon 단추 onclick (onClose: easyPanelStore.open = false. 29-31행, 40-42행)                                      → close
//   갈래 SegmentedControl bind:value={selectedOption} (46-55행)                                                       → selectOption (입력: models·parameters·customModels·settings)
//   '조건 맞추기' 단추 onclick (62-73행: 다섯 값 쓰기)                                                                    → runRequirements
//   모델 여섯 칸 ModelList bind:value (aiModel 81행, subModel 85행, seperateModels.memory 89행, translate 93행, emotion 97행, otherAx 102행)
//                                                                                                                     → setModel (registerFieldAction. 경로 여섯 가지만 쓸 수 있다)
//   매개변수 갈래 SegmentedControl bind:value={selectedParameterOption} (121-130행)                                    → selectParameterOption (입력: memory·translate·emotion·otherAx)
//   매개변수 모델 ModelList bind:value={parameterModelSelection} (111행)                                                → setParameterModel
//   매개변수 모델 ModelList onChange (111-114행: overrides ??= {}, overrides[v] ??= {})                                 → ensureOverride
//   설정 갈래 CheckInput bind:check={seperateParametersByModel} (147행)                                                → setParametersByModel (registerFieldAction. 경로 하나)
//   CustomModelsSettings, AllSeperateParameters 의 값 쓰기                                                             → 각각 자기 동작이 한다(그 화면 파일 머리 주석)
//
// 서버판에서 다른 것
// - 열린 창의 상태(갈래, 고른 매개변수 모델)는 세션의 지역 상태(easyPanelLocalState)에 둔다. 원본의 $state 와 같다.
// - 모델 이름은 글이면 받는다(빈 글 포함). 단, overrides 의 키로 쓰일 이름이 __proto__·constructor·prototype 이면 받지 않는다(parseModelName).
//
// 잇는 방법(조립 작업자가 읽는다)
// - 등록 함수: registerEasyPanelActions(registry, deps). 조립(src/app/compose)에서 한 번 부른다.
// - deps:
//     logger       조립의 Logger
//     getDatabase  세션 DB 를 주는 함수(다른 설정 동작과 같은 것)
// - 화면 호출 모양: EasyPanel({}, ctx). 이 창은 props 가 없다. 열고 닫는 것은 App 이 easyPanelStore.open 으로 정한다(SettingsActions.openEasyPanel 이 연다).
// - 화면 영역 이름은 EASY_PANEL 이다. 자식 ModelList 들은 instance 를 'EasyPanel/...' 로 주므로 부모가 같은 접두사를 쓰지 않게 한다.
// - App.ts 의 EasyPanel 자리(notMoved)는 조립 작업자가 이 화면 함수로 바꾼다. 이 파일은 App.ts 를 고치지 않는다.
import type { Database } from '../../../../domain/database'
import type { SeparateParameters } from '../../../../domain/modelparams'
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { parseNone, parseText } from '../../core/args'
import { registerFieldAction } from '../../Setting/Pages/Bot/fieldAction'
import type { FieldRule } from '../../Setting/Pages/Bot/fieldAction'

// 원본: reference/src/lib/Others/ProTools/EasyPanel.svelte
export const EASY_PANEL = 'lib/Others/ProTools/EasyPanel.svelte'

export const EASY_PANEL_ACTION = {
    close: `${EASY_PANEL}#close`,
    selectOption: `${EASY_PANEL}#selectOption`,
    selectParameterOption: `${EASY_PANEL}#selectParameterOption`,
    runRequirements: `${EASY_PANEL}#runRequirements`,
    setModel: `${EASY_PANEL}#setModel`,
    setParameterModel: `${EASY_PANEL}#setParameterModel`,
    ensureOverride: `${EASY_PANEL}#ensureOverride`,
    setParametersByModel: `${EASY_PANEL}#setParametersByModel`,
} as const

// 원본 selectedOption 의 가능한 값(SegmentedControl 의 네 단추)
export const EASY_PANEL_OPTIONS = ['models', 'parameters', 'customModels', 'settings'] as const
// 원본 selectedParameterOption 의 가능한 값(SegmentedControl 의 네 단추)
export const EASY_PANEL_PARAMETER_OPTIONS = ['memory', 'translate', 'emotion', 'otherAx'] as const

// 원본 $state: selectedOption('models'), selectedParameterOption('memory'), parameterModelSelection('')
// 원본: reference/src/lib/Others/ProTools/EasyPanel.svelte:17-19
export function easyPanelLocalState(local: LocalStateAccess) {
    return {
        selectedOption: local.store<string>(EASY_PANEL, 'selectedOption', () => 'models'),
        selectedParameterOption: local.store<string>(EASY_PANEL, 'selectedParameterOption', () => 'memory'),
        parameterModelSelection: local.store<string>(EASY_PANEL, 'parameterModelSelection', () => ''),
    }
}

// 객체 원형을 가리키는 이름. 모델 이름이 overrides 의 키로 쓰이므로 받지 않는다.
const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype']

// 모델 이름: 글이면 받는다(빈 글 포함). FORBIDDEN_KEYS 는 받지 않는다.
function parseModelName(raw: unknown): string {
    const name = parseText(raw)
    if (FORBIDDEN_KEYS.includes(name)) {
        throw new ActionInputError('모델 이름이 틀렸다')
    }
    return name
}

function parseOneOf<T extends string>(raw: unknown, options: readonly T[]): T {
    if (typeof raw !== 'string' || !(options as readonly string[]).includes(raw)) {
        throw new ActionInputError('고를 수 없는 값이다')
    }
    return raw as T
}

// 원본 81-102행의 모델 여섯 칸. 이 여섯 경로만 쓸 수 있다.
const MODEL_RULES: FieldRule[] = [
    { path: 'aiModel', kind: 'text' },
    { path: 'subModel', kind: 'text' },
    { path: 'seperateModels.memory', kind: 'text' },
    { path: 'seperateModels.translate', kind: 'text' },
    { path: 'seperateModels.emotion', kind: 'text' },
    { path: 'seperateModels.otherAx', kind: 'text' },
]

// 원본 147행 seperateParametersByModel 한 칸
const BY_MODEL_RULES: FieldRule[] = [
    { path: 'seperateParametersByModel', kind: 'boolean' },
]

export interface EasyPanelActionDeps {
    logger: Logger
    getDatabase: () => Database
}

// 원본: reference/src/lib/Others/ProTools/EasyPanel.svelte (전체 동작 등록)
export function registerEasyPanelActions(registry: ActionRegistry, deps: EasyPanelActionDeps): void {
    // 원본 30행: easyPanelStore.open = false. DB 를 고치지 않는다.
    registry.register<null, null>({
        name: EASY_PANEL_ACTION.close,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.easyPanelStore.open = false
        },
    })

    // 원본 46-55행 bind:value={selectedOption}
    registry.register<null, string>({
        name: EASY_PANEL_ACTION.selectOption,
        parseArgs: parseNone,
        parseInput: (raw) => parseOneOf(raw, EASY_PANEL_OPTIONS),
        touchesDatabase: false,
        run({ session, input }) {
            easyPanelLocalState(session.local).selectedOption.set(input)
        },
    })

    // 원본 121-130행 bind:value={selectedParameterOption}
    registry.register<null, string>({
        name: EASY_PANEL_ACTION.selectParameterOption,
        parseArgs: parseNone,
        parseInput: (raw) => parseOneOf(raw, EASY_PANEL_PARAMETER_OPTIONS),
        touchesDatabase: false,
        run({ session, input }) {
            easyPanelLocalState(session.local).selectedParameterOption.set(input)
        },
    })

    // 원본 62-73행: 다섯 값을 쓴다.
    registry.register<null, null>({
        name: EASY_PANEL_ACTION.runRequirements,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            db.seperateParametersEnabled = true
            db.doNotChangeSeperateModels = true
            db.seperateModels = {
                memory: '',
                translate: '',
                emotion: '',
                otherAx: '',
            }
            db.epEnabled = true
            db.disableSeperateParameterChangeOnPresetChange = true
            notifyDatabaseChanged()
        },
    })

    // 원본 81-102행의 모델 여섯 칸 bind. 경로 여섯 가지 밖은 쓰지 않는다(MODEL_RULES).
    registerFieldAction(registry, {
        name: EASY_PANEL_ACTION.setModel,
        rules: MODEL_RULES,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
    })

    // 원본 111행 bind:value={parameterModelSelection}. 값은 지역 상태에 둔다(DB 를 고치지 않는다).
    registry.register<null, string>({
        name: EASY_PANEL_ACTION.setParameterModel,
        parseArgs: parseNone,
        parseInput: parseModelName,
        touchesDatabase: false,
        run({ session, input }) {
            easyPanelLocalState(session.local).parameterModelSelection.set(input)
        },
    })

    // 원본 111-114행 onChange(v): DBState.db.seperateParameters.overrides ??= {}; overrides[v] ??= {}
    registry.register<null, string>({
        name: EASY_PANEL_ACTION.ensureOverride,
        parseArgs: parseNone,
        parseInput: parseModelName,
        run({ input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const seperateParameters = db.seperateParameters
            seperateParameters.overrides ??= {}
            seperateParameters.overrides[input] ??= {} as SeparateParameters
            notifyDatabaseChanged('seperateParameters')
        },
    })

    // 원본 147행 bind:check={DBState.db.seperateParametersByModel}
    registerFieldAction(registry, {
        name: EASY_PANEL_ACTION.setParametersByModel,
        rules: BY_MODEL_RULES,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
    })
}

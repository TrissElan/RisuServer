// 다국어 글 입력(원본 reference/src/lib/UI/GUI/MultiLangInput.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   언어 단추 onclick (43-46행: selectedLang = lang; updateValue())                         → selectLang
//   '+' 단추 onclick (49행: addingLang = !addingLang)                                       → toggleAdding
//   추가할 언어 단추 onclick (55-59행: valueObject[lang] = ""; selectedLang = lang; addingLang = false)  → addLang
//   TextAreaInput 의 bind:value={valueObject[selectedLang]} (64행)                          → setText
//   TextAreaInput 의 onInput (64-67행: updateValue(); onInput())                            → inputDone
//
// 지역 상태(원본의 $state)
//   addingLang, selectedLang(처음 'en'): 그대로.
//   edits: 원본의 valueObject($state)에 사용자가 고쳐 둔 것. base 는 그 고침이 만들어졌을 때의 value 글이다. value 글이 바뀌면 원본의 $effect.pre 가 valueObject 를
//     다시 풀어 고침이 사라진다. 그래서 base 가 지금 value 와 같을 때만 고침을 쓴다(multiLangModel.ts 의 currentMultiLangObject).
//   init: 컴포넌트가 만들어질 때 원본이 value 에 다시 써 넣는 값(13-34행). 서버판은 그리는 중에 부모의 값을 쓸 수 없어, 만들어진 때의 value(from)와
//     원본이 써 넣었을 값(to)을 적어 두고 value 가 from 인 동안에는 to 를 value 로 본다. value 가 다른 글로 바뀌면 그 글을 쓴다.
//     (차이: 부모의 value 가 나중에 from 으로 되돌아오면 원본은 그 글을 그대로 쓰지만 서버판은 to 를 쓴다.)
// 입력 칸마다 상태가 달라야 하므로 instance 를 준다(원본의 컴포넌트 인스턴스에 해당).
//
// 값이 부모로 가는 길: updateValue() 가 만든 글을 부모의 bind 동작에 입력으로 준다(원본의 value = encodeMultilangString(valueObject)).
//   그 글이 지금 value 와 같으면 원본은 $effect.pre 가 다시 돌지 않으므로 고친 valueObject 가 그대로 남고, 다르면 새 value 를 다시 푼 것이 valueObject 가 된다.
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseText } from '../../core/args'
import type { ActionRef } from '../../core/callRef'
import { currentMultiLangObject, updateMultiLangValue } from './multiLangModel'
import type { MultiLangEdits } from './multiLangModel'

export const MULTILANG_INPUT = 'lib/UI/GUI/MultiLangInput.svelte'

export const MULTILANG_INPUT_ACTION = {
    selectLang: `${MULTILANG_INPUT}#selectLang`,
    toggleAdding: `${MULTILANG_INPUT}#toggleAdding`,
    addLang: `${MULTILANG_INPUT}#addLang`,
    setText: `${MULTILANG_INPUT}#setText`,
    inputDone: `${MULTILANG_INPUT}#inputDone`,
} as const

export interface MultiLangInit {
    from: string
    to: string
}

export function multiLangInputState(local: LocalStateAccess, instance: string, init?: () => MultiLangInit) {
    return {
        addingLang: local.store(MULTILANG_INPUT, 'addingLang', () => false, instance),
        selectedLang: local.store(MULTILANG_INPUT, 'selectedLang', () => 'en', instance),
        edits: local.store<MultiLangEdits | null>(MULTILANG_INPUT, 'edits', () => null, instance),
        init: local.store<MultiLangInit>(MULTILANG_INPUT, 'init', init ?? (() => ({ from: '', to: '' })), instance),
    }
}

// 원본이 value 로 보는 글: 만들어질 때 써 넣은 값이 아직 유효하면 그것, 아니면 부모가 준 글.
export function effectiveMultiLangValue(value: string, init: MultiLangInit): string {
    return value === init.from ? init.to : value
}

interface Args {
    instance: string
    // 그릴 때의 value 글(위의 effectiveMultiLangValue 의 결과)
    base: string
    bind: ActionRef | null
}

function parseArgs(raw: unknown): Args {
    if (!isRecord(raw) || typeof raw.instance !== 'string' || typeof raw.base !== 'string') {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { instance: raw.instance, base: raw.base, bind: parseActionRef(raw.bind) }
}

interface LangArgs extends Args {
    lang: string
}

function parseLangArgs(raw: unknown): LangArgs {
    const common = parseArgs(raw)
    const r = raw as Record<string, unknown>
    if (typeof r.lang !== 'string') {
        throw new ActionInputError('lang 이 글이 아니다')
    }
    return { ...common, lang: r.lang }
}

interface DoneArgs extends Args {
    // 부모의 onInput 콜백(원본 MultiLangInput 의 onInput prop)
    onInput: ActionRef | null
}

function parseDoneArgs(raw: unknown): DoneArgs {
    const common = parseArgs(raw)
    return { ...common, onInput: parseActionRef((raw as Record<string, unknown>).onInput) }
}

export function registerMultiLangInputActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    // 원본 updateValue() 와 그 뒤의 value = ... (19-33행). 부모에 글을 주고, 글이 그대로면 고친 valueObject 를 남긴다.
    const updateAndSend = async (
        session: Session,
        args: Args,
        valueObject: { [code: string]: string },
        selectedLang: string,
        edits: ReturnType<typeof multiLangInputState>['edits'],
    ) => {
        const newValue = updateMultiLangValue(valueObject, selectedLang)
        edits.set(newValue === args.base ? { base: newValue, valueObject } : null)
        await callActionRef(registry, deps.logger, session, 'MultiLangInput', args.bind, newValue)
    }

    // 원본 43-46행
    registry.register<LangArgs, null>({
        name: MULTILANG_INPUT_ACTION.selectLang,
        parseArgs: parseLangArgs,
        async run({ session, args }) {
            const s = multiLangInputState(session.local, args.instance)
            s.selectedLang.set(args.lang)
            await updateAndSend(session, args, currentMultiLangObject(args.base, s.edits.get()), args.lang, s.edits)
        },
    })

    // 원본 49행
    registry.register<Args, null>({
        name: MULTILANG_INPUT_ACTION.toggleAdding,
        parseArgs,
        run({ session, args }) {
            const s = multiLangInputState(session.local, args.instance)
            s.addingLang.set(!s.addingLang.get())
        },
    })

    // 원본 55-59행
    registry.register<LangArgs, null>({
        name: MULTILANG_INPUT_ACTION.addLang,
        parseArgs: parseLangArgs,
        run({ session, args }) {
            const s = multiLangInputState(session.local, args.instance)
            const valueObject = currentMultiLangObject(args.base, s.edits.get())
            valueObject[args.lang] = ''
            s.edits.set({ base: args.base, valueObject })
            s.selectedLang.set(args.lang)
            s.addingLang.set(false)
        },
    })

    // 원본 64행의 bind:value={valueObject[selectedLang]}: 입력 글을 지금 고른 언어의 칸에 넣는다.
    registry.register<Args, string>({
        name: MULTILANG_INPUT_ACTION.setText,
        parseArgs,
        parseInput: parseText,
        run({ session, args, input }) {
            const s = multiLangInputState(session.local, args.instance)
            const valueObject = currentMultiLangObject(args.base, s.edits.get())
            valueObject[s.selectedLang.get()] = input
            s.edits.set({ base: args.base, valueObject })
        },
    })

    // 원본 64-67행의 onInput: updateValue() 뒤 부모의 onInput()
    registry.register<DoneArgs, null>({
        name: MULTILANG_INPUT_ACTION.inputDone,
        parseArgs: parseDoneArgs,
        async run({ session, args }) {
            const s = multiLangInputState(session.local, args.instance)
            await updateAndSend(session, args, currentMultiLangObject(args.base, s.edits.get()), s.selectedLang.get(), s.edits)
            await callActionRef(registry, deps.logger, session, 'MultiLangInput', args.onInput, null)
        },
    })
}

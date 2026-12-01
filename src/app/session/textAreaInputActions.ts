// 여러 줄 입력 칸 컴포넌트(원본 reference/src/lib/UI/GUI/TextAreaInput.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   textarea oninput(65-79행: optimaizedInput 이면 12번째 입력마다만 value 를 넘기고 onInput 을 부른다)                → input
//   textarea onchange(80-86행)                                                                                       → change
//   textarea onkeydown(87-107행: 단축키가 맞으면 팝업 편집창을 열고, 닫히면 값을 되돌려받아 onInput)                  → popupKey (맞는 키만 브라우저가 보낸다)
//   textarea oncontextmenu(109-125행: longPressToPopupEditor 이면 팝업 편집창)                                         → popupContext
//   contenteditable 의 bind:textContent={value}, oninput(autoComplete 는 브라우저 일)                                  → richInput
//   contenteditable 의 onkeydown(handleKeyDown 은 브라우저 일, 이어서 onInput())                                       → richKeydown
//   contenteditable 의 onchange(onchange(e))                                                                          → richChange
// value 를 넘긴다는 것은 bind 동작(부모의 변수를 고치는 동작)에 새 값을 입력으로 주어 부르는 것이다.
import type { Logger } from '../../ports/logger'
import { ActionInputError } from './actions'
import type { ActionRegistry } from './actions'
import type { Session } from './session'
import { parseActionRef, parseText } from '../actions/core/args'
import type { ActionRef } from '../actions/core/callRef'

const COMPONENT = 'lib/UI/GUI/TextAreaInput.svelte'

const NAMES = {
    input: `${COMPONENT}#input`,
    change: `${COMPONENT}#change`,
    popupKey: `${COMPONENT}#popupKey`,
    popupContext: `${COMPONENT}#popupContext`,
    richInput: `${COMPONENT}#richInput`,
    richKeydown: `${COMPONENT}#richKeydown`,
    richChange: `${COMPONENT}#richChange`,
}

interface Common {
    instance: string
    bind: ActionRef | null
    onInput: ActionRef | null
    onchange: ActionRef | null
    optimized: boolean
    popupLanguage: string
}

function parseCommon(raw: unknown): Common {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    const r = raw as Record<string, unknown>
    if (typeof r.instance !== 'string' || typeof r.optimized !== 'boolean' || typeof r.popupLanguage !== 'string') {
        throw new ActionInputError('인자가 틀렸다')
    }
    return {
        instance: r.instance,
        bind: parseActionRef(r.bind),
        onInput: parseActionRef(r.onInput),
        onchange: parseActionRef(r.onchange),
        optimized: r.optimized,
        popupLanguage: r.popupLanguage,
    }
}

// 조건이 참이 될 때까지 기다린다(세션의 바뀜 알림을 듣는다. 타이머를 쓰지 않는다).
function waitUntil(session: Session, condition: () => boolean): Promise<void> {
    return new Promise<void>((resolve) => {
        if (condition()) {
            resolve()
            return
        }
        const off = session.subscribe(() => {
            if (condition()) {
                off()
                resolve()
            }
        })
    })
}

export function registerTextAreaInputActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    const run = async (session: Session, ref: ActionRef | null, value: string | null) => {
        if (!ref) {
            return
        }
        const result = registry.start(session, ref.name, ref.args ?? null, value)
        if (result.status === 'rejected') {
            deps.logger.error(`TextAreaInput 이 부르는 동작이 거절됐다: ${ref.name} ${result.reason}`)
            return
        }
        await result.done
    }

    const inpa = (session: Session, instance: string) => session.local.store(COMPONENT, 'inpa', () => 0, instance)

    const openPopupEditor = async (session: Session, a: Common, value: string) => {
        const popup = session.stores.popUpEditorStore
        popup.value = value
        popup.mode = 'default'
        popup.language = a.popupLanguage
        popup.open = true
        await waitUntil(session, () => !popup.open)
        await run(session, a.bind, popup.value)
        await run(session, a.onInput, null)
    }

    // 원본 65-79행
    registry.register({
        name: NAMES.input,
        parseArgs: parseCommon,
        parseInput: parseText,
        async run({ session, args, input }) {
            if (args.optimized) {
                const counter = inpa(session, args.instance)
                const before = counter.get()
                counter.set(before + 1)
                if (before > 10) {
                    await run(session, args.bind, input)
                    counter.set(0)
                    await run(session, args.onInput, null)
                }
            } else {
                await run(session, args.bind, input)
                await run(session, args.onInput, null)
            }
        },
    })

    // 원본 80-86행
    registry.register({
        name: NAMES.change,
        parseArgs: parseCommon,
        parseInput: parseText,
        async run({ session, args, input }) {
            if (args.optimized) {
                await run(session, args.bind, input)
                await run(session, args.onInput, null)
            }
            await run(session, args.onchange, input)
        },
    })

    // 원본 87-107행. 단축키가 맞는지는 브라우저가 data-key 조건으로 가려서 보낸다.
    registry.register({
        name: NAMES.popupKey,
        parseArgs: parseCommon,
        parseInput: parseText,
        async run({ session, args, input }) {
            await openPopupEditor(session, args, input)
        },
    })

    // 원본 109-125행. DB 의 longPressToPopupEditor 가 켜져 있을 때만 요소에 달리지만, 서버도 한 번 더 확인하는 일은 연결하는 쪽 DB 를 모르므로 하지 않는다(요소가 그려질 때 이미 확인했다).
    registry.register({
        name: NAMES.popupContext,
        parseArgs: parseCommon,
        parseInput: parseText,
        async run({ session, args, input }) {
            await openPopupEditor(session, args, input)
        },
    })

    registry.register({
        name: NAMES.richInput,
        parseArgs: parseCommon,
        parseInput: parseText,
        async run({ session, args, input }) {
            await run(session, args.bind, input)
        },
    })

    registry.register({
        name: NAMES.richKeydown,
        parseArgs: parseCommon,
        async run({ session, args }) {
            await run(session, args.onInput, null)
        },
    })

    registry.register({
        name: NAMES.richChange,
        parseArgs: parseCommon,
        parseInput: parseText,
        async run({ session, args, input }) {
            await run(session, args.onchange, input)
        },
    })
}

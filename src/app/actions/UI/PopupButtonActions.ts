// 메뉴 단추(원본 reference/src/lib/UI/PopupButton.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   단추 onclick (15-27행)   → toggle
//     같은 단추가 연 창이 떠 있으면(popupStore.openId === buttonId) 창을 닫고 openId 를 0 으로 한다.
//     아니면 마우스 위치(e.clientX, e.clientY)를 적고, 창의 내용(children)과 openId 를 이 단추의 것으로 한다.
// 원본의 await sleep(0)(문서의 click 리스너 close 가 먼저 돌게 하는 기다림)은 서버판에서 둘이 따로 온 요청이라 필요 없다.
// buttonId 는 원본이 Math.random() 으로 컴포넌트마다 만들었다. 서버판은 부모가 단추마다 다른 0 이 아닌 수(instance)를 준다.
//
// 창의 내용(children)
// - 원본의 children 은 부모가 넘긴 snippet 이다(popupStore.children 에 snippet 이 들어가고, 창이 열린 동안 부모의 상태를 따라 다시 그려진다).
// - 서버판은 HTML 글을 브라우저와 주고받지 않는다. popupStore.children 에는 '무엇을 그릴지'(PopupContent: 그리는 쪽의 이름과 원시 값 인자)만 들어가고,
//   PopupList(src/view/UI/PopupList.ts)가 그릴 때마다 그 이름으로 화면 쪽의 표에서 그리는 함수를 찾아 지금 상태로 그린다.
// - popupStore 의 모양(sessionStores.ts)은 children: null | (() => string) 이다. 그래서 children 은 PopupContent 를 JSON 으로 돌려주는 함수이다(encodePopupContent / decodePopupContent).
// - 브라우저가 보내는 인자(name, args)는 여기서 검사한다. 이름은 deps.hasContent 가 아는 것(화면 쪽 표에 등록된 것)이어야 하고,
//   인자는 원시 값(글 1024자까지, 수, 참거짓, null)만 16개까지 받는다. deps.hasContent 를 주지 않으면 아는 이름이 없는 것으로 보고 모두 거절한다.
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'

export const POPUP_BUTTON = 'lib/UI/PopupButton.svelte'

export const POPUP_BUTTON_ACTION = {
    toggle: `${POPUP_BUTTON}#toggle`,
} as const

export type PopupArg = string | number | boolean | null

// 창 안에 무엇을 그릴지. name 은 화면 쪽 표(src/view/UI/PopupList.ts 의 POPUP_CONTENTS)의 이름, args 는 그리는 함수가 받는 원시 값 인자.
export interface PopupContent {
    name: string
    args: Record<string, PopupArg>
}

const NAME_PATTERN = /^[A-Za-z0-9_./$#:-]{1,200}$/
const KEY_PATTERN = /^[A-Za-z0-9_$]{1,64}$/
const MAX_ARGS = 16
const MAX_TEXT = 1024

function isPlainRecord(raw: unknown): raw is Record<string, unknown> {
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
}

// 이름의 모양과 인자를 검사한다. 이름이 표에 있는지는 검사하지 않는다.
export function parsePopupContent(name: unknown, args: unknown): PopupContent {
    if (typeof name !== 'string' || !NAME_PATTERN.test(name)) {
        throw new ActionInputError('name 이 틀렸다')
    }
    if (!isPlainRecord(args)) {
        throw new ActionInputError('args 가 틀렸다')
    }
    const keys = Object.keys(args)
    if (keys.length > MAX_ARGS) {
        throw new ActionInputError('args 가 너무 많다')
    }
    const out: Record<string, PopupArg> = {}
    for (const key of keys) {
        const value = args[key]
        if (!KEY_PATTERN.test(key) || key === '__proto__') {
            throw new ActionInputError('args 의 이름이 틀렸다')
        }
        const ok = value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= MAX_TEXT)
        if (!ok) {
            throw new ActionInputError('args 의 값이 원시 값이 아니다')
        }
        out[key] = value as PopupArg
    }
    return { name, args: out }
}

export function encodePopupContent(content: PopupContent): string {
    return JSON.stringify(content)
}

// popupStore.children() 의 글을 되돌린다. 이 동작이 넣은 글만 들어오므로 틀리면 던진다.
export function decodePopupContent(text: string): PopupContent {
    let raw: unknown
    try {
        raw = JSON.parse(text)
    } catch {
        throw new Error('popupStore.children 이 PopupContent 가 아니다')
    }
    if (!isPlainRecord(raw)) {
        throw new Error('popupStore.children 이 PopupContent 가 아니다')
    }
    return parsePopupContent(raw.name, raw.args)
}

interface ToggleArgs {
    id: number
    content: PopupContent
}

interface ToggleInput {
    clientX: number
    clientY: number
}

// 입력: { value: null, fields: { clientX, clientY } }
function parseToggleInput(raw: unknown): ToggleInput {
    const fields = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as { fields?: unknown }).fields : undefined
    if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) {
        throw new ActionInputError('입력이 틀렸다')
    }
    const f = fields as Record<string, unknown>
    if (typeof f.clientX !== 'number' || !Number.isFinite(f.clientX) || typeof f.clientY !== 'number' || !Number.isFinite(f.clientY)) {
        throw new ActionInputError('마우스 위치가 숫자가 아니다')
    }
    return { clientX: f.clientX, clientY: f.clientY }
}

export interface PopupButtonActionDeps {
    // 화면 쪽 표에 등록된 이름인지. 없으면 어떤 이름도 받지 않는다.
    hasContent?: (name: string) => boolean
}

export function registerPopupButtonActions(registry: ActionRegistry, deps: PopupButtonActionDeps = {}): void {
    function parseToggleArgs(raw: unknown): ToggleArgs {
        if (!isPlainRecord(raw)) {
            throw new ActionInputError('인자가 틀렸다')
        }
        if (typeof raw.id !== 'number' || !Number.isFinite(raw.id) || raw.id === 0) {
            throw new ActionInputError('id 가 0 이 아닌 수가 아니다')
        }
        const content = parsePopupContent(raw.name, raw.args)
        if (!deps.hasContent || !deps.hasContent(content.name)) {
            throw new ActionInputError('등록되지 않은 창 내용이다')
        }
        return { id: raw.id, content }
    }

    registry.register<ToggleArgs, ToggleInput>({
        name: POPUP_BUTTON_ACTION.toggle,
        parseArgs: parseToggleArgs,
        parseInput: parseToggleInput,
        touchesDatabase: false,
        run({ session, args, input }) {
            const popup = session.stores.popupStore
            if (popup.openId === args.id) {
                popup.children = null
                popup.openId = 0
                return
            }
            popup.mouseX = input.clientX
            popup.mouseY = input.clientY
            const encoded = encodePopupContent(args.content)
            popup.children = () => encoded
            popup.openId = args.id
        },
    })
}

// 단축키 설정(원본 reference/src/lib/Setting/Pages/HotkeySettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   Ctrl 단추 onclick (hotkey.ctrl = !hotkey.ctrl. 32-34행)   → toggleCtrl (인자 index)
//   Shift 단추 onclick (hotkey.shift = !hotkey.shift. 43-45행) → toggleShift (인자 index)
//   Alt 단추 onclick (hotkey.alt = !hotkey.alt. 54-56행)       → toggleAlt (인자 index)
//   키 input 의 onkeydown (preventDefault 뒤 hotkey.key = e.key. 62-65행) → setKey (인자 index, 입력은 이벤트 필드 key)
// keydown 의 preventDefault 는 요소의 data-prevent 가 한다. 눌린 키(e.key)는 이벤트 필드 key 로 받는다.
// 화면에 보인 줄과 서버의 줄이 어긋난 채 눌렸을 때(index 가 목록 밖)는 무시한다.
import type { Database } from '../../../../../domain/database'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import { isRecord, parseNone } from '../../../core/args'

export const HOTKEY_SETTINGS = 'lib/Setting/Pages/HotkeySettings.svelte'

export const HOTKEY_SETTINGS_ACTION = {
    toggleCtrl: `${HOTKEY_SETTINGS}#toggleCtrl`,
    toggleShift: `${HOTKEY_SETTINGS}#toggleShift`,
    toggleAlt: `${HOTKEY_SETTINGS}#toggleAlt`,
    setKey: `${HOTKEY_SETTINGS}#setKey`,
} as const

interface IndexArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

export function registerHotkeySettingsActions(registry: ActionRegistry, deps: { getDatabase: () => Database }): void {
    const A = HOTKEY_SETTINGS_ACTION

    for (const [name, field] of [[A.toggleCtrl, 'ctrl'], [A.toggleShift, 'shift'], [A.toggleAlt, 'alt']] as const) {
        registry.register<IndexArgs, null>({
            name,
            parseArgs: parseIndexArgs,
            parseInput: parseNone,
            run({ args, notifyDatabaseChanged }) {
                const hotkey = deps.getDatabase().hotkeys[args.index]
                if (!hotkey) {
                    return
                }
                hotkey[field] = !hotkey[field]
                notifyDatabaseChanged('hotkeys')
            },
        })
    }

    registry.register<IndexArgs, { key: string }>({
        name: A.setKey,
        parseArgs: parseIndexArgs,
        parseInput(raw) {
            if (!isRecord(raw) || !isRecord(raw.fields) || typeof raw.fields.key !== 'string') {
                throw new ActionInputError('key 가 없다')
            }
            return { key: raw.fields.key }
        },
        run({ args, input, notifyDatabaseChanged }) {
            const hotkey = deps.getDatabase().hotkeys[args.index]
            if (!hotkey) {
                return
            }
            hotkey.key = input.key
            notifyDatabaseChanged('hotkeys')
        },
    })
}

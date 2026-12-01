// 빠른 설정 창(원본 reference/src/lib/Others/QuickSettingsGUI.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   봇 단추 onclick (QuickSettings.index = 0. 10행)              → selectPage (인자 index 0)
//   그 밖의 봇 단추 onclick (QuickSettings.index = 1. 13행)       → selectPage (인자 index 1)
//   모듈 단추 onclick (QuickSettings.index = 2. 16행)             → selectPage (인자 index 2)
//
// 쪽이 열릴 때 부르는 동작
//   원본은 번호가 바뀌어 그 쪽 컴포넌트가 만들어질 때 그 쪽의 $effect 첫 실행이 돈다(BotSettings, OtherBotSettings).
//   서버판은 selectPage 가 번호를 실제로 바꿀 때 openQuickSettingsPage 로 그 쪽의 open 동작을 부른다.
//   같은 번호를 다시 누르면 부르지 않는다(원본은 컴포넌트가 그대로 남아 다시 만들어지지 않는다).
//   모듈 쪽(2)은 원본 ModuleSettings 에 $effect 가 없으므로 부를 것이 없다.
//   이 함수는 설정 창과 같은 동작 이름(BOT_SETTINGS_ACTION.open, OTHER_BOT_SETTINGS_ACTION.open)을 부른다. 로직을 복사하지 않는다.
//   아직 등록되지 않은 쪽(등록 함수를 부르지 않은 registry)에서는 아무것도 부르지 않는다.
//
// 빠른 설정 창을 여는 동작은 이 파일에 없다. 원본 reference/src/ts/hotkey.ts:150-151 의 단축키(QuickSettings.open 토글)가 아직 src 에 옮겨지지 않았다.
// 그 동작을 옮길 때는 열린 뒤 openQuickSettingsPage(registry, session) 를 부른다(원본의 $effect 첫 실행에 해당).
//
// DB 는 밝히지 않는다(touchesDatabase 기본값 true). 열린 쪽의 open 동작이 기본값을 DB 에 쓸 수 있으므로 selectPage 는 DB 를 고칠 수 있다고 본다.
import { BOT_SETTINGS_ACTION } from '../Setting/Pages/Bot/botSettingsModel'
import { OTHER_BOT_SETTINGS_ACTION } from '../Setting/Pages/OtherBot/otherBotSettingsModel'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { Session } from '../../session/session'
import { isRecord, parseNone } from '../core/args'

export const QUICK_SETTINGS_GUI = 'lib/Others/QuickSettingsGUI.svelte'

export const QUICK_SETTINGS_GUI_ACTION = {
    selectPage: `${QUICK_SETTINGS_GUI}#selectPage`,
} as const

// 원본 QuickSettingsGUI.svelte 가 QuickSettings.index 에 넣는 번호 전부
export const QUICK_SETTINGS_PAGES: readonly number[] = [0, 1, 2]

// 번호 → 그 쪽이 열릴 때 부를 동작. 모듈 쪽(2)은 없다.
const PAGE_OPEN_ACTION = new Map<number, string>([
    [0, BOT_SETTINGS_ACTION.open],
    [1, OTHER_BOT_SETTINGS_ACTION.open],
])

// 지금 세션의 빠른 설정 번호가 가리키는 쪽의 open 동작을 부른다. 그 동작이 등록돼 있을 때만 부른다.
export async function openQuickSettingsPage(registry: ActionRegistry, session: Session): Promise<void> {
    const name = PAGE_OPEN_ACTION.get(session.stores.QuickSettings.index)
    if (name === undefined || !registry.has(name)) {
        return
    }
    const result = registry.start(session, name, null, null)
    if (result.status === 'started') {
        await result.done
    }
}

interface SelectPageArgs {
    index: number
}

// 번호는 0, 1, 2 만 받는다(브라우저가 보낸 값은 믿지 않는다).
function parseSelectPageArgs(raw: unknown): SelectPageArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !QUICK_SETTINGS_PAGES.includes(raw.index)) {
        throw new ActionInputError('빠른 설정 쪽 번호가 틀렸다')
    }
    return { index: raw.index }
}

// 원본: reference/src/lib/Others/QuickSettingsGUI.svelte:10-17 (단추 셋의 onclick)
export function registerQuickSettingsGUIActions(registry: ActionRegistry): void {
    registry.register<SelectPageArgs, null>({
        name: QUICK_SETTINGS_GUI_ACTION.selectPage,
        parseArgs: parseSelectPageArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            const before = session.stores.QuickSettings.index
            session.stores.QuickSettings.index = args.index
            // 같은 쪽을 다시 누르면 원본처럼 다시 만들지 않는다(open 을 부르지 않는다).
            if (before !== args.index) {
                await openQuickSettingsPage(registry, session)
            }
        },
    })
}

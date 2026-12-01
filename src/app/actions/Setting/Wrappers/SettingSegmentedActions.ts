// 설정 항목 Wrapper SettingSegmented(원본 reference/src/lib/Setting/Wrappers/SettingSegmented.svelte)의 동작.
//
// 원본 핸들러 → 동작
//   SegmentedControl 의 bind:value={(DBState.db as any)[item.bindKey]} (44행)   → set
// 다른 Wrapper 와 달리 이 Wrapper 는 값을 getSettingValue/setSettingValue 로 쓰지 않고 DB 의 item.bindKey 칸에 바로 묶는다(onChange, bindPath, setValue 를 거치지 않는다). 서버판도 같다.
// 단추를 누르면 값이 같아도 쓴다(bind:value 는 단추의 value 를 늘 대입한다). 입력은 단추의 값(글 또는 숫자)이다.
// 서버는 그 값이 항목 데이터의 선택지(options.segmentOptions)에 있는 값인지, 항목에 bindKey 가 있는지 확인한다.
// 원본의 '고른 값이 조건 때문에 사라지면 바꾸는 effect'(18-33행)는 동작이 아니라 화면을 그릴 때의 일이다(src/view/Setting/Wrappers/SettingSegmented.ts 머리 주석).
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { findSettingItem, settingItemArgsParser, settingWrapperAction } from './settingWrapperModel'
import type { SettingActionDeps, SettingItemArgs } from './settingWrapperModel'

export const SETTING_SEGMENTED_ACTION = {
    set: settingWrapperAction('SettingSegmented', 'set'),
} as const

function parseSegmentValue(raw: unknown): string | number {
    if (typeof raw === 'string' || (typeof raw === 'number' && Number.isFinite(raw))) {
        return raw
    }
    throw new ActionInputError('단추의 값이 글이나 숫자가 아니다')
}

export function registerSettingSegmentedActions(registry: ActionRegistry, deps: SettingActionDeps): void {
    registry.register<SettingItemArgs, string | number>({
        name: SETTING_SEGMENTED_ACTION.set,
        parseArgs: (raw) => {
            const args = settingItemArgsParser(deps, 'segmented')(raw)
            if (findSettingItem(deps, args.id, 'segmented').bindKey === undefined) {
                throw new ActionInputError('묶을 DB 칸이 없는 항목이다')
            }
            return args
        },
        parseInput: parseSegmentValue,
        run({ args, input, notifyDatabaseChanged }) {
            const item = findSettingItem(deps, args.id, 'segmented')
            if (!(item.options?.segmentOptions ?? []).some((option) => option.value === input)) {
                throw new ActionInputError('선택지에 없는 값이다')
            }
            const key = item.bindKey as string
            ;(deps.getDatabase() as unknown as Record<string, unknown>)[key] = input
            notifyDatabaseChanged(key)
        },
    })
}

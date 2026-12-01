// 글자 영역 색 켜기·끄기(원본 reference/src/lib/Setting/Pages/Display/NullableTextColorToggle.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   색이 있을 때 Check 의 onChange (db[field] = null. 21-25행)                       → clear (인자 field. CheckInput 이 체크 여부를 입력으로 준다)
//   색 input 의 oninput (db[field] = e.currentTarget.value. 33-35행)                   → setColor (인자 field)
//   색이 없을 때 Check 의 onChange (db[field] = defaultColor. 47-49행)                 → enable (인자 field)
// 브라우저가 보낸 값은 믿지 않는다: field 는 두 칸(textScreenColor, textScreenBorder)만 받고, 켤 때의 기본 색(defaultColor)은 브라우저가 보낸 값이 아니라
// 설정 항목 데이터(src/app/setting/displaySettingsData.ts 의 이 칸을 가진 NullableTextColorToggle 항목의 componentProps)에서 찾는다.
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import { isRecord, parseBoolean, parseText } from '../../../core/args'
import type { DisplayActionDeps } from './displayActionDeps'

export const NULLABLE_TEXT_COLOR_TOGGLE = 'lib/Setting/Pages/Display/NullableTextColorToggle.svelte'

export const NULLABLE_TEXT_COLOR_TOGGLE_ACTION = {
    clear: `${NULLABLE_TEXT_COLOR_TOGGLE}#clear`,
    setColor: `${NULLABLE_TEXT_COLOR_TOGGLE}#setColor`,
    enable: `${NULLABLE_TEXT_COLOR_TOGGLE}#enable`,
} as const

export type NullableTextColorField = 'textScreenColor' | 'textScreenBorder'

const HEX6 = /^#[0-9a-fA-F]{6}$/

function parseFieldArgs(raw: unknown): { field: NullableTextColorField } {
    if (!isRecord(raw) || (raw.field !== 'textScreenColor' && raw.field !== 'textScreenBorder')) {
        throw new ActionInputError('고칠 수 있는 칸이 아니다')
    }
    return { field: raw.field }
}

export function registerNullableTextColorToggleActions(registry: ActionRegistry, deps: DisplayActionDeps): void {
    const A = NULLABLE_TEXT_COLOR_TOGGLE_ACTION

    registry.register<{ field: NullableTextColorField }, boolean>({
        name: A.clear,
        parseArgs: parseFieldArgs,
        parseInput: parseBoolean,
        run({ args, notifyDatabaseChanged }) {
            deps.getDatabase()[args.field] = null as unknown as undefined
            notifyDatabaseChanged(args.field)
        },
    })

    registry.register<{ field: NullableTextColorField }, string>({
        name: A.setColor,
        parseArgs: parseFieldArgs,
        parseInput(raw) {
            const text = parseText(raw)
            if (!HEX6.test(text)) {
                throw new ActionInputError('색이 #rrggbb 모양이 아니다')
            }
            return text
        },
        run({ args, input, notifyDatabaseChanged }) {
            deps.getDatabase()[args.field] = input
            notifyDatabaseChanged(args.field)
        },
    })

    registry.register<{ field: NullableTextColorField }, boolean>({
        name: A.enable,
        parseArgs: parseFieldArgs,
        parseInput: parseBoolean,
        run({ args, notifyDatabaseChanged }) {
            const item = deps.catalogs.for(deps.getLanguage()).displayOtherSettingsItems
                .find((i) => i.componentId === 'NullableTextColorToggle' && i.componentProps?.field === args.field)
            const defaultColor = item?.componentProps?.defaultColor
            if (typeof defaultColor !== 'string') {
                return
            }
            deps.getDatabase()[args.field] = defaultColor
            notifyDatabaseChanged(args.field)
        },
    })
}

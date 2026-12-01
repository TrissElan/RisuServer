// 색 구성 고르기(원본 reference/src/lib/Setting/Pages/Display/ColorSchemeSelect.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   색 구성 단추 onclick={() => changeColorScheme(scheme)} (46-54행, 맨 뒤 'custom' 단추 63-72행) → select (인자 name)
// 브라우저가 보낸 이름은 믿지 않는다: 색 구성 목록(colorSchemeList)에 있거나 'custom' 일 때만 받는다.
import { colorSchemeList } from '../../../../../domain/colorscheme'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import { isRecord, parseNone } from '../../../core/args'
import { changeColorScheme } from './colorSchemeOps'
import { colorSchemeUpdater } from './displayActionDeps'
import type { DisplayActionDeps } from './displayActionDeps'

export const COLOR_SCHEME_SELECT = 'lib/Setting/Pages/Display/ColorSchemeSelect.svelte'

export const COLOR_SCHEME_SELECT_ACTION = {
    select: `${COLOR_SCHEME_SELECT}#select`,
} as const

export function registerColorSchemeSelectActions(registry: ActionRegistry, deps: DisplayActionDeps): void {
    registry.register<{ name: string }, null>({
        name: COLOR_SCHEME_SELECT_ACTION.select,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.name !== 'string' || (raw.name !== 'custom' && !(colorSchemeList as string[]).includes(raw.name))) {
                throw new ActionInputError('색 구성 이름이 아니다')
            }
            return { name: raw.name }
        },
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            changeColorScheme(deps.getDatabase(), args.name, colorSchemeUpdater(deps, session))
            notifyDatabaseChanged()
        },
    })
}

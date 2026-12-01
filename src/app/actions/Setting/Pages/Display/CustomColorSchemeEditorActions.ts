// 사용자 지정 색 구성 편집(원본 reference/src/lib/Setting/Pages/Display/CustomColorSchemeEditor.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   밝기 select 의 onchange (changeColorSchemeType(값). 35-37행)                                    → setType
//   색 input type=color 의 bind:value={customColorScheme[키]} 와 oninput={updateCustomColorScheme} (50-55행) → setColor (인자 key. 값을 넣고 이어서 updateCustomColorScheme)
//   내려받기 단추 onclick={() => exportColorScheme()} (63-68행)                                     → exportScheme
//   가져오기 단추 onclick={() => importColorScheme()} (69-74행)                                     → importScheme
// 파일을 고르고 내려받는 일은 브라우저의 일이라 SettingEnv(deps.getEnv)가 한다.
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import { BufferToText } from '../../../../../shared/text'
import { isRecord, parseNone, parseText } from '../../../core/args'
import { changeColorSchemeType, updateCustomColorScheme } from './colorSchemeOps'
import { colorSchemeUpdater } from './displayActionDeps'
import type { DisplayActionDeps } from './displayActionDeps'

export const CUSTOM_COLOR_SCHEME_EDITOR = 'lib/Setting/Pages/Display/CustomColorSchemeEditor.svelte'

export const CUSTOM_COLOR_SCHEME_EDITOR_ACTION = {
    setType: `${CUSTOM_COLOR_SCHEME_EDITOR}#setType`,
    setColor: `${CUSTOM_COLOR_SCHEME_EDITOR}#setColor`,
    exportScheme: `${CUSTOM_COLOR_SCHEME_EDITOR}#exportScheme`,
    importScheme: `${CUSTOM_COLOR_SCHEME_EDITOR}#importScheme`,
} as const

// 원본 CustomColorSchemeEditor.svelte:11-21 의 colors 의 키(고르는 색 아홉 가지)
export const CUSTOM_COLOR_KEYS = ['bgcolor', 'darkbg', 'borderc', 'selected', 'draculared', 'darkBorderc', 'darkbutton', 'textcolor', 'textcolor2'] as const
export type CustomColorKey = (typeof CUSTOM_COLOR_KEYS)[number]

const HEX6 = /^#[0-9a-fA-F]{6}$/

export function registerCustomColorSchemeEditorActions(registry: ActionRegistry, deps: DisplayActionDeps): void {
    const A = CUSTOM_COLOR_SCHEME_EDITOR_ACTION

    registry.register<null, 'light' | 'dark'>({
        name: A.setType,
        parseArgs: parseNone,
        parseInput(raw) {
            if (raw !== 'light' && raw !== 'dark') {
                throw new ActionInputError('light 나 dark 가 아니다')
            }
            return raw
        },
        run({ session, input, notifyDatabaseChanged }) {
            const env = deps.getEnv(session)
            changeColorSchemeType(deps.getDatabase(), input, colorSchemeUpdater(deps, session), () => env.theme.updateTextThemeAndCSS())
            notifyDatabaseChanged()
        },
    })

    registry.register<{ key: CustomColorKey }, string>({
        name: A.setColor,
        parseArgs(raw) {
            if (!isRecord(raw) || !(CUSTOM_COLOR_KEYS as readonly unknown[]).includes(raw.key)) {
                throw new ActionInputError('고칠 수 있는 색이 아니다')
            }
            return { key: raw.key as CustomColorKey }
        },
        parseInput(raw) {
            const text = parseText(raw)
            if (!HEX6.test(text)) {
                throw new ActionInputError('색이 #rrggbb 모양이 아니다')
            }
            return text
        },
        run({ session, args, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            db.customColorScheme[args.key] = input
            updateCustomColorScheme(db, colorSchemeUpdater(deps, session))
            notifyDatabaseChanged()
        },
    })

    // 원본: reference/src/ts/gui/colorscheme.ts:321-324 (exportColorScheme)
    registry.register<null, null>({
        name: A.exportScheme,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const json = JSON.stringify(deps.getDatabase().customColorScheme)
            await deps.getEnv(session).downloadFile({ name: 'colorScheme.json', data: new TextEncoder().encode(json) })
        },
    })

    // 원본: reference/src/ts/gui/colorscheme.ts:326-361 (importColorScheme)
    registry.register<null, null>({
        name: A.importScheme,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const selected = (await deps.getEnv(session).pickFiles(['json']))[0]
            if (selected == null) {
                return
            }
            const string = BufferToText(selected.data)
            try {
                const colorScheme = JSON.parse(string)
                if (
                    typeof colorScheme.bgcolor !== 'string' ||
                    typeof colorScheme.darkbg !== 'string' ||
                    typeof colorScheme.borderc !== 'string' ||
                    typeof colorScheme.selected !== 'string' ||
                    typeof colorScheme.draculared !== 'string' ||
                    typeof colorScheme.textcolor !== 'string' ||
                    typeof colorScheme.textcolor2 !== 'string' ||
                    typeof colorScheme.darkBorderc !== 'string' ||
                    typeof colorScheme.darkbutton !== 'string' ||
                    typeof colorScheme.type !== 'string'
                ) {
                    session.dialog.alertError('Invalid color scheme')
                    return
                }
                const db = deps.getDatabase()
                db.customColorScheme = colorScheme
                updateCustomColorScheme(db, colorSchemeUpdater(deps, session))
                notifyDatabaseChanged()
            } catch {
                session.dialog.alertError('Invalid color scheme')
            }
        },
    })
}

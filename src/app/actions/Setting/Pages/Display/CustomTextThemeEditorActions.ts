// 사용자 지정 글자 색 편집(원본 reference/src/lib/Setting/Pages/Display/CustomTextThemeEditor.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   ColorInput 의 bind:value={customTextTheme[키]} (21-24행)  → setColor (인자 key. 새 색 글을 입력으로 받는다)
//   ColorInput 의 oninput={updateTextThemeAndCSS} (21-24행)    → applyTheme (ColorInput 이 bind 동작을 부른 뒤 입력 없이 부른다)
// 글자 색 적용(updateTextThemeAndCSS)은 브라우저에 CSS 변수를 쓰는 일이라 SettingEnv.theme 이 한다.
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import { isRecord, parseNone, parseText } from '../../../core/args'
import type { DisplayActionDeps } from './displayActionDeps'

export const CUSTOM_TEXT_THEME_EDITOR = 'lib/Setting/Pages/Display/CustomTextThemeEditor.svelte'

export const CUSTOM_TEXT_THEME_EDITOR_ACTION = {
    setColor: `${CUSTOM_TEXT_THEME_EDITOR}#setColor`,
    applyTheme: `${CUSTOM_TEXT_THEME_EDITOR}#applyTheme`,
} as const

// 원본 CustomTextThemeEditor.svelte:7-14 의 colors: [키, 이름, nullable]
export const CUSTOM_TEXT_THEME_COLORS = [
    ['FontColorStandard', 'Normal Text', false],
    ['FontColorItalic', 'Italic Text', false],
    ['FontColorBold', 'Bold Text', false],
    ['FontColorItalicBold', 'Italic Bold Text', false],
    ['FontColorQuote1', 'Single Quote Text', true],
    ['FontColorQuote2', 'Double Quote Text', true],
] as const

export type CustomTextThemeKey = (typeof CUSTOM_TEXT_THEME_COLORS)[number][0]

const HEX_COLOR = /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/

function parseColor(raw: unknown): string | null {
    if (raw === null) return null
    const text = parseText(raw)
    if (!HEX_COLOR.test(text)) {
        throw new ActionInputError('색이 #rrggbb 또는 #rrggbbaa 모양이 아니다')
    }
    return text
}

export function registerCustomTextThemeEditorActions(registry: ActionRegistry, deps: DisplayActionDeps): void {
    const A = CUSTOM_TEXT_THEME_EDITOR_ACTION
    registry.register<{ key: CustomTextThemeKey }, string | null>({
        name: A.setColor,
        parseArgs(raw) {
            if (!isRecord(raw) || !CUSTOM_TEXT_THEME_COLORS.some((c) => c[0] === raw.key)) {
                throw new ActionInputError('고칠 수 있는 글자 색이 아니다')
            }
            return { key: raw.key as CustomTextThemeKey }
        },
        parseInput: parseColor,
        run({ args, input, notifyDatabaseChanged }) {
            const nullable = CUSTOM_TEXT_THEME_COLORS.find((color) => color[0] === args.key)?.[2] === true
            if (input === null && !nullable) {
                throw new ActionInputError('비울 수 없는 글자 색이다')
            }
            // 원본의 nullable ColorInput 은 Quote1·Quote2 에 null 을 쓴다(domain 의 string 표기는 그 값을 담지 못한다).
            const colors = deps.getDatabase().customTextTheme as unknown as Record<CustomTextThemeKey, string | null>
            colors[args.key] = input
            notifyDatabaseChanged('customTextTheme')
        },
    })

    registry.register<null, null>({
        name: A.applyTheme,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            deps.getEnv(session).theme.updateTextThemeAndCSS()
        },
    })
}

// 색·글자 테마 API: changeColorScheme, setColorScheme, getColorScheme, changeTextTheme, setCustomTextTheme, getTextTheme.
import type { ColorScheme } from '../../../domain/colorscheme'
import { safeStructuredClone } from '../../../shared/clone'
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:846-907
export function createThemeApi(ctx: PluginApiContext) {
    const { deps } = ctx
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:846-848
        changeColorScheme: (name: string) => {
            deps.theme.changeColorScheme(name)
        },
        // 원본: v3.svelte.ts:849-864
        setColorScheme: (scheme: ColorScheme) => {
            const requiredKeys = ['bgcolor','darkbg','borderc','selected','draculared','textcolor','textcolor2','darkBorderc','darkbutton','type'] as const
            for (const key of requiredKeys) {
                if (typeof (scheme as any)[key] !== 'string') {
                    throw new Error(`Invalid color scheme: missing or invalid '${key}'`)
                }
            }
            if (scheme.type !== 'light' && scheme.type !== 'dark') {
                throw new Error('Invalid color scheme type: must be "light" or "dark"')
            }
            const db = deps.getDatabase()
            db.colorSchemeName = 'custom'
            db.customColorScheme = scheme
            db.colorScheme = scheme
            deps.theme.updateColorScheme()
        },
        // 원본: v3.svelte.ts:865-871
        getColorScheme: () => {
            const db = deps.getDatabase()
            return {
                name: db.colorSchemeName,
                scheme: safeStructuredClone(db.colorScheme)
            }
        },
        // 원본: v3.svelte.ts:874-881
        changeTextTheme: (name: string) => {
            if (!['standard','highcontrast'].includes(name)) {
                throw new Error(`Invalid text theme: ${name}`)
            }
            const db = deps.getDatabase()
            db.textTheme = name
            deps.theme.updateTextThemeAndCSS()
        },
        // 원본: v3.svelte.ts:882-900
        setCustomTextTheme: (theme: {
            FontColorStandard: string,
            FontColorBold: string,
            FontColorItalic: string,
            FontColorItalicBold: string,
            FontColorQuote1: string,
            FontColorQuote2: string
        }) => {
            const requiredKeys = ['FontColorStandard','FontColorBold','FontColorItalic','FontColorItalicBold','FontColorQuote1','FontColorQuote2'] as const
            for (const key of requiredKeys) {
                if (typeof (theme as any)[key] !== 'string') {
                    throw new Error(`Invalid text theme: missing or invalid '${key}'`)
                }
            }
            const db = deps.getDatabase()
            db.textTheme = 'custom'
            db.customTextTheme = theme
            deps.theme.updateTextThemeAndCSS()
        },
        // 원본: v3.svelte.ts:901-907
        getTextTheme: () => {
            const db = deps.getDatabase()
            return {
                name: db.textTheme,
                customTheme: safeStructuredClone(db.customTextTheme)
            }
        },
    }
}

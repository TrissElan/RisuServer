// 뿌리 요소(:root)의 CSS 변수를 정하는 일. 원본이 document.documentElement.style.setProperty 로 하던 것을
// 서버가 값을 계산해 그 세션의 브라우저에 보낸다(BrowserActions.updateRootElement).
// 원본: reference/src/ts/gui/colorscheme.ts:262-300 (updateColorScheme 의 CSS 변수), :350-420 (updateTextThemeAndCSS),
//       reference/src/ts/gui/guisize.ts:9-19 (updateGuisize), reference/src/ts/gui/animation.ts (updateAnimationSpeed)
import type { ColorScheme } from '../../domain/colorscheme'
import type { Database } from '../../domain/database'
import type { RootElementUpdate } from '../../ports/browserActions'
import type { Session } from '../session/session'

export interface RootTheme {
    // 원본: colorscheme.ts:290-300 (색 구성 9개를 --risu-theme-* 변수로 쓴다)
    applyColorScheme(colorScheme: ColorScheme): void
    // 원본: colorscheme.ts:350-420
    updateTextThemeAndCSS(): void
    // 원본: guisize.ts:9-19
    updateGuisize(): void
    // 원본: animation.ts
    updateAnimationSpeed(): void
}

export function createRootTheme(deps: {
    session: Session
    getDb: () => Database
    updateRootElement: (update: RootElementUpdate) => void
}): RootTheme {
    const { session, getDb } = deps
    const html = (style: Record<string, string>) => deps.updateRootElement({ target: 'html', style })

    return {
        applyColorScheme(colorScheme) {
            html({
                '--risu-theme-bgcolor': colorScheme.bgcolor,
                '--risu-theme-darkbg': colorScheme.darkbg,
                '--risu-theme-borderc': colorScheme.borderc,
                '--risu-theme-selected': colorScheme.selected,
                '--risu-theme-draculared': colorScheme.draculared,
                '--risu-theme-textcolor': colorScheme.textcolor,
                '--risu-theme-textcolor2': colorScheme.textcolor2,
                '--risu-theme-darkborderc': colorScheme.darkBorderc,
                '--risu-theme-darkbutton': colorScheme.darkbutton,
            })
        },
        updateTextThemeAndCSS() {
            const db = getDb()
            const lite = session.stores.isLite.get()
            const textTheme = lite ? 'standard' : db.textTheme
            const colorScheme = lite ? 'dark' : db.colorScheme.type
            const style: Record<string, string> = {}
            switch (textTheme) {
                case 'standard': {
                    if (colorScheme === 'dark') {
                        style['--FontColorStandard'] = '#fafafa'
                        style['--FontColorItalic'] = '#8C8D93'
                        style['--FontColorBold'] = '#fafafa'
                        style['--FontColorItalicBold'] = '#8C8D93'
                    } else {
                        style['--FontColorStandard'] = '#0f172a'
                        style['--FontColorItalic'] = '#8C8D93'
                        style['--FontColorBold'] = '#0f172a'
                        style['--FontColorItalicBold'] = '#8C8D93'
                    }
                    style['--FontColorQuote1'] = '#8BE9FD'
                    style['--FontColorQuote2'] = '#FFB86C'
                    break
                }
                case 'highcontrast': {
                    if (colorScheme === 'dark') {
                        style['--FontColorStandard'] = '#f8f8f2'
                    } else {
                        style['--FontColorStandard'] = '#0f172a'
                    }
                    style['--FontColorItalic'] = '#F1FA8C'
                    style['--FontColorBold'] = '#8BE9FD'
                    style['--FontColorItalicBold'] = '#FFB86C'
                    style['--FontColorQuote1'] = '#8BE9FD'
                    style['--FontColorQuote2'] = '#FFB86C'
                    break
                }
                case 'custom': {
                    style['--FontColorStandard'] = db.customTextTheme.FontColorStandard
                    style['--FontColorItalic'] = db.customTextTheme.FontColorItalic
                    style['--FontColorBold'] = db.customTextTheme.FontColorBold
                    style['--FontColorItalicBold'] = db.customTextTheme.FontColorItalicBold
                    style['--FontColorQuote1'] = db.customTextTheme.FontColorQuote1 ?? '#8BE9FD'
                    style['--FontColorQuote2'] = db.customTextTheme.FontColorQuote2 ?? '#FFB86C'
                    break
                }
            }
            switch (db.font) {
                case 'default':
                    style['--risu-font-family'] = 'Arial, sans-serif'
                    break
                case 'timesnewroman':
                    style['--risu-font-family'] = 'Times New Roman, serif'
                    break
                case 'custom':
                    style['--risu-font-family'] = db.customFont
                    break
            }
            if (Object.keys(style).length > 0) {
                html(style)
            }
            if (!session.stores.SafeModeStore.get()) {
                session.stores.CustomCSSStore.set(db.customCSS ?? '')
            } else {
                session.stores.CustomCSSStore.set('')
            }
        },
        updateGuisize() {
            const db = getDb()
            session.stores.textAreaSize.set(db.textAreaSize)
            session.stores.sideBarSize.set(db.sideBarSize)
            session.stores.textAreaTextSize.set(db.textAreaTextSize)
            html({ '--sidebar-size': (24 + (4 * db.sideBarSize)) + 'rem' })
        },
        updateAnimationSpeed() {
            html({ '--risu-animation-speed': getDb().animationSpeed + 's' })
        },
    }
}

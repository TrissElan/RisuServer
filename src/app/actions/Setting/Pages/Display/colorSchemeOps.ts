// 색 구성을 바꾸는 처리(원본 reference/src/ts/gui/colorscheme.ts 의 changeColorScheme, updateCustomColorScheme, updateColorScheme, changeColorSchemeType).
// 원본은 DBState 와 document 를 직접 만졌다. 서버판은 DB 를 인자로 받고, 브라우저에 CSS 변수를 쓰는 일은 applyToBrowser 로 돌린다.
// 원본의 함수는 모두 try { ... } catch {} 로 오류를 삼킨다. 같게 삼킨다.
import { colorSchemePresets, defaultColorScheme } from '../../../../../domain/colorscheme'
import type { ColorScheme } from '../../../../../domain/colorscheme'
import type { Database } from '../../../../../domain/database'
import { safeStructuredClone } from '../../../../../shared/clone'
import type { Store } from '../../../../../ports/store'

export interface ColorSchemeStores {
    ColorSchemeTypeStore: Store<'dark' | 'light'>
    isLite: Store<boolean>
}

// 원본: reference/src/ts/gui/colorscheme.ts:285-309 (updateColorScheme)
// 서버에 있는 몫: 쓸 색 구성을 정하고 ColorSchemeTypeStore 를 맞춘다. 정한 색 구성은 돌려준다(브라우저가 CSS 변수로 쓴다).
export function updateColorScheme(db: Database, stores: ColorSchemeStores): ColorScheme | null {
    try {
        let colorScheme = db.colorScheme
        if (colorScheme == null) {
            colorScheme = safeStructuredClone(defaultColorScheme)
        }
        if (stores.isLite.get()) {
            colorScheme = safeStructuredClone(colorSchemePresets.lite) as ColorScheme
        }
        stores.ColorSchemeTypeStore.set(colorScheme.type)
        return colorScheme
    } catch {
        return null
    }
}

// 원본: reference/src/ts/gui/colorscheme.ts:262-273 (changeColorScheme)
export function changeColorScheme(db: Database, name: string, update: () => void): void {
    try {
        if (name === 'custom') {
            db.colorScheme = safeStructuredClone(db.customColorScheme ?? defaultColorScheme)
        } else {
            db.colorScheme = safeStructuredClone((colorSchemePresets as Record<string, ColorScheme>)[name])
        }
        db.colorSchemeName = name
        update()
    } catch {
        // 원본과 같다: 오류는 삼킨다
    }
}

// 원본: reference/src/ts/gui/colorscheme.ts:275-283 (updateCustomColorScheme)
export function updateCustomColorScheme(db: Database, update: () => void): void {
    try {
        db.colorScheme = safeStructuredClone(db.customColorScheme ?? defaultColorScheme)
        db.colorSchemeName = 'custom'
        update()
    } catch {
        // 원본과 같다: 오류는 삼킨다
    }
}

// 원본: reference/src/ts/gui/colorscheme.ts:311-319 (changeColorSchemeType)
export function changeColorSchemeType(db: Database, type: 'light' | 'dark', update: () => void, updateTextTheme: () => void): void {
    try {
        db.customColorScheme.type = type
        updateCustomColorScheme(db, update)
        updateTextTheme()
    } catch {
        // 원본과 같다: 오류는 삼킨다
    }
}

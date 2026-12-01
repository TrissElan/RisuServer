import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'

const scheme = (over: Record<string, unknown> = {}) => ({
    bgcolor: '#1', darkbg: '#2', borderc: '#3', selected: '#4', draculared: '#5', textcolor: '#6', textcolor2: '#7',
    darkBorderc: '#8', darkbutton: '#9', type: 'light', ...over,
}) as any

describe('색 테마', () => {
    it('changeColorScheme 은 이름을 적용 함수로 넘긴다', () => {
        const env = createApiTestEnv()
        env.api.changeColorScheme('cherry')
        expect(env.calls).toEqual([{ name: 'changeColorScheme', args: ['cherry'] }])
    })
    it('setColorScheme: 모든 키가 글이어야 한다', () => {
        const env = createApiTestEnv()
        for (const key of ['bgcolor', 'darkbg', 'borderc', 'selected', 'draculared', 'textcolor', 'textcolor2', 'darkBorderc', 'darkbutton', 'type']) {
            expect(() => env.api.setColorScheme(scheme({ [key]: 5 })), key).toThrow(`Invalid color scheme: missing or invalid '${key}'`)
        }
    })
    it('setColorScheme: type 은 light 나 dark', () => {
        const env = createApiTestEnv()
        expect(() => env.api.setColorScheme(scheme({ type: 'blue' }))).toThrow('Invalid color scheme type: must be "light" or "dark"')
        expect(env.calls).toEqual([])
    })
    it('setColorScheme: DB 에 custom 으로 넣고 적용을 알린다', () => {
        const env = createApiTestEnv()
        const s = scheme()
        env.api.setColorScheme(s)
        expect(env.db.colorSchemeName).toBe('custom')
        expect(env.db.customColorScheme).toBe(s)
        expect(env.db.colorScheme).toBe(s)
        expect(env.calls).toEqual([{ name: 'updateColorScheme', args: [] }])
    })
    it('getColorScheme: 이름과 복사본', () => {
        const env = createApiTestEnv()
        const got = env.api.getColorScheme() as any
        expect(got.name).toBe('default')
        expect(got.scheme).toEqual(env.db.colorScheme)
        expect(got.scheme).not.toBe(env.db.colorScheme)
    })
})

describe('글자 테마', () => {
    it('changeTextTheme: standard, highcontrast 만', () => {
        const env = createApiTestEnv()
        expect(() => env.api.changeTextTheme('custom')).toThrow('Invalid text theme: custom')
        env.api.changeTextTheme('highcontrast')
        expect(env.db.textTheme).toBe('highcontrast')
        expect(env.calls).toEqual([{ name: 'updateTextThemeAndCSS', args: [] }])
    })
    it('setCustomTextTheme: 모든 키가 글이어야 한다', () => {
        const env = createApiTestEnv()
        const theme = { FontColorStandard: 'a', FontColorBold: 'b', FontColorItalic: 'c', FontColorItalicBold: 'd', FontColorQuote1: 'e', FontColorQuote2: 'f' }
        for (const key of Object.keys(theme)) {
            expect(() => env.api.setCustomTextTheme({ ...theme, [key]: 1 } as any), key).toThrow(`Invalid text theme: missing or invalid '${key}'`)
        }
        env.api.setCustomTextTheme(theme)
        expect(env.db.textTheme).toBe('custom')
        expect(env.db.customTextTheme).toBe(theme)
        expect(env.calls).toEqual([{ name: 'updateTextThemeAndCSS', args: [] }])
    })
    it('getTextTheme', () => {
        const env = createApiTestEnv()
        const got = env.api.getTextTheme() as any
        expect(got.name).toBe('standard')
        expect(got.customTheme).toEqual(env.db.customTextTheme)
    })
})

import { describe, expect, it } from 'vitest'
import { setupGuiActions } from './guiActions.testkit'
import { MULTILANG_DISPLAY_ACTION, multiLangDisplayState } from './MultiLangDisplayActions'

describe('MultiLangDisplay select 동작', () => {
    it('고른 언어와 그때의 defaultLang 을 지역 상태에 적는다', async () => {
        const t = setupGuiActions()
        expect(multiLangDisplayState(t.session.local, 'a').selection.get()).toBeNull()
        await t.run(MULTILANG_DISPLAY_ACTION.select, { instance: 'a', lang: 'ko', defaultLang: 'en' })
        expect(multiLangDisplayState(t.session.local, 'a').selection.get()).toEqual({ lang: 'ko', forDefault: 'en' })
    })

    it('위젯(instance)마다 따로이다', async () => {
        const t = setupGuiActions()
        await t.run(MULTILANG_DISPLAY_ACTION.select, { instance: 'a', lang: 'ko', defaultLang: 'en' })
        expect(multiLangDisplayState(t.session.local, 'b').selection.get()).toBeNull()
    })

    it('상태가 바뀌면 세션에 알려진다', async () => {
        const t = setupGuiActions()
        const seen: string[] = []
        t.session.subscribe((change) => seen.push(...change.names))
        await t.run(MULTILANG_DISPLAY_ACTION.select, { instance: 'a', lang: 'ja', defaultLang: 'xx' })
        await new Promise<void>((resolve) => setImmediate(resolve))
        expect(seen.some((n) => n.startsWith('local:["lib/UI/GUI/MultiLangDisplay.svelte"'))).toBe(true)
    })

    it('인자가 틀리면 거절한다', () => {
        const t = setupGuiActions()
        expect(t.start(MULTILANG_DISPLAY_ACTION.select, { instance: 'a', lang: 'ko' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(MULTILANG_DISPLAY_ACTION.select, null, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

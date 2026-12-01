import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../../domain/database'
import { languageFor } from '../../../../../shared/lang'
import { createCheckedActionRegistry, createFakeDb, createTestSession } from '../../../../session/session.testkit'
import { createRunner, registerParentActions } from '../../../core/parentActions.testkit'
import { GLOBAL_LORE_BOOK_SETTINGS_ACTION } from './GlobalLoreBookSettingsActions'
import { GLOBAL_REGEX_ACTION } from './GlobalRegexActions'
import { HOTKEY_SETTINGS_ACTION } from './HotkeySettingsActions'
import { registerMiscPageActions } from './index'

function setup(dbExtra: Record<string, unknown> = {}) {
    const t = createTestSession({
        db: createFakeDb({ hotkeys: [{ key: 'r', ctrl: true, action: 'reroll' }, { key: 'a', action: 'send' }], globalscript: [], ...dbExtra } as Partial<Database>),
    })
    const registry = createCheckedActionRegistry(t)
    const downloads: { name: string, text: string }[] = []
    const picked: { name: string, data: Uint8Array }[] = []
    registerMiscPageActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        getEnv: () => ({ downloadFile: async (f) => { downloads.push({ name: f.name, text: new TextDecoder().decode(f.data) }) }, pickFiles: async () => picked.splice(0, 1) }),
    })
    const parent = registerParentActions(registry, ['bind'])
    const runner = createRunner(registry, t.session)
    const run = (name: string, args: unknown = null, input: unknown = null) => runner(name, args, input)
    return { t, db: t.db as any, run, downloads, picked, parent }
}

describe('HotkeySettings 동작', () => {
    const A = HOTKEY_SETTINGS_ACTION
    it('Ctrl, Shift, Alt 를 뒤집는다', async () => {
        const s = setup()
        await s.run(A.toggleCtrl, { index: 0 })
        await s.run(A.toggleShift, { index: 0 })
        await s.run(A.toggleAlt, { index: 1 })
        expect(s.db.hotkeys[0]).toMatchObject({ ctrl: false, shift: true })
        expect(s.db.hotkeys[1].alt).toBe(true)
    })
    it('키는 이벤트 필드 key 로 받는다. 목록 밖 번호는 무시하고, 필드가 없으면 거절한다', async () => {
        const s = setup()
        await s.run(A.setKey, { index: 1 }, { value: null, fields: { key: 'Enter' } })
        expect(s.db.hotkeys[1].key).toBe('Enter')
        await s.run(A.setKey, { index: 9 }, { value: null, fields: { key: 'x' } })
        await s.run(A.toggleCtrl, { index: 9 })
        expect(s.db.hotkeys.length).toBe(2)
        expect((await s.run(A.setKey, { index: 0 }, 'x')).status).toBe('rejected')
        expect((await s.run(A.toggleCtrl, { index: -1 })).status).toBe('rejected')
    })
})

describe('GlobalLoreBookSettings 동작', () => {
    it('부모의 bind 동작에 true 를 준다', async () => {
        const s = setup()
        await s.run(GLOBAL_LORE_BOOK_SETTINGS_ACTION.openList, { bind: s.parent.ref('bind') })
        expect(s.parent.events).toEqual([{ name: 'bind', input: true }])
    })
    it('bind 가 없으면 아무 일도 없다', async () => {
        const s = setup()
        await s.run(GLOBAL_LORE_BOOK_SETTINGS_ACTION.openList, { bind: null })
        expect(s.parent.events).toEqual([])
    })
})

describe('GlobalRegex 동작', () => {
    const A = GLOBAL_REGEX_ACTION
    it('더하기: 빈 editinput 스크립트', async () => {
        const s = setup()
        await s.run(A.add)
        expect(s.db.globalscript).toEqual([{ comment: '', in: '', out: '', type: 'editinput' }])
    })
    it('내려받기: regexscript_export.json 과 알림', async () => {
        const s = setup({ globalscript: [{ comment: 'c', in: 'a', out: 'b', type: 'editinput' }] })
        await s.run(A.exportRegexScripts)
        expect(s.downloads).toEqual([{ name: 'regexscript_export.json', text: JSON.stringify({ type: 'regex', data: [{ comment: 'c', in: 'a', out: 'b', type: 'editinput' }] }) }])
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: languageFor('en').successExport })
    })
    it('가져오기는 원본처럼 전역 목록을 바꾸지 않는다. 틀린 파일은 오류를 알린다', async () => {
        const s = setup()
        s.picked.push({ name: 'x.json', data: new TextEncoder().encode(JSON.stringify({ type: 'regex', data: [{ comment: 'x', in: '', out: '', type: 'editinput' }] })) })
        await s.run(A.importRegexScripts)
        expect(s.db.globalscript).toEqual([])
        s.picked.push({ name: 'x.json', data: new TextEncoder().encode(JSON.stringify({ type: 'other' })) })
        await s.run(A.importRegexScripts)
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'File invaid or corrupted' })
        // 파일을 고르지 않았으면 아무 일도 없다
        await s.run(A.importRegexScripts)
    })
})

import { describe, expect, it } from 'vitest'
import { languageFor } from '../../../shared/lang'
import type { UserDialog } from '../../../ports/userDialog'
import { MemoryBlobStore } from '../storage/memoryBlobStore.testkit'
import { permissionConsentTexts } from './consentTexts'
import { createPluginPermissionAsker, PLUGIN_PERMISSION_PREFIX, PLUGIN_PERMISSION_RECONFIRM_MS } from './pluginPermission'
import type { PluginPermission } from './permissionCache'

// 기대값은 원본 reference/src/ts/plugins/apiV3/v3.svelte.ts:588-654 를 읽고 구했다.
const DAY = 24 * 60 * 60 * 1000

function setup(answers: boolean[] = [true]) {
    const store = new MemoryBlobStore()
    let now = 1_000_000_000_000
    const asked: string[] = []
    const queue = [...answers]
    const dialog = {
        alertConfirm: async (msg: string) => {
            asked.push(msg)
            return queue.length > 0 ? queue.shift()! : false
        },
    } as unknown as UserDialog
    const language = languageFor('en')
    const make = () => createPluginPermissionAsker({ store, clock: { now: () => now }, dialog, getLanguage: () => language })
    return { store, asked, language, make, setNow: (n: number) => { now = n }, getNow: () => now }
}

const decode = (data: Uint8Array | undefined | null) => JSON.parse(new TextDecoder().decode(data!))

describe('권한 묻기 글', () => {
    it('권한 8가지 모두 원본 언어 표 경로의 글을 쓴다', () => {
        const language = languageFor('en')
        const expected: Record<PluginPermission, string> = {
            fetchLogs: language.fetchLogConsent,
            db: language.getFullDatabaseConsent,
            dbWrite: language.dbWriteConsent,
            mainDom: language.mainDomAccessConsent,
            replacer: language.replacerPermissionConsent,
            provider: language.providerPermissionConsent,
            sendChat: language.sendChatConsent,
            inlay: language.inlayPermissionConsent,
        }
        for (const key of Object.keys(expected) as PluginPermission[]) {
            expect(permissionConsentTexts[key](language)).toBe(expected[key])
            expect(expected[key]).toContain('{}')
        }
        expect(Object.keys(permissionConsentTexts).sort()).toEqual(Object.keys(expected).sort())
    })

    it('한국어 표에서는 한국어 글이 나온다(묻는 순간의 언어)', () => {
        const ko = languageFor('ko')
        expect(permissionConsentTexts.db(ko)).toBe(ko.getFullDatabaseConsent)
    })
})

describe('getPluginPermission', () => {
    it('저장된 허락이 없으면 확인창을 띄우고, {} 를 플러그인 이름으로 바꾼다', async () => {
        const t = setup([true])
        const asker = t.make()
        const ok = await asker.getPluginPermission('MyPlugin', 'h1', 'db')
        expect(ok).toBe(true)
        expect(t.asked).toEqual([t.language.getFullDatabaseConsent.replace('{}', 'MyPlugin')])
        expect(decode(t.store.map.get(PLUGIN_PERMISSION_PREFIX + 'h1_db'))).toBe(true)
        // reconfirm 이 false 이면 마지막 허락 시각은 적지 않는다
        expect([...t.store.map.keys()]).toEqual([PLUGIN_PERMISSION_PREFIX + 'h1_db'])
    })

    it('거절하면 거짓이고 아무것도 저장하지 않으며, 같은 실행 중에는 다시 묻지 않는다', async () => {
        const t = setup([false, true])
        const asker = t.make()
        expect(await asker.getPluginPermission('P', 'h1', 'dbWrite')).toBe(false)
        expect(await asker.getPluginPermission('P', 'h1', 'dbWrite')).toBe(false)
        expect(t.asked).toHaveLength(1)
        expect(t.store.map.size).toBe(0)
    })

    it('허락한 것은 같은 실행 중 다시 묻지 않는다', async () => {
        const t = setup([true])
        const asker = t.make()
        await asker.getPluginPermission('P', 'h1', 'provider')
        expect(await asker.getPluginPermission('P', 'h1', 'provider', true)).toBe(true)
        expect(t.asked).toHaveLength(1)
    })

    it('저장된 허락이 있으면 묻지 않는다(새 객체여도)', async () => {
        const t = setup([true])
        await t.make().getPluginPermission('P', 'h1', 'inlay')
        const again = t.make()
        expect(await again.getPluginPermission('P', 'h1', 'inlay')).toBe(true)
        expect(t.asked).toHaveLength(1)
    })

    it('스크립트 해시가 바뀌면 다시 묻는다', async () => {
        const t = setup([true, true])
        const asker = t.make()
        await asker.getPluginPermission('P', 'old', 'sendChat')
        await asker.getPluginPermission('P', 'new', 'sendChat')
        expect(t.asked).toHaveLength(2)
    })

    it('reconfirm 이 true 이면 저장된 허락이 있어도 묻는다', async () => {
        const t = setup([true, true])
        await t.make().getPluginPermission('P', 'h', 'mainDom')
        const second = t.make()
        expect(await second.getPluginPermission('P', 'h', 'mainDom', true)).toBe(true)
        expect(t.asked).toHaveLength(2)
    })

    it('알 수 없는 권한 이름은 묻지 않고 거짓이며 세션에도 적지 않는다', async () => {
        const t = setup([true])
        const asker = t.make()
        expect(await asker.getPluginPermission('P', 'h', 'nope' as PluginPermission)).toBe(false)
        expect(t.asked).toHaveLength(0)
        expect(t.store.map.size).toBe(0)
    })

    describe("'periodically'(3일마다 다시 묻기)", () => {
        it('처음에는 마지막 허락 시각이 없어 묻고, 허락하면 허락과 시각을 저장한다', async () => {
            const t = setup([true])
            const asker = t.make()
            expect(await asker.getPluginPermission('P', 'h', 'dbWrite', 'periodically')).toBe(true)
            expect(t.asked).toHaveLength(1)
            expect(decode(t.store.map.get(PLUGIN_PERMISSION_PREFIX + 'h_dbWrite'))).toBe(true)
            expect(decode(t.store.map.get(PLUGIN_PERMISSION_PREFIX + 'P_dbWrite_lastGrantTime'))).toBe(t.getNow())
        })

        it('3일이 안 지났으면 묻지 않는다', async () => {
            const t = setup([true])
            const start = t.getNow()
            await t.make().getPluginPermission('P', 'h', 'dbWrite', 'periodically')
            t.setNow(start + 3 * DAY - 1)
            expect(await t.make().getPluginPermission('P', 'h', 'dbWrite', 'periodically')).toBe(true)
            expect(t.asked).toHaveLength(1)
        })

        it('정확히 3일이면 아직 묻지 않는다(원본은 > 로 비교한다)', async () => {
            const t = setup([true])
            const start = t.getNow()
            await t.make().getPluginPermission('P', 'h', 'dbWrite', 'periodically')
            t.setNow(start + PLUGIN_PERMISSION_RECONFIRM_MS)
            expect(PLUGIN_PERMISSION_RECONFIRM_MS).toBe(3 * DAY)
            expect(await t.make().getPluginPermission('P', 'h', 'dbWrite', 'periodically')).toBe(true)
            expect(t.asked).toHaveLength(1)
        })

        it('3일에서 1밀리초 지나면 다시 묻고, 허락하면 시각을 새로 적는다', async () => {
            const t = setup([true, true])
            const start = t.getNow()
            await t.make().getPluginPermission('P', 'h', 'dbWrite', 'periodically')
            t.setNow(start + 3 * DAY + 1)
            expect(await t.make().getPluginPermission('P', 'h', 'dbWrite', 'periodically')).toBe(true)
            expect(t.asked).toHaveLength(2)
            expect(decode(t.store.map.get(PLUGIN_PERMISSION_PREFIX + 'P_dbWrite_lastGrantTime'))).toBe(start + 3 * DAY + 1)
        })

        it('다시 물었을 때 거절하면 거짓이고, 저장된 허락 기록은 그대로 둔다', async () => {
            const t = setup([true, false])
            const start = t.getNow()
            await t.make().getPluginPermission('P', 'h', 'dbWrite', 'periodically')
            t.setNow(start + 4 * DAY)
            expect(await t.make().getPluginPermission('P', 'h', 'dbWrite', 'periodically')).toBe(false)
            expect(decode(t.store.map.get(PLUGIN_PERMISSION_PREFIX + 'h_dbWrite'))).toBe(true)
            expect(decode(t.store.map.get(PLUGIN_PERMISSION_PREFIX + 'P_dbWrite_lastGrantTime'))).toBe(start)
        })

        it('마지막 허락 시각은 플러그인 이름과 권한 이름으로 구분한다', async () => {
            const t = setup([true, true])
            const asker = t.make()
            await asker.getPluginPermission('A', 'h', 'dbWrite', 'periodically')
            await asker.getPluginPermission('B', 'h2', 'dbWrite', 'periodically')
            expect(t.asked).toHaveLength(2)
        })
    })

    it("{} 바꿀 때 이름에 $& 가 있으면 String.replace 의 특수 문법이 그대로 적용된다(원본과 같은 호출)", async () => {
        const t = setup([true])
        await t.make().getPluginPermission('a$&b', 'h', 'db')
        expect(t.asked[0]).toBe(t.language.getFullDatabaseConsent.replace('{}', 'a$&b'))
    })
})

describe('forPlugin', () => {
    it('플러그인 스크립트의 해시로 권한을 구분한다', async () => {
        const t = setup([true, true])
        const asker = t.make()
        const a = asker.forPlugin({ name: 'P', script: 'script-1' })
        const b = asker.forPlugin({ name: 'P', script: 'script-2' })
        expect(await a('db')).toBe(true)
        expect(await a('db')).toBe(true)
        expect(await b('db')).toBe(true)
        expect(t.asked).toHaveLength(2)
    })
})

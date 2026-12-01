import { describe, expect, it } from 'vitest'
import { createFakeDialog, createStore, lang, makeDb } from '../characters/characters.testkit'
import { canAccessRealmCreator, fetchRealmInfo, getRealmInfo } from './hubInfo'
import { createFakeHttp } from './realm.testkit'
import type { hubType } from './hubTypes'

// 기대값은 reference/src/ts/characterCards.ts:400-432 와 reference/server/node/server.cjs:987-1004 에서 읽었다.
const info = { id: 'abc', name: 'N', creator: 'u1' } as hubType

describe('fetchRealmInfo', () => {
    it('허브 서버의 /hub/info/<경로> 에 GET 으로 보내고 JSON 을 돌려준다', async () => {
        const { http, requests } = createFakeHttp({ 'https://sv.risuai.xyz/hub/info/abc': () => Response.json(info) })
        expect(await fetchRealmInfo({ http }, 'abc')).toEqual(info)
        expect(requests).toEqual([{ url: 'https://sv.risuai.xyz/hub/info/abc', arg: { method: 'GET', headers: { origin: 'https://sv.risuai.xyz' }, logFetch: false } }])
    })
    it('200 이 아니면 응답 글을 담은 오류를 던진다', async () => {
        const { http } = createFakeHttp({ 'https://sv.risuai.xyz/hub/info/abc': () => new Response('no such realm', { status: 500 }) })
        await expect(fetchRealmInfo({ http }, 'abc')).rejects.toThrow('no such realm')
    })
})

describe('canAccessRealmCreator', () => {
    it('막은 제작자이면 알리고 거짓', () => {
        const fake = createFakeDialog()
        const deps = { db: makeDb({ blockedRealmCreators: [{ id: 'u1', name: 'x' }] }), dialog: fake.dialog, lang }
        expect(canAccessRealmCreator(deps, 'u1')).toBe(false)
        expect(fake.of('alertNormal')).toEqual([[lang.realmCreatorBlocked]])
    })
    it('막지 않았거나 제작자를 모르면 알림 없이 참', () => {
        const fake = createFakeDialog()
        const deps = { db: makeDb({ blockedRealmCreators: [{ id: 'u1', name: 'x' }] }), dialog: fake.dialog, lang }
        expect(canAccessRealmCreator(deps, 'u2')).toBe(true)
        expect(canAccessRealmCreator(deps, undefined)).toBe(true)
        expect(fake.calls).toEqual([])
    })
})

describe('getRealmInfo', () => {
    function setup(routes: Parameters<typeof createFakeHttp>[0], blocked: { id: string, name: string }[] = []) {
        const fake = createFakeDialog()
        const { http, requests } = createFakeHttp(routes)
        const showRealmInfo = createStore<hubType | null>(null)
        return { fake, requests, showRealmInfo, deps: { db: makeDb({ blockedRealmCreators: blocked }), dialog: fake.dialog, lang, http, showRealmInfo } }
    }
    it('받은 정보를 허브 카드 창에 넣는다', async () => {
        const { deps, showRealmInfo } = setup({ 'https://sv.risuai.xyz/hub/info/abc': () => Response.json(info) })
        await getRealmInfo(deps, 'abc')
        expect(showRealmInfo.get()).toEqual(info)
    })
    it('막은 제작자의 카드이면 알리고 창에 넣지 않는다', async () => {
        const { deps, fake, showRealmInfo } = setup({ 'https://sv.risuai.xyz/hub/info/abc': () => Response.json(info) }, [{ id: 'u1', name: 'x' }])
        await getRealmInfo(deps, 'abc')
        expect(showRealmInfo.history).toEqual([])
        expect(fake.of('alertNormal')).toEqual([[lang.realmCreatorBlocked]])
    })
    it('받지 못하면 오류를 알린다', async () => {
        const { deps, fake, showRealmInfo } = setup({})
        await getRealmInfo(deps, 'abc')
        expect(showRealmInfo.history).toEqual([])
        expect(fake.of('alertError')).toHaveLength(1)
        expect((fake.of('alertError')[0][0] as Error).message).toBe('not found')
    })
})

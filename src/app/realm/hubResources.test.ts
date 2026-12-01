import { describe, expect, it } from 'vitest'
import { createHubResourceSource, getHubResources } from './hubResources'
import { createFakeHttp } from './realm.testkit'

// 기대값은 reference/src/ts/characterCards.ts:1947-1953 에서 읽었다.
describe('getHubResources', () => {
    it('허브 서버의 /resource/<id> 에 GET 으로 보내고 바이트를 돌려준다', async () => {
        const { http, requests } = createFakeHttp({ 'https://sv.risuai.xyz/resource/r1': () => new Response(new Uint8Array([1, 2, 3])) })
        expect(await getHubResources({ http }, 'r1')).toEqual(new Uint8Array([1, 2, 3]))
        expect(requests).toEqual([{ url: 'https://sv.risuai.xyz/resource/r1', arg: { method: 'GET', headers: { origin: 'https://sv.risuai.xyz' }, logFetch: false } }])
    })
    it('200 이 아니면 응답 글을 담은 오류를 던진다', async () => {
        const { http } = createFakeHttp({})
        await expect(getHubResources({ http }, 'r1')).rejects.toThrow('not found')
    })
    it('카드 가져오기가 받는 HubResourceSource 로 묶을 수 있다', async () => {
        const { http } = createFakeHttp({ 'https://sv.risuai.xyz/resource/r2': () => new Response(new Uint8Array([9])) })
        expect(await createHubResourceSource({ http }).getHubResources('r2')).toEqual(new Uint8Array([9]))
    })
})

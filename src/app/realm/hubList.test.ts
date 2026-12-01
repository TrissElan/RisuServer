import { describe, expect, it } from 'vitest'
import { appVer } from '../../domain/version'
import { makeDb } from '../characters/characters.testkit'
import { getRisuHub } from './hubList'
import { createHubSession } from './hubTypes'
import type { hubType } from './hubTypes'
import { createFakeHttp } from './realm.testkit'

// 기대값은 reference/src/ts/characterCards.ts:1831-1858 에서 읽었다(Node 서버판: web==other, 정보 머리 ;node).
const card = (id: string, creator?: string) => ({ id, creator } as hubType)
const URL_FOR = (search: string, page: number, nsfw: boolean, sort: string) =>
    'https://sv.risuai.xyz/realm/' + encodeURIComponent(`search==${search}&&page==${page}&&nsfw==${nsfw}&&sort==${sort}&&web==other`) + '?cache=30'

describe('getRisuHub', () => {
    it('검색어 뒤에 __shared 를 붙여 원본과 같은 주소와 머리로 GET 한다. 부른 쪽의 arg.search 도 바뀐다', async () => {
        const url = URL_FOR('cat __shared', 2, true, 'recent')
        const { http, requests } = createFakeHttp({ [url]: () => Response.json([card('a')]) })
        const arg = { search: 'cat', page: 2, nsfw: true, sort: 'recent' }
        const r = await getRisuHub({ db: makeDb(), http, session: createHubSession() }, arg)
        expect(r).toEqual([card('a')])
        expect(arg.search).toBe('cat __shared')
        expect(requests).toEqual([{
            url,
            arg: { method: 'GET', headers: { origin: 'https://sv.risuai.xyz', 'x-risuai-info': `${appVer};node` }, logFetch: false },
        }])
    })
    it('{cards, additionalHTML} 이면 추가 HTML 을 세션에 기억한다. 없으면 이전 값을 지킨다', async () => {
        const session = createHubSession()
        let body: unknown = { cards: [card('a')], additionalHTML: '<b>hi</b>' }
        const url = URL_FOR(' __shared', 0, false, 'x')
        const { http } = createFakeHttp({ [url]: () => Response.json(body) })
        const deps = { db: makeDb(), http, session }
        expect(await getRisuHub(deps, { search: '', page: 0, nsfw: false, sort: 'x' })).toEqual([card('a')])
        expect(session.additionalHTML).toBe('<b>hi</b>')
        body = { cards: [], additionalHTML: '' }
        await getRisuHub(deps, { search: '', page: 0, nsfw: false, sort: 'x' })
        expect(session.additionalHTML).toBe('<b>hi</b>')
    })
    it('막은 제작자의 카드는 목록에서 뺀다', async () => {
        const url = URL_FOR(' __shared', 0, false, 'x')
        const { http } = createFakeHttp({ [url]: () => Response.json([card('a', 'u1'), card('b', 'u2'), card('c')]) })
        const db = makeDb({ blockedRealmCreators: [{ id: 'u1', name: 'x' }] })
        const r = await getRisuHub({ db, http, session: createHubSession() }, { search: '', page: 0, nsfw: false, sort: 'x' })
        expect(r.map(c => c.id)).toEqual(['b', 'c'])
    })
    it('200 이 아니거나 오류가 나면 빈 목록', async () => {
        const url = URL_FOR(' __shared', 0, false, 'x')
        const bad = createFakeHttp({ [url]: () => new Response('x', { status: 503 }) })
        expect(await getRisuHub({ db: makeDb(), http: bad.http, session: createHubSession() }, { search: '', page: 0, nsfw: false, sort: 'x' })).toEqual([])
        const broken = createFakeHttp({ [url]: () => new Response('not json', { status: 200 }) })
        expect(await getRisuHub({ db: makeDb(), http: broken.http, session: createHubSession() }, { search: '', page: 0, nsfw: false, sort: 'x' })).toEqual([])
    })
})

import { describe, expect, it } from 'vitest'
import type { Chat, Message } from '../../domain/chat'
import { makeColdData, migratePluginStorage, preLoadChat } from './archive'
import { coldStorageHeader } from './data'
import { makeColdDeps, makePluginStorage } from './coldstorage.testkit'

// 기대값은 원본 reference/src/ts/process/coldstorage.svelte.ts:417-661 을 읽어 구했다.
const NOW = 2_000_000_000_000
const DAY = 1000 * 60 * 60 * 24
const OLD = NOW - 11 * DAY
const RECENT = NOW - 9 * DAY

function msgs(n: number, time: number | undefined): Message[] {
    return Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'user' : 'char', data: `m${i}`, time } as Message))
}
function chat(n: number, time: number | undefined, extra: Partial<Chat> = {}): Chat {
    return { message: msgs(n, time), note: '', name: 'c', localLore: [], hypaV2Data: { chunks: [], mainChunks: [], lastMainChunkID: 3 } as any, scriptstate: { a: 1 }, ...extra }
}
function cha(name: string, over: any = {}): any {
    return { type: 'character', name, image: `img-${name}`, chaId: `id-${name}`, chats: [chat(2, OLD)], chatPage: 0, ...over }
}
function db(characters: any[], coldstorage = true): any {
    return { characters, coldstorage, plugins: [], pluginCustomStorage: {} }
}

describe('makeColdData', () => {
    it('설정이 꺼져 있으면 아무것도 옮기지 않지만 플러그인 저장소는 불러온다', async () => {
        const plugin = makePluginStorage()
        const { deps, blob, reloads } = makeColdDeps({ now: NOW, pluginStorage: plugin })
        const d = db([cha('a', { lastInteraction: OLD })], false)
        await makeColdData(deps, d)
        expect(plugin.loaded).toBe(1)
        expect(blob.map.size).toBe(0)
        expect(d.characters[0].coldstorage).toBeUndefined()
        expect(reloads.count).toBe(0)
    })

    it('플러그인 저장소를 불러오다 실패해도 끝까지 진행한다', async () => {
        const plugin = makePluginStorage({ load: async () => { throw new Error('x') } })
        const { deps } = makeColdDeps({ now: NOW, pluginStorage: plugin })
        await expect(makeColdData(deps, db([], true))).resolves.toBeUndefined()
    })

    it('10일보다 오래 쓰지 않은 캐릭터를 보관하고 목록용 뼈대만 남긴다', async () => {
        const { deps, reloads, calls } = makeColdDeps({ now: NOW })
        const original = cha('old', { lastInteraction: OLD })
        const snapshot = JSON.parse(JSON.stringify(original))
        const d = db([original, cha('recent', { lastInteraction: RECENT }), cha('none')])
        await makeColdData(deps, d)

        const sk = d.characters[0]
        const id = '00000000-0000-4000-8000-000000000001'
        expect(sk).toEqual({
            type: 'character', image: 'img-old', name: 'old', chaId: 'id-old', chatPage: 0, firstMsgIndex: 0,
            coldstorage: id, coldStoragedChats: [],
            chats: [{ message: [{ time: NOW, data: '', role: 'char' }], note: '', name: '', localLore: [] }],
        })
        expect(d.characters[1].coldstorage).toBeUndefined()
        expect(d.characters[1].name).toBe('recent')
        expect(d.characters[2].coldstorage).toBeUndefined()
        expect((await deps.store.get(id)).character).toEqual(snapshot)
        expect(reloads.count).toBe(1)
        expect(calls.at(-1)!.name).toBe('alertClear')
    })

    it('이미 보관된 캐릭터는 다시 보관하지 않는다', async () => {
        const { deps, blob } = makeColdDeps({ now: NOW })
        const d = db([cha('x', { lastInteraction: OLD, coldstorage: 'k' })])
        await makeColdData(deps, d)
        expect(blob.map.size).toBe(0)
    })

    it('캐릭터를 보관할 때 이미 보관된 채팅의 키를 coldStoragedChats 에 모은다', async () => {
        const { deps } = makeColdDeps({ now: NOW })
        const c = cha('x', {
            lastInteraction: OLD,
            chats: [chat(1, OLD, { message: [{ role: 'char', data: coldStorageHeader + 'key-1', time: OLD }] }), chat(2, OLD)],
        })
        const d = db([c])
        await makeColdData(deps, d)
        expect(d.characters[0].coldStoragedChats).toEqual(['key-1'])
    })

    it('쓰기에 실패하면 캐릭터를 그대로 둔다', async () => {
        const { deps, blob, reloads } = makeColdDeps({ now: NOW })
        blob.failSet = true
        const d = db([cha('x', { lastInteraction: OLD })])
        await makeColdData(deps, d)
        expect(d.characters[0].coldstorage).toBeUndefined()
        expect(d.characters[0].chats[0].message).toHaveLength(2)
        expect(reloads.count).toBe(0)
    })

    it('채팅은 메시지 4개 이상이고 가장 늦은 시각이 10일보다 오래되었을 때만 보관한다', async () => {
        const { deps, reloads } = makeColdDeps({ now: NOW })
        const target = chat(5, OLD)
        const small = chat(3, OLD)
        const recentMsg = chat(5, RECENT)
        const recentLastDate = chat(5, OLD, { lastDate: RECENT })
        const noTime = chat(4, undefined)
        const original = JSON.parse(JSON.stringify(target))
        const d = db([cha('a', { chats: [target, small, recentMsg, recentLastDate, noTime] })])
        await makeColdData(deps, d)

        const chats = d.characters[0].chats
        const k1 = '00000000-0000-4000-8000-000000000001'
        expect(chats[0].message).toEqual([{ time: NOW, data: coldStorageHeader + k1, role: 'char' }])
        expect(chats[0].hypaV2Data).toEqual({ chunks: [], mainChunks: [], lastMainChunkID: 0 })
        expect(chats[0].hypaV3Data).toEqual({ summaries: [] })
        expect(chats[0].scriptstate).toEqual({})
        expect(chats[0].localLore).toEqual([])
        expect(chats[1].message).toHaveLength(3)
        expect(chats[2].message).toHaveLength(5)
        expect(chats[3].message).toHaveLength(5)
        // 시각이 하나도 없는 채팅은 가장 늦은 시각이 0 이라 보관된다
        expect(chats[4].message[0].data.startsWith(coldStorageHeader)).toBe(true)
        expect(await deps.store.get(k1)).toEqual({
            message: original.message, hypaV2Data: original.hypaV2Data, scriptstate: original.scriptstate, localLore: [],
        })
        expect(reloads.count).toBe(1)
    })

    it('채팅 쓰기에 실패하면 오류를 알리고 채팅을 그대로 둔다', async () => {
        const { deps, blob, calls } = makeColdDeps({ now: NOW })
        blob.failSet = true
        const d = db([cha('a', { chats: [chat(5, OLD)] })])
        await makeColdData(deps, d)
        expect(d.characters[0].chats[0].message).toHaveLength(5)
        const errors = calls.filter(c => c.name === 'alertError')
        expect(errors).toHaveLength(1)
        expect(errors[0].args[0]).toBe('Cold storage write failed. Your chat data has been preserved.')
    })

    it('진행 상태를 5개씩 묶어 알린다', async () => {
        const { deps, calls } = makeColdDeps({ now: NOW })
        const d = db(Array.from({ length: 7 }, (_, i) => cha('c' + i, { lastInteraction: RECENT })))
        await makeColdData(deps, d)
        const waits = calls.filter(c => c.name === 'alertWait').map(c => c.args[0])
        expect(waits).toEqual([
            'Creating character cold storage data... 2 items left',
            'Creating character cold storage data... 0 items left',
            'Creating chat cold storage data... 2 items left',
            'Creating chat cold storage data... 0 items left',
        ])
    })

    it('보관한 캐릭터 안의 채팅은 따로 보관하지 않는다', async () => {
        const { deps, blob } = makeColdDeps({ now: NOW })
        const d = db([cha('a', { lastInteraction: OLD, chats: [chat(6, OLD)] })])
        await makeColdData(deps, d)
        expect(blob.map.size).toBe(1)
    })
})

describe('preLoadChat', () => {
    it('보관, 불러오기 왕복에서 채팅이 같은 값으로 돌아온다', async () => {
        const { deps, now } = makeColdDeps({ now: NOW })
        const original = chat(5, OLD, { localLore: [{ key: 'k' } as any], hypaV3Data: { summaries: [{ text: 's' }] } as any })
        const snapshot = JSON.parse(JSON.stringify(original))
        const d = db([cha('a', { chats: [original] })])
        await makeColdData(deps, d)
        expect(d.characters[0].chats[0].message).toHaveLength(1)

        now.value = NOW + 5000
        await preLoadChat(deps, d, 0, 0)
        const c = d.characters[0].chats[0]
        expect(c.message).toEqual(snapshot.message)
        expect(c.hypaV2Data).toEqual(snapshot.hypaV2Data)
        expect(c.hypaV3Data).toEqual(snapshot.hypaV3Data)
        expect(c.scriptstate).toEqual(snapshot.scriptstate)
        expect(c.localLore).toEqual(snapshot.localLore)
        expect(c.lastDate).toBe(NOW + 5000)
    })

    it('옛 모양(메시지 배열만 보관)도 불러온다', async () => {
        const { deps } = makeColdDeps({ now: NOW })
        const list = msgs(4, OLD)
        await deps.store.set('legacy', list)
        const c = chat(1, OLD, { message: [{ role: 'char', data: coldStorageHeader + 'legacy' }] })
        const d = db([cha('a', { chats: [c] })])
        await preLoadChat(deps, d, 0, 0)
        expect(c.message).toEqual(list)
        expect(c.lastDate).toBe(NOW)
    })

    it('보관 데이터가 없으면 안내 메시지로 바꾼다', async () => {
        const { deps } = makeColdDeps({ now: NOW })
        const c = chat(1, OLD, { message: [{ role: 'char', data: coldStorageHeader + 'gone' }] })
        const d = db([cha('a', { chats: [c] })])
        await preLoadChat(deps, d, 0, 0)
        expect(c.message).toEqual([{ time: NOW, data: '[Cold storage data could not be loaded. Key: gone]', role: 'char' }])
        expect(c.lastDate).toBe(NOW)
    })

    it('보관되지 않은 채팅과 없는 채팅은 건드리지 않는다', async () => {
        const { deps } = makeColdDeps({ now: NOW })
        const c = chat(2, OLD)
        const d = db([cha('a', { chats: [c] })])
        await preLoadChat(deps, d, 0, 0)
        await preLoadChat(deps, d, 5, 5)
        expect(c.message).toHaveLength(2)
        expect(c.lastDate).toBeUndefined()
    })
})

describe('migratePluginStorage', () => {
    it('플러그인이 있고 옮길 것이 있을 때만 옮긴다', async () => {
        let migrated = 0
        const plugin = makePluginStorage({ needsMigration: () => true, migrate: async () => { migrated++ } })
        const { deps } = makeColdDeps({ pluginStorage: plugin })
        await migratePluginStorage(deps, { plugins: [] } as any, () => {})
        expect(migrated).toBe(0)
        await migratePluginStorage(deps, { plugins: [{}] } as any, () => {})
        expect(migrated).toBe(1)
    })
})

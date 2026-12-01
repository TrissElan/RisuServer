import { describe, expect, it } from 'vitest'
import { exportCharacterCard } from '../../formats/card/export/exportCharacterCard'
import { MemoryByteWriter } from '../../formats/card/export/memoryWriter'
import { createClock, createFakeDialog, createIds, createStore, lang, makeChar, makeDb } from '../characters/characters.testkit'
import { downloadRisuHub } from './hubDownload'
import type { HubDownloadDeps } from './hubDownload'
import { createCardExportDeps, createFakeHttp } from './realm.testkit'

// 기대값은 reference/src/ts/characterCards.ts:1860-1945 에서 읽었다.
const DOWNLOAD = (id: string) => `https://realm.risuai.net/api/v1/download/dynamic/${id}?cors=true`
const INFO = (id: string) => `https://sv.risuai.xyz/hub/info/${id}`

function setup(routes: Parameters<typeof createFakeHttp>[0], opts: { script?: Parameters<typeof createFakeDialog>[0], db?: Parameters<typeof makeDb>[0] } = {}) {
    let n = 0
    const fake = createFakeDialog(opts.script)
    const { http, requests } = createFakeHttp(routes)
    const db = makeDb(opts.db)
    const selectedCharID = createStore(-1)
    const errors: unknown[] = []
    const deps: HubDownloadDeps = {
        db,
        dialog: fake.dialog,
        lang,
        http,
        logger: { error: (...a: unknown[]) => { errors.push(a) } },
        card: {
            assets: { saveAsset: async () => `assets/a${++n}.png` },
            progress: { set: () => { } },
            prompts: { inputCardPassword: async () => '', confirmLowLevelAccess: async () => true },
            ids: { newId: () => `card-${++n}` },
            sleeper: { sleep: async () => { } },
        },
        changing: {
            stores: { selectedCharID, doingChat: createStore(false) },
            coldStorage: { get: async () => null },
            clock: createClock(),
            ids: createIds(),
        },
    }
    return { fake, requests, db, deps, selectedCharID, errors }
}

const v3Card = JSON.stringify({
    card: {
        spec: 'chara_card_v3', spec_version: '3.0',
        data: { name: 'Hubby', description: 'd', first_mes: 'hello', extensions: {} },
    },
    img: 'img-res',
})

describe('downloadRisuHub', () => {
    it('막은 제작자의 카드는 알리고 내려받지 않는다', async () => {
        const { fake, requests, deps } = setup({}, { db: { blockedRealmCreators: [{ id: 'u1', name: 'x' }] } })
        await downloadRisuHub(deps, 'abc', { creator: 'u1' })
        expect(fake.of('alertNormal')).toEqual([[lang.realmCreatorBlocked]])
        expect(requests).toEqual([])
    })
    it('제작자를 모르면 카드 정보를 먼저 받아 확인한다. 정보를 받지 못하면 오류를 알리고 끝낸다', async () => {
        const blocked = setup({ [INFO('abc')]: () => Response.json({ creator: 'u1' }) }, { db: { blockedRealmCreators: [{ id: 'u1', name: 'x' }] } })
        await downloadRisuHub(blocked.deps, 'abc')
        expect(blocked.requests.map(r => r.url)).toEqual([INFO('abc')])
        expect(blocked.fake.of('alertNormal')).toEqual([[lang.realmCreatorBlocked]])

        const fail = setup({})
        await downloadRisuHub(fail.deps, 'abc')
        expect(fail.fake.of('alertError')).toHaveLength(1)
        expect(fail.requests.map(r => r.url)).toEqual([INFO('abc')])
    })
    it('이용약관에 동의하지 않으면 내려받지 않는다', async () => {
        const { fake, requests, deps } = setup({}, { script: { tos: false } })
        await downloadRisuHub(deps, 'abc', { creator: 'u1' })
        expect(fake.of('alertTOS')).toHaveLength(1)
        expect(requests).toEqual([])
        expect(fake.of('setAlert')).toEqual([])
    })
    it('동의하면 내려받는 중 알림을 띄우고 원본과 같은 주소와 머리로 GET 한다. 200 이 아니면 응답 글을 오류로 알린다', async () => {
        const { fake, requests, deps } = setup({ [DOWNLOAD('abc')]: () => new Response('gone', { status: 410 }) })
        await downloadRisuHub(deps, 'abc', { creator: 'u1' })
        expect(fake.of('setAlert')).toEqual([[{ type: 'wait', msg: 'Downloading...' }]])
        expect(requests).toEqual([{ url: DOWNLOAD('abc'), arg: { method: 'GET', headers: { 'x-risu-api-version': '4' }, logFetch: false } }])
        expect(fake.of('alertError')).toEqual([['gone']])
    })
    it('forceRedirect 이면 약관을 묻지 않고 내려받는 중 알림도 띄우지 않는다', async () => {
        const { fake, deps } = setup({ [DOWNLOAD('abc')]: () => new Response('gone', { status: 410 }) })
        await downloadRisuHub(deps, 'abc', { creator: 'u1', forceRedirect: true })
        expect(fake.of('alertTOS')).toEqual([])
        expect(fake.of('setAlert')).toEqual([])
    })
    it('JSON 응답: 카드와 허브 그림을 받아 hub 모드로 가져오고, risuRealmImportId 를 남긴다', async () => {
        const { fake, requests, db, deps, selectedCharID } = setup({
            [DOWNLOAD('abc')]: () => new Response(v3Card, { headers: { 'content-type': 'application/json' } }),
            'https://sv.risuai.xyz/resource/img-res': () => new Response(new Uint8Array([5, 6])),
        })
        await downloadRisuHub(deps, 'abc', { creator: 'u1' })
        expect(requests.map(r => r.url)).toEqual([DOWNLOAD('abc'), 'https://sv.risuai.xyz/resource/img-res'])
        expect(db.characters).toHaveLength(1)
        expect(db.characters[0]).toMatchObject({ name: 'Hubby', firstMessage: 'hello', imported: true, extentions: { risuRealmImportId: 'abc' } })
        expect(db.characterOrder).toHaveLength(1)
        expect(fake.of('alertNormal')).toEqual([[lang.importedCharacter]])
        // goCharacterOnImport 가 꺼져 있으면 선택하지 않고 알림도 지우지 않는다
        expect(selectedCharID.history).toEqual([])
        expect(fake.of('setAlert')).toEqual([[{ type: 'wait', msg: 'Downloading...' }]])
    })
    it('JSON 응답: goCharacterOnImport 이거나 forceRedirect 이면 가져온 캐릭터를 고르고 알림을 지운다', async () => {
        const routes = {
            [DOWNLOAD('abc')]: () => new Response(v3Card),
            'https://sv.risuai.xyz/resource/img-res': () => new Response(new Uint8Array([5, 6])),
        }
        const go = setup(routes, { db: { goCharacterOnImport: true } })
        await downloadRisuHub(go.deps, 'abc', { creator: 'u1' })
        expect(go.selectedCharID.get()).toBe(0)
        expect(go.fake.of('setAlert')[1]).toEqual([{ type: 'none', msg: '' }])

        const forced = setup(routes)
        await downloadRisuHub(forced.deps, 'abc', { creator: 'u1', forceRedirect: true })
        expect(forced.selectedCharID.get()).toBe(0)
        expect(forced.fake.of('setAlert')).toEqual([[{ type: 'none', msg: '' }]])
    })
    it('허브 그림을 받지 못하면 "Error while importing" 을 알리고 오류는 로그로 남긴다', async () => {
        const { fake, db, deps, errors } = setup({ [DOWNLOAD('abc')]: () => new Response(v3Card) })
        await downloadRisuHub(deps, 'abc', { creator: 'u1' })
        expect(db.characters).toEqual([])
        expect(fake.of('alertError')).toEqual([['Error while importing']])
        expect(errors).toHaveLength(1)
    })
    it('PNG 응답: 그림 속 카드를 가져와 DB 끝에 넣는다(goCharacterOnImport 가 켜져 있으면 고른다)', async () => {
        const { deps: exportDeps } = createCardExportDeps()
        const writer = new MemoryByteWriter()
        await exportCharacterCard(makeChar({ name: 'FromPng', firstMessage: 'png hi', image: 'img' }), 'png', { writer, spec: 'v3' }, exportDeps)
        const png = writer.bytes
        const { fake, db, deps, selectedCharID } = setup(
            { [DOWNLOAD('abc')]: () => new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } }) },
            { db: { goCharacterOnImport: true } },
        )
        await downloadRisuHub(deps, 'abc', { creator: 'u1' })
        expect(fake.of('alertError')).toEqual([])
        expect(db.characters.map(c => c.name)).toEqual(['FromPng'])
        expect(fake.of('alertNormal')).toEqual([[lang.importedCharacter]])
        expect(selectedCharID.get()).toBe(0)
    })
    it('charx 응답(application/charx, application/zip): 가져와 DB 끝에 넣는다', async () => {
        const { deps: exportDeps } = createCardExportDeps()
        const writer = new MemoryByteWriter()
        await exportCharacterCard(makeChar({ name: 'FromCharx', firstMessage: 'x hi', image: 'img' }), 'charx', { writer, spec: 'v3' }, exportDeps)
        for (const type of ['application/charx', 'application/zip']) {
            const { fake, db, deps } = setup({ [DOWNLOAD('abc')]: () => new Response(new Uint8Array(writer.bytes), { headers: { 'content-type': type } }) })
            await downloadRisuHub(deps, 'abc', { creator: 'u1' })
            expect(fake.of('alertError')).toEqual([])
            expect(db.characters.map(c => c.name)).toEqual(['FromCharx'])
        }
    })
})

import { describe, expect, it } from 'vitest'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { AppendableBuffer } from '../../shared/png/appendableBuffer'
import { PngChunk } from '../../shared/png/chunk'
import { createFakeDialog, makeChar } from '../characters/characters.testkit'
import { shareRisuHub2 } from './hubShare'
import { createCardExportDeps } from './realm.testkit'

// 기대값은 reference/src/ts/characterCards.ts:1737-1806 에서 읽었다(testMode 가 참이라 허브 올리기 페이지만 열고 끝난다).
function setup() {
    const fake = createFakeDialog()
    const opened: string[] = []
    const { deps: card } = createCardExportDeps()
    return { fake, opened, deps: { dialog: fake.dialog, urlOpener: { openURL: (u: string) => { opened.push(u) } }, card } }
}

async function readCard(url: string) {
    const prefix = 'https://realm.risuai.net/hub/realm/upload#filedata='
    expect(url.startsWith(prefix)).toBe(true)
    const [b64, name] = decodeURIComponent(url.slice(prefix.length)).split('&')
    expect(name).toBe('rt.png')
    const png = new Uint8Array(BrowserBuffer.from(b64, 'base64'))
    let chara = ''
    for await (const c of PngChunk.readGenerator(png)) {
        if (!c || c instanceof AppendableBuffer) continue
        if (c.key === 'chara') chara = c.value
    }
    return JSON.parse(BrowserBuffer.from(chara, 'base64').toString('utf-8'))
}

describe('shareRisuHub2', () => {
    it('카드를 v2 PNG 로 만들어 허브 올리기 페이지 주소의 filedata 로 열고 올리는 중 알림을 띄운다', async () => {
        const { fake, opened, deps } = setup()
        const char = makeChar({ name: 'Up', image: 'img' })
        await shareRisuHub2(deps, char, { nsfw: false, tag: 'a,b', license: 'CC0', anon: false, update: false })
        expect(fake.of('alertWait')).toEqual([['Uploading...']])
        expect(opened).toHaveLength(1)
        const card = await readCard(opened[0])
        expect(card.spec).toBe('chara_card_v2')
        expect(card.data.name).toBe('Up')
        expect(card.data.tags).toEqual(['a', 'b'])
        expect(card.data.extensions.risuai.license).toBe('CC0')
        // 받은 캐릭터는 바뀌지 않는다
        expect(char.license).toBeUndefined()
        expect(char.tags).toEqual([])
    })
    it('nsfw 이면 태그에 nsfw 를 더하고, 빈 태그와 겹친 태그는 뺀다', async () => {
        const { opened, deps } = setup()
        await shareRisuHub2(deps, makeChar({ image: 'img' }), { nsfw: true, tag: 'x,,x,nsfw,y', license: '', anon: true, update: true })
        const card = await readCard(opened[0])
        expect(card.data.tags).toEqual(['x', 'nsfw', 'y'])
    })
    it('카드 만들기가 실패하면 오류만 알리고 페이지를 열지 않는다', async () => {
        const { fake, opened, deps } = setup()
        deps.card.readImage = async () => { throw new Error('boom') }
        deps.card.getNoneImage = async () => { throw new Error('boom') }
        await shareRisuHub2(deps, makeChar({ image: 'img' }), { nsfw: false, tag: '', license: '', anon: false, update: false })
        expect(opened).toEqual([])
        expect(fake.of('alertError')).toHaveLength(1)
    })
})

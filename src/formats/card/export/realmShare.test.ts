import { describe, expect, it } from 'vitest'
import crc32 from 'crc/crc32'
import type { character } from '../../../domain/character'
import { AppendableBuffer } from '../../../shared/png/appendableBuffer'
import { PngChunk } from '../../../shared/png/chunk'
import type { CardProgressData } from '../common/interfaces'
import type { CardExportDeps } from './exportCharacterCard'
import { shareRealmCardData } from './realmShare'

function u32(n: number): number[] {
    return [(n / 0x1000000) % 0x100, (n / 0x10000) % 0x100, (n / 0x100) % 0x100, n % 0x100]
}
function chunk(type: string, data: Uint8Array): Uint8Array {
    const body = Buffer.concat([Buffer.from(type), data])
    return Buffer.concat([Buffer.from(u32(data.length)), body, Buffer.from(u32(crc32(body)))])
}
const PNG = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])),
    chunk('IDAT', Buffer.from([1, 2, 3, 4])),
    chunk('IEND', new Uint8Array(0)),
])

function makeChar(name: string): character {
    return {
        name, image: 'img', firstMessage: '', desc: '', notes: '', chats: [], chatFolders: [], chatPage: 0,
        viewScreen: 'none', bias: [], emotionImages: [], globalLore: [], chaId: 'c', sdData: [], customscript: [],
        triggerscript: [], utilityBot: false, exampleMessage: '', creatorNotes: '', systemPrompt: '',
        postHistoryInstructions: '', alternateGreetings: [], tags: [], creator: '', characterVersion: '',
        personality: '', scenario: '', firstMsgIndex: -1, replaceGlobalNote: '', additionalText: '',
    } as character
}

function makeDeps() {
    const progress: CardProgressData[] = []
    const deps: CardExportDeps = {
        readImage: async () => PNG,
        loadAsset: async () => PNG,
        reencodeImage: async (i) => i,
        compressImage: async (d) => d,
        reencodeJpeg: async (i) => i,
        getNoneImage: async () => PNG,
        set: (d) => { progress.push(d) },
        newId: () => 'id',
        sleep: async () => {},
        now: () => 5000,
        timeZone: () => 'UTC',
    }
    return { deps, progress }
}

describe('shareRealmCardData', () => {
    it('이름은 영문 숫자만 남기고 .png, v3 PNG 를 만들며 알림을 지운다', async () => {
        const { deps, progress } = makeDeps()
        const char = makeChar('My Char_01!')
        const res = await shareRealmCardData(char, deps)
        expect(new TextDecoder().decode(res.name)).toBe('MyChar01.png')
        const data = new Uint8Array(res.data)
        expect(Array.from(data.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        const keys: string[] = []
        let ccv3 = ''
        for await (const c of PngChunk.readGenerator(data)) {
            if (!c || c instanceof AppendableBuffer) continue
            keys.push(c.key)
            if (c.key === 'ccv3') ccv3 = c.value
        }
        expect(keys).toEqual(['ccv3'])
        const card = JSON.parse(Buffer.from(ccv3, 'base64').toString('utf-8'))
        expect(card.spec).toBe('chara_card_v3')
        expect(card.data.name).toBe('My Char_01!')
        expect(card.data.modification_date).toBe(5)
        expect(progress[progress.length - 1]).toEqual({ type: 'none', msg: '' })
        // 받은 캐릭터는 복사본으로 처리하므로 바뀌지 않는다
        expect(char.image).toBe('img')
        expect(char.loreExt).toBeUndefined()
    })

    it('영문 숫자가 하나도 없는 이름은 character', async () => {
        const { deps } = makeDeps()
        const res = await shareRealmCardData(makeChar('한글'), deps)
        expect(new TextDecoder().decode(res.name)).toBe('character.png')
    })
})

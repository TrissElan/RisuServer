import { describe, expect, it } from 'vitest'
import crc32 from 'crc/crc32'
import { AppendableBuffer } from '../../shared/png/appendableBuffer'
import { PngChunk } from '../../shared/png/chunk'
import type { CardProgressData } from '../card/common/interfaces'
import {
    exportUserPersonaPng,
    getPersonaExportFileName,
    importUserPersonaPng,
} from './personaPng'
import type { PersonaExportDeps, PersonaImportDeps } from './personaPng'

// 기대값은 reference/src/ts/persona.ts:54-141 을 읽고 손으로 적었다.
function u32(n: number): number[] {
    return [(n / 0x1000000) % 0x100, (n / 0x10000) % 0x100, (n / 0x100) % 0x100, n % 0x100]
}
function chunk(type: string, data: Uint8Array): Uint8Array {
    const body = Buffer.concat([Buffer.from(type), data])
    return Buffer.concat([Buffer.from(u32(data.length)), body, Buffer.from(u32(crc32(body)))])
}
function textChunk(key: string, value: string): Uint8Array {
    return chunk('tEXt', Buffer.concat([Buffer.from(key), Buffer.from([0]), Buffer.from(value)]))
}
function makePng(texts: Array<[string, string]> = []): Uint8Array {
    return new Uint8Array(Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])),
        ...texts.map(([k, v]) => textChunk(k, v)),
        chunk('IDAT', Buffer.from([1, 2, 3, 4])),
        chunk('IEND', new Uint8Array(0)),
    ]))
}
async function readTexts(data: Uint8Array) {
    const out: Array<{ key: string, value: string }> = []
    for await (const c of PngChunk.readGenerator(data)) {
        if (!c || c instanceof AppendableBuffer) continue
        out.push(c)
    }
    return out
}
const b64 = (s: string) => Buffer.from(s).toString('base64')

const BLANK = makePng([['Comment', 'blank']])

function makeExportDeps(files: Record<string, Uint8Array> = {}) {
    const progress: CardProgressData[] = []
    const sleeps: number[] = []
    const reencoded: Uint8Array[] = []
    const deps: PersonaExportDeps = {
        readImage: async (p) => files[p],
        reencodeImage: async (img) => { reencoded.push(img); return img },
        getBlankIcon: async () => BLANK,
        set: (d) => { progress.push(d) },
        sleep: async (ms) => { sleeps.push(ms) },
    }
    return { deps, progress, sleeps, reencoded }
}

function makeImportDeps() {
    const saved: Uint8Array[] = []
    const reencoded: Uint8Array[] = []
    const deps: PersonaImportDeps = {
        saveAsset: async (d) => { saved.push(d); return `saved-${saved.length}` },
        reencodeImage: async (img) => { reencoded.push(img); return Uint8Array.of(...img.slice(0, 3)) },
        newId: () => 'pid-1',
    }
    return { deps, saved, reencoded }
}

describe('getPersonaExportFileName', () => {
    it('<>:"/\\|?*.,  를 지우고 _export.png 를 붙인다', () => {
        expect(getPersonaExportFileName('A<b>:c"d/e\\f|g?h*i.j,k')).toBe('Abcdefghijk_export.png')
        expect(getPersonaExportFileName('한글 이름')).toBe('한글 이름_export.png')
    })
})

describe('exportUserPersonaPng', () => {
    it('사용자 이름이나 페르소나 프롬프트가 비면 오류이고 아무것도 읽지 않는다', async () => {
        const { deps, progress, sleeps } = makeExportDeps()
        const r1 = await exportUserPersonaPng({ username: '', personaPrompt: 'p', userNote: '', userIcon: '' }, deps)
        expect(r1).toEqual({ status: 'error', error: 'emptyUsernameOrPrompt', message: 'username or persona prompt is empty' })
        const r2 = await exportUserPersonaPng({ username: 'u', personaPrompt: '', userNote: '', userIcon: '' }, deps)
        expect(r2.status).toBe('error')
        expect(progress).toEqual([])
        expect(sleeps).toEqual([])
    })

    it('persona 청크에 name, personaPrompt, note 순서의 JSON 을 base64 로 넣는다', async () => {
        const icon = makePng([['Comment', 'keep'], ['persona', 'old']])
        const { deps } = makeExportDeps({ 'assets/icon.png': icon })
        const r = await exportUserPersonaPng({ username: 'Me', personaPrompt: '나는 나', userNote: 'memo', userIcon: 'assets/icon.png' }, deps)
        if (r.status !== 'exported') throw new Error('expected exported')
        expect(r.fileName).toBe('Me_export.png')
        const texts = await readTexts(r.data)
        // 기존 tEXt 는 모두 지워지고 persona 하나만 남는다(PngChunk.write 의 동작)
        expect(texts.map(t => t.key)).toEqual(['persona'])
        expect(texts[0].value).toBe(b64('{"name":"Me","personaPrompt":"나는 나","note":"memo"}'))
    })

    it('노트가 비어 있으면 빈 문자열로 들어가고, 없으면(undefined) 키가 빠진다', async () => {
        const { deps } = makeExportDeps({ i: makePng() })
        const a = await exportUserPersonaPng({ username: 'u', personaPrompt: 'p', userNote: '', userIcon: 'i' }, deps)
        if (a.status !== 'exported') throw new Error('x')
        expect((await readTexts(a.data))[0].value).toBe(b64('{"name":"u","personaPrompt":"p","note":""}'))
        const b = await exportUserPersonaPng({ username: 'u', personaPrompt: 'p', userNote: undefined as unknown as string, userIcon: 'i' }, deps)
        if (b.status !== 'exported') throw new Error('x')
        expect((await readTexts(b.data))[0].value).toBe(b64('{"name":"u","personaPrompt":"p"}'))
    })

    it('아이콘이 없으면 받은 빈 아이콘 바이트를 쓰고, 이미지 처리를 거친 뒤 청크를 넣는다', async () => {
        const { deps, reencoded } = makeExportDeps()
        const r = await exportUserPersonaPng({ username: 'u', personaPrompt: 'p', userNote: 'n', userIcon: '' }, deps)
        if (r.status !== 'exported') throw new Error('x')
        expect(reencoded).toEqual([BLANK])
        const texts = await readTexts(r.data)
        expect(texts.map(t => t.key)).toEqual(['persona'])
    })

    it('진행 표시와 대기는 원본 순서와 같다', async () => {
        const { deps, progress, sleeps } = makeExportDeps({ i: makePng() })
        await exportUserPersonaPng({ username: 'u', personaPrompt: 'p', userNote: 'n', userIcon: 'i' }, deps)
        expect(progress).toEqual([
            { type: 'wait', msg: 'Loading... (Writing Exif)' },
            { type: 'wait', msg: 'Loading... (Writing)' },
        ])
        expect(sleeps).toEqual([10, 10])
    })

    it('아이콘 경로가 없으면 오류를 던진다', async () => {
        const { deps } = makeExportDeps()
        await expect(exportUserPersonaPng({ username: 'u', personaPrompt: 'p', userNote: '', userIcon: 'missing' }, deps)).rejects.toThrow('Asset not found')
    })
})

describe('importUserPersonaPng', () => {
    it('내보낸 파일을 가져오면 이름, 프롬프트, 노트가 같고 아이콘은 저장한 에셋이다', async () => {
        const e = makeExportDeps({ i: makePng() })
        const out = await exportUserPersonaPng({ username: '왕복', personaPrompt: '프롬프트\n둘째 줄', userNote: '노트', userIcon: 'i' }, e.deps)
        if (out.status !== 'exported') throw new Error('x')
        const im = makeImportDeps()
        const r = await importUserPersonaPng(out.data, im.deps)
        if (r.status !== 'imported') throw new Error('expected imported: ' + JSON.stringify(r))
        expect(r.persona).toEqual({ name: '왕복', icon: 'saved-1', personaPrompt: '프롬프트\n둘째 줄', note: '노트', id: 'pid-1' })
        // 이미지 처리에는 읽은 파일 전체가 들어가고, 처리 결과가 저장된다
        expect(im.reencoded).toEqual([out.data])
        expect(im.saved).toEqual([Uint8Array.of(...out.data.slice(0, 3))])
        // 필드 순서
        expect(Object.keys(r.persona)).toEqual(['name', 'icon', 'personaPrompt', 'note', 'id'])
    })

    it('노트가 없는 카드는 note 가 undefined 다', async () => {
        const png = makePng([['persona', b64('{"name":"n","personaPrompt":"p"}')]])
        const r = await importUserPersonaPng(png, makeImportDeps().deps)
        if (r.status !== 'imported') throw new Error('x')
        expect(r.persona.note).toBeUndefined()
        expect(r.persona.name).toBe('n')
    })

    it('persona 청크가 없는 PNG 는 noData 이고 아무것도 저장하지 않는다', async () => {
        const im = makeImportDeps()
        const png = makePng([['chara', b64('{"name":"n","personaPrompt":"p"}')], ['Comment', 'x']])
        expect(await importUserPersonaPng(png, im.deps)).toEqual({ status: 'error', error: 'noData' })
        expect(await importUserPersonaPng(makePng(), im.deps)).toEqual({ status: 'error', error: 'noData' })
        expect(im.saved.length).toBe(0)
        expect(im.reencoded.length).toBe(0)
    })

    it('값이 빈 persona 청크도 noData 다', async () => {
        const png = makePng([['persona', '']])
        expect(await importUserPersonaPng(png, makeImportDeps().deps)).toEqual({ status: 'error', error: 'noData' })
    })

    it('name 이나 personaPrompt 가 없거나 비어 있으면 noData 이고 저장하지 않는다', async () => {
        for (const card of [
            '{"personaPrompt":"p"}',
            '{"name":"n"}',
            '{"name":"","personaPrompt":"p"}',
            '{"name":"n","personaPrompt":""}',
            '{}',
        ]) {
            const im = makeImportDeps()
            const r = await importUserPersonaPng(makePng([['persona', b64(card)]]), im.deps)
            expect(r).toEqual({ status: 'error', error: 'noData' })
            expect(im.saved.length).toBe(0)
        }
    })

    it('JSON 이 깨진 청크는 exception 이다', async () => {
        const r = await importUserPersonaPng(makePng([['persona', b64('not json')]]), makeImportDeps().deps)
        expect(r.status).toBe('error')
        if (r.status === 'error') {
            expect(r.error).toBe('exception')
            expect((r as { cause: unknown }).cause).toBeInstanceOf(SyntaxError)
        }
    })

    it('이미지 처리나 저장이 던지면 exception 이다', async () => {
        const png = makePng([['persona', b64('{"name":"n","personaPrompt":"p"}')]])
        const boom = new Error('boom')
        const r = await importUserPersonaPng(png, {
            saveAsset: async () => 'x',
            reencodeImage: async () => { throw boom },
            newId: () => 'i',
        })
        expect(r).toEqual({ status: 'error', error: 'exception', cause: boom })
    })

    it('persona 청크가 여러 개이면 처음 것을 쓴다', async () => {
        const png = makePng([
            ['persona', b64('{"name":"first","personaPrompt":"p"}')],
            ['persona', b64('{"name":"second","personaPrompt":"p"}')],
        ])
        const r = await importUserPersonaPng(png, makeImportDeps().deps)
        if (r.status !== 'imported') throw new Error('x')
        expect(r.persona.name).toBe('first')
    })
})

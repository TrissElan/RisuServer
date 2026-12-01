import { describe, expect, it } from 'vitest'
import { makeChar, makeDb, makeGroup } from './characters.testkit'
import { changeCharImage, dumpCharImage, selectCharImg } from './charIcon'

// 기대값은 reference/src/ts/characters.ts:88-157 에서 읽었다.
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
function chunk(type: string, data: number[]) {
    const len = data.length
    return [(len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...new TextEncoder().encode(type), ...data, 0, 0, 0, 0]
}
function text(key: string, value: string) {
    return chunk('tEXt', [...new TextEncoder().encode(key), 0, ...new TextEncoder().encode(value)])
}
function png(...texts: number[][]) {
    return new Uint8Array([...SIGNATURE, ...chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]), ...texts.flat(), ...chunk('IEND', [])])
}

function makeSelectDeps(db: ReturnType<typeof makeDb>) {
    const saved: Uint8Array[] = []
    const errors: unknown[] = []
    return {
        saved,
        errors,
        deps: {
            db,
            assets: { saveAsset: async (d: Uint8Array) => { saved.push(d); return 'assets/new.png' } },
            logger: { error: (...a: unknown[]) => { errors.push(a) } },
        },
    }
}

describe('dumpCharImage', () => {
    it('대표 그림을 iconx 에셋으로 넣고 비운다', () => {
        const c = makeChar({ image: 'assets/a.png' })
        const db = makeDb({ characters: [c] })
        dumpCharImage(db, 0)
        expect(c.image).toBe('')
        expect(c.ccAssets).toEqual([{ type: 'icon', name: 'iconx', uri: 'assets/a.png', ext: 'png' }])
    })
    it('그림이 없으면 아무것도 하지 않는다', () => {
        const c = makeChar({ image: '' })
        dumpCharImage(makeDb({ characters: [c] }), 0)
        expect(c.ccAssets).toBeUndefined()
    })
})

describe('changeCharImage', () => {
    it('고른 에셋을 대표 그림으로 쓰고 지금 그림은 에셋 끝에 넣는다', () => {
        const x = { type: 'icon', name: 'x', uri: 'X', ext: 'png' }
        const y = { type: 'icon', name: 'y', uri: 'Y', ext: 'png' }
        const c = makeChar({ image: 'A', ccAssets: [x, y] })
        changeCharImage(makeDb({ characters: [c] }), 0, 1)
        expect(c.image).toBe('Y')
        expect(c.ccAssets).toEqual([x, { type: 'icon', name: 'iconx', uri: 'A', ext: 'png' }])
    })
    it('지금 그림이 없으면 고른 에셋만 빠진다', () => {
        const x = { type: 'icon', name: 'x', uri: 'X', ext: 'png' }
        const c = makeChar({ image: '', ccAssets: [x] })
        changeCharImage(makeDb({ characters: [c] }), 0, 0)
        expect(c.image).toBe('X')
        expect(c.ccAssets).toEqual([])
    })
})

describe('selectCharImg', () => {
    it('고르지 않으면 아무것도 하지 않는다', async () => {
        const c = makeChar({ image: 'old' })
        const { deps, saved } = makeSelectDeps(makeDb({ characters: [c] }))
        await selectCharImg(deps, 0, null)
        expect(saved).toEqual([])
        expect(c.image).toBe('old')
    })
    it('PNG 이면 허용한 글 조각만 extentions.pngExif 에 넣고, 새 그림을 저장하며 옛 그림은 에셋으로 보낸다', async () => {
        const c = makeChar({ image: 'old.png' })
        const { deps, saved } = makeSelectDeps(makeDb({ characters: [c] }))
        const data = png(text('parameters', 'p1'), text('Other', 'no'), text('Comment', 'x'.repeat(20_001)), text('Title', 't'))
        await selectCharImg(deps, 0, { name: 'a.png', data })
        expect(c.extentions).toEqual({ pngExif: { parameters: 'p1', Title: 't' } })
        expect(saved).toEqual([data])
        expect(c.image).toBe('assets/new.png')
        expect(c.ccAssets).toEqual([{ type: 'icon', name: 'iconx', uri: 'old.png', ext: 'png' }])
    })
    it('PNG 가 아니거나 그룹이면 글 조각을 읽지 않는다', async () => {
        const c = makeChar()
        const g = makeGroup()
        const { deps } = makeSelectDeps(makeDb({ characters: [c, g] }))
        await selectCharImg(deps, 0, { name: 'a.jpg', data: new Uint8Array([0xff, 0xd8, 0, 0xff, 0xd9]) })
        await selectCharImg(deps, 1, { name: 'a.png', data: png(text('parameters', 'p')) })
        expect(c.extentions).toBeUndefined()
        expect((g as { extentions?: unknown }).extentions).toBeUndefined()
        expect(g.image).toBe('assets/new.png')
    })
})

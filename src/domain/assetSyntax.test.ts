import { describe, expect, it } from 'vitest'
import { createAssetRegex } from './assetSyntax'

describe('createAssetRegex', () => {
    it('원본과 같은 source, flags', () => {
        const r = createAssetRegex()
        expect(r.source).toBe('{{(raw|path|img|image|video|audio|bgm|bg|emotion|asset|video-img|source)::(.+?)}}')
        expect(r.flags).toBe('gms')
    })
    it('호출마다 새 객체이고 lastIndex 는 0', () => {
        const a = createAssetRegex()
        const b = createAssetRegex()
        expect(a).not.toBe(b)
        expect(a.lastIndex).toBe(0)
        expect(b.lastIndex).toBe(0)
    })
    it('matchAll 결과', () => {
        const text = '{{img::a.png}} {{emotion::happy}}{{unknown::x}}{{video-img::v}}{{image::i}}{{bg::b}}{{raw::a\nb}}'
        const got = [...text.matchAll(createAssetRegex())].map((m) => [m[0], m[1], m[2], m.index])
        expect(got).toEqual([
            ['{{img::a.png}}', 'img', 'a.png', 0],
            ['{{emotion::happy}}', 'emotion', 'happy', 15],
            ['{{video-img::v}}', 'video-img', 'v', 47],
            ['{{image::i}}', 'image', 'i', 63],
            ['{{bg::b}}', 'bg', 'b', 75],
            ['{{raw::a\nb}}', 'raw', 'a\nb', 84],
        ])
    })
})

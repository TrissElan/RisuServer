import { describe, expect, it } from 'vitest'
import { getCharImage } from './charImage'

// 기대값은 reference/src/ts/characters.ts:54-86 에서 읽었다.
const getFileSrc = async (loc: string) => `/src/${loc}`
const make = (hideAllImages: boolean) => ({ db: { hideAllImages }, getFileSrc })

describe('getCharImage', () => {
    it('hideAllImages 이면 plain 은 /none.webp, 나머지는 빈 문자열', async () => {
        expect(await getCharImage(make(true), 'assets/a.png', 'plain')).toBe('/none.webp')
        expect(await getCharImage(make(true), 'assets/a.png', 'css')).toBe('')
        expect(await getCharImage(make(true), '', 'contain')).toBe('')
    })
    it('그림이 없으면 css 는 빈 문자열, 나머지는 null', async () => {
        expect(await getCharImage(make(false), '', 'css')).toBe('')
        expect(await getCharImage(make(false), '', 'plain')).toBeNull()
        expect(await getCharImage(make(false), undefined as never, 'lgcss')).toBeNull()
    })
    it('종류마다 원본의 글을 만든다', async () => {
        const d = make(false)
        expect(await getCharImage(d, 'a.png', 'plain')).toBe('/src/a.png')
        expect(await getCharImage(d, 'a.png', 'css')).toBe('background: url("/src/a.png");background-size: cover;')
        expect(await getCharImage(d, 'a.png', 'lgcss')).toBe('background: url("/src/a.png");background-size: cover;height: 10.66rem;')
        expect(await getCharImage(d, 'a.png', 'contain')).toBe('background: url("/src/a.png");background-size: contain;background-repeat: no-repeat;background-position: center;')
    })
})

import { describe, it, expect, vi } from 'vitest'
import { pickHashRand } from '../../shared/random'
import { createAssetResolver, getDistance } from './assets'
import type { RenderContext, RenderSettings } from './types'

type Over = Partial<Omit<RenderContext, 'settings'>> & { settings?: Partial<RenderSettings> }

function makeCtx(over: Over = {}): RenderContext {
    const { settings, ...rest } = over
    return {
        settings: { assetMaxDifference: 2, ...settings } as RenderSettings,
        strings: { error: 'Error', cot: 'COT', toolCalled: 'x' },
        clientInfo: { screenWidth: 1, screenHeight: 1, language: 'en-US', timeZone: 'UTC' },
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        parseCbs: (t) => t,
        findCharacterById: () => { throw new Error('unused') },
        currentCharacter: { image: '' } as RenderContext['currentCharacter'],
        getUserIcon: () => '',
        getModuleAssets: () => [],
        getFileSrc: async (p) => 'SRC:' + p,
        inlays: { get: async () => null, createUrl: () => '' },
        runDisplayScripts: async (_c, d) => ({ data: d }),
        ...rest,
    }
}

const baseChar = () => ({
    type: 'character',
    chaId: 'c1',
    additionalAssets: [
        ['Foo', 'foo.png', 'png'],
        ['Clip', 'clip.mp4', 'mp4'],
        ['Song', 'song.mp3', 'mp3'],
    ],
    emotionImages: [['Happy', 'happy.png']],
}) as never

// 기대값은 원본 reference/src/ts/parser/parser.svelte.ts:486-633 을 따라가 손으로 구했다.
describe('getDistance (원본 636-655)', () => {
    it.each([
        ['kitten', 'sitting', 3],
        ['', 'abc', 3],
        ['abc', '', 3],
        ['', '', 0],
        ['same', 'same', 0],
        ['flaw', 'lawn', 2],
        ['a', 'b', 1],
    ])('%s / %s = %i', (a, b, d) => {
        expect(getDistance(a as string, b as string)).toBe(d)
    })
})

describe('parseAdditionalAssets: 종류별 출력 (원본 557-584)', () => {
    const run = async (tag: string, mode: 'normal' | 'back' = 'normal', settings: Partial<RenderSettings> = {}) =>
        createAssetResolver().parseAdditionalAssets(makeCtx({ settings }), tag, baseChar(), mode, { ch: 0 })

    it('img (562)', async () => {
        expect(await run('{{img::foo}}')).toBe('<img src="SRC:foo.png" alt="SRC:foo.png" style=" "/>')
    })
    it('image (564)', async () => {
        expect(await run('{{image::foo}}')).toBe('<div class="risu-inlay-image"><img src="SRC:foo.png" alt="SRC:foo.png" style=""/></div>\n')
    })
    it('raw, path (559-560)', async () => {
        expect(await run('{{raw::foo}}|{{path::foo}}')).toBe('SRC:foo.png|SRC:foo.png')
    })
    it('video (566)', async () => {
        expect(await run('{{video::clip}}')).toBe('<video controls autoplay loop><source src="SRC:clip.mp4" type="video/mp4"></video>\n')
    })
    it('video-img (568)', async () => {
        expect(await run('{{video-img::clip}}')).toBe('<video autoplay muted loop><source src="SRC:clip.mp4" type="video/mp4"></video>\n')
    })
    it('audio (570)', async () => {
        expect(await run('{{audio::song}}')).toBe('<audio controls autoplay loop><source src="SRC:song.mp3" type="audio/mpeg"></audio>\n')
    })
    it('bg: back 모드만 배경 div, normal 은 빈 글 (572-575)', async () => {
        expect(await run('{{bg::foo}}', 'back')).toBe('<div style="width:100%;height:100%;background: linear-gradient(rgba(0, 0, 0, 0.8), rgba(0, 0, 0, 0.8)),url(SRC:foo.png); background-size: cover;"></div>')
        expect(await run('{{bg::foo}}', 'normal')).toBe('')
    })
    it('asset: 영상 확장자면 video, 아니면 img (576-581)', async () => {
        expect(await run('{{asset::clip}}')).toBe('<video autoplay muted loop><source src="SRC:clip.mp4" type="video/mp4"></video>\n')
        expect(await run('{{asset::foo}}')).toBe('<img src="SRC:foo.png" alt="SRC:foo.png" style=" "/>\n')
    })
    it('bgm (583)', async () => {
        expect(await run('{{bgm::song}}')).toBe('<div risu-ctrl="bgm___auto___SRC:song.mp3" style="display:none;"></div>\n')
    })
    it('emotion (508-515)', async () => {
        expect(await run('{{emotion::happy}}')).toBe('<img src="SRC:happy.png" alt="SRC:happy.png" style=" "/>')
        expect(await run('{{emotion::none}}')).toBe('')
    })
    it('대소문자는 이름을 소문자로 만들어 찾는다 (500, 416)', async () => {
        expect(await run('{{raw::FOO}}')).toBe('SRC:foo.png')
    })
    it('에셋 표기가 아닌 글은 그대로, 여러 개는 각각 바꾼다', async () => {
        expect(await run('a {{raw::foo}} b {{raw::song}} c')).toBe('a SRC:foo.png b SRC:song.mp3 c')
    })
})

describe('parseAdditionalAssets: assetWidth (원본 487)', () => {
    const run = async (assetWidth: number | undefined) =>
        createAssetResolver().parseAdditionalAssets(makeCtx({ settings: { assetWidth } as never }), '{{img::foo}}', baseChar(), 'normal', { ch: 0 })

    it('양수면 max-width 를 붙인다', async () => {
        expect(await run(5)).toBe('<img src="SRC:foo.png" alt="SRC:foo.png" style="max-width:5rem; "/>')
    })
    it('0 도 붙인다 (|| === 0)', async () => {
        expect(await run(0)).toBe('<img src="SRC:foo.png" alt="SRC:foo.png" style="max-width:0rem; "/>')
    })
    it('-1 이면 붙이지 않는다', async () => {
        expect(await run(-1)).toBe('<img src="SRC:foo.png" alt="SRC:foo.png" style=" "/>')
    })
    it('없으면 붙이지 않는다', async () => {
        expect(await run(undefined)).toBe('<img src="SRC:foo.png" alt="SRC:foo.png" style=" "/>')
    })
})

describe('parseAdditionalAssets: source (원본 517-527, 588-598)', () => {
    it('source::char, source::user 는 현재 캐릭터 그림과 사용자 아이콘으로 바뀐다', async () => {
        const ctx = makeCtx({ currentCharacter: { image: 'cimg.png' } as never, getUserIcon: () => 'u.png' })
        expect(await createAssetResolver().parseAdditionalAssets(ctx, '{{source::char}}|{{source::user}}', baseChar(), 'normal', { ch: 0 })).toBe('SRC:cimg.png|SRC:u.png')
    })
    it('그림이 없으면 빈 글', async () => {
        const ctx = makeCtx()
        expect(await createAssetResolver().parseAdditionalAssets(ctx, '[{{source::char}}|{{source::user}}]', baseChar(), 'normal', { ch: 0 })).toBe('[|]')
    })
    it('source::그 밖의 이름은 결국 빈 글 (switch 에 case 가 없다)', async () => {
        const ctx = makeCtx({ currentCharacter: { image: 'cimg.png' } as never })
        expect(await createAssetResolver().parseAdditionalAssets(ctx, '{{source::foo}}', baseChar(), 'normal', { ch: 0 })).toBe('')
    })
    it('source 가 없으면 현재 캐릭터를 읽지 않는다', async () => {
        const getFileSrc = vi.fn(async (p: string) => p)
        const ctx = makeCtx({ currentCharacter: { image: 'cimg.png' } as never, getFileSrc })
        await createAssetResolver().parseAdditionalAssets(ctx, '{{raw::foo}}', baseChar(), 'normal', { ch: 0 })
        expect(getFileSrc).not.toHaveBeenCalledWith('cimg.png')
    })
})

describe('parseAdditionalAssets: 비슷한 이름 찾기 (원본 531-543, 603-633)', () => {
    it('거리가 assetMaxDifference 이하면 가장 가까운 것을 쓴다', async () => {
        const r = createAssetResolver()
        expect(await r.parseAdditionalAssets(makeCtx(), '{{raw::fo0}}', baseChar(), 'normal', { ch: 0 })).toBe('SRC:foo.png')
    })
    it('더 크면 빈 글 (623-625)', async () => {
        const r = createAssetResolver()
        expect(await r.parseAdditionalAssets(makeCtx(), '{{raw::zzzzzz}}', baseChar(), 'normal', { ch: 0 })).toBe('')
    })
    it('assetMaxDifference 0 이면 정확히 같은 정리된 이름만', async () => {
        const r = createAssetResolver()
        const ctx = makeCtx({ settings: { assetMaxDifference: 0 } })
        expect(await r.parseAdditionalAssets(ctx, '{{raw::fo0}}', baseChar(), 'normal', { ch: 0 })).toBe('')
        expect(await r.parseAdditionalAssets(ctx, '{{raw::foo.png}}', baseChar(), 'normal', { ch: 0 })).toBe('SRC:foo.png')
    })
    it('확장자와 _ 공백 - . 를 지운 이름끼리 비교한다 (657-666)', async () => {
        const char = { type: 'character', chaId: 'c', emotionImages: [], additionalAssets: [['a_b c', 'x.png', 'png']] } as never
        const ctx = makeCtx({ settings: { assetMaxDifference: 0 } })
        expect(await createAssetResolver().parseAdditionalAssets(ctx, '{{raw::a-b-c.webp}}', char, 'normal', { ch: 0 })).toBe('SRC:x.png')
    })
    it('찾은 결과로 캐시 항목(closest 키)을 덮어쓴다: 여러 경로가 첫 경로 하나로 줄어든다 (627-632)', async () => {
        const char = { type: 'character', chaId: 'cid', emotionImages: [], additionalAssets: [['Multi', 'm0.png', 'png'], ['Multi', 'm1.png', 'png']] } as never
        // 캐시를 덮어쓰지 않았다면 해시가 m1 을 고르는 chatID 를 찾는다
        let chatID = 0
        while (Math.floor(pickHashRand(chatID, 'cid' + chatID) * 2) !== 1) chatID++
        const r = createAssetResolver()
        expect(await r.parseAdditionalAssets(makeCtx(), '{{raw::multi}}', char, 'normal', { ch: chatID })).toBe('SRC:m1.png')
        expect(await r.parseAdditionalAssets(makeCtx(), '{{raw::mult}}', char, 'normal', { ch: chatID })).toBe('SRC:m0.png')
        expect(await r.parseAdditionalAssets(makeCtx(), '{{raw::multi}}', char, 'normal', { ch: chatID })).toBe('SRC:m0.png')
    })
    it('legacyMediaFindings 면 못 찾은 이름은 비슷한 것을 찾지 않고 빈 글 (532-534)', async () => {
        const ctx = makeCtx({ settings: { legacyMediaFindings: true } })
        expect(await createAssetResolver().parseAdditionalAssets(ctx, '{{raw::fo0}}', baseChar(), 'normal', { ch: 0 })).toBe('')
    })
    it('additionalAssets 가 없는 캐릭터는 null (604)', async () => {
        const char = { type: 'simple', chaId: 'c', customscript: [] } as never
        expect(await createAssetResolver().parseAdditionalAssets(makeCtx(), '{{raw::foo}}', char, 'normal', { ch: 0 })).toBe('')
    })
    it('simple 캐릭터는 캐시를 새로 만들지 않고 additionalAssets 로 비슷한 이름을 찾는다 (489, 603)', async () => {
        const getModuleAssets = vi.fn(() => [] as [string, string, string][])
        const char = { type: 'simple', chaId: 'c', customscript: [], additionalAssets: [['Foo', 'foo.png', 'png']] } as never
        const out = await createAssetResolver().parseAdditionalAssets(makeCtx({ getModuleAssets }), '{{raw::foo}}', char, 'normal', { ch: 0 })
        expect(out).toBe('SRC:foo.png')
        expect(getModuleAssets).not.toHaveBeenCalled()
    })
})

describe('parseAdditionalAssets: 같은 이름 여러 경로 (원본 545-554)', () => {
    const char = () => ({
        type: 'character', chaId: 'cid', emotionImages: [],
        additionalAssets: [['Multi', 'm0.png', 'png'], ['Multi', 'm1.png', 'png'], ['Multi', 'm2.png', 'png'], ['Other', 'o0.png', 'png'], ['Other', 'o1.png', 'png']],
    }) as never

    it('pickHashRand(chatID, chaId + chatID) 로 고른 경로를 쓰고, 한 번 구한 값을 모든 에셋에 쓴다', async () => {
        const chatID = 7
        const cx = pickHashRand(chatID, 'cid' + chatID)
        const out = await createAssetResolver().parseAdditionalAssets(makeCtx(), '{{raw::multi}}|{{raw::other}}', char(), 'normal', { ch: chatID })
        expect(out).toBe(`SRC:m${Math.floor(cx * 3)}.png|SRC:o${Math.floor(cx * 2)}.png`)
    })
    it('chaId 가 비면 global 을 쓴다 (550)', async () => {
        const c = { ...(char() as object), chaId: '' } as never
        const chatID = 3
        const cx = pickHashRand(chatID, 'global' + chatID)
        const out = await createAssetResolver().parseAdditionalAssets(makeCtx(), '{{raw::multi}}', c, 'normal', { ch: chatID })
        expect(out).toBe(`SRC:m${Math.floor(cx * 3)}.png`)
    })
    it('확장자가 다른 같은 이름은 합치지 않는다 (421)', async () => {
        const c = { type: 'character', chaId: 'c', emotionImages: [], additionalAssets: [['a', 'a.png', 'png'], ['a', 'a.gif', 'gif']] } as never
        expect(await createAssetResolver().parseAdditionalAssets(makeCtx(), '{{raw::a}}', c, 'normal', { ch: 0 })).toBe('SRC:a.png')
    })
})

describe('parseAdditionalAssets: hideAllImages (원본 504-506)', () => {
    it('이미지 계열은 빈 글, 영상 음성 bgm 은 둔다', async () => {
        const ctx = makeCtx({ settings: { hideAllImages: true } })
        const r = createAssetResolver()
        const imgs = '{{img::foo}}{{image::foo}}{{emotion::happy}}{{asset::foo}}{{bg::foo}}{{raw::foo}}{{path::foo}}'
        expect(await r.parseAdditionalAssets(ctx, imgs, baseChar(), 'back', { ch: 0 })).toBe('')
        expect(await r.parseAdditionalAssets(ctx, '{{audio::song}}', baseChar(), 'normal', { ch: 0 })).toContain('<audio')
        expect(await r.parseAdditionalAssets(ctx, '{{video::clip}}', baseChar(), 'normal', { ch: 0 })).toContain('<video')
        expect(await r.parseAdditionalAssets(ctx, '{{bgm::song}}', baseChar(), 'normal', { ch: 0 })).toContain('risu-ctrl')
    })
})

describe('parseAdditionalAssets: 캐시 (원본 435-465, 489-491)', () => {
    it('같은 경로는 getFileSrc 를 한 번만 부른다', async () => {
        const getFileSrc = vi.fn(async (p: string) => 'S:' + p)
        const ctx = makeCtx({ getFileSrc })
        const r = createAssetResolver()
        await r.parseAdditionalAssets(ctx, '{{raw::foo}}', baseChar(), 'normal', { ch: 0 })
        await r.parseAdditionalAssets(ctx, '{{raw::foo}}', baseChar(), 'normal', { ch: 0 })
        expect(getFileSrc).toHaveBeenCalledTimes(1)
    })
    it('빈 값은 캐시에서 꺼내 쓰지 않아 다시 부른다 (439)', async () => {
        const getFileSrc = vi.fn(async () => '')
        const ctx = makeCtx({ getFileSrc })
        const r = createAssetResolver()
        await r.parseAdditionalAssets(ctx, '{{raw::foo}}', baseChar(), 'normal', { ch: 0 })
        await r.parseAdditionalAssets(ctx, '{{raw::foo}}', baseChar(), 'normal', { ch: 0 })
        expect(getFileSrc).toHaveBeenCalledTimes(2)
    })
    it('character 이고 캐시가 비어 있으면 처음 한 번 캐릭터와 모듈 에셋으로 만든다 (489-491)', async () => {
        const getModuleAssets = vi.fn(() => [['ModAsset', 'mod.png', 'png']] as [string, string, string][])
        const ctx = makeCtx({ getModuleAssets })
        const r = createAssetResolver()
        expect(await r.parseAdditionalAssets(ctx, '{{raw::modasset}}{{raw::foo}}', baseChar(), 'normal', { ch: 0 })).toBe('SRC:mod.pngSRC:foo.png')
        await r.parseAdditionalAssets(ctx, '{{raw::foo}}', baseChar(), 'normal', { ch: 0 })
        expect(getModuleAssets).toHaveBeenCalledTimes(1)
    })
    it('resetAssetsCache 로 채우면 캐릭터에서 다시 만들지 않는다', async () => {
        const r = createAssetResolver()
        r.resetAssetsCache('en-US', [['Zed', 'z.png', 'png']], [['Sad', 's.png']], [])
        const char = { type: 'character', chaId: 'c', additionalAssets: [], emotionImages: [] } as never
        expect(await r.parseAdditionalAssets(makeCtx(), '{{raw::zed}}{{emotion::sad}}', char, 'normal', { ch: 0 })).toBe('SRC:z.png' + '<img src="SRC:s.png" alt="SRC:s.png" style=" "/>')
    })
    it('resetAssetsCache: 같은 이름이 확장자가 다르면 먼저 온 쪽만 쌓는다 (421)', async () => {
        const r = createAssetResolver()
        r.resetAssetsCache('en-US', [['a', '1.png', 'png']], [], [['a', '2.gif', 'gif'], ['A', '3.png', 'png']])
        const char = { type: 'character', chaId: 'c', additionalAssets: [], emotionImages: [] } as never
        const out = await r.parseAdditionalAssets(makeCtx(), '{{raw::a}}', char, 'normal', { ch: 0 })
        // 경로 둘(1.png, 3.png)이라 해시로 고른다
        const cx = pickHashRand(0, 'c0')
        expect(out).toBe(['SRC:1.png', 'SRC:3.png'][Math.floor(cx * 2)])
    })
    it('키는 브라우저 언어로 소문자로 만든다 (416)', async () => {
        const r = createAssetResolver()
        r.resetAssetsCache('tr', [['I', 'i.png', 'png']], [], [])
        const char = { type: 'character', chaId: 'c', additionalAssets: [], emotionImages: [] } as never
        const ctx = makeCtx({ clientInfo: { screenWidth: 1, screenHeight: 1, language: 'tr', timeZone: 'UTC' } })
        // tr 에서 'I' 의 소문자는 점 없는 ı 이고, 요청 이름도 같은 규칙으로 소문자가 된다
        expect(await r.parseAdditionalAssets(ctx, '{{raw::I}}', char, 'normal', { ch: 0 })).toBe('SRC:i.png')
    })
})

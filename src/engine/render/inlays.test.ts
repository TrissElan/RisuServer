import { describe, it, expect, vi } from 'vitest'
import { createInlayRenderer } from './inlays'
import type { RenderInlayAsset, RenderSettings } from './types'

function make(assets: Record<string, RenderInlayAsset | null>, settings: Partial<RenderSettings> = {}) {
    const createUrl = vi.fn((id: string) => `blob:${id}`)
    const get = vi.fn(async (id: string) => assets[id] ?? null)
    return { ctx: { settings: settings as RenderSettings, inlays: { get, createUrl } }, createUrl, get }
}

// 기대값은 원본 reference/src/ts/parser/parser.svelte.ts:668-705 를 따라가 손으로 구했다.
describe('parseInlayAssets (원본 670-705)', () => {
    it('image: {{inlay::}} 는 prefix, postfix 없이 img (692)', async () => {
        const { ctx } = make({ a: { type: 'image', data: 1 } })
        expect(await createInlayRenderer().parseInlayAssets(ctx, 'x{{inlay::a}}y')).toBe('x<img src="blob:a"/>y')
    })

    it('image: {{inlayed::}}, {{inlayeddata::}} 는 div 로 감싼다 (674-677)', async () => {
        const { ctx } = make({ a: { type: 'image', data: 1 } })
        const r = createInlayRenderer()
        const want = '<div class="risu-inlay-image"><img src="blob:a"/></div>\n\n'
        expect(await r.parseInlayAssets(ctx, '{{inlayed::a}}')).toBe(want)
        expect(await r.parseInlayAssets(ctx, '{{inlayeddata::a}}')).toBe(want)
    })

    it('video (695)', async () => {
        const { ctx } = make({ v: { type: 'video', data: 1 } })
        expect(await createInlayRenderer().parseInlayAssets(ctx, '{{inlay::v}}')).toBe('<video controls><source src="blob:v" type="video/mp4"></video>')
    })

    it('audio (698)', async () => {
        const { ctx } = make({ s: { type: 'audio', data: 1 } })
        expect(await createInlayRenderer().parseInlayAssets(ctx, '{{inlayed::s}}')).toBe('<div class="risu-inlay-image"><audio controls><source src="blob:s" type="audio/mpeg"></audio></div>\n\n')
    })

    it('signature 와 없는 id 는 태그를 그대로 둔다 (685-700 에 case 가 없다)', async () => {
        const { ctx } = make({ g: { type: 'signature', data: 1 } })
        expect(await createInlayRenderer().parseInlayAssets(ctx, '{{inlay::g}} {{inlay::none}}')).toBe('{{inlay::g}} {{inlay::none}}')
    })

    it('hideAllImages 면 image 는 지우고 video, audio 는 둔다 (688-691)', async () => {
        const { ctx } = make({ a: { type: 'image', data: 1 }, v: { type: 'video', data: 1 } }, { hideAllImages: true })
        expect(await createInlayRenderer().parseInlayAssets(ctx, '1{{inlay::a}}2{{inlay::v}}3')).toBe('12<video controls><source src="blob:v" type="video/mp4"></video>3')
    })

    it('같은 id 는 createUrl 을 한 번만 부른다 (680-684)', async () => {
        const { ctx, createUrl } = make({ a: { type: 'image', data: 1 } })
        const r = createInlayRenderer()
        const out = await r.parseInlayAssets(ctx, '{{inlay::a}}{{inlay::a}}')
        expect(out).toBe('<img src="blob:a"/><img src="blob:a"/>')
        await r.parseInlayAssets(ctx, '{{inlay::a}}')
        expect(createUrl).toHaveBeenCalledTimes(1)
    })

    it('data 가 없는 asset 은 url 이 undefined 라 문자열 undefined 가 들어간다 (681-692)', async () => {
        const { ctx, createUrl } = make({ a: { type: 'image' } })
        expect(await createInlayRenderer().parseInlayAssets(ctx, '{{inlay::a}}')).toBe('<img src="undefined"/>')
        expect(createUrl).not.toHaveBeenCalled()
    })

    it('캐시는 만든 객체 안에만 있다', async () => {
        const { ctx, createUrl } = make({ a: { type: 'image', data: 1 } })
        await createInlayRenderer().parseInlayAssets(ctx, '{{inlay::a}}')
        await createInlayRenderer().parseInlayAssets(ctx, '{{inlay::a}}')
        expect(createUrl).toHaveBeenCalledTimes(2)
    })

    it('인레이가 없으면 get 을 부르지 않고 그대로 (671-672)', async () => {
        const { ctx, get } = make({})
        expect(await createInlayRenderer().parseInlayAssets(ctx, 'plain')).toBe('plain')
        expect(get).not.toHaveBeenCalled()
    })

    it('id 를 get 에 넘긴다 (675, 679)', async () => {
        const { ctx, get } = make({})
        await createInlayRenderer().parseInlayAssets(ctx, '{{inlay::abc-1}}')
        expect(get).toHaveBeenCalledWith('abc-1')
    })
})

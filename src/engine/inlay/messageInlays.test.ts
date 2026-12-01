import { describe, expect, test } from 'vitest'
import type { InlayAssetDataUri } from '../contracts/inlay'
import { UnsupportedFeatureError } from '../../shared/unsupportedFeature'
import { extractMessageInlays } from './messageInlays'

// 기대값은 원본 reference/src/ts/process/index.svelte.ts:919-965 를 따라가 손으로 구했다.
function assets(map: Record<string, Partial<InlayAssetDataUri> & { type: InlayAssetDataUri['type'] }>) {
    return async (id: string) => {
        const a = map[id]
        return a ? ({ name: id, ext: 'png', data: 'data:x', ...a } as InlayAssetDataUri) : null
    }
}

describe('extractMessageInlays', () => {
    test('user message: image inlay becomes multimodal when the model takes images, and is removed from text', async () => {
        const r = await extractMessageInlays(
            { getInlayAsset: assets({ a: { type: 'image', data: 'data:image/png;base64,AA', width: 3, height: 4 } }), modelHasImageInput: true },
            'user', 'hi {{inlay::a}} there',
        )
        expect(r.multimodal).toEqual([{ type: 'image', base64: 'data:image/png;base64,AA', width: 3, height: 4 }])
        expect(r.formatedChat).toBe('hi  there')
    })

    test('image without model support: UnsupportedFeatureError(imageCaption) (원본 957-959 는 이미지 캡션 모델을 부른다)', async () => {
        const err = await extractMessageInlays(
            { getInlayAsset: assets({ a: { type: 'image', data: 'D' } }), modelHasImageInput: false },
            'user', '{{inlayed::a}}x',
        ).then(() => null, (e) => e)
        expect(err).toBeInstanceOf(UnsupportedFeatureError)
        expect((err as UnsupportedFeatureError).feature).toBe('imageCaption')
    })

    test('non-image inlay without model image support does not throw', async () => {
        const r = await extractMessageInlays(
            { getInlayAsset: assets({ v: { type: 'video', data: 'V' } }), modelHasImageInput: false },
            'user', 'x{{inlay::v}}',
        )
        expect(r).toEqual({ formatedChat: 'x', multimodal: [{ type: 'video', base64: 'V' }] })
    })

    test('video and audio: only added while multimodal is empty', async () => {
        const r = await extractMessageInlays(
            { getInlayAsset: assets({ v: { type: 'video', data: 'V' }, u: { type: 'audio', data: 'U' }, i: { type: 'image', data: 'I' } }), modelHasImageInput: true },
            'user', '{{inlay::i}}{{inlay::v}}{{inlay::u}}',
        )
        expect(r.multimodal).toEqual([{ type: 'image', base64: 'I', width: undefined, height: undefined }])
        const r2 = await extractMessageInlays(
            { getInlayAsset: assets({ v: { type: 'video', data: 'V' }, u: { type: 'audio', data: 'U' } }), modelHasImageInput: true },
            'user', '{{inlay::v}}{{inlay::u}}',
        )
        expect(r2.multimodal).toEqual([{ type: 'video', base64: 'V' }])
    })

    test('signature is always added', async () => {
        const r = await extractMessageInlays(
            { getInlayAsset: assets({ v: { type: 'video', data: 'V' }, s: { type: 'signature', data: 'S' } }), modelHasImageInput: false },
            'user', '{{inlay::v}}{{inlayeddata::s}}',
        )
        expect(r.multimodal).toEqual([{ type: 'video', base64: 'V' }, { type: 'signature', base64: 'S' }])
    })

    test('char message: all inlay syntax is removed, only inlayeddata ids are looked up', async () => {
        const looked: string[] = []
        const r = await extractMessageInlays(
            { getInlayAsset: async (id) => { looked.push(id); return { name: id, ext: 'json', type: 'signature', data: 'S' + id } }, modelHasImageInput: true },
            'char', 'a{{inlay::x}}b{{inlayed::y}}c{{inlayeddata::z}}d',
        )
        expect(looked).toEqual(['z'])
        expect(r.multimodal).toEqual([{ type: 'signature', base64: 'Sz' }])
        expect(r.formatedChat).toBe('abcd')
    })

    test('char message: the id text itself is then removed once from the text (원본 969 가 id 로 replace 한다)', async () => {
        const r = await extractMessageInlays(
            { getInlayAsset: assets({ z: { type: 'signature', data: 'S' } }), modelHasImageInput: true },
            'char', 'z{{inlayeddata::z}}z',
        )
        expect(r.formatedChat).toBe('z')
    })

    test('unknown inlay ids are removed from the text but add nothing', async () => {
        const r = await extractMessageInlays({ getInlayAsset: assets({}), modelHasImageInput: true }, 'user', 'a{{inlay::none}}b')
        expect(r).toEqual({ formatedChat: 'ab', multimodal: [] })
    })
})

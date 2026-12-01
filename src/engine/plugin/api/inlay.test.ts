import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'

describe('readInlay', () => {
    it('권한이 없으면 null 이고 인레이를 읽지 않는다', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        expect(await env.api.readInlay('abc')).toBeNull()
        expect(env.calls).toEqual([])
    })
    it('권한이 있으면 인레이를 읽어 돌려준다', async () => {
        const env = createApiTestEnv()
        expect(await env.api.readInlay('abc')).toMatchObject({ name: 'abc', type: 'image' })
        expect(env.calls).toEqual([{ name: 'getInlayAsset', args: ['abc'] }])
    })
})

describe('createInlay', () => {
    it('글이나 Uint8Array 가 아니면 권한을 묻기 전에 던진다', async () => {
        const env = createApiTestEnv()
        await expect(env.api.createInlay(5 as any)).rejects.toThrow('data must be a Uint8Array or an image data URI string')
        expect(env.dialog.confirms).toEqual([])
    })
    it('권한이 없으면 null', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        expect(await env.api.createInlay('data:image/png;base64,AA==')).toBeNull()
        expect(env.calls).toEqual([])
    })
    it('권한이 있으면 만들어 id 를 돌려준다(이름은 options.name)', async () => {
        const env = createApiTestEnv()
        const bytes = new Uint8Array([1])
        expect(await env.api.createInlay(bytes, { name: 'n' })).toBe('inlay-1')
        expect(await env.api.createInlay('data:image/png;base64,AA==')).toBe('inlay-1')
        expect(env.calls).toEqual([
            { name: 'createInlayFromData', args: [bytes, 'n'] },
            { name: 'createInlayFromData', args: ['data:image/png;base64,AA==', undefined] },
        ])
    })
})

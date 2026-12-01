import { describe, expect, it } from 'vitest'
import { generateAIImage } from './generateAIImage'
import { fail, makeChar, makeKit, ok } from './imagegen.testkit'

const char = makeChar()
const ws = (extra: { [key: string]: any } = {}) => ({ key: 'wk', model: 'wavespeed-ai/flux-dev', loras: [], reference_mode: '', reference_image: '', reference_base64image: '', ...extra })
const task = (status: string, outputs: string[] = []) => ok({ data: { status, outputs } })
const result = (bytes: number[], type?: string) => ok(new Uint8Array(bytes), type ? { 'content-type': type } : {})

describe('wavespeed (원본 stableDiff.ts:787-948)', () => {
    it('키가 없으면 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws({ key: '' }) })
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['Please enter wavespeed API key'])
    })

    it('제출, 3초 간격 조회, 결과 받기. mime 은 content-type 의 ; 앞', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws() })
        k.fetchResults.push(ok({ data: { id: 'T1' } }), task('processing'), task('completed', ['https://r/x.webp']), result([1, 2, 3], 'image/webp; charset=x'))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('data:image/webp;base64,AQID')
        expect(k.calls).toEqual([
            { kind: 'globalFetch', url: 'https://api.wavespeed.ai/api/v3/wavespeed-ai/flux-dev', arg: { body: { prompt: 'p', loras: [] }, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wk' } } },
            { kind: 'globalFetch', url: 'https://api.wavespeed.ai/api/v3/predictions/T1/result', arg: { method: 'GET', headers: { Authorization: 'Bearer wk' } } },
            { kind: 'globalFetch', url: 'https://api.wavespeed.ai/api/v3/predictions/T1/result', arg: { method: 'GET', headers: { Authorization: 'Bearer wk' } } },
            { kind: 'globalFetch', url: 'https://r/x.webp', arg: { method: 'GET', headers: { Authorization: 'Bearer wk' }, rawResponse: true } },
        ])
        expect(k.sleeps).toEqual([3000])
    })

    it('content-type 이 없으면 image/jpeg. inlay 가 아니면 감정 그림', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws() })
        k.fetchResults.push(ok({ data: { id: 'T' } }), task('completed', ['u']), result([1, 2, 3]))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'r')).toBe('r')
        expect(k.emotions[0].emotions[0][0]).toBe('data:image/jpeg;base64,AQID')
    })

    it('참조 그림(image 모드는 설정값, character 모드는 캐릭터 그림)과 LoRA 걸러내기', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws({ reference_mode: 'image', reference_base64image: 'REF', loras: [{ path: 'a', scale: 0.5 }, { path: '  ', scale: 1 }, { path: 'b', scale: 'x' }] }) })
        k.fetchResults.push(fail('x'))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        expect(k.calls[0].arg.body).toEqual({ prompt: 'p', images: ['REF'], loras: [{ path: 'a', scale: 0.5 }, { path: 'b', scale: 1 }] })
        const k2 = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws({ reference_mode: 'character' }) })
        k2.images['assets/char.png'] = new Uint8Array([1, 2, 3])
        k2.fetchResults.push(fail('x'))
        await generateAIImage(k2.ctx, 'p', char, 'n', 'inlay')
        expect(k2.calls[0].arg.body.images).toEqual(['AQID'])
    })

    it('제출 실패는 상태 번호와 본문을 글자로 이어 알린다', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws() })
        k.fetchResults.push(fail({ m: 1 }, 401))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['Submit task failed 401: [object Object]'])
    })

    it('작업이 failed 이면 JSON 을 알리고, 이어서 결과 주소 없음도 알린다(원본이 두 번 알림)', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws() })
        k.fetchResults.push(ok({ data: { id: 'T' } }), task('failed'))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['{"data":{"status":"failed","outputs":[]}}', 'Task finished but no result URL'])
    })

    it('조회 응답이 실패면 알리고 같은 흐름', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws() })
        k.fetchResults.push(ok({ data: { id: 'T' } }), fail({ e: 1 }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['{"e":1}', 'Task finished but no result URL'])
    })

    it('10분을 넘기면 시간 초과를 알린다', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws() })
        k.fetchResults.push(ok({ data: { id: 'T' } }))
        for (let n = 0; n < 300; n++) k.fetchResults.push(task('processing'))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['Task timeout after 600s', 'Task finished but no result URL'])
        expect(k.sleeps.length).toBe(201)
    })

    it('결과 받기 실패는 JSON 을 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws() })
        k.fetchResults.push(ok({ data: { id: 'T' } }), task('completed', ['u']), fail({ z: 1 }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['{"z":1}'])
    })

    it('요청 자체의 예외는 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'wavespeed', wavespeedImage: ws() })
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect((k.errors[0] as Error).message).toContain('no fake globalFetch')
    })
})

import { describe, expect, it } from 'vitest'
import { generateAIImage } from './generateAIImage'
import { fail, makeChar, makeKit, ok } from './imagegen.testkit'

const char = makeChar()
const bytes = (a: number[]) => async () => new Uint8Array(a).buffer as ArrayBuffer

const workflow = JSON.stringify({
    '3': { inputs: { seed: 5, text: 'x {{risu_prompt}} y {{risu_neg}}', steps: 20 } },
    '4': { inputs: { text: 'plain' } },
})

describe('comfyui (원본 stableDiff.ts:487-586)', () => {
    it('모든 노드의 글자를 바꾸고 seed 숫자는 난수로. 기록이 나올 때까지 1초마다 조회한다', async () => {
        const k = makeKit({ sdProvider: 'comfyui', comfyConfig: { workflow, posNodeID: '', posInputName: '', negNodeID: '', negInputName: '', timeout: 30 } })
        k.randoms.push(0.5)
        k.fetchResults.push(ok({ prompt_id: 'id1' }))
        k.nativeResults.push(
            { json: async () => ({}) },
            { json: async () => ({ id1: { outputs: { '9': { images: [{ filename: 'f.png', subfolder: 'sub', type: 'output' }] } } } }) },
            { arrayBuffer: bytes([1, 2, 3]) },
        )
        expect(await generateAIImage(k.ctx, 'P', char, 'N', 'inlay')).toBe('data:image/png;base64,AQID')
        expect(k.calls[0]).toEqual({ kind: 'globalFetch', url: 'http://127.0.0.1:8188/prompt', arg: {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: { prompt: { '3': { inputs: { seed: 500000000, text: 'x P y N', steps: 20 } }, '4': { inputs: { text: 'plain' } } } },
        } })
        expect(k.calls[1]).toEqual({ kind: 'fetchNative', url: 'http://127.0.0.1:8188/history', arg: { headers: { 'Content-Type': 'application/json' }, method: 'GET' } })
        expect(k.calls[2].url).toBe('http://127.0.0.1:8188/history')
        expect(k.calls[3]).toEqual({ kind: 'fetchNative', url: 'http://127.0.0.1:8188/view?filename=f.png&subfolder=sub&type=output', arg: { headers: { 'Content-Type': 'application/json' }, method: 'GET' } })
        expect(k.sleeps).toEqual([1000])
    })

    it('주소가 /api 로 끝나면 그 뒤에 경로를 붙인다. inlay 가 아니면 감정 그림', async () => {
        const k = makeKit({ sdProvider: 'comfyui', comfyUiUrl: 'http://h/api', comfyConfig: { workflow: '{}', posNodeID: '', posInputName: '', negNodeID: '', negInputName: '', timeout: 30 } })
        k.fetchResults.push(ok({ prompt_id: 'i' }))
        k.nativeResults.push({ json: async () => ({ i: { outputs: { a: { images: [{ filename: 'f', subfolder: '', type: 't' }] } } } }) }, { arrayBuffer: bytes([1, 2, 3]) })
        expect(await generateAIImage(k.ctx, 'P', char, 'N', 'r')).toBe('r')
        expect(k.calls[0].url).toBe('http://h/api/prompt')
        expect(k.calls[1].url).toBe('http://h/api/history')
        expect(k.emotions[0].emotions[0][0]).toBe('data:image/png;base64,AQID')
    })

    it('시간이 timeout 초를 넘으면 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'comfyui', comfyConfig: { workflow: '{}', posNodeID: '', posInputName: '', negNodeID: '', negInputName: '', timeout: 2 } })
        k.fetchResults.push(ok({ prompt_id: 'i' }))
        for (let n = 0; n < 5; n++) k.nativeResults.push({ json: async () => ({}) })
        expect(await generateAIImage(k.ctx, 'P', char, 'N', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['Error: Image generation took longer than expected.'])
        expect(k.sleeps).toEqual([1000, 1000])
    })

    it('/prompt 요청이 실패하면 본문 JSON 을 예외로 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'comfyui' })
        k.fetchResults.push(fail({ error: 'bad' }))
        expect(await generateAIImage(k.ctx, 'P', char, 'N', 'inlay')).toBe(false)
        expect((k.errors[0] as Error).message).toBe('{"error":"bad"}')
    })
})

describe('comfy (예전 방식)', () => {
    it('지정한 노드와 입력 이름에 프롬프트를 넣고, seed 는 건드리지 않는다', async () => {
        const wf = JSON.stringify({ '6': { inputs: { text: 'a' } }, '7': { inputs: { t2: 'b' } }, '3': { inputs: { seed: 5 } } })
        const k = makeKit({ sdProvider: 'comfy', comfyConfig: { workflow: wf, posNodeID: '6', posInputName: 'text', negNodeID: '7', negInputName: 't2', timeout: 30 } })
        k.fetchResults.push(ok({ prompt_id: 'i' }))
        k.nativeResults.push({ json: async () => ({ i: { outputs: { a: { images: [{ filename: 'f', subfolder: '', type: 't' }] } } } }) }, { arrayBuffer: bytes([1]) })
        await generateAIImage(k.ctx, 'P', char, 'N', 'inlay')
        expect(k.calls[0].arg.body).toEqual({ prompt: { '6': { inputs: { text: 'P' } }, '7': { inputs: { t2: 'N' } }, '3': { inputs: { seed: 5 } } } })
    })

    it('workflow 가 JSON 이 아니면 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'comfy', comfyConfig: { workflow: '{bad', posNodeID: '', posInputName: '', negNodeID: '', negInputName: '', timeout: 30 } })
        expect(await generateAIImage(k.ctx, 'P', char, 'N', 'inlay')).toBe(false)
        expect(k.errors[0]).toBeInstanceOf(SyntaxError)
    })
})

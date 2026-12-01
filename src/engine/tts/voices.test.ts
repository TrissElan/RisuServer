import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import { createTTS } from './index'
import { makeKit, plain } from './tts.testkit'
import { FixNAITTS, getElevenTTSVoices, getFishSpeechModels, getNovelAIVoices, getVOICEVOXVoices, getWebSpeechTTSVoices, oaiVoices } from './voices'

// 기대값은 reference/src/ts/process/tts.ts:427-506 에서 읽은 것이다.
describe('voices', () => {
    it('oaiVoices', () => {
        expect(oaiVoices).toEqual(['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'])
    })

    it('getNovelAIVoices', () => {
        expect(getNovelAIVoices()).toEqual([
            { gender: 'UNISEX', voices: ['Anananan'] },
            { gender: 'FEMALE', voices: ['Aini', 'Orea', 'Claea', 'Lim', 'Aurae', 'Naia'] },
            { gender: 'MALE', voices: ['Aulon', 'Elei', 'Ogma', 'Raid', 'Pega', 'Lam'] },
        ])
    })

    it('FixNAITTS: 설정이 없으면 기본값을 넣고 같은 객체를 돌려준다', () => {
        const c = {} as character
        const r = FixNAITTS(c)
        expect(r).toBe(c)
        expect(c.naittsConfig).toEqual({ customvoice: false, voice: 'Anananan', version: 'v2' })
    })

    it('FixNAITTS: 있으면 건드리지 않는다', () => {
        const cfg = { customvoice: true, voice: 'Lim', version: 'v1' }
        const c = { naittsConfig: cfg } as character
        FixNAITTS(c)
        expect(c.naittsConfig).toBe(cfg)
        expect(cfg).toEqual({ customvoice: true, voice: 'Lim', version: 'v1' })
    })

    it('getWebSpeechTTSVoices: 화면 쪽 음성 이름 목록', async () => {
        const k = makeKit()
        k.voiceNames = ['A', 'B']
        expect(await getWebSpeechTTSVoices(k.ctx)).toEqual(['A', 'B'])
    })

    it('getElevenTTSVoices: 키를 넣어 요청하고 voices 를 돌려준다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { json: { voices: [{ voice_id: 'v' }] } }))
        expect(await getElevenTTSVoices(k.ctx)).toEqual([{ voice_id: 'v' }])
        expect(k.calls).toEqual([{ kind: 'plainFetch', args: ['https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': 'elkey' } }] }])
    })

    it('getElevenTTSVoices: 키가 없으면 헤더 값은 undefined', async () => {
        const k = makeKit({ elevenLabKey: '' })
        k.plainResults.push(plain(200, { json: { voices: [] } }))
        await getElevenTTSVoices(k.ctx)
        expect((k.calls[0].args[1] as any).headers).toEqual({ 'xi-api-key': undefined })
    })

    it('getVOICEVOXVoices: 스타일 id 는 글로, 맨 앞에 None 을 넣는다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { json: [{ name: 'Zunda', styles: [{ name: 'normal', id: 3 }, { name: 'sweet', id: 1 }] }] }))
        const r = await getVOICEVOXVoices(k.ctx)
        expect(r).toEqual([
            { name: 'None', list: null },
            { name: 'Zunda', list: JSON.stringify([{ name: 'normal', id: '3' }, { name: 'sweet', id: '1' }]) },
        ])
        expect(k.calls).toEqual([{ kind: 'plainFetch', args: ['http://127.0.0.1:50021/speakers'] }])
    })

    // 기대값은 reference/src/lib/SideBars/CharConfig.svelte:198-223 에서 읽은 것이다.
    it('getFishSpeechModels: 키를 Authorization 으로 보내고 items 를 _id·title·description 으로 옮긴다', async () => {
        const k = makeKit({ fishSpeechKey: 'fskey' })
        k.fetchResults.push({ ok: true, status: 200, headers: {}, data: { items: [{ _id: 'm1', title: 'T', description: 'D' }, { title: 'x' }] } })
        expect(await getFishSpeechModels(k.ctx)).toEqual([
            { _id: 'm1', title: 'T', description: 'D' },
            { _id: '', title: 'x', description: '' },
        ])
        expect(k.calls).toEqual([{ kind: 'globalFetch', args: ['https://api.fish.audio/model?self=true', { headers: { 'Authorization': 'Bearer fskey' } }] }])
    })

    it('getFishSpeechModels: items 가 배열이 아니면 빈 목록이다', async () => {
        const k = makeKit()
        k.fetchResults.push({ ok: false, status: 400, headers: {}, data: 'oops' })
        expect(await getFishSpeechModels(k.ctx)).toEqual([])
    })

    it('getFishSpeechModels: 요청이 실패해도 던지지 않고 빈 목록이다', async () => {
        const k = makeKit()
        expect(await getFishSpeechModels(k.ctx)).toEqual([])
    })
})

describe('createTTS', () => {
    it('hooks 를 따로 넘기면 그 등록소를 쓴다', async () => {
        const k = makeKit()
        const { hooks: _h, ...rest } = k.ctx
        const tts = createTTS(rest, k.hooks)
        expect(tts.hooks).toBe(k.hooks)
        let seen = ''
        tts.hooks.registerTTSPreprocessor((c) => { seen = c.text })
        k.current.value = { chaId: 'c', ttsMode: 'webspeech', ttsSpeech: 'S' } as unknown as character
        await tts.sayTTS(undefined, 'hi')
        expect(seen).toBe('hi')
        tts.stopTTS()
        expect(k.calls).toEqual([{ kind: 'speak', args: ['hi', 'S'] }, { kind: 'stop', args: [] }])
        k.voiceNames = ['N']
        expect(await tts.getWebSpeechTTSVoices()).toEqual(['N'])
    })

    it('hooks 를 넘기지 않으면 새 등록소를 만든다', () => {
        const k = makeKit()
        const { hooks: _h, ...rest } = k.ctx
        const a = createTTS(rest)
        const b = createTTS(rest)
        expect(a.hooks).not.toBe(b.hooks)
    })
})

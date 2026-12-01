import { describe, expect, it } from 'vitest'
import { LLMFlags } from '../../domain/llm'
import { createChatTokenizer } from './chatTokenizer'

// 길이가 글자 수인 가짜 encode. 부른 순서를 calls 에 기록한다.
function setup(opts: { image?: boolean; quality?: string; additional?: number; useName?: 'name' | 'noName' } = {}) {
    const calls: string[] = []
    const encode = async (t: string) => {
        calls.push(t)
        return Array.from({ length: [...t].length }, (_, i) => i)
    }
    const tk = createChatTokenizer(
        {
            encode,
            getSettings: () => ({ aiModel: 'm', gptVisionQuality: opts.quality ?? 'high' }) as any,
            getModelInfo: () => ({ flags: opts.image === false ? [] : [LLMFlags.hasImageInput] }),
        },
        opts.additional ?? 3,
        opts.useName ?? 'name',
    )
    return { tk, calls }
}

const mm = (w?: number, h?: number) => ({ type: 'image' as const, base64: '', width: w, height: h })

describe('tokenizeChat (원본 tokenizer.ts:418-436)', () => {
    it('content: 4 + 3 = 7', async () => {
        expect(await setup().tk.tokenizeChat({ role: 'user', content: 'abcd' })).toBe(7)
    })
    it('name 은 name 모드에서만: 7 + 2 + 1 = 10, noName 이면 7, 빈 이름이면 7', async () => {
        expect(await setup().tk.tokenizeChat({ role: 'user', content: 'abcd', name: 'xy' })).toBe(10)
        expect(await setup({ useName: 'noName' }).tk.tokenizeChat({ role: 'user', content: 'abcd', name: 'xy' })).toBe(7)
        expect(await setup().tk.tokenizeChat({ role: 'user', content: 'abcd', name: '' })).toBe(7)
    })
    it('inlay 미지원 모델: multimodal 마다 chatAdditionalTokens(3)', async () => {
        const { tk } = setup({ image: false })
        expect(await tk.tokenizeChat({ role: 'user', content: 'abcd', multimodals: [mm(512, 512), mm(512, 512)] })).toBe(7 + 3 + 3)
    })
    it('지원 + low: multimodal 마다 87', async () => {
        const { tk } = setup({ quality: 'low' })
        expect(await tk.tokenizeChat({ role: 'user', content: 'abcd', multimodals: [mm(2000, 2000)] })).toBe(7 + 87)
    })
    it('thoughts: countThoughts 가 참일 때만 (2+1)+(1+1)=5', async () => {
        const { tk } = setup()
        const chat = { role: 'assistant' as const, content: 'abcd', thoughts: ['ab', 'c'] }
        expect(await tk.tokenizeChat(chat, { countThoughts: true })).toBe(7 + 5)
        expect(await tk.tokenizeChat(chat)).toBe(7)
        expect(await tk.tokenizeChat(chat, {})).toBe(7)
    })
    it('빈 thoughts·multimodals 는 무시', async () => {
        expect(await setup().tk.tokenizeChat({ role: 'user', content: 'abcd', thoughts: [], multimodals: [] }, { countThoughts: true })).toBe(7)
    })
    it('encode 를 부르는 순서는 content, name, thoughts', async () => {
        const { tk, calls } = setup()
        await tk.tokenizeChat({ role: 'user', content: 'C', name: 'N', thoughts: ['T1', 'T2'] }, { countThoughts: true })
        expect(calls).toEqual(['C', 'N', 'T1', 'T2'])
    })
})

describe('tokenizeChats (원본 tokenizer.ts:437-443)', () => {
    it('각 chat 의 합이고 thoughts 는 세지 않는다', async () => {
        const { tk } = setup()
        const r = await tk.tokenizeChats([
            { role: 'user', content: 'abcd' },
            { role: 'assistant', content: 'ab', name: 'x', thoughts: ['zzzz'] },
        ])
        // (4+3) + (2+3 + 1+1)
        expect(r).toBe(7 + 7)
    })
    it('빈 배열은 0', async () => {
        expect(await setup().tk.tokenizeChats([])).toBe(0)
    })
})

describe('tokenizeMultiModal (원본 tokenizer.ts:445-482), high, chatAdditionalTokens=3', () => {
    // 3 + 칸수*2 + 85
    const cases: [string, number | undefined, number | undefined, number][] = [
        ['512x512 → 1칸', 512, 512, 3 + 2 + 85],
        ['1000x1000 → 768x768 → 4칸', 1000, 1000, 96],
        ['w500 h2000 → 1x4칸', 500, 2000, 96],
        ['w2000 h500 → 4x1칸', 2000, 500, 96],
        ['w900 h1000 (비율 결함 그대로: height 는 그대로) → 2x2칸', 900, 1000, 96],
        ['w1000 h900 (비율 결함 그대로: width 는 그대로) → 2x2칸', 1000, 900, 96],
        ['크기 없음 → 0칸', undefined, undefined, 88],
        ['w513 h1 → 2x1칸', 513, 1, 3 + 4 + 85],
    ]
    for (const [name, w, h, want] of cases) {
        it(name, () => {
            expect(setup().tk.tokenizeMultiModal(mm(w, h))).toBe(want)
        })
    }
    it('종류(type)는 보지 않는다', () => {
        const { tk } = setup()
        expect(tk.tokenizeMultiModal({ type: 'audio', base64: '', width: 512, height: 512 })).toBe(90)
    })
    it('미지원이면 chatAdditionalTokens, low 이면 chatAdditionalTokens 를 더하지 않는 87', () => {
        expect(setup({ image: false, additional: 5 }).tk.tokenizeMultiModal(mm(512, 512))).toBe(5)
        expect(setup({ quality: 'low', additional: 5 }).tk.tokenizeMultiModal(mm(512, 512))).toBe(87)
    })
})

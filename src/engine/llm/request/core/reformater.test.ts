import { describe, expect, it } from 'vitest'
import { LLMFlags } from '../../../../domain/llm'
import { makeModel } from '../requestDeps.testkit'
import { reformater } from './reformater'

const db = { systemContentReplacement: '', systemRoleReplacement: 'user' as const }

describe('reformater (원본 request.ts:348-432)', () => {
    it('hasFullSystemPrompt 가 있으면 시스템 메시지를 그대로 둔다', () => {
        const input = [{ role: 'system' as const, content: 'a' }, { role: 'user' as const, content: 'b' }]
        const out = reformater(db, input, [LLMFlags.hasFullSystemPrompt])
        expect(out).toEqual([{ role: 'system', content: 'a' }, { role: 'user', content: 'b' }])
    })

    it('시스템 프롬프트 지원이 없으면 "system: " 를 붙여 user 로 바꾼다', () => {
        const out = reformater(db, [{ role: 'system', content: 'a' }, { role: 'user', content: 'b' }], [])
        expect(out).toEqual([{ role: 'user', content: 'system: a' }, { role: 'user', content: 'b' }])
    })

    it('systemContentReplacement 의 {{slot}} 과 systemRoleReplacement 를 쓴다', () => {
        const out = reformater(
            { systemContentReplacement: '<<{{slot}}>>', systemRoleReplacement: 'assistant' },
            [{ role: 'user', content: 'u' }, { role: 'system', content: 'a' }],
            [],
        )
        expect(out).toEqual([{ role: 'user', content: 'u' }, { role: 'assistant', content: '<<a>>' }])
    })

    it('hasFirstSystemPrompt 면 맨 앞 연속 system 을 \\n\\n 으로 합쳐 맨 앞에 되돌린다', () => {
        const out = reformater(
            db,
            [
                { role: 'system', content: 'one' },
                { role: 'system', content: 'two' },
                { role: 'user', content: 'u' },
                { role: 'system', content: 'late' },
            ],
            makeModel({ flags: [LLMFlags.hasFirstSystemPrompt] }),
        )
        expect(out).toEqual([
            { role: 'system', content: 'one\n\ntwo' },
            { role: 'user', content: 'u' },
            { role: 'user', content: 'system: late' },
        ])
    })

    it('requiresAlternateRole 이면 같은 역할을 \\n 으로 합치고 multimodals·thoughts·cachePoint 를 모은다', () => {
        const out = reformater(
            db,
            [
                { role: 'user', content: 'a', multimodals: [{ type: 'image', base64: 'x' } as any] },
                { role: 'user', content: 'b', multimodals: [{ type: 'image', base64: 'y' } as any], thoughts: ['t'], cachePoint: true },
                { role: 'assistant', content: 'c' },
                { role: 'user', content: 'd' },
            ],
            [LLMFlags.hasFullSystemPrompt, LLMFlags.requiresAlternateRole],
        )
        expect(out).toEqual([
            { role: 'user', content: 'a\nb', multimodals: [{ type: 'image', base64: 'x' }, { type: 'image', base64: 'y' }], thoughts: ['t'], cachePoint: true },
            { role: 'assistant', content: 'c' },
            { role: 'user', content: 'd' },
        ])
    })

    it('mustStartWithUserInput 이면 맨 앞이 user 가 아닐 때 공백 user 를 넣는다', () => {
        const out = reformater(db, [{ role: 'assistant', content: 'a' }], [LLMFlags.hasFullSystemPrompt, LLMFlags.mustStartWithUserInput])
        expect(out).toEqual([{ role: 'user', content: ' ' }, { role: 'assistant', content: 'a' }])
        expect(reformater(db, [], [LLMFlags.hasFullSystemPrompt, LLMFlags.mustStartWithUserInput])).toEqual([{ role: 'user', content: ' ' }])
    })

    it('hasFirstSystemPrompt 인데 메시지가 비어 있으면 원본처럼 TypeError', () => {
        expect(() => reformater(db, [], [LLMFlags.hasFirstSystemPrompt])).toThrow(TypeError)
    })
})

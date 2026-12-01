import { describe, expect, it } from 'vitest'
import {
    DEFAULT_HYPA_SUMMARIZATION_PROMPT,
    parseHypaPromptBlocks,
    serializeHypaPromptBlocks,
} from './hypaPromptTemplate'

describe('hypaPromptTemplate (ChatML ↔ 템플릿 블록 양방향 변환)', () => {
    it('빈 문자열과 일반 텍스트를 기본 2블록(user={{slot}}, system=지시문)으로 변환한다', () => {
        expect(parseHypaPromptBlocks('', 'summary')).toEqual([
            { role: 'user', content: '{{slot}}' },
            { role: 'system', content: DEFAULT_HYPA_SUMMARIZATION_PROMPT },
        ])
        expect(parseHypaPromptBlocks('한국어로 3줄 요약하세요.', 'summary')).toEqual([
            { role: 'user', content: '{{slot}}' },
            { role: 'system', content: '한국어로 3줄 요약하세요.' },
        ])
    })

    it('블록을 직렬화한 ChatML 은 다시 파싱해도 역할·내용이 정확히 복원된다', () => {
        const blocks = [
            { role: 'system' as const, content: '역할극 기록을 간결하게 요약하세요.' },
            { role: 'user' as const, content: '대화 내용:\n{{slot}}' },
            { role: 'assistant' as const, content: '요약:' },
        ]
        const chatml = serializeHypaPromptBlocks(blocks)
        expect(chatml).toBe(
            '<|im_start|>system\n역할극 기록을 간결하게 요약하세요.<|im_end|>\n'
            + '<|im_start|>user\n대화 내용:\n{{slot}}<|im_end|>\n'
            + '<|im_start|>assistant\n요약:<|im_end|>',
        )
        expect(parseHypaPromptBlocks(chatml, 'summary')).toEqual(blocks)
    })

    it('원본 ChatML 의 <|im_sep|> 구분자 형식도 블록으로 파싱한다', () => {
        const raw = '<|im_start|>system<|im_sep|>규칙<|im_end|>\n<|im_start|>user<|im_sep|>{{slot}}<|im_end|>'
        expect(parseHypaPromptBlocks(raw, 'summary')).toEqual([
            { role: 'system', content: '규칙' },
            { role: 'user', content: '{{slot}}' },
        ])
    })
})

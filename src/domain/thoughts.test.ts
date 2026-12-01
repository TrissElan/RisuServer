import { describe, expect, it } from 'vitest'
import { extractThoughtsFromMessage } from './thoughts'

describe('extractThoughtsFromMessage', () => {
    it('<Thoughts> 와 <think> 블록을 추출하고 본문에서 완전히 숨긴다', () => {
        const res = extractThoughtsFromMessage('<Thoughts>첫 번째 추론</Thoughts>\n\n안녕하세요! <think>보조 생각</think> 반갑습니다.')
        expect(res.thoughts).toEqual(['첫 번째 추론', '보조 생각'])
        expect(res.stripped).toBe('안녕하세요!  반갑습니다.')
        expect(res.hasOpenThought).toBe(false)
    })

    it('스트리밍 중 아직 닫히지 않은 <Thoughts> 태그도 본문 노출을 막는다', () => {
        const res = extractThoughtsFromMessage('<Thoughts>아직 생각하는 중...')
        expect(res.thoughts).toEqual(['아직 생각하는 중...'])
        expect(res.stripped).toBe('')
        expect(res.hasOpenThought).toBe(true)
    })

    it('생각 태그가 없으면 원본 본문을 그대로 돌려준다', () => {
        const res = extractThoughtsFromMessage('평범한 답변입니다.')
        expect(res.thoughts).toEqual([])
        expect(res.stripped).toBe('평범한 답변입니다.')
    })
})

import { describe, it, expect } from 'vitest'
import { parseThoughtsAndTools } from './thoughts'

const strings = { cot: 'COT', toolCalled: "Tool '{{tool}}' Called" }

// 기대값은 원본 reference/src/ts/parser/parser.svelte.ts:717-738 을 따라가 손으로 구했다.
describe('parseThoughtsAndTools (원본 717-738)', () => {
    it('생각 블록을 details 로 바꾼다 (720-731)', () => {
        // i=1 에서 시작, j=12 에서 닫는 태그를 만나 depth 0, j=13. 내용은 substring(11, 12)='b'. i=j+10=23 -> 'c'
        expect(parseThoughtsAndTools(strings, 'a<Thoughts>b</Thoughts>c')).toBe('a<details><summary>COT</summary>b</details>c')
    })

    it('중첩된 블록은 바깥 하나로 묶고 안쪽 태그는 그대로 둔다 (723-724)', () => {
        expect(parseThoughtsAndTools(strings, '<Thoughts>a<Thoughts>b</Thoughts>c</Thoughts>d')).toBe(
            '<details><summary>COT</summary>a<Thoughts>b</Thoughts>c</details>d'
        )
    })

    it('닫히지 않으면 글자를 그대로 둔다 (727, 733)', () => {
        expect(parseThoughtsAndTools(strings, 'x<Thoughts>abc')).toBe('x<Thoughts>abc')
    })

    it('바깥이 안 닫히면 바깥은 글자로 두고 안쪽 쌍만 바꾼다 (727, 733 뒤 i 가 안쪽에서 다시 맞는다)', () => {
        expect(parseThoughtsAndTools(strings, '<Thoughts>a<Thoughts>b</Thoughts>c')).toBe('<Thoughts>a<details><summary>COT</summary>b</details>c')
    })

    it('블록이 둘이면 각각 바꾼다', () => {
        expect(parseThoughtsAndTools(strings, '<Thoughts>1</Thoughts>-<Thoughts>2</Thoughts>')).toBe(
            '<details><summary>COT</summary>1</details>-<details><summary>COT</summary>2</details>'
        )
    })

    it('빈 블록도 바꾼다', () => {
        expect(parseThoughtsAndTools(strings, '<Thoughts></Thoughts>')).toBe('<details><summary>COT</summary></details>')
    })

    it('tool_call: \u{F100} 로 나눈 두 번째 조각이 도구 이름이다 (735-737)', () => {
        expect(parseThoughtsAndTools(strings, '<tool_call>id\u{F100}search\u{F100}args</tool_call>')).toBe(
            `<div class="x-risu-tool-call">🛠️ Tool 'search' Called</div>\n\n`
        )
    })

    it('tool_call: 구분자가 없으면 unknown (736)', () => {
        expect(parseThoughtsAndTools(strings, '<tool_call>abc</tool_call>')).toBe(
            `<div class="x-risu-tool-call">🛠️ Tool 'unknown' Called</div>\n\n`
        )
    })

    it('tool_call 은 여러 줄에 걸쳐도 잡는다 (s 플래그)', () => {
        expect(parseThoughtsAndTools(strings, '<tool_call>a\u{F100}t\nx</tool_call>')).toBe(
            `<div class="x-risu-tool-call">🛠️ Tool 't\nx' Called</div>\n\n`.replace("'t\nx'", "'t\nx'")
        )
    })

    it('둘 다 없으면 입력 그대로', () => {
        expect(parseThoughtsAndTools(strings, 'plain <b>text</b>')).toBe('plain <b>text</b>')
    })
})

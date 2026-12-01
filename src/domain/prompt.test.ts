import { describe, expect, it } from 'vitest'
import { normalizePromptTemplate, type PromptItem } from './prompt'

// 기대값은 reference/src/ts/storage/database.svelte.ts:2551-2603 를 읽고 손으로 적었다.
describe('normalizePromptTemplate', () => {
  it('배열이 아니면 null', () => {
    expect(normalizePromptTemplate(undefined)).toBeNull()
    expect(normalizePromptTemplate(null)).toBeNull()
    expect(normalizePromptTemplate('x' as unknown as PromptItem[])).toBeNull()
  })

  it('plain, jailbreak, cot 의 역할을 정규화한다', () => {
    const out = normalizePromptTemplate([
      { type: 'plain', type2: 'main', text: '', role: 'assistant' },
      { type: 'jailbreak', type2: 'normal', text: '', role: 'char' },
      { type: 'cot', type2: 'normal', text: '', role: 'user' },
      { type: 'plain', type2: 'normal', text: '', role: 'weird' },
      { type: 'plain', type2: 'normal', text: '' },
    ] as unknown as PromptItem[])
    expect(out?.map((i) => (i as { role: string }).role)).toEqual(['bot', 'bot', 'user', 'system', 'system'])
  })

  it('persona, description, authornote, memory 의 role2 는 있을 때만 바꾼다', () => {
    const out = normalizePromptTemplate([
      { type: 'persona', role2: 'char' },
      { type: 'description' },
      { type: 'authornote', role2: null },
      { type: 'memory', role2: 'nope' },
    ] as unknown as PromptItem[])
    expect(out).toEqual([
      { type: 'persona', role2: 'bot' },
      { type: 'description' },
      { type: 'authornote', role2: null },
      { type: 'memory', role2: 'system' },
    ])
  })

  it('cache 의 역할을 정규화한다', () => {
    const out = normalizePromptTemplate([
      { type: 'cache', name: 'a', depth: 1, role: 'bot' },
      { type: 'cache', name: 'b', depth: 1, role: 'char' },
      { type: 'cache', name: 'c', depth: 1, role: 'user' },
      { type: 'cache', name: 'd', depth: 1, role: 'zzz' },
      { type: 'cache', name: 'e', depth: 1 },
    ] as unknown as PromptItem[])
    expect(out?.map((i) => (i as { role: string }).role)).toEqual(['assistant', 'assistant', 'user', 'all', 'all'])
  })

  it('입력을 바꾸지 않고 복사본을 돌려준다', () => {
    const input = [{ type: 'plain', type2: 'main', text: 't', role: 'assistant' }] as unknown as PromptItem[]
    const out = normalizePromptTemplate(input)
    expect(out).not.toBe(input)
    expect((input[0] as { role: string }).role).toBe('assistant')
  })

  it('객체가 아닌 항목과 모르는 type 은 그대로 둔다', () => {
    const out = normalizePromptTemplate([null, 5, { type: 'chat', rangeStart: 0, rangeEnd: 'end' }] as unknown as PromptItem[])
    expect(out).toEqual([null, 5, { type: 'chat', rangeStart: 0, rangeEnd: 'end' }])
  })
})

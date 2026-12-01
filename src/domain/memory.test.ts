import { describe, expect, it } from 'vitest'
import { createHypaV3Preset } from './memory'

// 기대값은 reference/src/ts/process/memory/hypav3.ts:1790-1834 를 읽고 손으로 적었다.
describe('createHypaV3Preset', () => {
  it('인자 없이 부르면 기본 이름과 기본 설정', () => {
    const p = createHypaV3Preset()
    expect(p.name).toBe('New Preset')
    expect(p.settings.summarizationModel).toBe('subModel')
    expect(p.settings.memoryTokensRatio).toBe(0.2)
    expect(p.settings.maxChatsPerSummary).toBe(6)
    expect(p.settings.summaryChunkSeparator).toBe('\\n\\n')
    expect(p.settings.queryChatCount).toBe(3)
  })

  it('형식이 같은 기존 값만 받고 모르는 키와 다른 형식은 버린다', () => {
    const p = createHypaV3Preset('x', { memoryTokensRatio: 0.9, maxChatsPerSummary: '3', nope: true, alwaysToggleOn: true })
    expect(p.name).toBe('x')
    expect(p.settings.memoryTokensRatio).toBe(0.9)
    expect(p.settings.maxChatsPerSummary).toBe(6)
    expect(p.settings.alwaysToggleOn).toBe(true)
    expect('nope' in p.settings).toBe(false)
  })

  it('객체가 아닌 기존 설정은 무시한다', () => {
    expect(createHypaV3Preset('a', [1, 2] as unknown as object).settings.memoryTokensRatio).toBe(0.2)
    expect(createHypaV3Preset('a', null as unknown as object).settings.memoryTokensRatio).toBe(0.2)
  })
})

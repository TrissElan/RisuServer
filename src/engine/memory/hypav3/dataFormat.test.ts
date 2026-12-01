import { describe, expect, it } from 'vitest'
import type { HypaV3Data, SerializableHypaV3Data } from '../../../domain/memory'
import { createHypaV3Preset } from '../../../domain/memory'
import { cleanOrphanedSummary, isSubset, splitBySeparator, toHypaV3Data, toSerializableHypaV3Data, wrapWithXml } from './dataFormat'
import { getCurrentHypaV3Preset } from './preset'
import { setup, makeChats } from './hypav3.testkit'

describe('toHypaV3Data / toSerializableHypaV3Data', () => {
    it('chatMemos 를 Set 으로 바꾸고 옛 필드 lastSelectedSummaries 를 뺀다', () => {
        const serial: SerializableHypaV3Data = {
            summaries: [{ text: 'a', chatMemos: ['m1', 'm2'], isImportant: true, tags: ['t'] }],
            lastSelectedSummaries: [0],
            categories: [{ id: 'c', name: 'n' }],
        }
        const data = toHypaV3Data(serial)
        expect(data.summaries[0].chatMemos).toEqual(new Set(['m1', 'm2']))
        expect('lastSelectedSummaries' in data).toBe(false)
        expect(data.categories).toEqual([{ id: 'c', name: 'n' }])
    })
    it('JSON 을 거치며 null 이 된 메모는 undefined 로 되돌린다', () => {
        const serial = JSON.parse(JSON.stringify({
            summaries: [{ text: 'a', chatMemos: [undefined, 'm2'], isImportant: false }],
        })) as SerializableHypaV3Data
        expect(serial.summaries[0].chatMemos[0]).toBeNull()
        const data = toHypaV3Data(serial)
        expect([...data.summaries[0].chatMemos]).toEqual([undefined, 'm2'])
    })
    it('Set 을 배열로 되돌리면 순서가 같다(왕복)', () => {
        const data: HypaV3Data = {
            summaries: [{ text: 'a', chatMemos: new Set(['b', 'a', 'c']), isImportant: false, tags: [] }],
            metrics: { lastImportantSummaries: [], lastRecentSummaries: [0], lastSimilarSummaries: [], lastRandomSummaries: [] },
        }
        const serial = toSerializableHypaV3Data(data)
        expect(serial.summaries[0].chatMemos).toEqual(['b', 'a', 'c'])
        expect(serial.metrics).toEqual(data.metrics)
        expect(toHypaV3Data(serial)).toEqual(data)
    })
})

describe('splitBySeparator', () => {
    it('문자열은 정규식으로 쓴다(기본값 \\\\n\\\\n 은 빈 줄)', () => {
        expect(splitBySeparator('a\n\nb\nc', '\\n\\n')).toEqual(['a', 'b\nc'])
        expect(splitBySeparator('a,b', ',')).toEqual(['a', 'b'])
    })
    it('/패턴/플래그 모양이면 그 정규식으로 나눈다', () => {
        expect(splitBySeparator('a1b2c', '/\\d/')).toEqual(['a', 'b', 'c'])
        expect(splitBySeparator('aXbxc', '/x/i')).toEqual(['a', 'b', 'c'])
    })
    it('올바르지 않은 정규식이면 빈 줄로 나눈다', () => {
        expect(splitBySeparator('a|b\n\nc', '(')).toEqual(['a|b', 'c'])
        expect(splitBySeparator('a|b\n\nc', '/(/')).toEqual(['a|b', 'c'])
    })
})

describe('cleanOrphanedSummary', () => {
    it('모든 메모가 현재 채팅에 있는 요약만 남긴다', () => {
        const { env } = setup()
        const chats = makeChats(['a', 'b', 'c'], 'c')
        const data: HypaV3Data = {
            summaries: [
                { text: 'ok', chatMemos: new Set(['c0', 'c1']), isImportant: false },
                { text: 'partial', chatMemos: new Set(['c1', 'gone']), isImportant: false },
                { text: 'none', chatMemos: new Set(['gone']), isImportant: true },
            ],
        }
        cleanOrphanedSummary(env, chats, data)
        expect(data.summaries.map(s => s.text)).toEqual(['ok'])
    })
    it('isSubset', () => {
        expect(isSubset(new Set(), new Set(['a']))).toBe(true)
        expect(isSubset(new Set(['a']), new Set(['a', 'b']))).toBe(true)
        expect(isSubset(new Set(['c']), new Set(['a', 'b']))).toBe(false)
    })
})

describe('wrapWithXml', () => {
    it('태그로 감싸고 앞뒤에 줄바꿈을 둔다', () => {
        expect(wrapWithXml('T', 'x')).toBe('<T>\nx\n</T>')
        expect(wrapWithXml('T', '')).toBe('<T>\n\n</T>')
    })
})

describe('getCurrentHypaV3Preset', () => {
    it('고른 번호의 프리셋을 돌려준다', () => {
        const presets = [createHypaV3Preset('a'), createHypaV3Preset('b', { maxChatsPerSummary: 9 })]
        expect(getCurrentHypaV3Preset({ hypaV3Presets: presets, hypaV3PresetId: 1 }).settings.maxChatsPerSummary).toBe(9)
    })
    it('없으면 오류', () => {
        expect(() => getCurrentHypaV3Preset({ hypaV3Presets: [], hypaV3PresetId: 0 })).toThrow('Preset not found. Please select a valid preset.')
        expect(() => getCurrentHypaV3Preset({ hypaV3Presets: undefined as any, hypaV3PresetId: 0 })).toThrow('Preset not found')
    })
})

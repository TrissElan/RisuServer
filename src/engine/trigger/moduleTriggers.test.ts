import { describe, expect, it } from 'vitest'
import type { RisuModule } from '../../domain/module'
import type { triggerscript } from '../../domain/script'
import { collectModuleTriggers } from './moduleTriggers'

const trig = (comment: string, lowLevelAccess?: boolean): triggerscript => ({ comment, type: 'manual', conditions: [], effect: [], lowLevelAccess })
const mod = (trigger: triggerscript[] | undefined, lowLevelAccess?: boolean): RisuModule => ({ id: 'm', name: 'm', description: '', trigger, lowLevelAccess } as RisuModule)

// 기대값은 원본 reference/src/ts/process/modules.ts:464-479 를 따라 손으로 구했다.
describe('collectModuleTriggers', () => {
    it('비어 있는 항목과 트리거 없는 모듈은 건너뛰고 순서대로 잇는다', () => {
        const a = trig('a')
        const b = trig('b')
        const c = trig('c')
        const result = collectModuleTriggers([null, mod([a, b]), undefined, mod(undefined), mod([c])])
        expect(result.map((t) => t.comment)).toEqual(['a', 'b', 'c'])
    })
    it('lowLevelAccess 를 모듈 값으로 제자리에서 덮는다', () => {
        const a = trig('a', false)
        const b = trig('b', true)
        const result = collectModuleTriggers([mod([a], true), mod([b], undefined)])
        expect(result[0]).toBe(a)
        expect(a.lowLevelAccess).toBe(true)
        expect(b.lowLevelAccess).toBeUndefined()
        expect('lowLevelAccess' in b).toBe(true)
    })
    it('모듈이 없으면 빈 배열', () => {
        expect(collectModuleTriggers([])).toEqual([])
    })
})

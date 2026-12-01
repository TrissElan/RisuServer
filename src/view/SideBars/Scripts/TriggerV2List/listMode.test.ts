// 목록 모드(listMode.ts)의 style 시험. 효과의 indent 는 가져온 데이터에서 올 수 있어, style 선언을 끼워 넣을 수 없어야 한다.
// 원본 TriggerV2List.svelte 2698-2895행의 v2EndIndent 표시는 margin-left 하나만 설정한다.
import { describe, expect, it } from 'vitest'
import { createTestView } from '../../../core/view.testkit'
import { TriggerV2List } from '../TriggerV2List'
import { triggerV2ListLocalState } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { TriggerV2ListLocator } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import { finiteOrZero } from './shared'

const LOCATOR: TriggerV2ListLocator = { kind: 'character', charIndex: 0 }

async function renderWith(indent: unknown) {
    const triggers = [
        { comment: '', type: 'manual', conditions: [], effect: [{ type: 'v2Header', code: '', indent: 0 }] },
        { comment: 'T', type: 'start', conditions: [], effect: [{ type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 }, { type: 'v2EndIndent', indent }] },
    ]
    const t = createTestView({ db: { characters: [{ type: 'character', triggerscript: triggers }] } as never })
    const state = triggerV2ListLocalState(t.session.local, LOCATOR)
    state.selectedIndex = 1
    state.selectedTriggerIndex = 1
    const value = triggers as never
    return (await TriggerV2List({ value, lowLevelAble: false, locator: LOCATOR }, t.ctx)).html
}

describe('목록 모드의 이펙트 들여쓰기 style', () => {
    it('숫자 indent 는 margin-left 로 그린다', async () => {
        const html = await renderWith(2)
        expect(html).toContain('margin-left: 2rem')
    })

    it('글 indent 에 style 선언을 끼워 넣어도 margin-left 하나만 나온다', async () => {
        const html = await renderWith('0;position:fixed;inset:0;background:url(http://x.example/)')
        expect(html).toContain('margin-left: 0rem')
        expect(html).not.toContain('position:fixed')
        expect(html).not.toContain('background:url')
        expect(html).not.toContain('x.example')
    })

    it('유한한 수가 아닌 indent 는 0 으로 그린다', () => {
        expect(finiteOrZero('abc')).toBe(0)
        expect(finiteOrZero(Number.POSITIVE_INFINITY)).toBe(0)
        expect(finiteOrZero('3')).toBe(3)
    })
})

// TriggerV2List 편집 칸 renderer 단위 시험. 원본과 같은 HTML 인지는 parity/viewSideBarTriggerV2EditorRest.test.ts 가
// 원본을 mount 해 견준다. 여기서는 44종류가 모두 renderer 를 갖고, bind:value 자리가 setEditField·setIfCondition·
// setAddElse 동작으로 이어지는지만 본다(공유 dispatch 가 아직 합쳐지지 않아도 renderer 자체를 검사한다).
import { describe, expect, it } from 'vitest'
import { makeDefaultEditType } from '../../../../../app/actions/SideBars/Scripts/TriggerV2List/defaultEditType'
import { createTestView } from '../../../../core/view.testkit'
import type { EditContext } from '../fields'
import { ARRAY_EDITORS, ARRAY_TYPES } from './array'
import { DATA_EDITORS, DATA_TYPES } from './data'
import { DEPRECATED_EDITORS, DEPRECATED_TYPES } from './deprecated'
import { DICTIONARY_EDITORS, DICTIONARY_TYPES } from './dictionary'
import { OTHERS_EDITORS, OTHERS_TYPES } from './others'

const LOCATOR = { kind: 'character', charIndex: 0 } as const
const SET_EDIT_FIELD = 'lib/SideBars/Scripts/TriggerV2List.svelte#setEditField'
const SET_IF_CONDITION = 'lib/SideBars/Scripts/TriggerV2List.svelte#setIfCondition'
const SET_ADD_ELSE = 'lib/SideBars/Scripts/TriggerV2List.svelte#setAddElse'

function edit(type: string, addElse = false): EditContext {
    return { ctx: createTestView().ctx, locator: LOCATOR, type, addElse }
}

const ALL: readonly (readonly [string, (typeof DATA_EDITORS)[string]])[] = [
    ...DATA_TYPES.map((t) => [t, DATA_EDITORS[t]] as const),
    ...ARRAY_TYPES.map((t) => [t, ARRAY_EDITORS[t]] as const),
    ...DICTIONARY_TYPES.map((t) => [t, DICTIONARY_EDITORS[t]] as const),
    ...OTHERS_TYPES.map((t) => [t, OTHERS_EDITORS[t]] as const),
    ...DEPRECATED_TYPES.map((t) => [t, DEPRECATED_EDITORS[t]] as const),
]

describe('TriggerV2List 편집 칸 renderer 단위', () => {
    it('편집 칸이 있는 41종류가 모두 renderer 를 가진다(noConfig 3종류는 editMode 가 그린다)', () => {
        expect(ALL).toHaveLength(41)
        expect(new Set(ALL.map(([t]) => t)).size).toBe(41)
    })

    for (const [type, renderer] of ALL) {
        it(`${type}: 기본값으로 편집 칸을 그리고 setEditField 로 잇는다`, async () => {
            const got = (await renderer(makeDefaultEditType(type), edit(type), [])).html
            expect(got.length).toBeGreaterThan(0)
            expect(got).toContain(SET_EDIT_FIELD)
        })
    }

    it('v2If: 조건은 setIfCondition, addElse 는 setAddElse 로 잇는다', async () => {
        const got = (await DEPRECATED_EDITORS.v2If(makeDefaultEditType('v2If'), edit('v2If', true), [])).html
        expect(got).toContain(SET_IF_CONDITION)
        expect(got).toContain(SET_ADD_ELSE)
        expect(got).toContain(' checked=""')
    })

    it('v2SetLorebookActivation: alwaysActive 체크는 setEditField(value) 로 잇는다', async () => {
        const got = (await DEPRECATED_EDITORS.v2SetLorebookActivation(makeDefaultEditType('v2SetLorebookActivation'), edit('v2SetLorebookActivation'), [])).html
        expect(got).toContain(SET_EDIT_FIELD)
        expect(got).toContain('&quot;field&quot;:&quot;value&quot;')
        expect(got).not.toContain(SET_ADD_ELSE)
    })
})

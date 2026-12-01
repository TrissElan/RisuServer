// 편집 칸 공용 위젯(fields.ts)의 구조 시험. 원본 TriggerV2List.svelte 의 bind:value 자리가
// setEditField·setIfCondition·setAddElse 동작과 올바른 인자로 이어지는지 본다.
// 원본과 같은 HTML 인지는 parity/viewSideBarTriggerV2Editor.test.ts 가 원본을 mount 해 견준다.
import { describe, expect, it } from 'vitest'
import { createTestView } from '../../../core/view.testkit'
import type { TriggerV2ListLocator } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import { editAddElse, editCheck, editCondition, editHelp, editLabel, editSelect, editText, editTextArea } from './fields'
import type { EditContext } from './fields'

const LOCATOR: TriggerV2ListLocator = { kind: 'character', charIndex: 0 }
const SET_EDIT_FIELD = 'lib/SideBars/Scripts/TriggerV2List.svelte#setEditField'
const SET_IF_CONDITION = 'lib/SideBars/Scripts/TriggerV2List.svelte#setIfCondition'
const SET_ADD_ELSE = 'lib/SideBars/Scripts/TriggerV2List.svelte#setAddElse'

function edit(type = 'v2SetVar'): EditContext {
    return { ctx: createTestView().ctx, locator: LOCATOR, type, addElse: false }
}

describe('TriggerV2List 편집 칸 공용 위젯', () => {
    it('editText: input 이 setEditField 를 type·field 인자와 함께 보낸다', async () => {
        const got = (await editText('var', 'x', edit())).html
        expect(got).toContain(`data-act-input="${SET_EDIT_FIELD}"`)
        expect(got).toContain('data-val-input="self"')
        expect(got).toContain('&quot;type&quot;:&quot;v2SetVar&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;var&quot;')
        expect(got).toContain('value="x"')
    })

    it('editTextArea: highlight 글칸이 setEditField 를 type·field 인자와 함께 보낸다', async () => {
        const got = (await editTextArea('value', 'note', edit())).html
        expect(got).toContain('<textarea')
        expect(got).toContain('data-act-input="lib/UI/GUI/TextAreaInput.svelte#input"')
        expect(got).toContain('&quot;type&quot;:&quot;v2SetVar&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;value&quot;')
        expect(got).toContain('note')
    })

    it('editSelect: select 가 setEditField 를 type·field 인자와 함께 보내고 고른 option 에 selected 가 붙는다', async () => {
        const got = (await editSelect('operator', '+=', [['=', 'Set'], ['+=', 'Add']], edit())).html
        expect(got).toContain(`data-act-change="${SET_EDIT_FIELD}"`)
        expect(got).toContain('data-val-change="self"')
        expect(got).toContain('&quot;type&quot;:&quot;v2SetVar&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;operator&quot;')
        expect(got).toContain('<option value="=" class="bg-darkbg appearance-none">Set</option>')
        expect(got).toContain('<option value="+=" class="bg-darkbg appearance-none" selected="">Add</option>')
    })

    it('editCondition: select 가 setIfCondition 을 type 인자와 함께 보낸다(bind 와 onchange 를 한 동작이 한다)', async () => {
        const got = (await editCondition('=', [['=', 'Equal'], ['≡', 'Truthy']], edit('v2IfAdvanced'))).html
        expect(got).toContain(`data-act-change="${SET_IF_CONDITION}"`)
        expect(got).toContain('data-val-change="self"')
        expect(got).toContain('&quot;type&quot;:&quot;v2IfAdvanced&quot;')
        expect(got).not.toContain(SET_EDIT_FIELD)
        expect(got).toContain('<option value="=" class="bg-darkbg appearance-none" selected="">Equal</option>')
    })

    it('editCheck: check 칸이 setEditField 를 type·field 인자와 함께 보낸다', async () => {
        const got = (await editCheck('value', true, 'Always', edit())).html
        expect(got).toContain('data-act-change="lib/UI/GUI/CheckInput.svelte#change"')
        expect(got).toContain('&quot;type&quot;:&quot;v2SetVar&quot;')
        expect(got).toContain('&quot;field&quot;:&quot;value&quot;')
        expect(got).toContain(' checked=""')
        expect(got).toContain('Always')
    })

    it('editAddElse: addElse 칸이 setAddElse 를 보낸다', async () => {
        const got = (await editAddElse(false, 'Add Else', edit())).html
        expect(got).toContain('data-act-change="lib/UI/GUI/CheckInput.svelte#change"')
        expect(got).toContain(`&quot;name&quot;:&quot;${SET_ADD_ELSE}&quot;`)
        expect(got).not.toContain('&quot;field&quot;')
        expect(got).toContain('Add Else')
    })

    it('editHelp: Help 단추가 showHelp 동작과 key 인자를 단다', async () => {
        const got = (await editHelp('v2Calculate', edit())).html
        expect(got).toContain('data-act="lib/Others/Help.svelte#showHelp"')
        expect(got).toContain('&quot;key&quot;:&quot;v2Calculate&quot;')
    })

    it('editLabel: 이름표 span, helpKey 가 있으면 Help 를 뒤에 붙인다', async () => {
        const plain = (await editLabel('Name', edit())).html
        expect(plain).toBe('<span class="block text-textcolor">Name</span>')
        const withHelp = (await editLabel('Options', edit(), 'v2GetAlertSelect')).html
        expect(withHelp).toContain('<span class="block text-textcolor">Options <button')
        expect(withHelp).toContain('&quot;key&quot;:&quot;v2GetAlertSelect&quot;')
    })
})

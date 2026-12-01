import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../session/actions'
import { createTestSession } from '../../../session/session.testkit'
import { registerUiGuiActions } from './index'

describe('registerUiGuiActions', () => {
    it('이 폴더의 동작 이름을 한 번씩 등록한다(이름이 겹치면 던진다)', () => {
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger })
        registerUiGuiActions(registry, { logger: t.logger })
        expect(registry.names().sort()).toEqual([
            'lib/UI/GUI/CheckInput.svelte#change',
            'lib/UI/GUI/ColorInput.svelte#clear',
            'lib/UI/GUI/ColorInput.svelte#input',
            'lib/UI/GUI/LazyPortal.svelte#seen',
            'lib/UI/GUI/MultiLangDisplay.svelte#select',
            'lib/UI/GUI/MultiLangInput.svelte#addLang',
            'lib/UI/GUI/MultiLangInput.svelte#inputDone',
            'lib/UI/GUI/MultiLangInput.svelte#selectLang',
            'lib/UI/GUI/MultiLangInput.svelte#setText',
            'lib/UI/GUI/MultiLangInput.svelte#toggleAdding',
            'lib/UI/GUI/NumberInput.svelte#change',
            'lib/UI/GUI/NumberInput.svelte#input',
            'lib/UI/GUI/OptionalInput.svelte#toggleNull',
            'lib/UI/GUI/OptionalInput.svelte#valToggle',
            'lib/UI/GUI/SegmentedControl.svelte#select',
            'lib/UI/GUI/SideBarArrow.svelte#close',
            'lib/UI/GUI/SideBarArrow.svelte#open',
            'lib/UI/GUI/SliderInput.svelte#key',
            'lib/UI/GUI/SliderInput.svelte#pointer',
            'lib/UI/GUI/SliderInput.svelte#toggle',
        ].sort())
        expect(() => registerUiGuiActions(registry, { logger: t.logger })).toThrow('이미 등록된 동작이다')
    })
})

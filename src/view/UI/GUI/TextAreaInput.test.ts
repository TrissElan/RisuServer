import { describe, expect, it } from 'vitest'
import { createTestView } from '../../core/view.testkit'
import { TextAreaInput } from './TextAreaInput'

// 원본에는 없다. 서버가 그린 자동완성 목록 div 를 브라우저가 채우므로 영역을 다시 그릴 때 고치지 않게 하는 표시(규약: core/actionAttrs.ts)
describe('TextAreaInput 의 자동완성 목록', () => {
    it('목록 div 에 data-morph-skip 이 달린다(textarea 갈래와 contenteditable 갈래 모두)', async () => {
        const plain = await TextAreaInput({ value: 'a' }, createTestView({ db: { hotkeys: [] } }).ctx)
        expect(plain.html).toContain('p-2 flex-col" data-morph-skip=""></div>')
        const view = createTestView({ db: { hotkeys: [] } })
        view.session.stores.disableHighlight.set(false)
        const rich = await TextAreaInput({ value: 'a', highlight: true }, view.ctx)
        expect(rich.html).toContain('contenteditable="true"')
        expect(rich.html).toContain('p-2 flex-col" data-morph-skip=""></div>')
        // 입력 칸 자신에는 달지 않는다(초점이 있을 때만 브라우저가 지킨다)
        expect(rich.html.match(/data-morph-skip/g)).toHaveLength(1)
    })
})

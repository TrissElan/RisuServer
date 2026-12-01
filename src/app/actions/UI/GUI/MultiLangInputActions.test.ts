// 기대값은 원본 MultiLangInput.svelte:19-67 을 손으로 따라가 구했다.
import { describe, expect, it } from 'vitest'
import { setupGuiActions } from './guiActions.testkit'
import { MULTILANG_INPUT_ACTION, effectiveMultiLangValue, multiLangInputState } from './MultiLangInputActions'

const BASE = '\n# `en`\nHi\n# `de`\nHallo'

function setup() {
    const t = setupGuiActions()
    const args = (extra: Record<string, unknown> = {}) => ({ instance: 'i', base: BASE, bind: t.ref('bind'), ...extra })
    return { ...t, args, state: () => multiLangInputState(t.session.local, 'i') }
}

describe('MultiLangInput 동작', () => {
    it('selectLang: 고른 언어를 바꾸고 정리한 글을 bind 에 준다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.selectLang, { ...t.args(), lang: 'de' })
        expect(t.state().selectedLang.get()).toBe('de')
        // parse(BASE) = { en: 'Hi', de: 'Hallo', xx: '\n\n' } → xx 를 지우고 다시 쓴다. 같은 글이므로 고친 valueObject 가 남는다.
        expect(t.events).toEqual([{ name: 'bind', input: BASE }])
        expect(t.state().edits.get()).toEqual({ base: BASE, valueObject: { en: 'Hi', de: 'Hallo' } })
    })

    it('selectLang: 다른 언어를 고르면 빈 언어가 지워진다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.addLang, { ...t.args(), lang: 'ko' })
        await t.run(MULTILANG_INPUT_ACTION.selectLang, { ...t.args(), lang: 'en' })
        expect(t.events).toEqual([{ name: 'bind', input: BASE }])
        // addLang 으로 ko 가 더해졌고 selectLang 이 그것을 지웠다. 결과 글이 base 와 같으므로 고친 것이 남는다.
        expect(t.state().edits.get()?.valueObject).toEqual({ en: 'Hi', de: 'Hallo' })
    })

    it('toggleAdding: addingLang 을 뒤집는다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.toggleAdding, t.args())
        expect(t.state().addingLang.get()).toBe(true)
        await t.run(MULTILANG_INPUT_ACTION.toggleAdding, t.args())
        expect(t.state().addingLang.get()).toBe(false)
        expect(t.events).toEqual([])
    })

    it('addLang: valueObject 에 빈 언어를 더하고 그 언어를 고르고 추가 창을 닫는다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.toggleAdding, t.args())
        await t.run(MULTILANG_INPUT_ACTION.addLang, { ...t.args(), lang: 'ko' })
        expect(t.state().addingLang.get()).toBe(false)
        expect(t.state().selectedLang.get()).toBe('ko')
        expect(t.state().edits.get()).toEqual({ base: BASE, valueObject: { en: 'Hi', de: 'Hallo', xx: '\n\n', ko: '' } })
        // 부모의 글은 아직 바뀌지 않는다(원본도 valueObject 만 고친다)
        expect(t.events).toEqual([])
    })

    it('addLang: 이미 있는 언어를 고르면 그 글이 빈 글로 덮인다(원본 그대로)', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.addLang, { ...t.args(), lang: 'de' })
        expect(t.state().edits.get()?.valueObject.de).toBe('')
    })

    it('setText: 지금 고른 언어 칸에 글을 넣고 부모에는 아직 주지 않는다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.setText, t.args(), 'Hello!')
        expect(t.state().edits.get()?.valueObject.en).toBe('Hello!')
        expect(t.events).toEqual([])
    })

    it('inputDone: 정리한 글을 bind 에 주고 onInput 을 부른다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.setText, t.args(), 'Hello!')
        await t.run(MULTILANG_INPUT_ACTION.inputDone, { ...t.args(), onInput: t.ref('onInput') })
        expect(t.events).toEqual([
            { name: 'bind', input: '\n# `en`\nHello!\n# `de`\nHallo' },
            { name: 'onInput', input: null },
        ])
        // 글이 바뀌었으므로 고친 것을 남기지 않는다(새 value 를 다시 푼다)
        expect(t.state().edits.get()).toBeNull()
    })

    it('inputDone: 고른 언어가 빈 글이어도 그 언어는 남는다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.addLang, { ...t.args(), lang: 'ko' })
        await t.run(MULTILANG_INPUT_ACTION.inputDone, { ...t.args(), onInput: null })
        expect(t.events).toEqual([{ name: 'bind', input: '\n# `en`\nHi\n# `de`\nHallo\n# `ko`\n' }])
    })

    it('inputDone: en 이 비면 공백 하나가 된다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.setText, t.args(), '')
        await t.run(MULTILANG_INPUT_ACTION.inputDone, { ...t.args(), onInput: null })
        expect(t.events).toEqual([{ name: 'bind', input: '\n# `en`\n \n# `de`\nHallo' }])
    })

    it('onInput 이 없어도 된다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.inputDone, { ...t.args(), onInput: null })
        expect(t.events.length).toBe(1)
    })

    it('입력 칸(instance)마다 상태가 따로이다', async () => {
        const t = setup()
        await t.run(MULTILANG_INPUT_ACTION.addLang, { ...t.args({ instance: 'other' }), lang: 'ko' })
        expect(t.state().selectedLang.get()).toBe('en')
        expect(multiLangInputState(t.session.local, 'other').selectedLang.get()).toBe('ko')
    })

    it('인자가 틀리면 거절한다', () => {
        const t = setup()
        expect(t.start(MULTILANG_INPUT_ACTION.addLang, t.args(), null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(MULTILANG_INPUT_ACTION.setText, t.args(), 3)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.start(MULTILANG_INPUT_ACTION.toggleAdding, { instance: 'i' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

describe('effectiveMultiLangValue', () => {
    it('부모의 글이 처음 글이면 정리한 글, 다른 글이면 그 글', () => {
        expect(effectiveMultiLangValue('a', { from: 'a', to: 'b' })).toBe('b')
        expect(effectiveMultiLangValue('c', { from: 'a', to: 'b' })).toBe('c')
    })
})

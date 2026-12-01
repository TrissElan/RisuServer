// 원본: reference/src/lib/UI/GUI/MultiLangInput.svelte
//
// 쓰는 방법
// - value: 다국어 글. bind: 원본의 bind:value(필수). 언어를 고르거나 입력이 끝나면 이 동작이 새 글(문자열)을 입력으로 받는다.
// - onInput: 원본의 onInput 콜백(동작 참조). 입력이 끝나 value 를 정리한 뒤 불린다.
// - className: 안쪽 TextAreaInput 에 그대로 간다. instance 는 서버만 쓰는 prop(원본 prop 이 아님): 입력 칸마다 다른 값(고른 언어 등 지역 상태의 열쇠).
//
// 부수 효과의 행선지(원본 → 여기)
//   script 최상위의 updateValue()(34행: 만들어질 때 value 를 정리해 부모에 다시 씀) → 그리는 중에 부모의 값을 쓸 수 없다. 만들어질 때의 value 와 정리한 글을 지역 상태(init)에 적어 두고
//     이 칸이 그리는 value 로 쓴다. 부모의 value 는 첫 언어 단추나 입력이 끝날 때 정리된 글로 바뀐다(app/actions/UI/GUI/MultiLangInputActions.ts 머리 주석).
//   $effect.pre(valueObject = parseMultilangString(value))(35-37행) → 그리는 쪽이 value 에서 바로 푼다(고쳐 둔 것은 edits 가 같은 value 인 동안만 쓴다).
// 안쪽 TextAreaInput 은 optimaizedInput 기본값(true)이다: 입력 12번째마다와 change 때만 서버로 간다(원본과 같다).
import { MULTILANG_INPUT, MULTILANG_INPUT_ACTION, effectiveMultiLangValue, multiLangInputState } from '../../../app/actions/UI/GUI/MultiLangInputActions'
import { currentMultiLangObject, initialMultiLangValue } from '../../../app/actions/UI/GUI/multiLangModel'
import { languageCodes, toLangName } from '../../../shared/multilang'
import { act, classAttr, dep, each, html, regionId, when } from '../../core'
import type { ActRef, Component } from '../../core'
import { refArg } from '../../core/refArg'
import { TextAreaInput } from './TextAreaInput'

export interface MultiLangInputProps {
    value: string
    bind: ActRef
    className?: string
    onInput?: ActRef
    instance?: string
}

export const MultiLangInput: Component<MultiLangInputProps> = async (props, ctx) => {
    const { value, bind, className = '', onInput, instance = 'default' } = props
    return ctx.region(regionId(MULTILANG_INPUT, instance), [
        dep.local(MULTILANG_INPUT), dep.db, dep.shared('textAreaSize'), dep.shared('textAreaTextSize'),
    ], async (c) => {
        const s = multiLangInputState(c.local, instance, () => ({ from: value, to: initialMultiLangValue(value) }))
        const base = effectiveMultiLangValue(value, s.init.get())
        const valueObject = currentMultiLangObject(base, s.edits.get())
        const selectedLang = s.selectedLang.get()
        const addingLang = s.addingLang.get()
        const common = { instance, base, bind: refArg(bind) }
        const langButton = (name: string, lang: string, extra: string) => html`<button${classAttr(extra, { 'ring-1': name === lang })}${act({ name: MULTILANG_INPUT_ACTION.selectLang, args: { ...common, lang } })}>${toLangName(lang)}</button>`
        const textArea = await TextAreaInput({
            autocomplete: 'off',
            value: valueObject[selectedLang],
            bind: { name: MULTILANG_INPUT_ACTION.setText, args: common },
            onInput: { name: MULTILANG_INPUT_ACTION.inputDone, args: { ...common, onInput: refArg(onInput) } },
            className,
            instance: `${MULTILANG_INPUT}/${instance}`,
        }, c)
        return html`<div class="flex flex-wrap max-w-fit p-1 gap-2">${each(Object.keys(valueObject), (lang) => when(lang !== 'xx', () => langButton(selectedLang, lang, 'bg-bgcolor py-2 rounded-lg px-4')))}<button${classAttr('text-nowrap bg-bgcolor py-2 rounded-lg px-4', { 'ring-1': addingLang })}${act({ name: MULTILANG_INPUT_ACTION.toggleAdding, args: common })}>+</button></div>${when(addingLang, () => html`<div class="m-1 p-1 g-2 flex max-w-fit rounded-md border-t-bgcolor flex-wrap gap-1">${each(languageCodes, (lang) => when(toLangName(lang) !== lang, () => html`<button class="bg-bgcolor py-2 rounded-lg px-4 text-nowrap"${act({ name: MULTILANG_INPUT_ACTION.addLang, args: { ...common, lang } })}>${toLangName(lang)}</button>`))}</div>`)}${textArea}`
    })
}

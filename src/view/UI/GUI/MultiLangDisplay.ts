// 원본: reference/src/lib/UI/GUI/MultiLangDisplay.svelte
//
// 쓰는 방법: value 는 다국어 글(parseMultilangString 이 푸는 글), markdown 이면 고른 언어의 글을 마크다운으로 그린다.
// instance 는 서버만 쓰는 prop 이다(원본 prop 이 아님). 고른 언어는 이 위젯의 지역 상태이므로, 한 화면에 이 위젯이 여럿이면 위젯마다 다른 instance 를 준다.
//
// 부수 효과의 행선지(원본 → 여기)
//   $effect.pre(selectedLang = defaultLang): defaultLang 이 바뀌면 고른 언어를 되돌리는 효과 → 지역 상태에 '어느 defaultLang 아래에서 골랐는지'를 함께 적어 그리는 쪽이 같은 결과를 계산한다
//     (app/actions/UI/GUI/MultiLangDisplayActions.ts 머리 주석. 효과를 따로 두지 않는다).
// 원본이 읽는 값: DBState.db.language(사용자 언어), $ColorSchemeTypeStore(값이 'dark'·'light' 글이라 둘 다 참이다. 원본이 그렇게 읽는다).
import { MULTILANG_DISPLAY, MULTILANG_DISPLAY_ACTION, multiLangDisplayState } from '../../../app/actions/UI/GUI/MultiLangDisplayActions'
import { defaultMultiLang, sortMultiLangs } from '../../../app/actions/UI/GUI/multiLangModel'
import { parseMultilangString, toLangName } from '../../../shared/multilang'
import { act, classAttr, dep, each, html, raw, regionId, when } from '../../core'
import type { Component } from '../../core'

export interface MultiLangDisplayProps {
    value: string
    markdown?: boolean
    instance?: string
}

export const MultiLangDisplay: Component<MultiLangDisplayProps> = async (props, ctx) => {
    const { value, markdown = false, instance = 'default' } = props
    return ctx.region(regionId(MULTILANG_DISPLAY, instance), [dep.local(MULTILANG_DISPLAY), dep.db, dep.shared('ColorSchemeTypeStore')], async (c) => {
        const valueObject = parseMultilangString(value)
        const userLang = c.getDatabase()?.language
        const defaultLang = defaultMultiLang(valueObject, userLang)
        const selection = multiLangDisplayState(c.local, instance).selection.get()
        const selectedLang = selection !== null && selection.forDefault === defaultLang ? selection.lang : defaultLang
        const sorted = sortMultiLangs(valueObject, userLang)
        const keyCount = Object.keys(valueObject).length

        const button = (lang: string) => html`<button${classAttr('bg-bgcolor py-2 rounded-lg px-4', { 'ring-1': selectedLang === lang })}${act({ name: MULTILANG_DISPLAY_ACTION.select, stop: true, args: { instance, lang, defaultLang } })}>${toLangName(lang)}</button>`

        const body = markdown ? raw(await c.services.parseMarkdown(valueObject[selectedLang])) : html`${valueObject[selectedLang]}`
        return html`<div class="flex flex-col"><div class="flex flex-wrap max-w-fit p-1 gap-2 items-center">${sorted.priority ? html`${when(sorted.priority !== 'xx' || keyCount === 1, () => button(sorted.priority as string))}${when(sorted.rest.length > 0, () => html`<div class="border-l border-l-selected h-6"></div>`)}` : ''}${each(sorted.rest, (lang) => when(lang !== 'xx' || keyCount === 1, () => button(lang)))}</div><div${classAttr('ml-2 max-w-full wrap-break-word text chat chattext prose', { 'prose-invert': c.stores.ColorSchemeTypeStore.get() })}>${body}</div></div>`
    })
}

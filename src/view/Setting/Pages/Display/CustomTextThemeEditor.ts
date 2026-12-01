// 원본: reference/src/lib/Setting/Pages/Display/CustomTextThemeEditor.svelte (전체)
//
// 사용자 지정 글자 색 편집. 글자 테마가 'custom' 일 때만 그린다. 동작은 src/app/actions/Setting/Pages/Display/CustomTextThemeEditorActions.ts 에 있다.
// ColorInput 의 bind:value 는 setColor, oninput 은 applyTheme 로 단다.
import {
    CUSTOM_TEXT_THEME_COLORS, CUSTOM_TEXT_THEME_EDITOR, CUSTOM_TEXT_THEME_EDITOR_ACTION as A,
} from '../../../../app/actions/Setting/Pages/Display/CustomTextThemeEditorActions'
import { dep, EMPTY, html, regionId } from '../../../core'
import type { Component } from '../../../core'
import { ColorInput } from '../../../UI/GUI/ColorInput'

export const CustomTextThemeEditor: Component = async (_props, ctx) => {
    return ctx.region(regionId(CUSTOM_TEXT_THEME_EDITOR), [dep.db], async (c) => {
        const db = c.getDatabase()!
        if (db.textTheme !== 'custom') {
            return EMPTY
        }
        const rows = await Promise.all(CUSTOM_TEXT_THEME_COLORS.map(async ([key, name, nullable]) => {
            const input = await ColorInput({
                nullable,
                value: db.customTextTheme[key],
                bind: { name: A.setColor, args: { key } },
                oninput: { name: A.applyTheme },
            }, c)
            return html`<div class="flex items-center mt-2">${input}<span class="ml-2">${name}</span></div>`
        }))
        return html`${rows}`
    })
}

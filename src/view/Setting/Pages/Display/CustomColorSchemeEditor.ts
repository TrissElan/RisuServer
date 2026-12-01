// 원본: reference/src/lib/Setting/Pages/Display/CustomColorSchemeEditor.svelte (전체)
//
// 사용자 지정 색 구성 편집. 색 구성 이름이 'custom' 일 때만 그린다. 동작은 src/app/actions/Setting/Pages/Display/CustomColorSchemeEditorActions.ts 에 있다.
// 원본 <style> 블록(.native-color-input)은 범위 class(scopeClass)로 색 칸에 단다.
// 색 칸은 원본과 같은 브라우저 기본 <input type="color"> 이다. bind:value 와 oninput 은 한 이벤트(input)에서 한 동작(setColor)이 이어서 한다.
import { CUSTOM_COLOR_SCHEME_EDITOR, CUSTOM_COLOR_SCHEME_EDITOR_ACTION as A } from '../../../../app/actions/Setting/Pages/Display/CustomColorSchemeEditorActions'
import type { CustomColorKey } from '../../../../app/actions/Setting/Pages/Display/CustomColorSchemeEditorActions'
import { act, attr, dep, EMPTY, html, icon, regionId, scopeClass } from '../../../core'
import type { Component } from '../../../core'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'

const SCOPE = scopeClass('lib/Setting/Pages/Display/CustomColorSchemeEditor.svelte')

// 원본 CustomColorSchemeEditor.svelte:11-21
const colors: readonly (readonly [CustomColorKey, string])[] = [
    ['bgcolor', 'Background'],
    ['darkbg', 'Dark Background'],
    ['borderc', 'Color 1'],
    ['selected', 'Color 2'],
    ['draculared', 'Color 3'],
    ['darkBorderc', 'Color 4'],
    ['darkbutton', 'Color 5'],
    ['textcolor', 'Text Color'],
    ['textcolor2', 'Text Color 2'],
]

export const CustomColorSchemeEditor: Component = async (_props, ctx) => {
    return ctx.region(regionId(CUSTOM_COLOR_SCHEME_EDITOR), [dep.db], async (c) => {
        const db = c.getDatabase()!
        if (db.colorSchemeName !== 'custom') {
            return EMPTY
        }
        const scheme = db.customColorScheme
        const select = await SelectInput({
            className: 'mt-2',
            value: scheme.type,
            onchange: { name: A.setType },
            children: html`${await OptionInput({ value: 'light', bound: scheme.type === 'light', children: html`Light` }, c)}${await OptionInput({ value: 'dark', bound: scheme.type === 'dark', children: html`Dark` }, c)}`,
        }, c)
        const rows = colors.map(([key, name]) =>
            html`<div class="flex items-center mt-2"><input type="color" class="native-color-input ${SCOPE}"${attr('aria-label', name)}${attr('value', scheme[key])}${act({ name: A.setColor, args: { key }, event: 'input', value: 'self' })}><span class="ml-2">${name}</span></div>`)
        return html`<div class="border border-darkborderc p-2 m-2 rounded-md">${select}${rows}<div class="grow flex justify-end"><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${act({ name: A.exportScheme })}>${icon('DownloadIcon', { size: 18 })}</button><button class="text-textcolor2 hover:text-green-500 cursor-pointer"${act({ name: A.importScheme })}>${icon('HardDriveUploadIcon', { size: 18 })}</button></div></div>`
    })
}

// 원본: reference/src/lib/Setting/Pages/Display/ColorSchemeSelect.svelte (전체)
//
// 색 구성 단추 목록. 동작은 src/app/actions/Setting/Pages/Display/ColorSchemeSelectActions.ts 에 있다.
// 원본 <style> 블록(.palette-wheel, .palette-wheel-fill)은 범위 class(scopeClass)로 두 span 에 단다(원본 컴파일 결과와 같은 요소).
import { COLOR_SCHEME_SELECT, COLOR_SCHEME_SELECT_ACTION as A } from '../../../../app/actions/Setting/Pages/Display/ColorSchemeSelectActions'
import { colorSchemeList, colorSchemePresets } from '../../../../domain/colorscheme'
import type { ColorScheme } from '../../../../domain/colorscheme'
import { act, attr, classAttr, dep, html, regionId, scopeClass } from '../../../core'
import type { Component, Html } from '../../../core'

const SCOPE = scopeClass('lib/Setting/Pages/Display/ColorSchemeSelect.svelte')

// 원본 ColorSchemeSelect.svelte:11-20
const formatSchemeName = (name: string) => {
    if (name === 'custom') {
        return 'Custom'
    }
    return name
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
}

// 원본 ColorSchemeSelect.svelte:22-26
const paletteStyle = (scheme: ColorScheme) => {
    const { bgcolor, darkbg, borderc, selected } = scheme
    return `background: conic-gradient(from 45deg, ${bgcolor} 0deg 90deg, ${darkbg} 90deg 180deg, ${borderc} 180deg 270deg, ${selected} 270deg 360deg);`
}

const BUTTON_CLASS = 'flex min-h-28 flex-col items-center justify-center gap-2 rounded-md border p-3 text-center transition-colors hover:bg-darkbutton focus:outline-hidden focus:ring-2 focus:ring-borderc'

function schemeButton(name: string, title: string, label: string, scheme: ColorScheme, current: string): Html {
    const on = current === name
    return html`<button type="button"${classAttr(BUTTON_CLASS, { 'border-borderc': on, 'border-darkborderc': !on, 'bg-darkbutton': on })}${attr('aria-pressed', String(on))}${attr('title', title)}${act({ name: A.select, args: { name } })}><span class="palette-wheel relative h-14 w-14 overflow-hidden rounded-full shadow-sm ${SCOPE}" aria-hidden="true"><span class="palette-wheel-fill ${SCOPE}"${attr('style', paletteStyle(scheme))}></span></span><span class="w-full truncate text-sm text-textcolor">${label}</span></button>`
}

export const ColorSchemeSelect: Component = async (_props, ctx) => {
    return ctx.region(regionId(COLOR_SCHEME_SELECT), [dep.db], async (c) => {
        const db = c.getDatabase()!
        const current = db.colorSchemeName
        const buttons = colorSchemeList.map((scheme) => schemeButton(scheme, formatSchemeName(scheme), formatSchemeName(scheme), colorSchemePresets[scheme] as ColorScheme, current))
        const custom = schemeButton('custom', 'Custom', 'Custom', db.customColorScheme, current)
        return html`<span class="text-textcolor mt-4">${c.language.colorScheme}</span><div class="mt-2 grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">${buttons}${custom}</div>`
    })
}

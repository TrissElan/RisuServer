// 원본: reference/src/lib/Others/Help.svelte
import { act, attr, html, icon } from '../core'
import type { Component } from '../core'
import type { LanguageTable } from '../../shared/lang'

export interface HelpProps {
    unrecommended?: boolean
    key: keyof LanguageTable['help']
    name?: string
}

// 원본의 onclick 은 alertMd(language.help[key]) 이다. 서버판은 키를 인자로 받는 동작이다(src/app/session/alertCompActions.ts 의 helpShow).
export const HELP_ACTION = 'lib/Others/Help.svelte#showHelp'

export const Help: Component<HelpProps> = async ({ unrecommended = false, key, name = '' }, ctx) => {
    const inner = key === 'experimental'
        ? html`<div class="text-red-500 hover:text-green-500">${icon('FlaskConicalIcon', { size: 16 })}</div>`
        : unrecommended
            ? html`<div class="text-red-500 hover:text-green-500">${icon('TriangleAlert', { size: 14 })}</div>`
            : icon('CircleQuestionMarkIcon', { size: 14 })
    return html`<button${attr('title', name + ' ' + ctx.language.showHelp)} class="relative help inline-flex items-center cursor-default hover:text-green-500" style="vertical-align: -2px;"${act({ name: HELP_ACTION, args: { key } })}>${inner}</button>`
}

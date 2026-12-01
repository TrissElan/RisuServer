// 원본: reference/src/lib/Setting/Pages/Communities.svelte (전체)
// 세 단추는 바깥 주소를 여는 단추이다. 원본 onclick 의 openURL(주소)은 브라우저에서 창을 여는 일이라 요소의 data-client="open-url"(규약: src/view/core/actionAttrs.ts)로 둔다. 서버 동작은 없다.
import { act, html } from '../../core'
import type { Component } from '../../core'

const BUTTON_CLASS = 'drop-shadow-lg p-3 border-darkbutton border-solid mt-2 flex justify-center items-center ml-2 mr-2 border-1 hover:bg-selected text-sm'

export const Communities: Component = async (_props, ctx) => {
    return html`<h2 class="mb-2 text-2xl font-bold mt-2">${ctx.language.community}</h2> <button${act({ name: '', client: 'open-url', clientArg: 'https://github.com/kwaroran/RisuAI' })} class="${BUTTON_CLASS}">Github</button> <button${act({ name: '', client: 'open-url', clientArg: 'https://discord.gg/JzP8tB9ZK8' })} class="${BUTTON_CLASS}">Discord</button> <button${act({ name: '', client: 'open-url', clientArg: 'https://www.patreon.com/RisuAI' })} class="${BUTTON_CLASS}">Support Project</button>`
}

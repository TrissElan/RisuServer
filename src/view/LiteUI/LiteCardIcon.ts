// 원본: reference/src/lib/LiteUI/LiteCardIcon.svelte (35줄 전체)
//
// 가벼운 화면(원본 reference/src/LiteMain.svelte)의 카드 단추. onclick 은 부모의 동작 참조이다(원본의 onclick 콜백 자리).
// 그림 주소는 원본과 같은 허브 주소(HUB_URL + '/resource/' + card.img)이다. 원본의 {#key card.img} 는 그림이 바뀔 때 요소를 새로 만드는 것이라 마크업은 같다.
import { HUB_URL } from '../../app/realm/hubTypes'
import type { hubType } from '../../app/realm/hubTypes'
import { act, attr, each, html, when } from '../core'
import type { ActRef, Component } from '../core'

export interface LiteCardIconProps {
    card: hubType
    onclick?: ActRef
}

export const LiteCardIcon: Component<LiteCardIconProps> = async ({ card, onclick }) => {
    return html`<button class="border p-4 flex hover:ring-2 rounded-md transition items-start justify-start"${onclick ? act({ ...onclick, event: 'click' }) : ''}><div class="bg-white rounded-md shadow-md p-4 relative w-32 h-48 min-w-32 min-h-48"><img${attr('src', HUB_URL + '/resource/' + card.img)}${attr('alt', card.name)} class="absolute inset-0 w-full h-full object-cover rounded-md"></div><div class="ml-4 mt-4 flex flex-col items-start text-start"><h2 class="text-lg font-semibold break-all line-clamp-1">${card.name}</h2>${card.hidden
        ? html`<span class="text-sm text-red-500 line-clamp-1 text-wrap max-w-full break-all whitespace-pre-wrap">Private</span>`
        : when(card.authorname, () => html`<span class="text-sm text-gray-500 line-clamp-1 text-wrap max-w-full break-all whitespace-pre-wrap">By ${card.authorname}</span>`)}<p class="text-xs text-gray-500 line-clamp-2 text-wrap max-w-full wrap-break-word whitespace-pre-wrap mt-2">${card.desc}</p><div class="mt-2 w-full flex flex-wrap">${each(card.tags, (tag) => when(tag, () => html`<div class="bg-gray-200 text-gray-800 text-xs font-semibold rounded-full p-2 mt-2 ml-2">${tag}</div>`))}</div></div></button>`
}

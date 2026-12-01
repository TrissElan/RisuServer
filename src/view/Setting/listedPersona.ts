// 원본: reference/src/lib/Setting/listedPersona.svelte (전체)
//
// 페르소나 목록 창. 페르소나 줄을 누르면 그 페르소나로 바꾸고 close 를 부른다(동작 src/app/actions/Setting/preset/ListedPersonaActions.ts).
// ✖ 단추는 부모가 준 close 동작 참조를 바로 단다. 원본 <style> 의 .break-any 는 범위 class(scopeClass)로 안쪽 상자에 단다.
// DB(personas, selectedPersona)가 바뀌면 이 창이 다시 그려지도록 자기 영역을 가진다(원본은 DBState 를 직접 읽었다).
import { LISTED_PERSONA, LISTED_PERSONA_ACTION } from '../../app/actions/Setting/preset/ListedPersonaActions'
import { act, classAttr, dep, each, html, icon, regionId, scopeClass, when } from '../core'
import type { ActRef, Component } from '../core'
import { refArg } from '../core/refArg'

const SCOPE = scopeClass('lib/Setting/listedPersona.svelte')

export interface ListedPersonaProps {
    // 원본의 close 콜백. 동작 참조로 받는다.
    close?: ActRef
}

export const ListedPersona: Component<ListedPersonaProps> = async ({ close }, ctx) => {
    return ctx.region(regionId(LISTED_PERSONA), [dep.db], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const closeButton = close ? act({ ...close, event: 'click' }) : ''
        return html`<div class="absolute w-full h-full z-40 bg-black/50 flex justify-center items-center"><div class="bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl w-96 max-h-full overflow-y-auto ${SCOPE}"><div class="flex items-center text-textcolor mb-4"><h2 class="mt-0 mb-0 font-bold">${language.persona}</h2><div class="grow flex justify-end"><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer items-center"${closeButton}>${icon('XIcon', { size: 24 })}</button></div></div>${
            each(db.personas, (persona, i) => html`<button${act({ name: LISTED_PERSONA_ACTION.select, args: { index: i, close: refArg(close) } })}${classAttr('flex items-center text-textcolor border-t-1 border-solid border-0 border-darkborderc p-2 cursor-pointer', { 'bg-selected': i === db.selectedPersona })}><span class="overflow-x-auto whitespace-nowrap w-full text-left"><span class="font-medium">${persona.name}</span> ${
                when(persona.note, () => html`<span class="opacity-75"> / ${persona.note}</span>`)
            }</span></button>`)
        }</div></div>`
    })
}

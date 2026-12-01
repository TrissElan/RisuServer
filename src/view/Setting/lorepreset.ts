// 원본: reference/src/lib/Setting/lorepreset.svelte (전체)
//
// 로어북 목록 창. 동작은 src/app/actions/Setting/preset/LorepresetActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// editMode 는 지역 상태이다. ✖ 단추는 부모가 준 close 동작 참조를 바로 단다. 원본 <style> 의 .break-any 는 범위 class(scopeClass)로 안쪽 상자에 단다.
// 지우기 단추의 onkeydown(Enter 이면 e.currentTarget.click())은 같은 동작을 keydown(Enter)에도 다는 것으로 옮겼다.
// DB(loreBook, loreBookPage)가 바뀌면 이 창이 다시 그려지도록 자기 영역을 가진다(원본은 DBState 를 직접 읽었다).
import { LOREPRESET, LOREPRESET_ACTION, lorepresetLocalState } from '../../app/actions/Setting/preset/LorepresetActions'
import { act, acts, classAttr, dep, html, icon, regionId, scopeClass } from '../core'
import type { ActRef, Component } from '../core'
import { TextInput } from '../UI/GUI/TextInput'

const SCOPE = scopeClass('lib/Setting/lorepreset.svelte')

export interface LorepresetProps {
    // 원본의 close 콜백. 동작 참조로 받는다.
    close?: ActRef
}

export const Lorepreset: Component<LorepresetProps> = async ({ close }, ctx) => {
    return ctx.region(regionId(LOREPRESET), [dep.db, dep.local(LOREPRESET)], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const editMode = lorepresetLocalState(c.local).editMode.get()
        const closeButton = close ? act({ ...close, event: 'click' }) : ''
        const rows = await Promise.all(db.loreBook.map(async (lore, ind) => {
            const name = editMode
                ? await TextInput({ value: lore.name, bind: { name: LOREPRESET_ACTION.setName, args: { index: ind } }, placeholder: 'string', padding: false }, c)
                : html`<span>${lore.name}</span>`
            const remove = { name: LOREPRESET_ACTION.remove, args: { index: ind } }
            return html`<button${act({ name: LOREPRESET_ACTION.select, args: { index: ind } })}${classAttr('flex items-center text-textcolor border-t-1 border-solid border-0 border-darkborderc p-2 cursor-pointer', { 'bg-selected': ind === db.loreBookPage })}>${name}<div class="grow flex justify-end"><div class="text-textcolor2 hover:text-green-500 cursor-pointer" role="button" tabindex="0"${acts({ ...remove, event: 'click', stop: true }, { ...remove, event: 'keydown', keys: ['Enter'], stop: true })}>${icon('TrashIcon', { size: 18 })}</div></div></button>`
        }))
        return html`<div class="absolute w-full h-full z-40 bg-black/50 flex justify-center items-center"><div class="bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl w-96 max-h-full overflow-y-auto ${SCOPE}"><div class="flex items-center text-textcolor mb-4"><h2 class="mt-0 mb-0">${language.loreBook}</h2><div class="grow flex justify-end"><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer items-center"${closeButton}>${icon('XIcon', { size: 24 })}</button></div></div>${rows}<div class="flex mt-2 items-center"><button class="text-textcolor2 hover:text-green-500 cursor-pointer mr-1"${act({ name: LOREPRESET_ACTION.add })}>${icon('PlusIcon')}</button><button class="text-textcolor2 hover:text-green-500 cursor-pointer"${act({ name: LOREPRESET_ACTION.toggleEdit })}>${icon('SquarePenIcon', { size: 18 })}</button></div></div></div>`
    })
}

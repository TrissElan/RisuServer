// 원본: reference/src/lib/Setting/Pages/PersonaSettings.svelte (전체)
//
// 설정의 페르소나 쪽. 동작은 src/app/actions/Setting/Pages/Persona/PersonaSettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - {#await getCharImage(...)} 는 서버가 기다렸다가 then 쪽 마크업을 그린다(ctx.services.getCharImage).
// - bind:value 와 bind:check 는 값(value, check)과 동작 참조(bind)로 옮겼다. 입력이 오면 동작이 DB 를 고친다.
// - 끌어서 순서 바꾸기(Sortable. 원본 script 의 stb, createStb, onMount, onDestroy): 원본은 sortablejs 가 끄는 동안 DOM 에서 요소를 직접 옮기고, onEnd 가 끝난 뒤의 DOM 순서(data-risu-idx)를 읽는다.
//   서버판은 목록 요소를 dragstart·dragover·dragend 로 받는다(동작 reorderStart, reorderOver, reorderEnd. 브라우저가 하는 일은 data-client 의 drag-set-data·drop-effect).
//   끄는 동안의 순서는 지역 상태(order)이고 목록 영역이 그 순서로 그린다(요소는 data-item 으로 짝지어 옮기므로 끄는 요소가 사라지지 않는다). data-risu-idx 는 원본처럼 원래 순번이다.
//   onMount(createStb), onDestroy 와 {#key sorted} 는 view 에 두지 않았다(끌기가 끝나면 목록 영역이 다시 그려진다).
//   원본과 다른 점(sortablejs 의 소스는 이 저장소에 없어 알려진 동작을 기준으로 했다. 추정이 섞여 있다)
//   - 끝난 뒤의 순서는 같다: 끄는 요소가 놓인 자리의 순서로 personas 가 바뀌고, 고른 페르소나를 따라간다.
//   - 끄는 동안 자리가 바뀌는 때: sortablejs 는 끄는 요소가 다른 요소 위에 들어서면 바로 앞뒤를 바꾼다. 서버판은 지나가는 요소의 왼쪽 절반이면 그 앞에, 오른쪽 절반이면 뒤에 둔다(같은 입력이 되풀이돼도 같은 결과이도록).
//   - 끄는 요소의 모양: sortablejs 는 chosenClass·ghostClass 등을 붙인다. 서버판은 브라우저의 기본 끌기 그림과 제자리의 요소를 그대로 둔다(class 를 붙이지 않는다).
//   - 목록 끝의 '+' 칸은 sortablejs 에서는 끌 수도, 그 뒤로 끌려 들어갈 수도 있다(요소만 움직이고 순서에는 영향이 없다). 서버판은 '+' 칸을 끌 수 없고, 끄는 요소는 '+' 칸 뒤로 갈 수 없다.
//   - 터치 화면: sortablejs 는 300ms 눌러야 끌기가 시작되는 자체 끌기를 쓴다. 서버판은 브라우저의 기본 끌기(draggable)에 맡기므로 터치 화면에서의 모양은 브라우저에 달렸다.
//   - 요소의 draggable="true" 는 원본에 없다. sortablejs 는 누르는 순간 이 속성을 붙였다 뗀다.
// - 입력 칸이 여럿이므로 TextAreaInput 에 서버만 쓰는 instance 를 준다.
import { PERSONA_SETTINGS, PERSONA_SETTINGS_ACTION as A, PERSONA_SORT_DRAG_TYPE, personaSettingsLocalState } from '../../../app/actions/Setting/Pages/Persona/PersonaSettingsActions'
import { acts, attr, classAttr, dep, html, item, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { BaseRoundedButton } from '../../UI/BaseRoundedButton'
import { Button } from '../../UI/GUI/Button'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'

// 원본 {#await getCharImage(...)}{:then im} <div ... style={im}>. 아이콘이 없으면 style 이 없는 칸이다.
async function iconBox(cls: string, on: boolean, icon: string, type: 'css' | 'lgcss', ctx: ViewContext, onlyBase = false): Promise<Html> {
    if (icon === '') {
        return html`<div${classAttr(cls, onlyBase ? undefined : { 'ring-3': on })}></div>`
    }
    const im = await ctx.services.getCharImage(icon, type)
    return html`<div${classAttr(cls, onlyBase ? undefined : { 'ring-3': on })}${attr('style', im)}></div>`
}

export const PersonaSettings: Component = async (_props, ctx) => {
    return ctx.region(regionId(PERSONA_SETTINGS), [dep.db], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const persona = db.personas[db.selectedPersona]
        const boxClass = 'rounded-md h-20 w-20 shadow-lg bg-textcolor2 cursor-pointer hover:text-green-500'
        // 목록 영역: 끄는 동안 바뀌는 순서(지역 상태 order)를 읽으므로 바깥 쪽과 따로 다시 그린다.
        const list = await c.region(regionId(PERSONA_SETTINGS, 'list'), [dep.db, dep.local(PERSONA_SETTINGS)], async (lc) => {
            const order = personaSettingsLocalState(lc.local).order.get()
            const seq = (order ?? db.personas.map((_, i) => i)).filter((i) => i < db.personas.length)
            const sortData = JSON.stringify({ data: { [PERSONA_SORT_DRAG_TYPE]: 'true' }, effectAllowed: 'move' })
            const buttons = await Promise.all(seq.map(async (i) => html`<button data-risu-idx="${i}"${item(i)} draggable="true"${acts(
                { name: A.select, args: { index: i } },
                { name: A.reorderStart, event: 'dragstart', args: { index: i }, client: 'drag-set-data', clientArg: sortData },
                { name: A.reorderOver, event: 'dragover', args: { index: i }, fields: ['clientX'], measure: ['self'], dragtype: PERSONA_SORT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
                { name: A.reorderEnd, event: 'dragend' },
            )}>${await iconBox(boxClass, i === db.selectedPersona, db.personas[i].icon, 'css', lc)}</button>`))
            return html`${buttons}`
        })
        const userIconBox = await iconBox('rounded-md h-28 w-28 shadow-lg bg-textcolor2 cursor-pointer hover:text-green-500', false, db.userIcon, persona.largePortrait ? 'lgcss' : 'css', c, true)
        const addButton = await BaseRoundedButton({
            onClick: { name: A.add },
            children: html`<svg viewBox="0 0 24 24" width="1.2em" height="1.2em"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg>`,
        }, c)
        const nameInput = await TextInput({ marginBottom: true, size: 'lg', placeholder: 'User', value: db.username, bind: { name: A.setName } }, c)
        const noteInput = await TextInput({ marginBottom: true, size: 'lg', value: db.userNote, placeholder: language.personaNotePlaceholder, bind: { name: A.setNote } }, c)
        const promptInput = await TextAreaInput({
            autocomplete: 'off', value: db.personaPrompt, bind: { name: A.setPrompt }, instance: 'personaPrompt',
            placeholder: `Put the description of this persona here.\nExample: [<user> is a 20 year old girl.]`,
        }, c)
        const exportButton = await Button({ onclick: { name: A.exportPersona }, children: html`${language.export}` }, c)
        const importButton = await Button({ onclick: { name: A.importPersona }, children: html`${language.import}` }, c)
        const removeButton = await Button({ styled: 'danger', onclick: { name: A.remove }, children: html`${language.remove}` }, c)
        const largePortrait = await CheckInput({ check: persona.largePortrait, bind: { name: A.setLargePortrait }, children: html`${language.largePortrait}` }, c)
        return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.persona}</h2><div class="p-4 rounded-md border-darkborderc border mb-2 flex-wrap flex gap-2 w-full max-w-full min-w-0"${acts({ name: '', event: 'dragover', dragtype: PERSONA_SORT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' })}>${list}<div class="flex justify-center items-center ml-2 mr-2">${addButton}</div></div><div class="flex w-full items-starts rounded-md border-darkborderc border p-4 max-w-full flex-wrap"><div class="flex flex-col mt-4 mr-4"><button${acts({ name: A.selectImage })}>${userIconBox}</button></div><div class="flex grow flex-col p-2 max-w-full"><span class="text-sm text-textcolor2">${language.name}</span>${nameInput}<span class="text-sm text-textcolor2">${language.note}</span>${noteInput}<span class="text-sm text-textcolor2">${language.description}</span>${promptInput}<div class="flex gap-2 mt-4 max-w-full flex-wrap">${exportButton}${importButton}${removeButton}${largePortrait}</div></div></div>`
    })
}

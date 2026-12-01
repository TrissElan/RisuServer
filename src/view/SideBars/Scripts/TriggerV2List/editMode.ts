// TriggerV2List 의 편집 칸(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2979-4154행).
//
// menuMode 2(새 효과)와 3(기존 효과 편집)의 틀: 뒤로 단추, 제목, 편집 칸, Save, (menuMode 3 이면) Delete.
// 편집 칸은 효과 종류마다 다르다. 종류별 dispatch 는 editors/index.ts 가 맡고, 이 파일은 틀만 그린다.
// noConfig 종류는 'No Config', 아직 옮기지 않은 종류는 빈 칸이다(가짜 칸을 두지 않는다).
//
// 원본 핸들러 → 동작
//   뒤로 단추 onclick (2982-2990행)  → backFromEditor
//   Save onclick (4027-4140행)       → saveEffect
//   Delete onclick (4143-4151행)     → deleteEditedEffect
// 이 동작들은 Worker A 가 TriggerV2ListActions 에 등록한다. 화면은 이름과 인자만 단다.
import { TRIGGER_V2_LIST_ACTION as A } from '../../../../app/actions/SideBars/Scripts/TriggerV2ListActions'
import type { TriggerV2ListLocator, TriggerV2ListState } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { triggerscript } from '../../../../domain/script'
import { act, EMPTY, html, icon } from '../../../core'
import type { Html, ViewContext } from '../../../core'
import { Button } from '../../../UI/GUI/Button'
import { renderEditorFields } from './editors/index'
import type { EditContext } from './fields'

export async function renderEditMode(
    locator: TriggerV2ListLocator,
    value: triggerscript[],
    state: TriggerV2ListState,
    lowLevelAble: boolean,
    ctx: ViewContext,
): Promise<Html> {
    const language = ctx.language
    const args = { locator }
    const editTrigger = state.editTrigger
    const type = editTrigger?.type ?? ''
    const title = (language.triggerDesc as Record<string, string>)[type] ?? type

    // 원본 2982-2990행: 뒤로 단추. menuMode 3 이면 고른 트리거·이펙트를 기억하고, 2 면 분류로, 3 이면 목록으로.
    const backButton = html`<button class="p-2 border-t-darkborderc text-start text-textcolor2 hover:text-textcolor"${act({ name: A.backFromEditor, args: { locator, lowLevelAble } })}>${icon('ArrowLeftIcon')}</button>`
    const header = html`<div class="flex items-center gap-2 mb-4">${backButton}<h2 class="text-xl">${title}</h2></div>`

    // 편집 칸(원본 2995-4025). 종류별 dispatch(editors/index.ts)가 그린다. noConfig 종류는 'No Config'.
    const edit: EditContext = { ctx, locator, type, addElse: state.addElse }
    const fields: Html = editTrigger ? await renderEditorFields(type, editTrigger, edit, value) : EMPTY

    // 원본 4027-4140행: Save. 4142-4152행: Delete(menuMode 3 만).
    const saveButton = await Button({ className: 'mt-4', onclick: { name: A.saveEffect, args }, children: html`Save` }, ctx)
    const deleteButton = state.menuMode === 3
        ? await Button({ className: 'mt-2', onclick: { name: A.deleteEditedEffect, args }, children: html`Delete` }, ctx)
        : EMPTY

    return html`<div class="flex-1 flex-col flex overflow-y-auto">${header}${fields}${saveButton}${deleteButton}</div>`
}

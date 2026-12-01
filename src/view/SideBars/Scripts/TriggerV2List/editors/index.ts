// TriggerV2List 편집 칸의 종류별 dispatch(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2995-4025행).
//
// 이 파일이 맡는 54종류(Special·Control·Chat·Low Level·Alert·Lorebook V2·String)와 편집 칸이 없는(noConfig) 종류를 잇는다.
// 나머지 44종류(Data·Array·Dictionary·Others·Deprecated)는 다른 작업자의 renderer 파일이 이 표에 더해진다.
// 그 파일이 아직 없으면 그 종류는 빈 칸(EMPTY)으로 둔다(가짜 칸을 두지 않는다).
import { EMPTY, html } from '../../../../core'
import type { Html } from '../../../../core'
import type { triggerscript, triggerEffectV2 } from '../../../../../domain/script'
import type { EditContext, EditorRenderer } from '../fields'
import { ALERT_EDITORS } from './alert'
import { ARRAY_EDITORS } from './array'
import { CHAT_EDITORS } from './chat'
import { CONTROL_EDITORS } from './control'
import { DATA_EDITORS } from './data'
import { DEPRECATED_EDITORS } from './deprecated'
import { DICTIONARY_EDITORS } from './dictionary'
import { LOREBOOK_V2_EDITORS } from './lorebookV2'
import { LOW_LEVEL_EDITORS } from './lowLevel'
import { OTHERS_EDITORS } from './others'
import { SPECIAL_EDITORS } from './special'
import { STRING_EDITORS } from './string'

// 원본 4023-4025행의 {:else} 로 떨어지는 효과 종류(편집 칸이 없어 language.noConfig 만 나온다).
// matrix 의 noConfig 목록과 같다.
export const NO_CONFIG_TYPES: readonly string[] = [
    'v2Loop',
    'v2BreakLoop',
    'v2StopTrigger',
    'v2SendAIprompt',
    'v2UpdateGUI',
    'v2StopPromptSending',
    'v2GetLorebookCount',
    'v2Else',
]

export function isNoConfigType(type: string | undefined): boolean {
    return type !== undefined && NO_CONFIG_TYPES.includes(type)
}

// 이 파일이 지금 그릴 수 있는 종류(내 54 + 다른 작업자의 44 가운데 편집 칸이 있는 것). 다른 작업자의 파일이 더해지면 여기에 합쳐진다.
const EDITORS: Record<string, EditorRenderer> = {
    ...SPECIAL_EDITORS,
    ...CONTROL_EDITORS,
    ...CHAT_EDITORS,
    ...LOW_LEVEL_EDITORS,
    ...ALERT_EDITORS,
    ...LOREBOOK_V2_EDITORS,
    ...STRING_EDITORS,
    ...DATA_EDITORS,
    ...ARRAY_EDITORS,
    ...DICTIONARY_EDITORS,
    ...OTHERS_EDITORS,
    ...DEPRECATED_EDITORS,
}

// 지금 dispatch 가 그릴 수 있는 종류(noConfig 는 빼고). 교차 확인이 이 목록으로 시험을 만든다.
export const OWNED_TYPES: readonly string[] = Object.keys(EDITORS)

// 편집 칸을 그린다. noConfig 종류는 'No Config', 아직 옮기지 않은 종류는 빈 칸.
export async function renderEditorFields(
    type: string,
    editTrigger: triggerEffectV2,
    edit: EditContext,
    value: readonly triggerscript[],
): Promise<Html> {
    if (isNoConfigType(type)) {
        return html`<span>${edit.ctx.language.noConfig}</span>`
    }
    const renderer = EDITORS[type]
    if (!renderer) {
        return EMPTY
    }
    return renderer(editTrigger, edit, value)
}

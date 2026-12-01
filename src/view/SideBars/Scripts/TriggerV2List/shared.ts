// TriggerV2List 의 조각들이 함께 쓰는 도우미.
//
// 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 select 안 option 그리기(예: 2678-2684, 2932-2934)를 옮긴 것이다.
import { html } from '../../../core'
import type { Html, ViewContext } from '../../../core'
import { OptionInput } from '../../../UI/GUI/OptionInput'

// select 안의 option 들. current 와 값이 같은 것이 골라진다(원본 svelte 의 select_value).
export async function options(entries: [string, string][], current: unknown, ctx: ViewContext): Promise<Html> {
    const parts: Html[] = []
    for (const [value, label] of entries) {
        parts.push(await OptionInput({ value, bound: value === current, children: html`${label}` }, ctx))
    }
    return html`${parts}`
}

// style 에 넣을 수 값을 수로 바꾼다. 유한한 수가 아니면 0. 효과의 indent 처럼 가져온 데이터에서 온 값은 글일 수 있어,
// 글 그대로 style 에 넣으면 선언이 끼어든다(formatEffectDisplay 도 같은 방식으로 맞춘다).
export function finiteOrZero(value: unknown): number {
    const n = Number(value)
    return Number.isFinite(n) ? n : 0
}

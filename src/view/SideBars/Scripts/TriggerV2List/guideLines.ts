// TriggerV2List 의 안내선. 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2714-2744행.
//
// 원본은 블록 머리(v2If·v2IfAdvanced·v2Loop·v2LoopNTimes·v2Else)마다 그 블록의 끝(v2EndIndent)까지
// 세로선과 가로선을 하나씩 그린다. 서버는 app 의 computeGuideLines 가 계산한 state.guideLines
// ({indent,startTop,endTop})를 그대로 그린다. 좌표는 스크롤 영역(menu0Container) 기준이다.
import { html, styleAttr } from '../../../core'
import type { Html } from '../../../core'
import type { GuideLineEntry } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import { finiteOrZero } from './shared'

export function renderGuideLines(entries: readonly GuideLineEntry[]): Html {
    const parts: Html[] = []
    for (const entry of entries) {
        // 값은 모두 수로 바꿔 쓴다(style 에 글을 그대로 넣지 않는다. shared.ts 의 finiteOrZero 참고).
        const indent = finiteOrZero(entry.indent)
        const startTop = finiteOrZero(entry.startTop)
        const endTop = finiteOrZero(entry.endTop)
        const left = `${0.5 + indent}rem`
        parts.push(html`<div class="absolute w-px bg-gray-600 opacity-40"${styleAttr(undefined, { left, top: `${startTop}px`, height: `${endTop - startTop}px` })}></div>`)
        parts.push(html`<div class="absolute h-px bg-gray-600 opacity-40"${styleAttr(undefined, { left, top: `${endTop}px`, width: '0.5rem' })}></div>`)
    }
    return html`${parts}`
}

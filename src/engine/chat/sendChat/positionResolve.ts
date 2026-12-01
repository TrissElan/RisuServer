// 프롬프트 글 속 {{position::이름}} 을 그 위치(pt_이름)의 로어북 글로 바꾼다.
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:500 (정규식은 replace 에만 쓰이므로 매번 처음부터 찾는다)
const positionRegex = /{{position::(.+?)}}/g

// 원본: reference/src/ts/process/index.svelte.ts:501-515 (replaceposition)
function replaceposition(state: SendChatState, text: string): { text: string, replaced: boolean } {
    let replaced = false
    const result = text.replace(positionRegex, (match, p1) => {
        replaced = true
        const posMatch = 'pt_' + p1
        const matchingPrompts: string[] = []
        for (const v of state.lorepmt.actives) {
            if (v.pos === posMatch) {
                matchingPrompts.push(v.prompt)
            }
        }
        return matchingPrompts.join('\n')
    })
    return {text: result, replaced}
}

// 원본: reference/src/ts/process/index.svelte.ts:517-527 (resolvePosition)
// maxDepth controls how many levels of nesting are resolved. Currently set to 5, adjust if needed.
export function resolvePosition(state: SendChatState, text: string, maxDepth: number = 5): string {
    let result = text
    for(let i=0; i<maxDepth;i++) {
        const r = replaceposition(state, result)
        result = r.text
        if(!r.replaced) break
    }
    result = result.replace(positionRegex, '')
    return result
}

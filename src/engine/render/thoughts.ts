import type { RenderStrings } from './types'

// 원본: reference/src/ts/parser/parser.svelte.ts:717-738
export function parseThoughtsAndTools(strings: Pick<RenderStrings, 'cot' | 'toolCalled'>, data: string): string {
    let result = '', i = 0
    while (i < data.length) {
        if (data.slice(i, i + 10) === '<Thoughts>') {
            let j = i + 10, depth = 1
            while (j < data.length && depth > 0) {
                if (data.slice(j, j + 10) === '<Thoughts>') depth++
                if (data.slice(j, j + 11) === '</Thoughts>') depth--
                j++
            }
            if (depth === 0) {
                result += `<details><summary>${strings.cot}</summary>${data.substring(i + 10, j - 1)}</details>`
                i = j + 10
                continue
            }
        }
        result += data[i++]
    }
    return result.replace(/<tool_call>(.+?)<\/tool_call>/gms, (full, txt:string) => {
        return `<div class="x-risu-tool-call">🛠️ ${strings.toolCalled.replace('{{tool}}',txt.split('\u{F100}')?.[1] ?? 'unknown')}</div>\n\n`
    })
}

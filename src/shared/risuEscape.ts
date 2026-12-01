// CBS 가 중괄호·괄호를 해석에서 빼 두기 위해 쓰는 대체 문자(U+E9B8~U+E9BF)의 변환.

// 원본: reference/src/ts/parser/parser.svelte.ts:126-135
const replacements = [
    '{', //0xE9B8
    '}', //0xE9B9
    '(', //0xE9BA
    ')', //0xE9BB
    '&lt;', //0xE9BC
    '&gt;', //0xE9BD
    ':', //0xE9BE
    ';', //0xE9BF
]

// 원본: reference/src/ts/parser/parser.svelte.ts:137-142
export function risuUnescape(text:string): string{
    return text.replace(/[\uE9b8-\uE9bf]/g, (f) => {
        const index = f.charCodeAt(0) - 0xE9B8
        return replacements[index]
    })
}

// 원본: reference/src/ts/parser/parser.svelte.ts:144-154
export function risuEscape(text:string): string{
    return text.replace(/[{}()]/g, (f) => {
        switch(f){
            case '{': return '\uE9B8'
            case '}': return '\uE9B9'
            case '(': return '\uE9BA'
            case ')': return '\uE9BB'
            default: return f
        }
    })
}

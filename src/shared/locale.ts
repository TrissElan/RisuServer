// 사용자 브라우저의 언어로 대소문자를 바꾸는 유일한 곳(AGENTS.md 구조 절). 언어는 인자로 받고 서버 로케일에 의존하지 않는다.

// 원본: reference/src/ts/cbs.ts:1079, reference/src/ts/cbs.ts:1873, reference/src/ts/cbs.ts:1946, reference/src/ts/parser/parser.svelte.ts:1116, reference/src/ts/process/lorebook.svelte.ts:182-213, reference/src/ts/process/exampleMessages.ts:22
export function localeLowerCase(text: string, language: string): string {
    if (typeof language !== 'string' || language === '') {
        return text.toLowerCase()
    }
    try {
        return text.toLocaleLowerCase(language)
    } catch {
        return text.toLowerCase()
    }
}

// 원본: reference/src/ts/cbs.ts:1088
export function localeUpperCase(text: string, language: string): string {
    if (typeof language !== 'string' || language === '') {
        return text.toUpperCase()
    }
    try {
        return text.toLocaleUpperCase(language)
    } catch {
        return text.toUpperCase()
    }
}

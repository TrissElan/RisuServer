// HypaV3 요약/재요약 프롬프트를 프롬프트 템플릿과 같은 역할·내용 블록 구조로 편집하고
// 원본 RisuAI 의 ChatML 문자열(summarizationPrompt / reSummarizationPrompt)과 양방향 변환한다.
// 근거: src/engine/prompt/chatML.ts, src/engine/memory/hypav3/summarize.ts

export type HypaPromptRole = 'system' | 'user' | 'assistant'

export interface HypaPromptBlock {
    role: HypaPromptRole
    content: string
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1693-1696 (summarize.ts:28-32)
export const DEFAULT_HYPA_SUMMARIZATION_PROMPT =
    '[Summarize the ongoing role story, It must also remove redundancy and unnecessary text and content from the output.]'

export const DEFAULT_HYPA_RESUMMARIZATION_PROMPT = 'Re-summarize this summaries.'

const STARTER = '<|im_start|>'
const SEPARATOR = '<|im_sep|>'
const ENDER = '<|im_end|>'

export function defaultHypaPromptBlocks(kind: 'summary' | 'resummary'): HypaPromptBlock[] {
    return [
        { role: 'user', content: '{{slot}}' },
        {
            role: 'system',
            content: kind === 'resummary' ? DEFAULT_HYPA_RESUMMARIZATION_PROMPT : DEFAULT_HYPA_SUMMARIZATION_PROMPT,
        },
    ]
}

// 원본 parseChatML(src/engine/prompt/chatML.ts)과 동일한 규칙으로 ChatML 을 블록 배열로 분해한다.
// ChatML 이 아닌 일반 문자열이면 기존 HypaV3 동작(user={{slot}} + system=원문)과 동일한 2블록으로 보여준다.
export function parseHypaPromptBlocks(raw: string | undefined, kind: 'summary' | 'resummary'): HypaPromptBlock[] {
    const trimmed = (raw ?? '').trim()
    if (trimmed === '') {
        return defaultHypaPromptBlocks(kind)
    }
    if (!trimmed.startsWith(STARTER)) {
        return [
            { role: 'user', content: '{{slot}}' },
            { role: 'system', content: raw ?? '' },
        ]
    }

    const parts = trimmed.split(STARTER).filter((part) => part !== '')
    const blocks: HypaPromptBlock[] = []
    for (let v of parts) {
        let role: HypaPromptRole = 'user'
        if (v.startsWith('user' + SEPARATOR)) {
            role = 'user'
            v = v.substring(4 + SEPARATOR.length)
        } else if (v.startsWith('system' + SEPARATOR)) {
            role = 'system'
            v = v.substring(6 + SEPARATOR.length)
        } else if (v.startsWith('assistant' + SEPARATOR)) {
            role = 'assistant'
            v = v.substring(9 + SEPARATOR.length)
        } else if (v.startsWith('user ') || v.startsWith('user\n') || v.startsWith('user\r\n')) {
            role = 'user'
            v = v.startsWith('user\r\n') ? v.substring(6) : v.substring(5)
        } else if (v.startsWith('system ') || v.startsWith('system\n') || v.startsWith('system\r\n')) {
            role = 'system'
            v = v.startsWith('system\r\n') ? v.substring(8) : v.substring(7)
        } else if (v.startsWith('assistant ') || v.startsWith('assistant\n') || v.startsWith('assistant\r\n')) {
            role = 'assistant'
            v = v.startsWith('assistant\r\n') ? v.substring(11) : v.substring(10)
        }

        v = v.trim()
        if (v.endsWith(ENDER)) {
            v = v.substring(0, v.length - ENDER.length)
        }
        blocks.push({ role, content: v })
    }
    return blocks.length > 0 ? blocks : defaultHypaPromptBlocks(kind)
}

// 블록 배열을 원본 parseChatML 이 정확히 복원할 수 있는 ChatML 문자열로 직렬화한다.
export function serializeHypaPromptBlocks(blocks: readonly HypaPromptBlock[]): string {
    if (blocks.length === 0) {
        return ''
    }
    return blocks
        .map((b) => `${STARTER}${b.role}\n${b.content}${ENDER}`)
        .join('\n')
}

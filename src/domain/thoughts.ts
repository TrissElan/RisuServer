// 채팅 메시지에 포함된 생각의 사슬(<Thoughts> / <think> / <thinking>)을 추출하고
// 챗 화면 본문에서 완전히 숨기기 위해 트리밍한다.

export interface ExtractedThoughts {
    thoughts: string[]
    stripped: string
    hasOpenThought: boolean
}

const OPEN_TAGS = ['<thoughts>', '<think>', '<thinking>'] as const
const CLOSE_TAGS = ['</thoughts>', '</think>', '</thinking>'] as const

function matchOpenTag(lower: string, pos: number): number {
    for (let t = 0; t < OPEN_TAGS.length; t++) {
        if (lower.startsWith(OPEN_TAGS[t], pos)) {
            return t
        }
    }
    return -1
}

export function extractThoughtsFromMessage(raw: string): ExtractedThoughts {
    if (!raw) {
        return { thoughts: [], stripped: '', hasOpenThought: false }
    }
    const lower = raw.toLowerCase()
    if (!lower.includes('<thoughts>') && !lower.includes('<think>') && !lower.includes('<thinking>')) {
        return { thoughts: [], stripped: raw, hasOpenThought: false }
    }

    const thoughts: string[] = []
    let out = ''
    let i = 0
    let hasOpenThought = false

    while (i < raw.length) {
        const tagIdx = matchOpenTag(lower, i)
        if (tagIdx >= 0) {
            const openTag = OPEN_TAGS[tagIdx]
            const closeTag = CLOSE_TAGS[tagIdx]
            const contentStart = i + openTag.length
            let j = contentStart
            let depth = 1
            while (j < raw.length && depth > 0) {
                if (lower.startsWith(openTag, j)) {
                    depth++
                    j += openTag.length
                    continue
                }
                if (lower.startsWith(closeTag, j)) {
                    depth--
                    if (depth === 0) {
                        break
                    }
                    j += closeTag.length
                    continue
                }
                j++
            }
            if (depth === 0) {
                const body = raw.slice(contentStart, j).trim()
                if (body !== '') {
                    thoughts.push(body)
                }
                i = j + closeTag.length
                continue
            }
            // 스트리밍 중 아직 닫히지 않은 생각의 사슬: 본문 노출을 막고 끝까지 숨긴다.
            const partial = raw.slice(contentStart).trim()
            if (partial !== '') {
                thoughts.push(partial)
            }
            hasOpenThought = true
            break
        }
        out += raw[i++]
    }

    // 태그 제거 후 앞뒤 공백·불필요한 선행 줄바꿈을 정리한다.
    const stripped = out.replace(/^\s+/, '').replace(/\n{3,}/g, '\n\n').trimEnd()
    return { thoughts, stripped, hasOpenThought }
}

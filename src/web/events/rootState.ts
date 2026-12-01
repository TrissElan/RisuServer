// 뿌리 요소(html, body)에 서버가 쓴 CSS 변수·class·속성을 세션마다 들고 있는다.
//
// 왜 이렇게 하는가(원본: colorscheme.ts, guisize.ts, animation.ts, bootstrap.ts 의 document.documentElement.style.setProperty)
// - 값은 DB 설정에서 서버가 계산해 'rootElement' 명령으로 보낸다(열려 있는 브라우저에 바로 반영).
// - 새로 읽은 페이지가 깜빡이지 않으려면 첫 HTML 에 이미 들어 있어야 한다. 그래서 서버가 마지막 값을 들고 있다가 문서(<html> 과 <body> 의 속성)에 담고,
//   이벤트 줄이 열릴 때 같은 내용을 한 번 더 보낸다(문서를 받은 뒤 이벤트 줄이 열리기 전에 바뀐 값을 놓치지 않는다).
// - 브라우저가 CSS 로 해석하는 일(값이 올바른지)은 브라우저의 setProperty 가 한다. 서버가 문서에 글로 담을 때는 속성 글이 깨지지 않도록 값의 모양만 거른다(아래 isSafeValue).
import type { RootElementUpdate } from '../../ports/browserActions'
import { escapeHtml } from '../document'

type Target = RootElementUpdate['target']

interface Entry {
    style: Map<string, string>
    classes: Set<string>
    attributes: Map<string, string>
}

const NAME_VARIABLE = /^--[A-Za-z0-9_\u0080-￿-]+$/
const NAME_PROPERTY = /^[a-z][a-z-]*$/
const NAME_ATTRIBUTE = /^[A-Za-z_:][-A-Za-z0-9_:.]*$/

function isStyleName(name: string): boolean {
    return NAME_VARIABLE.test(name) || NAME_PROPERTY.test(name)
}

function isAttributeName(name: string): boolean {
    const lower = name.toLowerCase()
    return NAME_ATTRIBUTE.test(name) && lower !== 'style' && lower !== 'class' && !lower.startsWith('on')
}

// 사용자 글에 담긴 값(글꼴 이름 등)이 style 속성 글을 깨뜨려 다른 선언이 되지 않게 한다.
// CSS 의 선언 값(<declaration-value>)은 최상위의 ';' 와 '!' 를 갖지 못하고, 괄호·따옴표가 짝이 맞아야 하며, 따옴표 안에 줄바꿈이 없어야 한다.
// 이 조건을 어기면 브라우저의 style.setProperty 도 값을 버린다(그래서 서버도 같은 값을 문서에 싣지 않는다).
export function isSafeValue(value: string): boolean {
    const stack: string[] = []
    for (let i = 0; i < value.length; i++) {
        const ch = value[i]
        if (ch === '\\') {
            i++
            continue
        }
        if (ch === '"' || ch === "'") {
            let closed = false
            for (i++; i < value.length; i++) {
                const c = value[i]
                if (c === '\\') {
                    i++
                    continue
                }
                if (c === '\n' || c === '\r' || c === '\f') {
                    return false
                }
                if (c === ch) {
                    closed = true
                    break
                }
            }
            if (!closed) {
                return false
            }
            continue
        }
        if (ch === '/' && value[i + 1] === '*') {
            const end = value.indexOf('*/', i + 2)
            if (end < 0) {
                return false
            }
            i = end + 1
            continue
        }
        if (ch === '(' || ch === '[' || ch === '{') {
            stack.push(ch === '(' ? ')' : ch === '[' ? ']' : '}')
            continue
        }
        if (ch === ')' || ch === ']' || ch === '}') {
            if (stack.pop() !== ch) {
                return false
            }
            continue
        }
        if ((ch === ';' || ch === '!') && stack.length === 0) {
            return false
        }
    }
    return stack.length === 0
}

function emptyEntry(): Entry {
    return { style: new Map(), classes: new Set(), attributes: new Map() }
}

function renderEntry(entry: Entry): string {
    let out = ''
    if (entry.classes.size > 0) {
        out += ` class="${escapeHtml([...entry.classes].join(' '))}"`
    }
    if (entry.style.size > 0) {
        out += ` style="${escapeHtml([...entry.style].map(([name, value]) => `${name}: ${value}`).join('; '))}"`
    }
    for (const [name, value] of entry.attributes) {
        out += ` ${name}="${escapeHtml(value)}"`
    }
    return out
}

export interface RootStore {
    // 명령으로 보낼 값(검사를 통과한 것만)을 돌려준다. 보낼 것이 없으면 null.
    apply(sessionId: string, update: RootElementUpdate): RootElementUpdate | null
    // 지금까지 쌓인 값을 명령 모양으로(없으면 빈 배열). 이벤트 줄이 열릴 때 보낸다.
    snapshot(sessionId: string): RootElementUpdate[]
    // 문서의 <html>, <body> 에 붙일 속성 글(앞에 공백이 있다. 없으면 빈 글)
    attributes(sessionId: string): { html: string, body: string }
    drop(sessionId: string): void
}

export function createRootStore(): RootStore {
    const sessions = new Map<string, Record<Target, Entry>>()

    function entryOf(sessionId: string, target: Target, create: boolean): Entry | undefined {
        let pair = sessions.get(sessionId)
        if (!pair) {
            if (!create) {
                return undefined
            }
            pair = { html: emptyEntry(), body: emptyEntry() }
            sessions.set(sessionId, pair)
        }
        return pair[target]
    }

    return {
        apply(sessionId, update) {
            if (update.target !== 'html' && update.target !== 'body') {
                return null
            }
            const entry = entryOf(sessionId, update.target, true) as Entry
            const clean: RootElementUpdate = { target: update.target }
            for (const [name, value] of Object.entries(update.style ?? {})) {
                if (!isStyleName(name)) {
                    continue
                }
                if (value === null) {
                    entry.style.delete(name)
                    ;(clean.style ??= {})[name] = null
                } else if (typeof value === 'string' && isSafeValue(value)) {
                    entry.style.set(name, value.trim())
                    ;(clean.style ??= {})[name] = value
                }
            }
            for (const name of update.removeClasses ?? []) {
                if (typeof name === 'string' && name !== '' && !/\s/.test(name)) {
                    entry.classes.delete(name)
                    ;(clean.removeClasses ??= []).push(name)
                }
            }
            for (const name of update.addClasses ?? []) {
                if (typeof name === 'string' && name !== '' && !/\s/.test(name)) {
                    entry.classes.add(name)
                    ;(clean.addClasses ??= []).push(name)
                }
            }
            for (const [name, value] of Object.entries(update.attributes ?? {})) {
                if (!isAttributeName(name)) {
                    continue
                }
                if (value === null) {
                    entry.attributes.delete(name)
                    ;(clean.attributes ??= {})[name] = null
                } else if (typeof value === 'string') {
                    entry.attributes.set(name, value)
                    ;(clean.attributes ??= {})[name] = value
                }
            }
            return clean.style || clean.addClasses || clean.removeClasses || clean.attributes ? clean : null
        },
        snapshot(sessionId) {
            const pair = sessions.get(sessionId)
            if (!pair) {
                return []
            }
            const out: RootElementUpdate[] = []
            for (const target of ['html', 'body'] as const) {
                const entry = pair[target]
                if (entry.style.size + entry.classes.size + entry.attributes.size === 0) {
                    continue
                }
                out.push({
                    target,
                    style: Object.fromEntries(entry.style),
                    addClasses: [...entry.classes],
                    attributes: Object.fromEntries(entry.attributes),
                })
            }
            return out
        },
        attributes(sessionId) {
            const pair = sessions.get(sessionId)
            return { html: pair ? renderEntry(pair.html) : '', body: pair ? renderEntry(pair.body) : '' }
        },
        drop(sessionId) {
            sessions.delete(sessionId)
        },
    }
}

// svelte 5 서버 렌더가 속성과 글을 내보내는 규칙. 원본 svelte 컴포넌트가 만드는 HTML 과 같은 글자가 나오게 하려고 같은 규칙을 옮겼다.
// 옮긴 곳: node_modules/svelte/src/escaping.js, node_modules/svelte/src/internal/shared/attributes.js (svelte 5.59.1, MIT)
// 이 파일은 순수 문자열 도구이다. 화면 규약은 core/index.ts 의 머리 주석에 있다.

const ATTR_REGEX = /[&"<]/g
const CONTENT_REGEX = /[&<]/g

// 원본(svelte): escaping.js escape_html. 글 자리는 & < 만, 속성 자리는 & " < 를 바꾼다. null·undefined 는 빈 글이다.
export function escapeHtml(value: unknown, isAttr = false): string {
    const str = String(value ?? '')
    const pattern = isAttr ? ATTR_REGEX : CONTENT_REGEX
    pattern.lastIndex = 0
    let escaped = ''
    let last = 0
    while (pattern.test(str)) {
        const i = pattern.lastIndex - 1
        const ch = str[i]
        escaped += str.substring(last, i) + (ch === '&' ? '&amp;' : ch === '"' ? '&quot;' : '&lt;')
        last = i + 1
    }
    return escaped + str.substring(last)
}

// 원본에는 없다. AGENTS.md 화면을 만드는 방식(html 로 끼우는 값의 이스케이프). 브라우저가 풀면 svelte 의 escape_html 과 같은 글이 되어 DOM 은 같다.
export function escapeAll(value: unknown): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

// 원본(svelte): attributes.js 의 replacements
const replacements: Record<string, Map<unknown, string>> = {
    translate: new Map<unknown, string>([[true, 'yes'], [false, 'no']]),
}

// 원본(svelte): attributes.js attr. 값이 null·undefined 이면 속성이 없다. 불리언 속성은 거짓이면 없고 참이면 name="" 이다.
export function attrString(name: string, value: unknown, isBoolean = false): string {
    if (name === 'hidden' && value !== 'until-found') {
        isBoolean = true
    }
    if (value == null || (isBoolean && !value && value !== '')) {
        return ''
    }
    const normalized = (Object.prototype.hasOwnProperty.call(replacements, name) && replacements[name].get(value)) || value
    const assignment = isBoolean ? '=""' : `="${escapeAll(normalized)}"`
    return ` ${name}${assignment}`
}

// 원본(svelte)이 쓰는 clsx 패키지와 같은 규칙: 문자열·숫자는 그대로, 배열은 안쪽을 차례로, 객체는 참인 키, 거짓 값은 건너뛴다.
function clsxInner(mix: unknown): string {
    let str = ''
    if (typeof mix === 'string' || typeof mix === 'number') {
        str += mix
    } else if (typeof mix === 'object' && mix !== null) {
        if (Array.isArray(mix)) {
            for (const item of mix) {
                if (item) {
                    const y = clsxInner(item)
                    if (y) {
                        str && (str += ' ')
                        str += y
                    }
                }
            }
        } else {
            for (const key in mix as Record<string, unknown>) {
                if ((mix as Record<string, unknown>)[key]) {
                    str && (str += ' ')
                    str += key
                }
            }
        }
    }
    return str
}

// 원본(svelte): attributes.js clsx. 객체(배열 포함)면 clsx, 아니면 값 그대로(null·undefined 는 빈 글).
export function clsx(value: unknown): unknown {
    if (typeof value === 'object') {
        return clsxInner(value)
    }
    return value ?? ''
}

const whitespace = [...' \t\n\r\f \u000b﻿']

// 원본(svelte): attributes.js to_class. class:이름={조건} 지시문(directives)을 문자열 class 뒤에 붙이거나 뺀다. 결과가 빈 글이면 null.
export function toClass(value: unknown, hash?: string | null, directives?: Record<string, unknown>): string | null {
    let classname = value == null ? '' : '' + value
    if (hash) {
        classname = classname ? classname + ' ' + hash : hash
    }
    if (directives) {
        for (const key of Object.keys(directives)) {
            if (directives[key]) {
                classname = classname ? classname + ' ' + key : key
            } else if (classname.length) {
                const len = key.length
                let a = 0
                while ((a = classname.indexOf(key, a)) >= 0) {
                    const b = a + len
                    if (
                        (a === 0 || whitespace.includes(classname[a - 1])) &&
                        (b === classname.length || whitespace.includes(classname[b]))
                    ) {
                        classname = (a === 0 ? '' : classname.substring(0, a)) + classname.substring(b + 1)
                    } else {
                        a = b
                    }
                }
            }
        }
    }
    return classname === '' ? null : classname
}

function appendStyles(styles: Record<string, unknown>, important = false): string {
    const separator = important ? ' !important;' : ';'
    let css = ''
    for (const key of Object.keys(styles)) {
        const value = styles[key]
        if (value != null && value !== '') {
            css += ' ' + key + ': ' + value + separator
        }
    }
    return css
}

function toCssName(name: string): string {
    if (name[0] !== '-' || name[1] !== '-') {
        return name.toLowerCase()
    }
    return name
}

// 원본(svelte): attributes.js to_style. style="..." 속성 위에 style:이름={값} 지시문을 얹는다. 결과가 빈 글이면 null.
export function toStyle(value: unknown, styles?: Record<string, unknown> | [Record<string, unknown>, Record<string, unknown>]): string | null {
    if (styles) {
        let newStyle = ''
        let normalStyles: Record<string, unknown> | undefined
        let importantStyles: Record<string, unknown> | undefined
        if (Array.isArray(styles)) {
            normalStyles = styles[0]
            importantStyles = styles[1]
        } else {
            normalStyles = styles
        }

        if (value) {
            let text = String(value).replaceAll(/\/\*.*?\*\//g, '').trim()
            let inStr: boolean | '"' | "'" = false
            let inApo = 0
            let inComment = false
            const reservedNames: string[] = []
            if (normalStyles) {
                reservedNames.push(...Object.keys(normalStyles).map(toCssName))
            }
            if (importantStyles) {
                reservedNames.push(...Object.keys(importantStyles).map(toCssName))
            }
            let startIndex = 0
            let nameIndex = -1
            const len = text.length
            for (let i = 0; i < len; i++) {
                const c = text[i]
                if (inComment) {
                    if (c === '/' && text[i - 1] === '*') {
                        inComment = false
                    }
                } else if (inStr) {
                    if (inStr === c) {
                        inStr = false
                    }
                } else if (c === '/' && text[i + 1] === '*') {
                    inComment = true
                } else if (c === '"' || c === "'") {
                    inStr = c
                } else if (c === '(') {
                    inApo++
                } else if (c === ')') {
                    inApo--
                }

                if (!inComment && inStr === false && inApo === 0) {
                    if (c === ':' && nameIndex === -1) {
                        nameIndex = i
                    } else if (c === ';' || i === len - 1) {
                        if (nameIndex !== -1) {
                            const name = toCssName(text.substring(startIndex, nameIndex).trim())
                            if (!reservedNames.includes(name)) {
                                if (c !== ';') {
                                    i++
                                }
                                const property = text.substring(startIndex, i).trim()
                                newStyle += ' ' + property + ';'
                            }
                        }
                        startIndex = i + 1
                        nameIndex = -1
                    }
                }
            }
        }

        if (normalStyles) {
            newStyle += appendStyles(normalStyles)
        }
        if (importantStyles) {
            newStyle += appendStyles(importantStyles, true)
        }
        newStyle = newStyle.trim()
        return newStyle === '' ? null : newStyle
    }
    return value == null ? null : String(value)
}

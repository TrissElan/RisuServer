// 영역. 화면을 다시 그릴 때 바꿔 끼울 단위를 표시하는 규약이다.
//
// 표시: 영역 하나는 HTML 주석 두 개 사이이다. 요소를 더하지 않으므로 원본의 요소 구조와 CSS 가 달라지지 않는다.
//   <!--r:<영역 id>-->  ...내용...  <!--/r:<영역 id>-->
// 브라우저 JS 는 서버가 보낸 메시지 { seq, full, regions: { id: html } }(모양은 src/web/protocol.ts 가 정한다)를 받으면 id 마다 두 주석 사이의 내용을 html 로 바꾼다.
// 영역은 중첩할 수 있다(안쪽 영역은 바깥 영역 안에 있다). 바깥 영역을 바꾸면 안쪽도 함께 바뀌므로 order·removed 는 없다.
// 서버는 같은 처리에서 바깥과 안쪽을 함께 보내지 않는다(registry.affected 가 바깥 것만 돌려준다).
//
// id 규칙: 컴포넌트의 원본 경로(예 'App.svelte', 'lib/Others/AlertComp.svelte'). 목록의 항목은 '<경로>/<항목 식별자>' (regionId 가 만든다).
//   한 화면 안에서 id 는 하나뿐이어야 한다. 문자는 A-Z a-z 0-9 _ . / : # @ - 만 쓴다(주석 안에 안전하게 들어가도록).
//
// 언제 영역을 만드나
// - 원본에서 자기 지역 상태($state)를 갖거나 스토어 구독이 다른 컴포넌트와 다른 컴포넌트마다 영역을 만든다(바뀌는 이유가 달라서 따로 그리는 것이 이득이다).
// - 영역마다 deps 를 적는다: 이 영역을 그릴 때 읽는 스토어와 상태의 이름. 세션의 바뀜 알림(session.subscribe 의 names)과 맞춘다.
//   dep.session('alertStore'), dep.shared('loadedStore'), dep.local('lib/Others/AlertComp.svelte')(그 컴포넌트의 지역 상태 전부), dep.db(DB).
// - 영역의 내용을 그리는 함수는 ctx.region(id, deps, render) 가 영역 목록에 올려 둔다. 웹 계층은 바뀐 이름으로 registry.affected(names) 를 불러
//   바꿀 영역 id 를 얻고 registry.render(id) 로 새 내용을 얻는다.
// - 한 세션의 그리기는 한 번에 하나씩 하도록 웹 계층이 줄 세운다(지역 상태의 그리기 구간이 하나만 열리기 때문이다).

// 영역이 읽는 상태의 이름을 만든다. 이름 규칙은 src/app/session/session.ts 머리 주석과 같다.
export const dep = {
    // 세션 스토어(원본 이름 그대로)
    session: (name: string) => name,
    // 서버 전체 스토어
    shared: (name: string) => `shared:${name}`,
    // 한 컴포넌트의 지역 상태 전부(이름이 'local:["<컴포넌트>",' 로 시작한다). 끝의 * 는 '앞부분이 같으면'이라는 뜻이다.
    local: (component: string) => `local:${JSON.stringify([component]).slice(0, -1)},*`,
    // 세션의 ClientInfo(화면 크기, 언어, 언어 목록, 시간대). 브라우저가 알려 준 값이 바뀔 때 세션이 이 이름으로 바뀜을 알린다(Session.updateClientInfo).
    clientInfo: 'clientInfo',
    // DB(원본의 DBState) 전체. DB 를 바꾸는 쪽이 세션 관리자의 notifyDatabaseChanged() 를 부른다(어느 필드가 바뀌었는지 모르면 필드 없이).
    db: 'DBState',
    // DB 의 최상위 필드 하나. 바꾼 쪽이 필드를 알면 세션 관리자의 notifyDatabaseChanged(필드) 를 부른다. 필드를 모르는 'DBState' 알림도 이 의존에 맞는다.
    dbField: (field: string) => `DBState.${field}`,
} as const

// 이름이 dep 와 맞는지. dep 가 *로 끝나면 앞부분이 같은 이름이 모두 맞는다.
export function depMatches(depName: string, changed: string): boolean {
    if (depName.endsWith('*')) {
        return changed.startsWith(depName.slice(0, -1))
    }
    if (depName === changed) {
        return true
    }
    // DB 알림: 필드를 모르는 'DBState' 는 모든 DBState.<필드> 의존에, 'DBState.<필드>' 는 DB 전체('DBState') 의존에 맞는다.
    if (depName.startsWith('DBState.') && changed === 'DBState') {
        return true
    }
    return depName === 'DBState' && changed.startsWith('DBState.')
}

// 영역 표시 주석의 앞머리와 영역 id 모양. client/ 의 값과 테스트가 대조한다.
export const REGION_OPEN_PREFIX = 'r:'
export const REGION_CLOSE_PREFIX = '/r:'
export const REGION_ID_PATTERN = /^[A-Za-z0-9_./:#@-]+$/

export function regionId(component: string, itemId?: string | number): string {
    const id = itemId === undefined ? component : `${component}/${encodeURIComponent(String(itemId)).replace(/%/g, '@')}`
    if (!REGION_ID_PATTERN.test(id)) {
        throw new Error(`영역 id 모양이 틀렸다: ${id}`)
    }
    return id
}

export function regionOpen(id: string): string {
    return `<!--${REGION_OPEN_PREFIX}${id}-->`
}

export function regionClose(id: string): string {
    return `<!--${REGION_CLOSE_PREFIX}${id}-->`
}

// html 안의 영역 표시 짝을 스택으로 찾아 id 마다 두 주석 사이의 글(안쪽 영역 표시 포함)을 돌려준다.
// 짝이 맞지 않거나 같은 id 가 두 번 나오면 던진다.
export function splitRegionContents(html: string): Map<string, string> {
    const out = new Map<string, string>()
    const stack: { id: string, start: number }[] = []
    const marker = /<!--(\/?)r:([^>]*?)-->/g
    let m: RegExpExecArray | null
    while ((m = marker.exec(html)) !== null) {
        const closing = m[1] === '/'
        const id = m[2]
        if (!REGION_ID_PATTERN.test(id)) {
            throw new Error(`영역 id 모양이 틀렸다: ${id}`)
        }
        if (!closing) {
            stack.push({ id, start: m.index + m[0].length })
            continue
        }
        const top = stack.pop()
        if (!top || top.id !== id) {
            throw new Error(`영역 표시의 짝이 맞지 않는다: ${id}`)
        }
        if (out.has(id)) {
            throw new Error(`같은 영역 id 가 두 번 나온다: ${id}`)
        }
        out.set(id, html.slice(top.start, m.index))
    }
    if (stack.length > 0) {
        throw new Error(`닫히지 않은 영역이 있다: ${stack[stack.length - 1].id}`)
    }
    return out
}

// html 안에서 영역 id 의 두 표시 사이의 글을 content 로 바꾼다. 표시 짝은 splitRegionContents 와 같은 규칙(스택)으로 찾는다.
// 짝이 맞지 않거나 그 id 의 영역이 없으면 던진다.
// 원본에는 없다. 영역 규약의 일부
export function replaceRegionContent(html: string, id: string, content: string): string {
    const stack: { id: string, start: number }[] = []
    const marker = /<!--(\/?)r:([^>]*?)-->/g
    let m: RegExpExecArray | null
    while ((m = marker.exec(html)) !== null) {
        const closing = m[1] === '/'
        const markId = m[2]
        if (!REGION_ID_PATTERN.test(markId)) {
            throw new Error(`영역 id 모양이 틀렸다: ${markId}`)
        }
        if (!closing) {
            stack.push({ id: markId, start: m.index + m[0].length })
            continue
        }
        const top = stack.pop()
        if (!top || top.id !== markId) {
            throw new Error(`영역 표시의 짝이 맞지 않는다: ${markId}`)
        }
        if (markId === id) {
            return html.slice(0, top.start) + content + html.slice(m.index)
        }
    }
    if (stack.length > 0) {
        throw new Error(`닫히지 않은 영역이 있다: ${stack[stack.length - 1].id}`)
    }
    throw new Error(`영역이 없다: ${id}`)
}

// 영역 표시 모양('<!--r:', '<!--/r:')의 주석이 사용자 글에 들어 있어도 영역 짝 찾기가 깨지지 않게, 그 주석만 바꾼다.
// 주석(<!--r:..-->)은 `<!--` 뒤에 빈칸 하나를 넣어 `<!-- r:..` 로 바꾼다. 주석은 화면에 그려지지 않으므로 화면 차이가 없다(DOM 에는 그 주석 글에 빈칸 하나가 남는다).
// 태그 속성 값과 textarea·title(RCDATA) 안쪽에서는 `<!--r:` 를 `&lt;!--r:` 로 바꾼다(`&lt;` 는 `<` 로 풀리므로 DOM 이 같다).
// script·style·xmp·iframe·noembed·noframes·noscript(RAWTEXT) 안쪽은 글자 그대로가 내용이므로 빈칸을 넣어 안쪽 글이 원본과 달라진다.
// 표시 모양이 아닌 주석(<!--a-->, <!---->)과 그 밖의 글은 그대로 둔다.
// 태그 이름·속성 이름 자리 등 상태 기계가 놓친 자리도 마지막에 빈칸을 넣는다(AGENTS.md 순수 서버 기반이라서 생기는 차이 > 사용자 글의 영역 표시 모양 글).
// 원본에는 없다. 영역 규약의 일부
export function neutralizeRegionMarkers(html: string): string {
    // 영역 표시 모양은 'r:' 글자가 있어야만 나온다.
    if (!html.includes('r:')) {
        return html
    }
    const RAWTEXT = new Set(['script', 'style', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript'])
    const RCDATA = new Set(['textarea', 'title'])
    const spaced = (text: string): string => text.replace(/<!--(\/?r:)/g, '<!-- $1')
    const escaped = (text: string): string => text.replace(/<!--(\/?r:)/g, '&lt;!--$1')
    const n = html.length
    let out = ''
    let i = 0
    while (i < n) {
        const lt = html.indexOf('<', i)
        if (lt < 0) {
            out += html.slice(i)
            break
        }
        out += html.slice(i, lt)
        i = lt
        if (html.startsWith('<!--', i)) {
            // 주석. '<!-->' 와 '<!--->' 는 바로 닫히는 빈 주석이다. 끝은 '-->' 또는 '--!>'.
            if (html.startsWith('>', i + 4)) {
                out += '<!-->'
                i += 5
                continue
            }
            if (html.startsWith('->', i + 4)) {
                out += '<!--->'
                i += 6
                continue
            }
            const a = html.indexOf('-->', i + 4)
            const b = html.indexOf('--!>', i + 4)
            let end: number
            if (a < 0 && b < 0) {
                end = n
            } else if (b < 0 || (a >= 0 && a < b)) {
                end = a + 3
            } else {
                end = b + 4
            }
            const body = html.slice(i + 4, end)
            out += (/^\/?r:/.test(body) ? '<!-- ' : '<!--') + spaced(body)
            i = end
            continue
        }
        const next = html.charAt(i + 1)
        if (next === '!' || next === '?' || (next === '/' && !/[A-Za-z]/.test(html.charAt(i + 2)))) {
            // 잘못된 주석(<!DOCTYPE ..>, <?..>, </ ..>)은 '>' 까지가 주석 글이다. '</>' 는 아무것도 아니다.
            const end = html.indexOf('>', i + 1)
            const stop = end < 0 ? n : end + 1
            out += spaced(html.slice(i, stop))
            i = stop
            continue
        }
        const tag = /^<(\/?)([A-Za-z][^\s/>]*)/.exec(html.slice(i, i + 200))
        if (!tag) {
            out += '<'
            i += 1
            continue
        }
        // 태그: 이름 뒤 속성들을 '>' 까지 읽는다(속성 값의 따옴표 안의 '>' 는 끝이 아니다).
        const name = tag[2].toLowerCase()
        const isEnd = tag[1] === '/'
        out += spaced(tag[0])
        i += tag[0].length
        while (i < n) {
            const ch = html.charAt(i)
            if (ch === '>') {
                out += '>'
                i += 1
                break
            }
            if (/[\s/]/.test(ch)) {
                out += ch
                i += 1
                continue
            }
            // 속성 이름
            let j = i
            if (html.charAt(j) === '=') {
                j += 1
            }
            while (j < n && !/[\s/>=]/.test(html.charAt(j))) {
                j += 1
            }
            out += spaced(html.slice(i, j))
            i = j
            let k = i
            while (k < n && /\s/.test(html.charAt(k))) {
                k += 1
            }
            if (html.charAt(k) !== '=') {
                continue
            }
            out += html.slice(i, k + 1)
            k += 1
            while (k < n && /\s/.test(html.charAt(k))) {
                out += html.charAt(k)
                k += 1
            }
            const quote = html.charAt(k)
            if (quote === '"' || quote === "'") {
                const close = html.indexOf(quote, k + 1)
                const stop = close < 0 ? n : close + 1
                out += quote + escaped(html.slice(k + 1, close < 0 ? n : close)) + (close < 0 ? '' : quote)
                i = stop
            } else {
                let e = k
                while (e < n && !/[\s>]/.test(html.charAt(e))) {
                    e += 1
                }
                out += escaped(html.slice(k, e))
                i = e
            }
        }
        if (isEnd || (!RCDATA.has(name) && !RAWTEXT.has(name))) {
            continue
        }
        // 안쪽 글: 닫는 태그(대소문자 무시)까지
        const closer = new RegExp(`</${name}(?=[\\s/>])`, 'gi')
        closer.lastIndex = i
        const found = closer.exec(html)
        const stop = found ? found.index : n
        const inner = html.slice(i, stop)
        out += RCDATA.has(name) ? escaped(inner) : spaced(inner)
        i = stop
    }
    // 상태 기계가 놓친 자리가 있어도 표시 모양이 남지 않게 마지막에 한 번 더 막는다.
    return out.replace(/<!--(\/?r:)/g, '<!-- $1')
}

export interface RegionRecord<H> {
    id: string
    deps: readonly string[]
    // 이 영역을 품은 바깥 영역(없으면 null)
    parent: string | null
    // 내용을 다시 그린다(영역 표시 주석은 포함하지 않는다).
    render: () => Promise<H>
}

export interface RegionRegistry<H> {
    register(record: RegionRecord<H>): void
    get(id: string): RegionRecord<H> | undefined
    // 바뀐 이름들과 맞는 영역 가운데 바깥 영역만(바깥 영역이 이미 맞았으면 그 안쪽은 뺀다). 등록된 순서.
    affected(changed: readonly string[]): string[]
    // 영역의 새 내용(주석 제외). 모르는 id 면 null.
    render(id: string): Promise<H | null>
    // 바깥 영역을 다시 그리기 전에 그 안쪽 영역 기록을 비운다(안쪽은 다시 그리면서 새로 올라온다).
    dropChildren(id: string): void
    ids(): string[]
}

export function createRegionRegistry<H>(): RegionRegistry<H> {
    const records = new Map<string, RegionRecord<H>>()

    const isInside = (id: string, ancestor: string): boolean => {
        let current = records.get(id)?.parent ?? null
        while (current !== null) {
            if (current === ancestor) {
                return true
            }
            current = records.get(current)?.parent ?? null
        }
        return false
    }

    return {
        register(record) {
            records.set(record.id, record)
        },
        get: (id) => records.get(id),
        affected(changed) {
            const matched: string[] = []
            for (const record of records.values()) {
                if (record.deps.some((d) => changed.some((c) => depMatches(d, c)))) {
                    matched.push(record.id)
                }
            }
            return matched.filter((id) => !matched.some((other) => other !== id && isInside(id, other)))
        },
        async render(id) {
            const record = records.get(id)
            if (!record) {
                return null
            }
            for (const other of [...records.keys()]) {
                if (other !== id && isInside(other, id)) {
                    records.delete(other)
                }
            }
            return record.render()
        },
        dropChildren(id) {
            for (const other of [...records.keys()]) {
                if (other !== id && isInside(other, id)) {
                    records.delete(other)
                }
            }
        },
        ids: () => [...records.keys()],
    }
}

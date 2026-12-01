// protocol.ts 와 view/core 의 규약 값이 client/ 의 브라우저 JS(같은 값을 직접 적어 둔 것)와 같은지, 문서가 부르는 파일이 있는지 대조한다.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
    ACTION_ATTRS,
    act,
    CLIENT_EVENTS,
    CLIENT_VERBS,
    DEFAULT_DELAY,
    EVENT_FIELDS,
    NON_BUBBLING_EVENTS,
    REGION_CLOSE_PREFIX,
    REGION_OPEN_PREFIX,
} from '../view/core'
import {
    CAPTURE_EVENTS,
    COALESCED_EVENTS,
    DOCUMENT_EVENTS,
    DOM_EVENTS,
    ELEMENT_MEASURE_KEYS,
    SYNTHETIC_EVENTS,
    WINDOW_EVENTS,
    WINDOW_MEASURE_KEYS,
} from '../view/core/actionAttrs'
import { CLIENT_ELEMENT_ATTRS, NESTED_ELEMENT } from '../view/core/clientElements'
import { renderAppDocument,renderLoginDocument } from './document'
import { COOKIE_AUTH, COOKIE_SESSION, ROUTES } from './protocol'

const read = (name: string) => readFileSync(path.resolve('client', name), 'utf8')
const clientFiles = readdirSync(path.resolve('client')).filter((name) => name.endsWith('.js'))
const all = clientFiles.map(read).join('\n')

// 파일 글에서 `var <이름> = <값>` 의 값(객체·배열·숫자 글자)을 찾아 풀어 돌려준다.
function declared(source: string, name: string): unknown {
    const start = source.indexOf(`var ${name} = `)
    if (start < 0) {
        throw new Error(`${name} 선언이 없다`)
    }
    let i = start + `var ${name} = `.length
    const first = source[i]
    if (first !== '{' && first !== '[') {
        const end = source.indexOf('\n', i)
        return Function(`return ${source.slice(i, end)}`)()
    }
    const close = first === '{' ? '}' : ']'
    let depth = 0
    let quote: string | null = null
    const from = i
    for (; i < source.length; i++) {
        const c = source[i]
        if (quote) {
            if (c === quote) {
                quote = null
            }
            continue
        }
        if (c === "'" || c === '"') {
            quote = c
        } else if (c === first) {
            depth++
        } else if (c === close) {
            depth--
            if (depth === 0) {
                break
            }
        }
    }
    return Function(`return ${source.slice(from, i + 1)}`)()
}

describe('protocol.ts 와 client JS', () => {
    it('client 가 부르는 경로는 모두 ROUTES 에 있다', () => {
        const used = new Set([...all.matchAll(/'(\/_\/[a-z-]+)'/g)].map((m) => m[1]))
        expect([...used].sort()).toEqual([ROUTES.act, ROUTES.clientInfo, ROUTES.events, ROUTES.reply, ROUTES.upload].sort())
    })

    it('에셋·인레이 경로는 서버가 정한 접두사이다', () => {
        expect(ROUTES.asset).toBe('/_/file/')
        expect(ROUTES.inlay).toBe('/_/inlay/')
    })

    it('쿠키는 서버만 다룬다(브라우저 JS 가 읽거나 쓰지 않는다)', () => {
        expect(all).not.toContain('document.cookie')
        expect(all).not.toContain(COOKIE_AUTH)
        expect(all).not.toContain(COOKIE_SESSION)
    })

    it('브라우저 JS 는 처리 로직용 저장소를 쓰지 않는다', () => {
        expect(all).not.toMatch(/localStorage|sessionStorage|indexedDB/)
    })
})

describe('client/actions.js 와 view/core 의 규약 표', () => {
    const actions = read('actions.js')

    it('요소 속성 이름이 ACTION_ATTRS 와 같다', () => {
        expect(declared(actions, 'ATTR')).toEqual(ACTION_ATTRS)
    })

    it('올릴 파일 수 속성(data-files)이 규약 표에 있고 actions.js 가 그 이름으로 읽는다', () => {
        expect(ACTION_ATTRS.files).toBe('data-files')
        expect(declared(actions, 'ATTR')).toHaveProperty('files', ACTION_ATTRS.files)
        expect(actions).toContain('ATTR.files + suffix(type)')
        expect(act({ name: 'a/b#c', event: 'drop', files: 2 }).html).toContain(' data-files-drop="2"')
        expect(act({ name: 'a/b#c', files: 3 }).html).toContain(' data-files="3"')
    })

    it('듣는 이벤트가 DOM_EVENTS 와 같고, 거품이 없는 이벤트가 NON_BUBBLING_EVENTS 와 같다', () => {
        expect(declared(actions, 'EVENTS')).toEqual([...DOM_EVENTS])
        expect(declared(actions, 'NON_BUBBLING')).toEqual([...NON_BUBBLING_EVENTS])
    })

    it('capture·문서·창·합성 이벤트와 밀리는 이벤트 표가 같고, 이들을 합치면 CLIENT_EVENTS 이다', () => {
        expect(declared(actions, 'CAPTURE')).toEqual(CAPTURE_EVENTS)
        expect(declared(actions, 'DOC_EVENTS')).toEqual(DOCUMENT_EVENTS)
        expect(declared(actions, 'WINDOW_EVENTS')).toEqual([...WINDOW_EVENTS])
        expect(declared(actions, 'SYNTHETIC')).toEqual([...SYNTHETIC_EVENTS])
        expect(declared(actions, 'COALESCED')).toEqual([...COALESCED_EVENTS])
        expect([...DOM_EVENTS, ...Object.keys(CAPTURE_EVENTS), ...Object.keys(DOCUMENT_EVENTS), ...SYNTHETIC_EVENTS]).toEqual([...CLIENT_EVENTS])
    })

    it('크기 재기 이름이 ELEMENT_MEASURE_KEYS·WINDOW_MEASURE_KEYS 와 같다', () => {
        expect(declared(actions, 'ELEMENT_MEASURE')).toEqual([...ELEMENT_MEASURE_KEYS])
        expect(declared(actions, 'WINDOW_MEASURE')).toEqual([...WINDOW_MEASURE_KEYS])
    })

    it('길게 누르기 시간은 원본 longtouch.ts 의 TIME_MS, 두 번 탭 시간은 원본 HypaV3Modal/utils.ts 의 DOUBLE_TAP_DELAY 이다', () => {
        const longtouch = readFileSync(path.resolve('reference/src/ts/gui/longtouch.ts'), 'utf8')
        expect(declared(actions, 'LONGPRESS_MS')).toBe(Number(/const TIME_MS = (\d+)/.exec(longtouch)![1]))
        const utils = readFileSync(path.resolve('reference/src/lib/Others/HypaV3Modal/utils.ts'), 'utf8')
        expect(declared(actions, 'DOUBLE_TAP_MS')).toBe(Number(/DOUBLE_TAP_DELAY\s*=\s*(\d+)/.exec(utils)![1]))
    })

    it('이벤트 필드 이름이 EVENT_FIELDS 와 같다', () => {
        expect(declared(actions, 'FIELDS')).toEqual([...EVENT_FIELDS])
    })

    it('data-client verb 이름이 CLIENT_VERBS 와 같다', () => {
        expect(declared(actions, 'VERBS')).toEqual([...CLIENT_VERBS])
    })

    it('verbs.js 와 textarea.js 가 구현하는 verb 를 합치면 CLIENT_VERBS 와 같다', () => {
        const names = (text: string) => [...text.matchAll(/^ {8}'?([a-z-]+)'?: /gm)].map((m) => m[1])
        const textarea = names(read('textarea.js'))
        expect(textarea.sort()).toEqual(['textarea-autocomplete', 'textarea-hide-autocomplete', 'textarea-highlight', 'textarea-keydown'])
        expect([...names(read('verbs.js')), ...textarea].sort()).toEqual([...CLIENT_VERBS].sort())
    })

    it('input 이벤트의 기본 지연이 DEFAULT_DELAY 와 같다', () => {
        expect(declared(actions, 'INPUT_DELAY')).toBe(DEFAULT_DELAY.input)
        expect(DEFAULT_DELAY.other).toBe(0)
    })

    it('verbs.js 가 구현하는 verb 는 모두 CLIENT_VERBS 에 있다', () => {
        const verbs = read('verbs.js')
        const names = [...verbs.matchAll(/^ {8}'?([a-z-]+)'?: /gm)].map((m) => m[1])
        expect(names.length).toBeGreaterThan(5)
        for (const name of names) {
            expect((CLIENT_VERBS as readonly string[]).includes(name), name).toBe(true)
        }
    })
})

describe('client/regions.js 와 view/core 의 영역 표시', () => {
    it("열기 주석 앞머리 'r:' 와 닫기 주석 앞머리 '/r:' 가 같다", () => {
        const regions = read('regions.js')
        expect(declared(regions, 'OPEN_PREFIX')).toBe(REGION_OPEN_PREFIX)
        expect(declared(regions, 'CLOSE_PREFIX')).toBe(REGION_CLOSE_PREFIX)
        // morph.js 가 주석을 짝지을 때 쓰는 앞머리도 같다
        const morph = read('morph.js')
        expect(morph).toContain(`indexOf('${REGION_OPEN_PREFIX}') === 0`)
        expect(morph).toContain(`indexOf('${REGION_CLOSE_PREFIX}') === 0`)
    })
})

describe('client/elements.js 와 view/core/clientElements.ts', () => {
    it('중첩 요소 태그와 표시 속성 이름이 같다', () => {
        const elements = read('elements.js')
        expect(declared(elements, 'NESTED')).toBe(NESTED_ELEMENT)
        expect(declared(elements, 'ATTR')).toEqual({ tag: CLIENT_ELEMENT_ATTRS.tag, portal: CLIENT_ELEMENT_ATTRS.portal })
    })

    it('옮겨 그리기 제자리 표시 글의 앞머리가 같다', () => {
        expect(declared(read('elements.js'), 'PLACEHOLDER_PREFIX')).toBe('portal:')
    })
})

describe('BrowserCommand 와 client/commands.js', () => {
    it('명령 type 은 모두 commands.js 가 처리한다', () => {
        const source = readFileSync(path.resolve('src/web/protocol.ts'), 'utf8')
        const types = [...source.matchAll(/type: '([A-Za-z]+)'/g)].map((m) => m[1])
        expect(types.length).toBeGreaterThan(10)
        const commands = read('commands.js')
        for (const type of new Set(types)) {
            expect(commands, type).toContain(`case '${type}':`)
        }
    })
})

describe('옛 규약이 남아 있지 않다', () => {
    const sources = (): Array<{ file: string, text: string }> => {
        const out: Array<{ file: string, text: string }> = clientFiles.map((file) => ({ file: `client/${file}`, text: read(file) }))
        const walk = (dir: string): void => {
            for (const entry of readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name)
                if (entry.isDirectory()) {
                    walk(full)
                } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') && !entry.name.endsWith('.testkit.ts')) {
                    out.push({ file: path.relative(process.cwd(), full), text: readFileSync(full, 'utf8') })
                }
            }
        }
        walk(path.resolve('src/web'))
        return out
    }

    it('data-act-on, data-act-args, data-act-key, data-region 이 client 와 src/web 어디에도 없다', () => {
        for (const { file, text } of sources()) {
            for (const old of ['data-act-on', 'data-act-args', 'data-act-key', 'data-act-prevent', 'data-act-stop', 'data-act-delay', 'data-act-detach', 'data-act-drop', 'data-region']) {
                expect(text, `${file} 에 ${old}`).not.toContain(old)
            }
        }
    })

    it('data-key 는 식별자 용도로 쓰지 않는다(이제 키 조건이다). 식별자는 data-item 이다', () => {
        expect(read('morph.js')).not.toContain('data-key')
        expect(read('regions.js')).not.toContain('data-key')
        expect(read('morph.js')).toContain(`'${ACTION_ATTRS.item}'`)
        for (const { file, text } of sources()) {
            if (file.startsWith('client/actions.js')) {
                continue
            }
            expect(text, file).not.toContain('data-key')
        }
    })
})

describe('문서', () => {
    it('앱 문서가 부르는 JS 는 모두 client 폴더에 있고, 읽는 순서는 의존 순서다', () => {
        const html = renderAppDocument('')
        const scripts = [...html.matchAll(/<script defer src="([^"]+)"><\/script>/g)].map((m) => m[1])
        expect(scripts).toEqual(['morph.js', 'elements.js', 'regions.js', 'commands.js', 'verbs.js', 'textarea.js', 'actions.js', 'main.js'].map((n) => ROUTES.clientDir + n))
        for (const script of scripts) {
            expect(() => read(script.slice(ROUTES.clientDir.length))).not.toThrow()
        }
        const login = renderLoginDocument('')
        expect(login).toContain(`<script defer src="${ROUTES.clientDir}login.js"></script>`)
        expect(login).not.toContain('main.js')
    })

    it('문서의 head 는 원본 index.html 과 같은 항목을 가진다', () => {
        const original = readFileSync(path.resolve('reference/index.html'), 'utf8')
        const html = renderAppDocument('')
        for (const needle of [
            '<link rel="icon" type="image/png" sizes="16x16" href="/logo_16.png" />',
            '<link rel="icon" type="image/png" sizes="32x32" href="/logo_32.png" />',
            '<link rel="icon" type="image/png" sizes="256x256" href="/logo_256.png" />',
            '<link rel="manifest" href="/manifest.json" crossorigin="use-credentials" />',
            'integrity="sha384-Pu5+C18nP5dwykLJOhd2U4Xen7rjScHN/qusop27hdd2drI+lL5KvX7YntvT8yew"',
            '<meta name="description" content="An AI frontend for both light and core users.">',
            '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
            '<link href="https://fonts.googleapis.com/css2?family=Tilt+Prism&family=Yellowtail&display=swap" rel="stylesheet">',
            '<title>Risuai</title>',
            '<div id="preloading" class="w-full h-full flex justify-center items-center text-textcolor text-xl bg-gray-900 flex-col absolute top-0 left-0 z-50">',
            '<h1>JavaScript is disabled</h1>',
        ]) {
            expect(original, `원본에 없다: ${needle}`).toContain(needle)
            expect(html, needle).toContain(needle)
        }
        // 원본의 /src/styles.css 자리는 빌드한 CSS 이다
        expect(original).toContain('href="/src/styles.css"')
        expect(html).toContain(`href="${ROUTES.css}"`)
    })
})

describe('client/styles.css', () => {
    it('원본 reference/src/styles.css 그대로이고, 끝에 @source 줄만 더했다', () => {
        const original = readFileSync(path.resolve('reference/src/styles.css'), 'utf8')
        const copy = readFileSync(path.resolve('client/styles.css'), 'utf8')
        expect(copy.startsWith(original)).toBe(true)
        const added = copy.slice(original.length)
        const lines = added.split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('/*'))
        expect(lines.length).toBeGreaterThan(0)
        for (const line of lines) {
            // 컴포넌트 CSS 와 순수 서버 UI 추가 CSS 를 끝에서 불러오는 줄만 더 허용한다.
            if (line === '@import "./components.css";' || line === '@import "./app.css";') {
                continue
            }
            expect(line, line).toMatch(/^@source (not )?"\.\.\/[a-z]+(\/[a-z]+)?";$/)
        }
        expect(lines).toContain('@source "../src/view";')
        expect(lines).toContain('@source "../client";')
    })
})

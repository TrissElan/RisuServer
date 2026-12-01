import { describe, expect, it } from 'vitest'
import type { character, groupChat } from '../../domain/character'
import type { Chat } from '../../domain/chat'
import type { customscript } from '../../domain/script'
import { createRegexScriptProcessor } from './scripts'
import type {
    EmotionState,
    RegexScriptContext,
    RegexTargetCharacter,
    ScriptEditFunction,
    ScriptMode,
} from './types'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'

// 기대값은 원본 reference/src/ts/process/scripts.ts 를 따라 손으로 구했다.

function script(partial: Partial<customscript> & { in: string, out: string }): customscript {
    return { comment: '', type: 'editoutput', ...partial }
}

function simple(scripts: customscript[], extra: Partial<simpleCharacterArgument> = {}): simpleCharacterArgument {
    return { type: 'simple', customscript: scripts, chaId: 'c1', ...extra }
}

function fullChar(scripts: customscript[], extra: Record<string, unknown> = {}): character {
    return {
        type: 'character',
        customscript: scripts,
        chaId: 'c1',
        emotionImages: [],
        firstMessage: 'FIRST',
        alternateGreetings: ['ALT0', 'ALT1'],
        chats: [],
        chatPage: 0,
        ...extra,
    } as unknown as character
}

interface Harness {
    ctx: RegexScriptContext
    emotions: EmotionState
    emotionSets: number
    overwrites: Array<[number, string]>
    errors: unknown[]
    cbsCalls: string[]
    events: string[]
    handlers: Record<string, ScriptEditFunction[]>
    similarityCandidates: string[][]
    similarityQueries: string[]
}

// 가짜 CBS: {{cbs}} 를 CBS 로, {{pat}} 을 foo 로 바꾼다.
function fakeCbs(text: string): string {
    return text.replaceAll('{{cbs}}', 'CBS').replaceAll('{{pat}}', 'foo')
}

function makeHarness(opts: {
    presetRegex?: customscript[]
    moduleScripts?: customscript[]
    moduleAssets?: [string, string, string][]
    currentCharacter?: character | groupChat
    dynamicAssets?: boolean
    dynamicAssetsEditDisplay?: boolean
    similarity?: string[]
    cbs?: (text: string) => string
    displayTrigger?: (data: string) => { displayData?: string } | null | undefined
    luaEdit?: (data: string) => string
} = {}): Harness {
    const h: Harness = {
        ctx: undefined as unknown as RegexScriptContext,
        emotions: {},
        emotionSets: 0,
        overwrites: [],
        errors: [],
        cbsCalls: [],
        events: [],
        handlers: {},
        similarityCandidates: [],
        similarityQueries: [],
    }
    const cbs = opts.cbs ?? fakeCbs
    h.ctx = {
        database: {
            presetRegex: opts.presetRegex,
            dynamicAssets: opts.dynamicAssets ?? false,
            dynamicAssetsEditDisplay: opts.dynamicAssetsEditDisplay ?? false,
        },
        currentCharacter: opts.currentCharacter ?? fullChar([]),
        currentChat: { message: [] } as unknown as Chat,
        getModuleRegexScripts: () => opts.moduleScripts ?? [],
        getModuleAssets: () => opts.moduleAssets ?? [],
        emotions: {
            get: () => h.emotions,
            set: (v) => { h.emotions = v; h.emotionSets++ },
        },
        overwriteMessageData: (id, data) => { h.overwrites.push([id, data]) },
        clock: { now: () => 1234 },
        logger: {
            debug() {}, info() {}, warn() {},
            error: (...a: unknown[]) => { h.errors.push(a[0]) },
        },
        parseCbs: (text) => { h.cbsCalls.push(text); return cbs(text) },
        runLuaEditTrigger: async (_c, _m, data) => {
            h.events.push('lua')
            return opts.luaEdit ? opts.luaEdit(data) : data
        },
        runDisplayTrigger: async (_c, arg) => {
            h.events.push('display')
            return opts.displayTrigger ? opts.displayTrigger(arg.displayData) : undefined
        },
        getScriptHandlers: (mode: ScriptMode) => {
            h.events.push('handlers')
            return h.handlers[mode] ?? []
        },
        createSimilarityIndex: async (candidates) => {
            h.similarityCandidates.push([...candidates])
            return {
                similaritySearch: async (q: string) => {
                    h.similarityQueries.push(q)
                    return opts.similarity ?? []
                },
            }
        },
    }
    return h
}

async function run(h: Harness, char: RegexTargetCharacter, data: string, mode: ScriptMode = 'editoutput', chatID = -1, p = createRegexScriptProcessor()) {
    return p.processScriptFull(h.ctx, char, data, mode, chatID)
}

describe('기본 치환과 mode 걸러내기', () => {
    it('flag 가 없으면 g 로 전부 바꾼다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'b' })]), 'aaa')
        expect(r).toEqual({ data: 'bbb', emoChanged: false })
    })

    it('mode 가 다른 스크립트는 적용하지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'b', type: 'editinput' })]), 'aaa', 'editoutput')
        expect(r.data).toBe('aaa')
        const r2 = await run(h, simple([script({ in: 'a', out: 'b', type: 'editinput' })]), 'aaa', 'editinput')
        expect(r2.data).toBe('bbb')
    })

    it('in 이 빈 문자열이면 건너뛴다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '', out: 'X' })]), 'abc')
        expect(r.data).toBe('abc')
    })

    it('빈 입력도 처리한다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'b' })]), '')
        expect(r.data).toBe('')
    })

    it('processScript 는 data 만 돌려준다', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        const d = await p.processScript(h.ctx, simple([script({ in: 'a', out: 'b' })]), 'a', 'editoutput')
        expect(d).toBe('b')
    })

    it('프리셋 정규식, 캐릭터 스크립트, 모듈 정규식 순서로 적용한다', async () => {
        const h = makeHarness({
            presetRegex: [script({ in: 'a', out: 'b' })],
            moduleScripts: [script({ in: 'c', out: 'd' })],
        })
        const r = await run(h, simple([script({ in: 'b', out: 'c' })]), 'a')
        expect(r.data).toBe('d')
        // 순서가 거꾸로면 결과가 달라진다
        const h2 = makeHarness({
            presetRegex: [script({ in: 'c', out: 'd' })],
            moduleScripts: [script({ in: 'a', out: 'b' })],
        })
        const r2 = await run(h2, simple([script({ in: 'b', out: 'c' })]), 'a')
        expect(r2.data).toBe('b')
    })

    it('presetRegex 가 없어도 동작한다', async () => {
        const h = makeHarness({ presetRegex: undefined })
        const r = await run(h, simple([script({ in: 'a', out: 'b' })]), 'a')
        expect(r.data).toBe('b')
    })

    it('스크립트가 하나도 없으면 CBS 해석한 데이터를 그대로 돌려준다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([]), 'x{{cbs}}')
        expect(r).toEqual({ data: 'xCBS', emoChanged: false })
    })
})

describe('플래그 정리', () => {
    it('ableFlag 가 거짓이면 flag 를 무시한다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'x', flag: 'i' })]), 'Aa')
        // flag g 이므로 대소문자를 구분: 소문자 a 만 바뀐다
        expect(r.data).toBe('Ax')
    })

    it('ableFlag 가 참이면 flag 를 쓴다(g 없으면 첫 번째만)', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'x', flag: 'i', ableFlag: true })]), 'Aaa')
        expect(r.data).toBe('xaa')
    })

    it('ableFlag 이고 flag 가 비어 있으면 g', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'x', flag: '', ableFlag: true })]), 'aaa')
        expect(r.data).toBe('xxx')
    })

    it('지원하지 않는 글자와 공백을 지우고 중복을 없앤다', async () => {
        const h = makeHarness()
        // ' gg i ' -> trim -> 'gg i' -> 'ggi' -> 'gi'
        const r = await run(h, simple([script({ in: 'a', out: 'x', flag: ' gg i ', ableFlag: true })]), 'aAa')
        expect(r.data).toBe('xxx')
    })

    it('남는 flag 가 없으면 u', async () => {
        const h = makeHarness()
        // 'zq' 는 전부 지워져 u. g 가 없으니 첫 번째만.
        const r = await run(h, simple([script({ in: 'a', out: 'x', flag: 'zq', ableFlag: true })]), 'aaa')
        expect(r.data).toBe('xaa')
    })

    it('u 플래그는 유니코드 대리 쌍을 한 글자로 본다', async () => {
        const h = makeHarness()
        const withU = await run(h, simple([script({ in: '^.$', out: 'x', flag: 'u', ableFlag: true })]), '\u{1F600}')
        expect(withU.data).toBe('x')
        const noU = await run(h, simple([script({ in: '^.$', out: 'x' })]), '\u{1F600}')
        expect(noU.data).toBe('\u{1F600}')
    })

    it('flag 안의 <...> 메타를 지우고 남은 flag 를 쓴다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'x', flag: 'i<order 1>', ableFlag: true })]), 'Aa')
        // 메타를 지우면 'i' (g 없음)
        expect(r.data).toBe('xa')
    })

    it('메타만 있으면 flag 가 비어 g 로 돌아간다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'x', flag: '<order 1>', ableFlag: true })]), 'aaa')
        expect(r.data).toBe('xxx')
    })

    it('ableFlag 가 거짓이면 < 가 있어도 메타로 보지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([
            script({ in: 'a', out: 'b', flag: '<order 1>' }),
            script({ in: 'b', out: 'c' }),
        ]), 'a')
        expect(r.data).toBe('c')
    })

    it('원본 스크립트 객체는 고치지 않는다', async () => {
        const h = makeHarness()
        const s = script({ in: 'a', out: 'x', flag: 'g<order 2,cbs>', ableFlag: true })
        await run(h, simple([s]), 'a')
        expect(s.flag).toBe('g<order 2,cbs>')
    })
})

describe('order 정렬', () => {
    it('order 가 큰 것부터 실행한다', async () => {
        const h = makeHarness()
        const chr = simple([
            script({ in: 'a', out: 'b', flag: 'g<order 1>', ableFlag: true }),
            script({ in: 'b', out: 'c', flag: 'g<order 2>', ableFlag: true }),
        ])
        // order 2 (b->c) 먼저: 'ab'->'ac', 그다음 a->b: 'bc'
        const r = await run(h, chr, 'ab')
        expect(r.data).toBe('bc')
    })

    it('order 메타가 하나도 없으면 원래 순서', async () => {
        const h = makeHarness()
        const chr = simple([
            script({ in: 'a', out: 'b' }),
            script({ in: 'b', out: 'c' }),
        ])
        // a->b: 'bb', b->c: 'cc'
        const r = await run(h, chr, 'ab')
        expect(r.data).toBe('cc')
    })

    it('order 메타가 있으면 메타 없는 스크립트는 order 0 으로 같이 정렬된다', async () => {
        const h = makeHarness()
        const chr = simple([
            script({ in: 'a', out: 'b' }),
            script({ in: 'b', out: 'c', flag: 'g<order -1>', ableFlag: true }),
            script({ in: 'c', out: 'd', flag: 'g<order 5>', ableFlag: true }),
        ])
        // 순서: c->d(5), a->b(0), b->c(-1). 'abc' -> 'abd' -> 'bbd' -> 'ccd'
        const r = await run(h, chr, 'abc')
        expect(r.data).toBe('ccd')
    })

    it('같은 order 는 원래 순서를 지킨다', async () => {
        const h = makeHarness()
        const chr = simple([
            script({ in: 'a', out: 'b', flag: 'g<order 1>', ableFlag: true }),
            script({ in: 'b', out: 'c', flag: 'g<order 1>', ableFlag: true }),
        ])
        const r = await run(h, chr, 'a')
        expect(r.data).toBe('c')
    })

    it('콤마로 나눈 메타에서 order 와 액션을 함께 읽는다', async () => {
        const h = makeHarness()
        const chr = simple([
            script({ in: '(b)', out: 'X$1', flag: 'g<order 3, move_top>', ableFlag: true }),
        ])
        const r = await run(h, chr, 'abc')
        expect(r.data).toBe('Xb\nac')
    })
})

describe('out 문자열 변환', () => {
    it('$n 은 줄바꿈', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'x', out: 'a$nb' })]), 'x')
        expect(r.data).toBe('a\nb')
    })

    it('{{data}} 는 원본처럼 그대로 남는다($& 로 바꾸는 치환)', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'x', out: '[{{data}}]' })]), 'x')
        expect(r.data).toBe('[{{data}}]')
    })

    it('$& 와 $1 같은 치환 문법은 String.replace 가 처리한다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '(x)', out: '[$&|$1]' })]), 'x')
        expect(r.data).toBe('[x|x]')
    })

    it('out 이 > 로 끝나면 개행을 붙인다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'x', out: '<b>' })]), 'x')
        expect(r.data).toBe('<b>\n')
    })

    it('no_end_nl 액션이면 개행을 붙이지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'x', out: '<b>', flag: 'g<no_end_nl>', ableFlag: true })]), 'x')
        expect(r.data).toBe('<b>')
    })

    it('치환 뒤 결과를 CBS 로 다시 해석한다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'x', out: '{{cbs}}!' })]), 'x')
        expect(r.data).toBe('CBS!')
    })

    it('처리 전 데이터도 CBS 로 먼저 해석한다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'CBS', out: 'ok' })]), '{{cbs}}')
        expect(r.data).toBe('ok')
    })

    it('cbs 액션이면 in 을 CBS 로 해석해 정규식으로 쓴다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '{{pat}}', out: 'Y', flag: 'g<cbs>', ableFlag: true })]), 'a foo b')
        expect(r.data).toBe('a Y b')
    })

    it('cbs 액션이 없으면 in 을 해석하지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '\\{\\{pat\\}\\}', out: 'Y' })]), 'a foo b')
        expect(r.data).toBe('a foo b')
    })

    it('알 수 없는 액션이 있어도 일치하면 같은 치환', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'a', out: 'b', flag: 'g<foo>', ableFlag: true })]), 'aa')
        expect(r.data).toBe('bb')
        const r2 = await run(h, simple([script({ in: 'z', out: 'b', flag: 'g<foo>', ableFlag: true })]), 'aa')
        expect(r2.data).toBe('aa')
    })
})

describe('@@emo', () => {
    const emoChar = (extra: Record<string, unknown> = {}) =>
        fullChar([script({ in: 'smile', out: '@@emo happy' })], { emotionImages: [['happy', 'img-h'], ['sad', 'img-s']], ...extra })

    it('일치하면 감정 목록에 현재 시각과 함께 더하고 emoChanged 가 참', async () => {
        const h = makeHarness()
        const r = await run(h, emoChar(), 'she smile')
        expect(r).toEqual({ data: 'she smile', emoChanged: true })
        expect(h.emotions).toEqual({ c1: [['happy', 'img-h', 1234]] })
        expect(h.emotionSets).toBe(1)
    })

    it('일치하지 않으면 아무것도 하지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, emoChar(), 'nothing')
        expect(r.emoChanged).toBe(false)
        expect(h.emotions).toEqual({})
        expect(h.emotionSets).toBe(0)
    })

    it('emotionImages 에 없는 이름이면 변화 없음', async () => {
        const h = makeHarness()
        const c = fullChar([script({ in: 'smile', out: '@@emo unknown' })], { emotionImages: [['happy', 'img-h']] })
        const r = await run(h, c, 'smile')
        expect(r.emoChanged).toBe(false)
        expect(h.emotionSets).toBe(0)
    })

    it('이름 앞뒤 공백은 지운다', async () => {
        const h = makeHarness()
        const c = fullChar([script({ in: 'smile', out: '@@emo   sad  ' })], { emotionImages: [['sad', 'img-s']] })
        const r = await run(h, c, 'smile')
        expect(r.emoChanged).toBe(true)
        expect(h.emotions.c1[0][0]).toBe('sad')
    })

    it('이미 5개 이상이면 맨 앞을 지우고 더한다', async () => {
        const h = makeHarness()
        h.emotions = { c1: [['a', 'a', 1], ['b', 'b', 2], ['c', 'c', 3], ['d', 'd', 4], ['e', 'e', 5]] }
        await run(h, emoChar(), 'smile')
        expect(h.emotions.c1.map(e => e[0])).toEqual(['b', 'c', 'd', 'e', 'happy'])
    })

    it('5개가 있으면 일치만 하고 이름이 없어도 맨 앞이 지워진다(원본의 제자리 splice)', async () => {
        const h = makeHarness()
        const list: [string, string, number][] = [['a', 'a', 1], ['b', 'b', 2], ['c', 'c', 3], ['d', 'd', 4], ['e', 'e', 5]]
        h.emotions = { c1: list }
        const c = fullChar([script({ in: 'smile', out: '@@emo nope' })], { emotionImages: [] })
        await run(h, c, 'smile')
        expect(list.map(e => e[0])).toEqual(['b', 'c', 'd', 'e'])
        expect(h.emotionSets).toBe(0)
    })

    it('4개이면 지우지 않는다', async () => {
        const h = makeHarness()
        h.emotions = { c1: [['a', 'a', 1], ['b', 'b', 2], ['c', 'c', 3], ['d', 'd', 4]] }
        await run(h, emoChar(), 'smile')
        expect(h.emotions.c1.map(e => e[0])).toEqual(['a', 'b', 'c', 'd', 'happy'])
    })

    it('simple 캐릭터는 감정을 더하지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'smile', out: '@@emo happy' })], { emotionImages: [['happy', 'x']] }), 'smile')
        expect(r.emoChanged).toBe(false)
        expect(h.emotionSets).toBe(0)
    })

    it('@@emo 는 본문을 바꾸지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, emoChar(), 'a smile b')
        expect(r.data).toBe('a smile b')
    })
})

describe('@@inject', () => {
    it('chatID 가 있으면 메시지 본문을 처리 전 데이터로 덮어쓰고 일치부분을 지운다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '\\[x\\]', out: '@@inject' })]), 'hello [x] world', 'editoutput', 3)
        expect(h.overwrites).toEqual([[3, 'hello [x] world']])
        expect(r.data).toBe('hello  world')
    })

    it('chatID 가 -1 이면 주입하지 않고 일반 치환으로 간다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '\\[x\\]', out: '@@inject' })]), 'hello [x] world')
        expect(h.overwrites).toEqual([])
        expect(r.data).toBe('hello @@inject world')
    })

    it('inject 액션도 같다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'x', out: 'zzz', flag: 'g<inject>', ableFlag: true })]), 'axb', 'editoutput', 0)
        expect(h.overwrites).toEqual([[0, 'axb']])
        expect(r.data).toBe('ab')
    })

    it('일치하지 않으면 주입하지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'q', out: '@@inject' })]), 'abc', 'editoutput', 1)
        expect(h.overwrites).toEqual([])
        expect(r.data).toBe('abc')
    })
})

describe('@@move_top / @@move_bottom', () => {
    it('move_top: 일치 부분을 지우고 맨 위로 옮긴다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '(b+)', out: '@@move_top [$1]' })]), 'abbc')
        expect(r.data).toBe('[bb]\nac')
    })

    it('move_bottom: 맨 아래로 옮긴다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '(b+)', out: '@@move_bottom [$1]' })]), 'abbc')
        expect(r.data).toBe('ac\n[bb]')
    })

    it('move 일 때 g 를 지우므로 첫 일치만 옮긴다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'b', out: '@@move_bottom B' })]), 'abab')
        expect(r.data).toBe('aab\nB')
    })

    it('flag 에 g 가 두 개 있으면 하나만 지워 g 가 남고, test 가 올린 lastIndex 부터 matchAll 한다', async () => {
        const h = makeHarness()
        // reg=/\d/g. test('a1b2') 가 lastIndex=2 로 올림 -> matchAll 은 '2' 만 -> replace 로 숫자 전부 삭제
        const r = await run(h, simple([script({ in: '\\d', out: '@@move_bottom #$&', flag: 'gg', ableFlag: true })]), 'a1b2')
        expect(r.data).toBe('ab\n#2')
    })

    it('$n 숫자 그룹: 범위 밖이면 그대로 둔다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '(b)', out: '@@move_top $0-$1-$2-$5' })]), 'abc')
        // matched = ['b','b'] (length 2): $0->'b', $1->'b', $2 와 $5 는 범위 밖이라 그대로
        expect(r.data).toBe('b-b-$2-$5\nac')
    })

    it('$& 는 일치한 전체 텍스트', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'b+', out: '@@move_top <$&>' })]), 'abbc')
        // 끝이 > 이므로 개행이 붙는다: out='<bb>\n'
        expect(r.data).toBe('<bb>\n\nac')
    })

    it('$<이름> 은 원본처럼 숫자로 바뀌어 찾지 못해 그대로 남는다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '(?<n>b)', out: '@@move_top $<n>' })]), 'abc')
        // out 이 > 로 끝나 개행이 하나 붙고, move_top 이 '\n' 을 하나 더 붙인다
        expect(r.data).toBe('$<n>\n\nac')
    })

    it('$$1 처럼 $ 바로 뒤의 $ 는 숫자 치환 대상이 아니다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '(b)', out: '@@move_top $$1' })]), 'abc')
        // '$$1' 에서 두 번째 $1 은 앞이 $ 라서 건너뛴다. 첫 $ 뒤는 숫자가 아니다.
        expect(r.data).toBe('$$1\nac')
    })

    it('move_top 액션', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '(b)', out: 'X$1', flag: 'g<move_top>', ableFlag: true })]), 'abcb')
        // g 가 지워져 첫 b 만: 'acb', out 'Xb'
        expect(r.data).toBe('Xb\nacb')
    })

    it('move_bottom 액션', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: '(b)', out: 'X$1', flag: 'g<move_bottom>', ableFlag: true })]), 'abc')
        expect(r.data).toBe('ac\nXb')
    })

    it('일치하지 않으면 그대로', async () => {
        const h = makeHarness()
        const r = await run(h, simple([script({ in: 'q', out: '@@move_top Q' })]), 'abc')
        expect(r.data).toBe('abc')
    })
})

describe('@@repeat_back', () => {
    function chatChar(messages: Array<{ role: 'user' | 'char', data: string }>, extra: Record<string, unknown> = {}, scripts: customscript[] = []) {
        return fullChar(scripts, { chats: [{ message: messages, fmIndex: -1 }], chatPage: 0, ...extra })
    }
    const msgs = [
        { role: 'user' as const, data: 'before abc after' },
        { role: 'char' as const, data: 'reply' },
        { role: 'user' as const, data: 'now' },
    ]

    async function repeat(out: string, messages = msgs, chatID = 2, extra: Record<string, unknown> = {}, flag?: string) {
        const char = chatChar(messages, extra, [script({ in: 'abc', out, flag, ableFlag: flag !== undefined })])
        const h = makeHarness({ currentCharacter: char })
        const r = await run(h, char, 'now', 'editoutput', chatID)
        return { r, h }
    }

    it('같은 역할의 직전 메시지에서 찾아 끝에 붙인다(옵션 없음)', async () => {
        expect((await repeat('@@repeat_back')).r.data).toBe('nowabc')
    })
    it('end', async () => {
        expect((await repeat('@@repeat_back end')).r.data).toBe('nowabc')
    })
    it('start', async () => {
        expect((await repeat('@@repeat_back start')).r.data).toBe('abcnow')
    })
    it('end_nl', async () => {
        expect((await repeat('@@repeat_back end_nl')).r.data).toBe('now\nabc')
    })
    it('start_nl', async () => {
        expect((await repeat('@@repeat_back start_nl')).r.data).toBe('abc\nnow')
    })
    it('모르는 옵션이면 아무것도 붙이지 않는다', async () => {
        expect((await repeat('@@repeat_back foo')).r.data).toBe('now')
    })
    it('repeat_back 액션도 같다', async () => {
        expect((await repeat('zzz', msgs, 2, {}, 'g<repeat_back>')).r.data).toBe('nowabc')
    })
    it('chatID 가 -1 이면 하지 않는다', async () => {
        expect((await repeat('@@repeat_back', msgs, -1)).r.data).toBe('now')
    })
    it('같은 역할의 이전 메시지가 없으면 첫 메시지(fmIndex -1)에서 찾는다', async () => {
        const messages = [{ role: 'user' as const, data: 'now' }]
        const { r } = await repeat('@@repeat_back', messages, 0, { firstMessage: 'hi abc' })
        expect(r.data).toBe('nowabc')
    })
    it('fmIndex 가 0 이상이면 alternateGreetings 에서 찾는다', async () => {
        const char = fullChar([script({ in: 'abc', out: '@@repeat_back start' })], {
            chats: [{ message: [{ role: 'user', data: 'now' }], fmIndex: 1 }],
            alternateGreetings: ['x', 'greet abc'],
        })
        const h = makeHarness({ currentCharacter: char })
        const r = await run(h, char, 'now', 'editoutput', 0)
        expect(r.data).toBe('abcnow')
    })
    it('찾을 곳에 일치가 없으면 예외 -> 그 스크립트만 건너뛰고 기록', async () => {
        const messages = [{ role: 'user' as const, data: 'no match' }, { role: 'user' as const, data: 'now' }]
        const char = chatChar(messages, {}, [
            script({ in: 'abc', out: '@@repeat_back' }),
            script({ in: 'now', out: 'NOW' }),
        ])
        const h = makeHarness({ currentCharacter: char })
        const r = await run(h, char, 'now', 'editoutput', 1)
        expect(r.data).toBe('NOW')
        expect(h.errors.length).toBe(1)
    })
    it('데이터가 일치하면 repeat_back 이 아니라 일반 치환으로 간다', async () => {
        const char = chatChar(msgs, {}, [script({ in: 'abc', out: '@@repeat_back' })])
        const h = makeHarness({ currentCharacter: char })
        const r = await run(h, char, 'abc', 'editoutput', 2)
        expect(r.data).toBe('@@repeat_back')
    })
})

describe('예외 스크립트', () => {
    it('잘못된 정규식은 건너뛰고 나머지를 계속 실행한다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([
            script({ in: '(', out: 'X' }),
            script({ in: 'a', out: 'b' }),
        ]), 'a')
        expect(r.data).toBe('b')
        expect(h.errors.length).toBe(1)
    })

    it('잘못된 정규식이 앞의 결과를 되돌리지 않는다', async () => {
        const h = makeHarness()
        const r = await run(h, simple([
            script({ in: 'a', out: 'b' }),
            script({ in: '[', out: 'X' }),
        ]), 'a')
        expect(r.data).toBe('b')
    })
})

describe('앞 단계(Lua, 표시 트리거, 플러그인, CBS) 순서', () => {
    it('editdisplay: lua -> display 트리거 -> 플러그인 -> CBS', async () => {
        const h = makeHarness({
            luaEdit: (d) => d + 'L',
            displayTrigger: (d) => ({ displayData: d + 'D' }),
        })
        h.handlers.editdisplay = [(d) => d + 'P1', async (d) => d + 'P2']
        const r = await run(h, simple([]), '{{cbs}}', 'editdisplay')
        expect(r.data).toBe('CBSLDP1P2')
        expect(h.events).toEqual(['lua', 'display', 'handlers'])
    })

    it('editdisplay 가 아니면 표시 트리거를 부르지 않는다', async () => {
        const h = makeHarness({ displayTrigger: () => ({ displayData: 'NO' }) })
        const r = await run(h, simple([]), 'x', 'editoutput')
        expect(r.data).toBe('x')
        expect(h.events).toEqual(['lua', 'handlers'])
    })

    it('현재 캐릭터가 그룹이면 표시 트리거를 부르지 않는다', async () => {
        const h = makeHarness({
            currentCharacter: { type: 'group' } as unknown as groupChat,
            displayTrigger: () => ({ displayData: 'NO' }),
        })
        const r = await run(h, simple([]), 'x', 'editdisplay')
        expect(r.data).toBe('x')
        expect(h.events).toEqual(['lua', 'handlers'])
    })

    it('표시 트리거가 displayData 를 안 주면 그대로', async () => {
        const h = makeHarness({ displayTrigger: () => ({}) })
        expect((await run(h, simple([]), 'x', 'editdisplay')).data).toBe('x')
        const h2 = makeHarness({ displayTrigger: () => null })
        expect((await run(h2, simple([]), 'x', 'editdisplay')).data).toBe('x')
    })

    it('표시 트리거가 빈 문자열을 주면 그 값을 쓴다(?? 이므로)', async () => {
        const h = makeHarness({ displayTrigger: () => ({ displayData: '' }) })
        expect((await run(h, simple([]), 'x', 'editdisplay')).data).toBe('')
    })

    it('표시 트리거가 예외를 내면 기록하고 계속한다', async () => {
        const h = makeHarness()
        h.ctx.runDisplayTrigger = async () => { throw new Error('boom') }
        const r = await run(h, simple([]), 'x', 'editdisplay')
        expect(r.data).toBe('x')
        expect(h.errors.length).toBe(1)
    })

    it('플러그인이 null 이나 undefined 를 주면 데이터를 유지한다', async () => {
        const h = makeHarness()
        h.handlers.editoutput = [() => null, () => undefined, (d) => d + '!', () => '']
        const r = await run(h, simple([]), 'x')
        // 마지막 핸들러가 빈 문자열을 주면 그 값('')을 쓴다
        expect(r.data).toBe('')
    })

    it('플러그인 핸들러는 mode 별로 따로 부른다', async () => {
        const h = makeHarness()
        h.handlers.editinput = [(d) => d + 'I']
        h.handlers.editoutput = [(d) => d + 'O']
        expect((await run(h, simple([]), 'x', 'editinput')).data).toBe('xI')
        expect((await run(h, simple([]), 'x', 'editoutput')).data).toBe('xO')
    })

    it('lua 에는 mode 와 chatID 를 넘긴다', async () => {
        const h = makeHarness()
        const seen: unknown[] = []
        h.ctx.runLuaEditTrigger = async (_c, mode, data, meta) => { seen.push([mode, meta]); return data }
        await run(h, simple([]), 'x', 'editprocess', 7)
        expect(seen).toEqual([['editprocess', { index: 7 }]])
    })
})

describe('결과 캐시', () => {
    const injectChar = () => simple([script({ in: 'd', out: '@@inject' })])

    it('같은 입력이면 캐시를 쓰고, 특수 동작을 건너뛰며 emoChanged 는 거짓', async () => {
        const char = fullChar([script({ in: 'smile', out: '@@emo happy' })], { emotionImages: [['happy', 'h']] })
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        const r1 = await run(h, char, 'smile', 'editoutput', -1, p)
        expect(r1.emoChanged).toBe(true)
        const r2 = await run(h, char, 'smile', 'editoutput', -1, p)
        expect(r2).toEqual({ data: 'smile', emoChanged: false })
        expect(h.emotions.c1.length).toBe(1)
        expect(h.emotionSets).toBe(1)
    })

    it('캐시가 맞으면 inject 도 다시 실행하지 않는다', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        await run(h, injectChar(), 'd1', 'editoutput', 0, p)
        await run(h, injectChar(), 'd1', 'editoutput', 0, p)
        expect(h.overwrites.length).toBe(1)
    })

    it('chatID, mode, 데이터가 다르면 다른 키', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        const c = simple([script({ in: 'd', out: '@@inject' }), script({ in: 'd', out: '@@inject', type: 'editinput' })])
        await run(h, c, 'd', 'editoutput', 0, p)
        await run(h, c, 'd', 'editoutput', 1, p)
        await run(h, c, 'd', 'editinput', 0, p)
        await run(h, c, 'dd', 'editoutput', 0, p)
        expect(h.overwrites.length).toBe(4)
    })

    it('스크립트 내용(out, flag, ableFlag)이 바뀌면 다른 키', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        const mk = (o: Partial<customscript>) => simple([script({ in: 'd', out: '@@inject', ...o })])
        await run(h, mk({}), 'd', 'editoutput', 0, p)
        await run(h, mk({ flag: 'g' }), 'd', 'editoutput', 0, p)
        await run(h, mk({ flag: 'g', ableFlag: true }), 'd', 'editoutput', 0, p)
        await run(h, mk({ out: '@@inject ' }), 'd', 'editoutput', 0, p)
        expect(h.overwrites.length).toBe(4)
    })

    it('mode 가 다른 스크립트는 키에 들어가지 않는다', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        await run(h, simple([script({ in: 'd', out: '@@inject' })]), 'dx', 'editoutput', 0, p)
        await run(h, simple([script({ in: 'd', out: '@@inject' }), script({ in: 'zz', out: 'q', type: 'editinput' })]), 'dx', 'editoutput', 0, p)
        expect(h.overwrites.length).toBe(1)
    })

    it('flag 에 <cbs> 가 있으면 키를 만들 때 in 을 CBS 로 해석한다', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        const c = simple([script({ in: '{{pat}}', out: 'q', flag: 'g<cbs>', ableFlag: true })])
        await run(h, c, 'foo', 'editoutput', -1, p)
        // 키 생성에 한 번, 입력 해석 1 + 키 1 + (cbs 액션 in 해석 1) + 치환 해석 1
        expect(h.cbsCalls).toEqual(['foo', '{{pat}}', '{{pat}}', 'q'])
    })

    it('결과가 빈 문자열이면 캐시로 치지 않는다(if(cached))', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        const c = simple([script({ in: 'a', out: '' })])
        await run(h, c, 'a', 'editoutput', -1, p)
        expect(h.cbsCalls.length).toBe(2)
        await run(h, c, 'a', 'editoutput', -1, p)
        expect(h.cbsCalls.length).toBe(4)
        // 빈 값이 아니면 두 번째는 CBS 를 한 번만 부른다
        const h2 = makeHarness()
        const c2 = simple([script({ in: 'a', out: 'b' })])
        await run(h2, c2, 'a', 'editoutput', -1, p)
        await run(h2, c2, 'a', 'editoutput', -1, p)
        expect(h2.cbsCalls.length).toBe(3)
    })

    it('resetScriptCache 로 비운다', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        await run(h, injectChar(), 'd', 'editoutput', 0, p)
        p.resetScriptCache()
        await run(h, injectChar(), 'd', 'editoutput', 0, p)
        expect(h.overwrites.length).toBe(2)
    })

    it('processor 마다 캐시가 따로다', async () => {
        const h = makeHarness()
        await run(h, injectChar(), 'd', 'editoutput', 0, createRegexScriptProcessor())
        await run(h, injectChar(), 'd', 'editoutput', 0, createRegexScriptProcessor())
        expect(h.overwrites.length).toBe(2)
    })

    it('스크립트가 없을 때의 결과도 캐시한다', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        await run(h, simple([]), 'x', 'editoutput', -1, p)
        await run(h, simple([]), 'x', 'editoutput', -1, p)
        expect(h.cbsCalls.length).toBe(2)
    })

    it('1000개를 넘으면 가장 먼저 넣은 것부터 지운다', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        const c = injectChar()
        for (let i = 0; i <= 1000; i++) {
            await run(h, c, `d${i}`, 'editoutput', 0, p)
        }
        expect(h.overwrites.length).toBe(1001)
        // d1 은 아직 캐시에 있다
        await run(h, c, 'd1', 'editoutput', 0, p)
        expect(h.overwrites.length).toBe(1001)
        // d0 은 지워졌다
        await run(h, c, 'd0', 'editoutput', 0, p)
        expect(h.overwrites.length).toBe(1002)
    })

    it('정확히 1000개까지는 지우지 않는다', async () => {
        const h = makeHarness()
        const p = createRegexScriptProcessor()
        const c = injectChar()
        for (let i = 0; i < 1000; i++) {
            await run(h, c, `d${i}`, 'editoutput', 0, p)
        }
        await run(h, c, 'd0', 'editoutput', 0, p)
        expect(h.overwrites.length).toBe(1000)
    })
})

describe('dynamicAssets 후처리', () => {
    const assetChar = (extra: Partial<simpleCharacterArgument> = {}) =>
        simple([script({ in: 'NOPE', out: 'x' })], { additionalAssets: [['cat', 'p1', 'png']], ...extra })

    it('없는 에셋 이름을 유사한 이름으로 바꾼다(emotion 과 source 는 제외)', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
        const r = await run(h, assetChar(), 'hi {{img::kat}} {{emotion::happy}} {{source::zzz}} {{img::cat}}')
        expect(r.data).toBe('hi {{img::cat}} {{emotion::happy}} {{source::zzz}} {{img::cat}}')
        expect(h.similarityQueries).toEqual(['kat'])
        expect(h.similarityCandidates).toEqual([['cat']])
    })

    it('모듈 에셋 이름도 후보에 넣는다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['dog'], moduleAssets: [['dog', 'p', 'png']] })
        const r = await run(h, assetChar(), '{{bg::dgo}}')
        expect(r.data).toBe('{{bg::dog}}')
        expect(h.similarityCandidates).toEqual([['cat', 'dog']])
    })

    it('찾은 결과는 캐릭터 id 와 이름 별로 기억해 다시 검색하지 않는다(캐시를 비워도 유지)', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
        const p = createRegexScriptProcessor()
        await run(h, assetChar(), 'a {{img::kat}}', 'editoutput', -1, p)
        p.resetScriptCache()
        const r = await run(h, assetChar(), 'b {{image::kat}}', 'editoutput', -1, p)
        expect(r.data).toBe('b {{image::cat}}')
        expect(h.similarityQueries).toEqual(['kat'])
        // 인덱스는 호출마다 만든다
        expect(h.similarityCandidates.length).toBe(2)
    })

    it('유사한 결과가 없으면 바꾸지 않고 기억하지도 않는다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: [] })
        const p = createRegexScriptProcessor()
        const r = await run(h, assetChar(), '{{img::kat}}', 'editoutput', -1, p)
        expect(r.data).toBe('{{img::kat}}')
        p.resetScriptCache()
        await run(h, assetChar(), '{{img::kat}}', 'editoutput', -1, p)
        expect(h.similarityQueries).toEqual(['kat', 'kat'])
    })

    it('이미 있는 에셋 이름이면 검색하지 않는다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['zzz'] })
        const r = await run(h, assetChar(), '{{img::cat}}')
        expect(r.data).toBe('{{img::cat}}')
        expect(h.similarityQueries).toEqual([])
    })

    it('같은 이름이 여러 번 나오면 모두 바꾼다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
        const r = await run(h, assetChar(), '{{img::kat}} and {{img::kat}}')
        expect(r.data).toBe('{{img::cat}} and {{img::cat}}')
    })

    it('dynamicAssets 가 꺼져 있으면 하지 않는다', async () => {
        const h = makeHarness({ dynamicAssets: false, similarity: ['cat'] })
        const r = await run(h, assetChar(), '{{img::kat}}')
        expect(r.data).toBe('{{img::kat}}')
        expect(h.similarityCandidates).toEqual([])
    })

    it('additionalAssets 가 비어 있으면 하지 않는다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
        const r = await run(h, assetChar({ additionalAssets: [] }), '{{img::kat}}')
        expect(r.data).toBe('{{img::kat}}')
        expect(h.similarityCandidates).toEqual([])
    })

    it('editinput 과 editprocess 에서는 하지 않는다', async () => {
        for (const mode of ['editinput', 'editprocess'] as const) {
            const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
            const c = simple([script({ in: 'NOPE', out: 'x', type: mode })], { additionalAssets: [['cat', 'p', 'png']] })
            const r = await run(h, c, '{{img::kat}}', mode)
            expect(r.data).toBe('{{img::kat}}')
            expect(h.similarityCandidates).toEqual([])
        }
    })

    it('editdisplay 는 dynamicAssetsEditDisplay 가 참일 때만 한다', async () => {
        const mk = (flag: boolean) => makeHarness({ dynamicAssets: true, dynamicAssetsEditDisplay: flag, similarity: ['cat'] })
        const c = simple([script({ in: 'NOPE', out: 'x', type: 'editdisplay' })], { additionalAssets: [['cat', 'p', 'png']] })
        const off = mk(false)
        expect((await run(off, c, '{{img::kat}}', 'editdisplay')).data).toBe('{{img::kat}}')
        const on = mk(true)
        expect((await run(on, c, '{{img::kat}}', 'editdisplay')).data).toBe('{{img::cat}}')
    })

    it('그룹 캐릭터는 대상이 아니다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
        const g = { type: 'group', customscript: [script({ in: 'NOPE', out: 'x' })], chaId: 'g1', additionalAssets: [['cat', 'p', 'png']] } as unknown as groupChat
        const r = await run(h, g, '{{img::kat}}')
        expect(r.data).toBe('{{img::kat}}')
    })

    it('type 이 character 인 캐릭터는 대상이다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
        const c = fullChar([script({ in: 'NOPE', out: 'x' })], { additionalAssets: [['cat', 'p', 'png']] })
        const r = await run(h, c, '{{img::kat}}')
        expect(r.data).toBe('{{img::cat}}')
    })

    it('스크립트가 하나도 없으면 후처리를 건너뛴다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
        const c = simple([], { additionalAssets: [['cat', 'p', 'png']] })
        const r = await run(h, c, '{{img::kat}}')
        expect(r.data).toBe('{{img::kat}}')
        expect(h.similarityCandidates).toEqual([])
    })

    it('후처리 결과도 캐시한다', async () => {
        const h = makeHarness({ dynamicAssets: true, similarity: ['cat'] })
        const p = createRegexScriptProcessor()
        await run(h, assetChar(), '{{img::kat}}', 'editoutput', -1, p)
        const r = await run(h, assetChar(), '{{img::kat}}', 'editoutput', -1, p)
        expect(r.data).toBe('{{img::cat}}')
        expect(h.similarityCandidates.length).toBe(1)
    })
})

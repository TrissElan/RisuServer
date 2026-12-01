import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import type { Chat, Message } from '../../domain/chat'
import { findCharacterbyId } from '../../domain/characterLookup'
import type { Database } from '../../domain/database'
import type { loreBook, loreSettings } from '../../domain/lorebook'
import { pickHashRand } from '../../shared/random'
import { loadLoreBookV3Prompt } from './activation'
import type { LorebookContext, LorebookResult } from './types'

function lore(p: Partial<loreBook>): loreBook {
    return {
        key: '',
        secondkey: '',
        insertorder: 100,
        comment: '',
        content: '',
        mode: 'normal',
        alwaysActive: false,
        selective: false,
        ...p,
    }
}

function always(content: string, p: Partial<loreBook> = {}): loreBook {
    return lore({ alwaysActive: true, content, ...p })
}

function user(data: string): Message {
    return { role: 'user', data }
}

interface Options {
    messages?: Message[]
    global?: loreBook[]
    local?: loreBook[]
    module?: loreBook[]
    settings?: loreSettings
    depth?: number
    budget?: number
    vars?: Map<string, string>
    random?: number
    language?: string
    fmIndex?: number
    parseCbs?: (text: string) => string
}

function makeCtx(o: Options = {}): LorebookContext {
    const vars = o.vars ?? new Map<string, string>()
    const chat = {
        message: o.messages ?? [],
        note: '',
        name: 'chat',
        localLore: o.local ?? [],
        fmIndex: o.fmIndex,
    } as unknown as Chat
    const character = {
        name: 'Char',
        globalLore: o.global ?? [],
        chats: [chat],
        chatPage: 0,
        loreSettings: o.settings,
    } as unknown as character
    const db = { characters: [{ chaId: 'id1', name: 'Bob', type: 'character' }] } as unknown as Pick<Database, 'characters'>
    return {
        character,
        chat,
        db: { loreBookDepth: o.depth ?? 10, loreBookToken: o.budget ?? 1000, username: 'User' },
        moduleLorebooks: o.module ?? [],
        findCharacterById: (id) => findCharacterbyId(db, id, () => 'uuid'),
        parseCbs: o.parseCbs ? (text) => o.parseCbs!(text) : (text) => text,
        tokenize: async (text) => text.length,
        getChatVar: (key) => vars.get(key) ?? 'null',
        setChatVar: (key, value) => { vars.set(key, value) },
        random: { random: () => o.random ?? 0.5 },
        clientInfo: { screenWidth: 0, screenHeight: 0, language: o.language ?? 'en-US', timeZone: 'UTC' },
    }
}

async function run(o: Options = {}): Promise<LorebookResult> {
    return loadLoreBookV3Prompt(makeCtx(o))
}

async function prompts(o: Options): Promise<string[]> {
    return (await run(o)).actives.map((a) => a.prompt)
}

describe('일반 모드', () => {
    it('키가 들어 있으면 활성화되고 소문자로 바꿔 비교한다', async () => {
        const res = await run({ messages: [user('I like Apples')], global: [lore({ key: 'APPLE', content: 'X' })] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['X'])
        expect(res.matchLog).toEqual([
            { prompt: '\x01{{user}}:i like apples\x01', source: 'message 0 by user', activated: 'APPLE' },
        ])
    })

    it('키가 없으면 활성화되지 않는다', async () => {
        expect(await prompts({ messages: [user('I like pears')], global: [lore({ key: 'apple', content: 'X' })] })).toEqual([])
    })

    it('빈 채팅에서는 활성화되지 않는다', async () => {
        expect(await prompts({ global: [lore({ key: 'apple', content: 'X' })] })).toEqual([])
    })

    it('부분 일치는 공백을 모두 지우고 비교한다', async () => {
        expect(await prompts({ messages: [user('a p p l e')], global: [lore({ key: 'apple', content: 'X' })] })).toEqual(['X'])
        expect(await prompts({ messages: [user('apple')], global: [lore({ key: 'a pp le', content: 'X' })] })).toEqual(['X'])
    })

    it('쉼표로 나눈 키 중 하나만 맞아도 되고 앞뒤 공백은 지운다', async () => {
        expect(await prompts({ messages: [user('banana')], global: [lore({ key: 'apple,  banana ', content: 'X' })] })).toEqual(['X'])
    })

    it('키가 공백과 쉼표뿐이면 정리 후 키가 없어 활성화되지 않는다', async () => {
        expect(await prompts({ messages: [user('anything')], global: [lore({ key: ' , ', content: 'X' })] })).toEqual([])
    })

    it('키가 비어 있고 항상 활성도 아니면 건너뛴다(@@activate 도 소용없다)', async () => {
        expect(await prompts({ messages: [user('x')], global: [lore({ key: '', content: '@@activate\nX' })] })).toEqual([])
    })

    it('{{// }} 와 {{comment: }} 주석은 지운 뒤 비교한다', async () => {
        const g = [lore({ key: 'apple', content: 'X' })]
        expect(await prompts({ messages: [user('ap{{// hidden}}ple')], global: g })).toEqual(['X'])
        expect(await prompts({ messages: [user('ap{{comment:foo}}ple')], global: g })).toEqual(['X'])
    })

    it('대리 쌍 문자도 소문자로 바꿔 비교한다', async () => {
        // U+10400 의 소문자는 U+10428
        expect(await prompts({ messages: [user('\u{10400}\u{10400}')], global: [lore({ key: '\u{10428}', content: 'X' })] })).toEqual(['X'])
        expect(await prompts({ messages: [user('hi \u{1F600}')], global: [lore({ key: '\u{1F600}', content: 'X' })] })).toEqual(['X'])
    })

    it('소문자 변환은 ClientInfo.language 를 따른다', async () => {
        const g = [lore({ key: 'ıstanbul', content: 'X' })]
        expect(await prompts({ messages: [user('ISTANBUL')], global: g, language: 'tr' })).toEqual(['X'])
        expect(await prompts({ messages: [user('ISTANBUL')], global: g, language: 'en-US' })).toEqual([])
    })

    it('올바르지 않은 언어 태그여도 오류 없이 처리한다', async () => {
        expect(await prompts({ messages: [user('Apple')], global: [lore({ key: 'apple', content: 'X' })], language: '' })).toEqual(['X'])
    })
})

describe('전체 단어 일치와 부분 일치', () => {
    const msgs = [user('I like apples.')]
    it('로어 설정의 fullWordMatching 이 참이면 공백으로 나눈 단어와 같아야 한다', async () => {
        const settings: loreSettings = { tokenBudget: 1000, scanDepth: 10, recursiveScanning: true, fullWordMatching: true }
        expect(await prompts({ messages: msgs, settings, global: [lore({ key: 'apple', content: 'X' })] })).toEqual([])
        expect(await prompts({ messages: msgs, settings, global: [lore({ key: 'like', content: 'X' })] })).toEqual(['X'])
        // 마침표가 붙은 단어는 다른 단어다
        expect(await prompts({ messages: msgs, settings, global: [lore({ key: 'apples', content: 'X' })] })).toEqual([])
    })

    it('@@match_full_word 는 한 항목만 전체 단어 일치로 바꾼다', async () => {
        expect(await prompts({ messages: msgs, global: [lore({ key: 'appl', content: '@@match_full_word\nX' })] })).toEqual([])
        expect(await prompts({ messages: msgs, global: [lore({ key: 'appl', content: 'X' })] })).toEqual(['X'])
    })

    it('@@match_partial_word 는 설정이 전체 단어 일치여도 부분 일치로 바꾼다', async () => {
        const settings: loreSettings = { tokenBudget: 1000, scanDepth: 10, recursiveScanning: true, fullWordMatching: true }
        expect(await prompts({ messages: msgs, settings, global: [lore({ key: 'appl', content: '@@match_partial_word\nX' })] })).toEqual(['X'])
    })

    it('전체 단어 일치는 키 안의 공백을 지우지 않는다', async () => {
        const settings: loreSettings = { tokenBudget: 1000, scanDepth: 10, recursiveScanning: true, fullWordMatching: true }
        expect(await prompts({ messages: [user('big red dog')], settings, global: [lore({ key: 'big red', content: 'X' })] })).toEqual([])
    })
})

describe('정규식 모드', () => {
    it('/패턴/플래그 형식의 키가 원문(소문자로 바꾸지 않은 글)에 맞으면 활성화된다', async () => {
        const g = [lore({ key: '/app.es/i', content: 'X', useRegex: true })]
        expect(await prompts({ messages: [user('APPLES')], global: g })).toEqual(['X'])
        const g2 = [lore({ key: '/apple/', content: 'X', useRegex: true })]
        expect(await prompts({ messages: [user('Apple')], global: g2 })).toEqual([])
    })

    it('접두 정보(\\x01{{이름}}:)는 검색 대상이 아니다', async () => {
        const g = [lore({ key: '/\\{\\{user/i', content: 'X', useRegex: true })]
        expect(await prompts({ messages: [user('hello')], global: g })).toEqual([])
        expect(await prompts({ messages: [user('{{user}}')], global: g })).toEqual(['X'])
    })

    it('슬래시 형식이 아니거나 패턴이 잘못되면 일치하지 않는다', async () => {
        expect(await prompts({ messages: [user('apple')], global: [lore({ key: 'apple', content: 'X', useRegex: true })] })).toEqual([])
        expect(await prompts({ messages: [user('apple')], global: [lore({ key: '/(/', content: 'X', useRegex: true })] })).toEqual([])
        expect(await prompts({ messages: [user('apple')], global: [lore({ key: '/apple/q', content: 'X', useRegex: true })] })).toEqual([])
    })

    it('여러 키 중 형식이 틀린 것이 하나라도 있으면 전체가 불일치다', async () => {
        const g = [lore({ key: '/apple/, banana', content: 'X', useRegex: true })]
        expect(await prompts({ messages: [user('apple')], global: g })).toEqual([])
    })

    it('u 플래그가 있으면 대리 쌍을 한 글자로 본다', async () => {
        expect(await prompts({ messages: [user('\u{1F600}')], global: [lore({ key: '/^.$/u', content: 'X', useRegex: true })] })).toEqual(['X'])
        expect(await prompts({ messages: [user('\u{1F600}')], global: [lore({ key: '/^.$/', content: 'X', useRegex: true })] })).toEqual([])
    })

    it('g 플래그가 있어도 lastIndex 를 되돌려 매번 같은 결과를 낸다', async () => {
        const g = [lore({ key: '/a/g', content: 'X', useRegex: true })]
        expect(await prompts({ messages: [user('a'), user('a'), user('a')], global: g })).toEqual(['X'])
    })

    it('일치 기록에는 안 바뀐 접두 글과 원래 키가 남는다', async () => {
        const res = await run({
            messages: [{ role: 'char', data: 'Hello there', saying: 'id1' }],
            global: [lore({ key: '/Hello/', content: 'X', useRegex: true })],
        })
        expect(res.matchLog).toEqual([
            { prompt: '\x01{{Bob}}:Hello there\x01', source: 'message 0 by char', activated: '/Hello/' },
        ])
    })

    it('정규식 모드는 추가 키(@@additional_keys)에도 적용된다', async () => {
        const g = [lore({ key: '/apple/', content: '@@additional_keys red\nX', useRegex: true })]
        // 추가 키 'red' 는 정규식 형식이 아니므로 불일치
        expect(await prompts({ messages: [user('apple red')], global: g })).toEqual([])
    })
})

describe('메시지 이름 결정', () => {
    it('msg.name, saying 으로 찾은 이름, 캐릭터 이름 순서로 쓴다', async () => {
        const g = [lore({ key: '/x/', content: 'C', useRegex: true })]
        const logOf = async (m: Message) => (await run({ messages: [m], global: g })).matchLog[0].prompt
        expect(await logOf({ role: 'char', data: 'x', name: 'Zed', saying: 'id1' })).toBe('\x01{{Zed}}:x\x01')
        expect(await logOf({ role: 'char', data: 'x', saying: 'id1' })).toBe('\x01{{Bob}}:x\x01')
        expect(await logOf({ role: 'char', data: 'x' })).toBe('\x01{{Char}}:x\x01')
        expect(await logOf({ role: 'user', data: 'x' })).toBe('\x01{{User}}:x\x01')
    })

    it('saying 의 캐릭터를 못 찾으면 이름이 Unknown Character 인 빈 캐릭터의 이름을 쓴다', async () => {
        // 원본 reference/src/ts/util.ts:250-253
        const res = await run({ messages: [{ role: 'char', data: 'x', saying: 'none' }], global: [lore({ key: '/x/', content: 'C', useRegex: true })] })
        expect(res.matchLog[0].prompt).toBe('\x01{{Unknown Character}}:x\x01')
    })
})

describe('스캔 깊이', () => {
    const msgs = [user('alpha'), user('beta'), user('gamma')]
    const g = (content = 'X', key = 'alpha') => [lore({ key, content })]

    it('기본 깊이(설정)만큼 뒤에서부터 본다', async () => {
        expect(await prompts({ messages: msgs, depth: 1, global: g('X', 'beta') })).toEqual([])
        expect(await prompts({ messages: msgs, depth: 1, global: g('X', 'gamma') })).toEqual(['X'])
        expect(await prompts({ messages: msgs, depth: 2, global: g('X', 'beta') })).toEqual(['X'])
    })

    it('캐릭터의 loreSettings.scanDepth 가 DB 설정보다 우선한다', async () => {
        const settings: loreSettings = { tokenBudget: 1000, scanDepth: 3, recursiveScanning: true }
        expect(await prompts({ messages: msgs, depth: 1, settings, global: g() })).toEqual(['X'])
    })

    it('깊이가 채팅 길이와 같거나 2배 이상이면 전부 본다', async () => {
        expect(await prompts({ messages: msgs, depth: 3, global: g() })).toEqual(['X'])
        expect(await prompts({ messages: msgs, depth: 6, global: g() })).toEqual(['X'])
        expect(await prompts({ messages: msgs, depth: 100, global: g() })).toEqual(['X'])
    })

    it('깊이가 채팅 길이보다 크고 2배 미만이면 음수 시작 위치 때문에 뒤쪽 일부만 본다', async () => {
        // 길이 3, 깊이 5 -> slice(-2, 3) -> beta, gamma 만 본다
        expect(await prompts({ messages: msgs, depth: 5, global: g() })).toEqual([])
        expect(await prompts({ messages: msgs, depth: 5, global: g('X', 'beta') })).toEqual(['X'])
        // 깊이 4 -> slice(-1, 3) -> gamma 만
        expect(await prompts({ messages: msgs, depth: 4, global: g('X', 'beta') })).toEqual([])
        expect(await prompts({ messages: msgs, depth: 4, global: g('X', 'gamma') })).toEqual(['X'])
    })

    it('깊이 0 이면 아무것도 보지 않는다', async () => {
        expect(await prompts({ messages: msgs, depth: 0, global: g() })).toEqual([])
    })

    it('@@scan_depth 는 한 항목의 깊이를 바꾼다', async () => {
        expect(await prompts({ messages: msgs, depth: 1, global: [lore({ key: 'beta', content: '@@scan_depth 2\nX' })] })).toEqual(['X'])
        expect(await prompts({ messages: msgs, depth: 10, global: [lore({ key: 'alpha', content: '@@scan_depth 5\nX' })] })).toEqual([])
    })

    it('@@scan_depth 가 숫자가 아니면 NaN 이 되어 전체를 본다', async () => {
        expect(await prompts({ messages: msgs, depth: 1, global: [lore({ key: 'alpha', content: '@@scan_depth abc\nX' })] })).toEqual(['X'])
    })

    it('일치 기록의 번호는 잘라 낸 목록 안에서의 번호다', async () => {
        const res = await run({ messages: msgs, depth: 2, global: g('X', 'gamma') })
        expect(res.matchLog.map((m) => m.source)).toEqual(['message 1 by user'])
    })
})

describe('선택적 키와 추가·제외 키', () => {
    it('selective 이고 secondkey 가 있으면 둘 다 맞아야 한다', async () => {
        const base = { key: 'apple', secondkey: 'red', content: 'X' }
        expect(await prompts({ messages: [user('apple red')], global: [lore({ ...base, selective: true })] })).toEqual(['X'])
        expect(await prompts({ messages: [user('apple green')], global: [lore({ ...base, selective: true })] })).toEqual([])
        expect(await prompts({ messages: [user('apple green')], global: [lore({ ...base, selective: false })] })).toEqual(['X'])
    })

    it('@@additional_keys 는 추가 조건이고 쉼표 항목 중 하나만 맞으면 된다', async () => {
        const g = [lore({ key: 'apple', content: '@@additional_keys red, green\nX' })]
        expect(await prompts({ messages: [user('apple green')], global: g })).toEqual(['X'])
        expect(await prompts({ messages: [user('apple blue')], global: g })).toEqual([])
        expect(await prompts({ messages: [user('red only')], global: g })).toEqual([])
    })

    it('@@exclude_keys 가 맞으면 탈락한다', async () => {
        const g = [lore({ key: 'apple', content: '@@exclude_keys pear, plum\nX' })]
        expect(await prompts({ messages: [user('apple')], global: g })).toEqual(['X'])
        expect(await prompts({ messages: [user('apple plum')], global: g })).toEqual([])
    })

    it('@@exclude_keys_all 은 모든 키가 모든 메시지에 들어 있을 때만 탈락시킨다', async () => {
        const g = [lore({ key: 'apple', content: '@@exclude_keys_all pear, plum\nX' })]
        expect(await prompts({ messages: [user('apple pear plum')], global: g })).toEqual([])
        expect(await prompts({ messages: [user('apple pear')], global: g })).toEqual(['X'])
        // 두 번째 메시지에 키가 없으므로 allModeMatched 가 거짓이 된다
        expect(await prompts({ messages: [user('apple pear plum'), user('apple')], global: g })).toEqual(['X'])
    })

    it('항상 활성인 항목은 키 검색을 하지 않으므로 제외 키도 보지 않는다', async () => {
        const g = [always('@@exclude_keys pear\nX')]
        expect(await prompts({ messages: [user('pear')], global: g })).toEqual(['X'])
    })
})

describe('데코레이터', () => {
    it('@@depth 는 깊이와 위치를 정하고 본문에서 지워진다', async () => {
        const res = await run({ global: [always('@@depth 3\nhello')] })
        expect(res.actives).toHaveLength(1)
        expect(res.actives[0]).toMatchObject({ depth: 3, pos: 'depth', prompt: 'hello', role: 'system' })
    })

    it('@@depth 가 숫자가 아니면 무시되고 다음 줄의 @@@ 대체 데코레이터가 쓰인다', async () => {
        const res = await run({ global: [always('@@depth abc\n@@@depth 2\nhello')] })
        expect(res.actives[0]).toMatchObject({ depth: 2, pos: 'depth', prompt: 'hello' })
    })

    it('@@ 가 성공하면 바로 아래 @@@ 줄은 건너뛴다', async () => {
        const res = await run({ global: [always('@@depth 1\n@@@depth 9\nhello')] })
        expect(res.actives[0]).toMatchObject({ depth: 1, pos: 'depth', prompt: 'hello' })
    })

    it('@@reverse_depth', async () => {
        const res = await run({ global: [always('@@reverse_depth 2\nhello')] })
        expect(res.actives[0]).toMatchObject({ depth: 2, pos: 'reverse_depth' })
    })

    it('@@end 는 깊이 0 의 depth 위치다', async () => {
        const res = await run({ global: [always('@@depth 4\n@@end\nhello')] })
        expect(res.actives[0]).toMatchObject({ depth: 0, pos: 'depth', prompt: 'hello' })
    })

    it('@@position', async () => {
        const posOf = async (arg: string) => (await run({ global: [always(`@@position ${arg}\nhello`)] })).actives[0].pos
        expect(await posOf('after_desc')).toBe('after_desc')
        expect(await posOf('before_desc')).toBe('before_desc')
        expect(await posOf('personality')).toBe('personality')
        expect(await posOf('scenario')).toBe('scenario')
        expect(await posOf('pt_custom')).toBe('pt_custom')
        expect(await posOf('bogus')).toBe('')
    })

    it('@@role 은 user, assistant, system 만 받는다', async () => {
        const roleOf = async (arg: string) => (await run({ global: [always(`@@role ${arg}\nhello`)] })).actives[0].role
        expect(await roleOf('user')).toBe('user')
        expect(await roleOf('assistant')).toBe('assistant')
        expect(await roleOf('system')).toBe('system')
        expect(await roleOf('bogus')).toBe('system')
    })

    it('@@activate_only_after: 채팅 길이(메시지 수 + 1)가 값보다 작으면 비활성', async () => {
        const msgs = [user('a'), user('b'), user('c')]
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_after 5\nX')] })).toEqual([])
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_after 4\nX')] })).toEqual(['X'])
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_after 1\nX')] })).toEqual(['X'])
        // 숫자가 아니면 데코레이터가 무시된다
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_after abc\nX')] })).toEqual(['X'])
    })

    it('@@activate_only_every: 채팅 길이가 값의 배수일 때만 활성', async () => {
        const msgs = [user('a'), user('b'), user('c')]
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_every 2\nX')] })).toEqual(['X'])
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_every 4\nX')] })).toEqual(['X'])
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_every 3\nX')] })).toEqual([])
        // 0 으로 나눈 나머지는 NaN 이라 항상 비활성
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_every 0\nX')] })).toEqual([])
        expect(await prompts({ messages: msgs, global: [always('@@activate_only_every abc\nX')] })).toEqual(['X'])
    })

    it('@@is_greeting: (fmIndex ?? -1) + 1 이 값과 같을 때만 활성', async () => {
        expect(await prompts({ global: [always('@@is_greeting 0\nX')] })).toEqual(['X'])
        expect(await prompts({ global: [always('@@is_greeting 1\nX')] })).toEqual([])
        expect(await prompts({ fmIndex: 2, global: [always('@@is_greeting 3\nX')] })).toEqual(['X'])
        expect(await prompts({ fmIndex: 2, global: [always('@@is_greeting 2\nX')] })).toEqual([])
        expect(await prompts({ fmIndex: 0, global: [always('@@is_greeting 1\nX')] })).toEqual(['X'])
    })

    it('@@probability: 난수 * 100 이 값보다 크면 비활성(같으면 활성)', async () => {
        const at = async (arg: string, random: number) => prompts({ random, global: [always(`@@probability ${arg}\nX`)] })
        expect(await at('30', 0.5)).toEqual([])
        expect(await at('60', 0.5)).toEqual(['X'])
        expect(await at('50', 0.5)).toEqual(['X'])
        expect(await at('0', 0.5)).toEqual([])
        expect(await at('0', 0)).toEqual(['X'])
        // NaN 과의 비교는 거짓이므로 활성
        expect(await at('abc', 0.99)).toEqual(['X'])
    })

    it('@@activate 는 키가 안 맞아도 활성화하고 @@dont_activate 는 항상 활성이어도 막는다', async () => {
        expect(await prompts({ messages: [user('nothing')], global: [lore({ key: 'zzz', content: '@@activate\nX' })] })).toEqual(['X'])
        expect(await prompts({ global: [always('@@dont_activate\nX')] })).toEqual([])
        expect(await prompts({ messages: [user('zzz')], global: [lore({ key: 'zzz', content: '@@dont_activate\nX' })] })).toEqual([])
    })

    it('@@activate 는 probability 로 꺼진 것도 다시 켠다', async () => {
        expect(await prompts({ random: 0.99, global: [always('@@probability 1\n@@activate\nX')] })).toEqual(['X'])
    })

    it('@@keep_activate_after_match: 한 번 맞으면 이후에는 키가 안 맞아도 활성', async () => {
        const vars = new Map<string, string>()
        const g = [lore({ id: 'L1', key: 'apple', content: '@@keep_activate_after_match\nKEEP' })]
        expect(await prompts({ messages: [user('apple')], global: g, vars })).toEqual(['KEEP'])
        expect(vars.get('__internal_ka_L1')).toBe('true')
        expect(await prompts({ messages: [user('nothing')], global: g, vars })).toEqual(['KEEP'])
        expect(await prompts({ messages: [user('nothing')], global: g, vars: new Map() })).toEqual([])
    })

    it('@@keep_activate_after_match: 아이디가 없으면 본문 해시로 변수 이름을 만든다', async () => {
        const vars = new Map<string, string>()
        const content = '@@keep_activate_after_match\nKEEP'
        await prompts({ messages: [user('apple')], global: [lore({ key: 'apple', content })], vars })
        expect(vars.get('__internal_ka_' + pickHashRand(5555, content).toString())).toBe('true')
    })

    it('@@dont_activate_after_match: 한 번 맞은 뒤에는 키가 맞아도 비활성', async () => {
        const vars = new Map<string, string>()
        const g = [lore({ id: 'L1', key: 'apple', content: '@@dont_activate_after_match\nONCE' })]
        expect(await prompts({ messages: [user('apple')], global: g, vars })).toEqual(['ONCE'])
        expect(vars.get('__internal_da_L1')).toBe('true')
        expect(await prompts({ messages: [user('apple')], global: g, vars })).toEqual([])
    })

    it('맞지 않았을 때는 채팅 변수를 쓰지 않는다', async () => {
        const vars = new Map<string, string>()
        const g = [lore({ id: 'L1', key: 'apple', content: '@@keep_activate_after_match\n@@dont_activate_after_match\nX' })]
        await prompts({ messages: [user('nothing')], global: g, vars })
        expect(vars.size).toBe(0)
    })

    it('모르는 데코레이터와 지원하지 않는 데코레이터는 무시한다', async () => {
        const res = await run({ global: [always('@@instruct_depth 3\n@@is_user_icon\n@@bogus\n@@disable_ui_prompt system_prompt\nX')] })
        expect(res.actives[0]).toMatchObject({ depth: 0, pos: '', prompt: 'X' })
    })

    it('@@priority 와 @@ignore_on_max_context 는 우선순위만 바꾼다', async () => {
        const res = await run({ global: [always('@@priority 7\nA'), always('@@ignore_on_max_context\nB'), always('C', { insertorder: 42 })] })
        const byPrompt = Object.fromEntries(res.actives.map((a) => [a.prompt, a]))
        expect(byPrompt.A).toMatchObject({ priority: 7, order: 100 })
        expect(byPrompt.B).toMatchObject({ priority: -1000, order: 100 })
        expect(byPrompt.C).toMatchObject({ priority: 42, order: 42 })
    })

    it('출처는 comment 이고 비어 있으면 lorebook 번호다', async () => {
        const res = await run({ global: [always('A', { comment: 'First' }), always('B')] })
        expect(res.actives.map((a) => a.source).sort()).toEqual(['First', 'lorebook 1'])
    })
})

describe('child 모드', () => {
    const parent = (p: Partial<loreBook> = {}) => lore({ id: 'g1', comment: 'P', key: 'apple', content: 'parent text', ...p })
    const child = lore({ id: 'g1', mode: 'child', key: 'zzz', content: 'ignored', comment: 'C' })

    it('부모가 활성화되지 않았으면 부모의 내용을 복사해 활성화된다', async () => {
        const res = await run({ messages: [user('nothing')], global: [parent(), child] })
        expect(res.actives.map((a) => [a.prompt, a.source])).toEqual([['parent text', 'P']])
    })

    it('부모가 활성화되어 있으면 child 는 활성화되지 않는다', async () => {
        const res = await run({ messages: [user('apple')], global: [parent(), child] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['parent text'])
        expect(res.actives).toHaveLength(1)
    })

    it('같은 아이디의 앞선 항목이 없으면 활성화되지 않는다', async () => {
        expect(await prompts({ messages: [user('zzz')], global: [child] })).toEqual([])
    })

    it('원본 로어북 배열은 고치지 않는다', async () => {
        const ctx = makeCtx({ messages: [user('nothing')], global: [parent(), child] })
        await loadLoreBookV3Prompt(ctx)
        expect(ctx.character.globalLore[1]).toMatchObject({ content: 'ignored', comment: 'C', alwaysActive: false })
    })
})

describe('재귀 활성화', () => {
    const A = lore({ comment: 'A', key: 'apple', content: 'banana stuff', insertorder: 200 })
    const B = lore({ comment: 'B', key: 'banana', content: 'B text', insertorder: 100 })

    it('활성화된 항목의 본문이 다른 항목의 검색 대상이 된다(앞쪽 항목도 다음 순회에서 활성화)', async () => {
        const res = await run({ messages: [user('apple')], global: [B, A] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['B text', 'banana stuff'])
        expect(res.matchLog.map((m) => [m.source, m.activated, m.prompt])).toEqual([
            ['message 0 by user', 'apple', '\x01{{user}}:apple\x01'],
            ['lorebook A', 'banana', 'banana stuff'],
        ])
    })

    it('loreSettings.recursiveScanning 이 거짓이면 재귀하지 않는다', async () => {
        const settings: loreSettings = { tokenBudget: 1000, scanDepth: 10, recursiveScanning: false }
        expect(await prompts({ messages: [user('apple')], global: [B, A], settings })).toEqual(['banana stuff'])
    })

    it('@@unrecursive 는 그 항목의 본문을 검색 대상으로 넣지 않는다', async () => {
        const a = { ...A, content: '@@unrecursive\nbanana stuff' }
        expect(await prompts({ messages: [user('apple')], global: [B, a] })).toEqual(['banana stuff'])
    })

    it('@@recursive 는 전역 설정이 거짓이어도 그 항목만 재귀시킨다', async () => {
        const settings: loreSettings = { tokenBudget: 1000, scanDepth: 10, recursiveScanning: false }
        const a = { ...A, content: '@@recursive\nbanana stuff' }
        expect(await prompts({ messages: [user('apple')], global: [B, a], settings })).toEqual(['B text', 'banana stuff'])
    })

    it('@@no_recursive_search 는 재귀 본문을 검색하지 않는다', async () => {
        const b = { ...B, content: '@@no_recursive_search\nB text' }
        expect(await prompts({ messages: [user('apple')], global: [b, A] })).toEqual(['banana stuff'])
    })

    it('연쇄가 여러 단계여도 끝까지 이어진다', async () => {
        const c = lore({ comment: 'C', key: 'B text', content: 'C text', insertorder: 300 })
        const res = await run({ messages: [user('apple')], global: [c, B, A] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['B text', 'banana stuff', 'C text'])
    })
})

describe('토큰 예산과 우선순위', () => {
    it('우선순위가 높은 것부터 예산에 넣고 넘치면 그 항목만 탈락한다', async () => {
        const A = always('aaaaaa', { insertorder: 100 })
        const B = always('bbbbbb', { insertorder: 200 })
        expect(await prompts({ budget: 10, global: [A, B] })).toEqual(['bbbbbb'])
    })

    it('@@priority 로 우선순위를 바꾸면 탈락 순서가 바뀐다', async () => {
        const A = always('@@priority 500\naaaaaa', { insertorder: 100 })
        const B = always('bbbbbb', { insertorder: 200 })
        expect(await prompts({ budget: 10, global: [A, B] })).toEqual(['aaaaaa'])
    })

    it('@@ignore_on_max_context 항목은 가장 먼저 탈락한다', async () => {
        const A = always('aaaaaa', { insertorder: 100 })
        const B = always('@@ignore_on_max_context\nbbbbbb', { insertorder: 200 })
        expect(await prompts({ budget: 10, global: [A, B] })).toEqual(['aaaaaa'])
    })

    it('앞 항목이 탈락해도 뒤의 작은 항목은 들어갈 수 있다', async () => {
        const A = always('aaaaaa', { insertorder: 300 })
        const B = always('bbbbbb', { insertorder: 200 })
        const C = always('ccc', { insertorder: 100 })
        expect(await prompts({ budget: 10, global: [A, B, C] })).toEqual(['ccc', 'aaaaaa'])
    })

    it('합이 예산과 같으면 들어가고 1 이라도 넘으면 탈락한다', async () => {
        expect(await prompts({ budget: 6, global: [always('aaaaaa')] })).toEqual(['aaaaaa'])
        expect(await prompts({ budget: 5, global: [always('aaaaaa')] })).toEqual([])
    })

    it('캐릭터의 loreSettings.tokenBudget 이 DB 설정보다 우선한다', async () => {
        const settings: loreSettings = { tokenBudget: 3, scanDepth: 10, recursiveScanning: true }
        expect(await prompts({ budget: 1000, settings, global: [always('aaaaaa')] })).toEqual([])
    })

    it('토큰 수는 CBS 로 해석한 글로 센다(본문은 그대로 둔다)', async () => {
        const parseCbs = (t: string) => t.replace('{{x}}', 'yyyyyyyy')
        // '{{x}}' 은 5글자지만 해석하면 8글자
        expect(await prompts({ budget: 6, parseCbs, global: [always('{{x}}')] })).toEqual([])
        expect(await prompts({ budget: 8, parseCbs, global: [always('{{x}}')] })).toEqual(['{{x}}'])
    })

    it('CBS 해석기에는 대상 캐릭터를 넘긴다', async () => {
        const ctx = makeCtx({ global: [always('X')] })
        let received: unknown
        ctx.parseCbs = (t, arg) => { received = arg?.chara; return t }
        await loadLoreBookV3Prompt(ctx)
        expect(received).toBe(ctx.character)
    })

    it('priority 가 NaN 이어도 오류 없이 끝난다', async () => {
        expect(await prompts({ global: [always('@@priority abc\nX'), always('Y')] })).toHaveLength(2)
    })
})

describe('최종 순서', () => {
    it('insertorder 오름차순으로 돌려준다', async () => {
        const g = [always('c', { insertorder: 300 }), always('a', { insertorder: 100 }), always('b', { insertorder: 200 })]
        expect(await prompts({ global: g })).toEqual(['a', 'b', 'c'])
    })

    it('insertorder 가 같으면 목록의 뒤쪽 항목이 먼저 나온다', async () => {
        expect(await prompts({ global: [always('x'), always('y')] })).toEqual(['y', 'x'])
    })

    it('우선순위가 달라도 같은 insertorder 의 순서는 뒤집힌다', async () => {
        expect(await prompts({ global: [always('@@priority 500\nx'), always('y')] })).toEqual(['y', 'x'])
    })

    it('우선순위와 순서는 따로 적용된다', async () => {
        const g = [always('@@priority 1\nx', { insertorder: 100 }), always('y', { insertorder: 200 })]
        expect(await prompts({ global: g })).toEqual(['x', 'y'])
        // 예산이 1 이면 우선순위가 높은 y 만 남는다
        expect(await prompts({ budget: 1, global: g })).toEqual(['y'])
    })

    it('캐릭터, 채팅, 모듈 순서로 합친다', async () => {
        const res = await prompts({ global: [always('g')], local: [always('c')], module: [always('m')] })
        // 모두 insertorder 100 이라 합친 순서 g, c, m 이 최종에서 뒤집힌다
        expect(res).toEqual(['m', 'c', 'g'])
    })

    it('globalLore 가 없어도 동작한다', async () => {
        const ctx = makeCtx({ local: [always('c')] })
        ;(ctx.character as unknown as { globalLore?: unknown }).globalLore = undefined
        expect((await loadLoreBookV3Prompt(ctx)).actives.map((a) => a.prompt)).toEqual(['c'])
    })
})

describe('주입(inject)', () => {
    const target = always('base', { comment: 'Target', insertorder: 100 })
    const injector = (content: string) => always(content, { comment: 'I', insertorder: 200 })

    it('@@inject_lore 는 대상 항목 뒤에 붙이고 자신은 목록에서 빠진다', async () => {
        const res = await run({ global: [target, injector('@@inject_lore Target\nextra')] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['base extra'])
    })

    it('@@inject_prepend 는 앞에 붙인다', async () => {
        const res = await run({ global: [target, injector('@@inject_lore Target\n@@inject_prepend x\nextra')] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['extra base'])
    })

    it('@@inject_replace 는 대상 본문에서 param 을 찾아 바꾼다', async () => {
        const res = await run({ global: [target, injector('@@inject_lore Target\n@@inject_replace base\nextra')] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['extra'])
    })

    it('대상을 못 찾으면 아무 일도 없고 주입 항목은 그대로 사라진다', async () => {
        const res = await run({ global: [target, injector('@@inject_lore Nowhere\nextra')] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['base'])
    })

    it('대상은 comment 가 없으면 lorebook 번호로 찾는다', async () => {
        const res = await run({ global: [always('base'), injector('@@inject_lore lorebook 0\nextra')] })
        expect(res.actives.map((a) => a.prompt)).toEqual(['base extra'])
    })

    it('@@inject_at 는 목록에 남고 주입 정보를 돌려준다', async () => {
        const res = await run({ global: [always('@@inject_at somewhere\n@@inject_prepend p\nbody')] })
        expect(res.actives).toHaveLength(1)
        expect(res.actives[0].prompt).toBe('body')
        expect(res.actives[0].inject).toEqual({ operation: 'prepend', location: 'somewhere', param: 'p', lore: false })
    })

    it('주입이 없는 항목의 inject 는 null 이다', async () => {
        const res = await run({ global: [always('X')] })
        expect(res.actives[0].inject).toBeNull()
    })

    it('@@inject_lore 뒤의 @@inject_at 은 lore 를 거짓으로 되돌린다', async () => {
        const res = await run({ global: [target, injector('@@inject_lore Target\n@@inject_at Target\nextra')] })
        expect(res.actives).toHaveLength(2)
    })

    it('주입한 항목의 토큰은 예산에 이미 포함되어 있다', async () => {
        // target 4 + injector 5 = 9 > 6 이므로 주입 항목(priority 200)이 먼저 들어가고 target 이 탈락한다
        const res = await run({ budget: 6, global: [always('base', { comment: 'Target', insertorder: 100 }), injector('@@inject_lore Target\nextra')] })
        expect(res.actives).toEqual([])
    })
})

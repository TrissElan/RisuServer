import { describe, expect, it } from 'vitest'
import type { OpenAIChat } from '../../domain/chat'
import { defaultOoba } from '../../domain/modelparams'
import type { OobaSettings } from '../../domain/modelparams'
import {
    getStopStrings,
    getUnstringlizerChunks,
    multiChatReplacer,
    stringlizeAINChat,
    stringlizeChat,
    stringlizeChatOba,
    unstringlizeAIN,
    unstringlizeChat,
} from './stringlize'
import type { StringlizeContext } from './stringlize'

function ctx(
    formating: Partial<OobaSettings['formating']> = {},
    over: { userName?: string, username?: string, autoSuggestPrefix?: string } = {},
): StringlizeContext {
    return {
        userName: over.userName ?? 'User',
        db: {
            ooba: { ...defaultOoba, formating: { ...defaultOoba.formating, ...formating } },
            autoSuggestPrefix: over.autoSuggestPrefix ?? 'SFX',
            username: over.username ?? 'User',
        },
    }
}

const msg = (role: OpenAIChat['role'], content: string, extra: Partial<OpenAIChat> = {}): OpenAIChat => ({ role, content, ...extra })

describe('multiChatReplacer', () => {
    it('아무 일도 하지 않는다', () => {
        expect(multiChatReplacer()).toBeUndefined()
    })
})

describe('stringlizeChat', () => {
    it('system 은 "system: " 접두, 이름이 있으면 "이름: ", 없으면 내용만, 끝에 캐릭터 이름', () => {
        const out = stringlizeChat(
            [msg('system', 'sys'), msg('user', 'hi', { name: 'Bob' }), msg('assistant', 'yo'), msg('user', 'IMG', { memo: 'inlayImage1' })],
            'Alice', false,
        )
        expect(out).toBe('system: sys\n\nBob: hi\n\nyo\n\nAlice:')
    })
    it('continued 가 참이면 끝에 캐릭터 이름을 붙이지 않는다', () => {
        expect(stringlizeChat([msg('assistant', 'yo')], 'Alice', true)).toBe('yo')
    })
    it('빈 목록은 이름만 남는다', () => {
        expect(stringlizeChat([], 'Alice', false)).toBe('\n\nAlice:')
        expect(stringlizeChat([], 'Alice', true)).toBe('')
    })
    it('system 에 이름이 있어도 system: 접두를 쓰고, function 은 이름이 있으면 이름을 붙인다', () => {
        expect(stringlizeChat([msg('system', 'a', { name: 'N' }), msg('function', 'b', { name: 'fn' }), msg('function', 'c')], 'A', true))
            .toBe('system: a\n\nfn: b\n\nc')
    })
    it('memo 가 inlayImage 로 시작하는 것만 건너뛴다', () => {
        expect(stringlizeChat([msg('user', 'x', { memo: 'xinlayImage' }), msg('user', 'y', { memo: 'inlayImage' })], 'A', true)).toBe('x')
    })
})

describe('stringlizeChatOba', () => {
    const base = { systemPrefix: '### System:', userPrefix: '### Input:', assistantPrefix: '### Response:', seperator: '\n', useName: false }
    const list = [msg('system', 'rules'), msg('system', '[Start a new chat]'), msg('user', 'hello'), msg('assistant', 'hi')]

    it('이름을 쓰지 않을 때: 접두 뒤에 공백 하나를 넣고, 새 채팅은 <START>, 끝에 응답 접두', () => {
        expect(stringlizeChatOba(ctx(base), list, 'Char', false, false))
            .toBe('### System: rules\n<START>\n### Input: hello\n### Response: hi\n### Response:')
    })
    it('이름을 쓸 때: 사용자·캐릭터 이름이 붙고 system 은 이름이 빈 문자열, 끝은 응답 접두+캐릭터 이름 (공백 없이)', () => {
        expect(stringlizeChatOba(ctx({ ...base, useName: true }), list, 'Char', false, false))
            .toBe('### System: rules\n<START>\n### Input: User: hello\n### Response: Char: hi\n### Response:Char:')
    })
    it('메시지에 이름이 있으면 그 이름을 쓴다', () => {
        expect(stringlizeChatOba(ctx({ ...base, useName: true }), [msg('user', 'hello', { name: 'Bob' })], 'Char', false, true))
            .toBe('### Input: Bob: hello')
    })
    it('suggesting: 사용자 메시지에 응답 접두, 캐릭터 메시지에 사용자 접두를 쓰고 끝에 자동 제안 접두', () => {
        expect(stringlizeChatOba(ctx(base), [msg('user', 'hello'), msg('assistant', 'hi')], 'Char', true, false))
            .toBe('### Response: hello\n### Input: hi\n### Response: \nSFX')
        expect(stringlizeChatOba(ctx({ ...base, useName: true }), [msg('user', 'hello'), msg('assistant', 'hi')], 'Char', true, false))
            .toBe('### Response: User: hello\n### Input: Char: hi\n### Response: User:\nSFX')
    })
    it('continued 가 참이면 끝 항목을 붙이지 않는다', () => {
        expect(stringlizeChatOba(ctx(base), [msg('user', 'hello')], 'Char', false, true)).toBe('### Input: hello')
    })
    it('접두가 > 공백 줄바꿈으로 끝나면 공백을 더하지 않는다. 빈 접두는 빈 문자열', () => {
        const one = (userPrefix: string) => stringlizeChatOba(ctx({ ...base, userPrefix }), [msg('user', 'hello')], 'C', false, true)
        expect(one('<user>')).toBe('<user>hello')
        expect(one('U ')).toBe('U hello')
        expect(one('U\n')).toBe('U\nhello')
        expect(one('U:')).toBe('U: hello')
        expect(one('')).toBe('hello')
    })
    it('구분자에 빈 줄이 있으면 접두 뒤에 공백 대신 줄바꿈을 넣는다', () => {
        expect(stringlizeChatOba(ctx({ ...base, seperator: '\n\n' }), [msg('user', 'hello')], 'C', false, true)).toBe('### Input:\nhello')
    })
    it('구분자가 빈 문자열이면 그대로 이어 붙이고 접두 뒤엔 공백', () => {
        expect(stringlizeChatOba(ctx({ systemPrefix: 'S:', userPrefix: 'U:', assistantPrefix: 'A:', seperator: '', useName: false }), [msg('user', 'a'), msg('assistant', 'b')], 'C', false, false))
            .toBe('U: aA: bA:')
    })
    it('접두와 구분자가 없는(null/undefined) 설정은 빈 접두와 줄바꿈 구분자로 보고, 결과를 trim 한다', () => {
        const f = { systemPrefix: undefined, userPrefix: undefined, assistantPrefix: undefined, seperator: undefined, useName: false } as unknown as OobaSettings['formating']
        expect(stringlizeChatOba(ctx(f), [msg('user', 'a'), msg('assistant', 'b')], 'C', false, false)).toBe('a\nb')
    })
    it('system, user, assistant 가 아닌 역할은 접두 없이 내용만 (이름을 쓰면 name 이 없을 때 "undefined" 가 붙는다: 원본 동작)', () => {
        expect(stringlizeChatOba(ctx(base), [msg('function', 'out')], 'C', false, true)).toBe('out')
        expect(stringlizeChatOba(ctx({ ...base, useName: true }), [msg('function', 'out')], 'C', false, true)).toBe('undefinedout')
        expect(stringlizeChatOba(ctx({ ...base, useName: true }), [msg('function', 'out', { name: 'fn' })], 'C', false, true)).toBe('fnout')
    })
    it('내용이 [Start a new chat] 이면 역할과 무관하게 <START>', () => {
        expect(stringlizeChatOba(ctx(base), [msg('user', '[Start a new chat]')], 'C', false, true)).toBe('<START>')
    })
    it('빈 목록 continued: 빈 문자열', () => {
        expect(stringlizeChatOba(ctx(base), [], 'C', false, true)).toBe('')
    })
})

describe('getStopStrings', () => {
    it('기본 항목 6개 뒤에 user/human/input/inst/instruction 의 소문자·대문자·제목형 3가지씩 3꼴', () => {
        const out = getStopStrings(ctx({ userPrefix: '### Input:' }, { username: 'Bob' }))
        expect(out.slice(0, 6)).toEqual(['GPT4 User', '</s>', '<|end', '<|im_end', '### Input:', 'Bob:'])
        expect(out.slice(6, 15)).toEqual([
            'user:', '<<user>>', '### user',
            'USER:', '<<USER>>', '### USER',
            'User:', '<<User>>', '### User',
        ])
        expect(out.slice(15, 18)).toEqual(['human:', '<<human>>', '### human'])
        expect(out.slice(-3)).toEqual(['Instruction:', '<<Instruction>>', '### Instruction'])
        expect(out.length).toBe(6 + 5 * 9)
    })
    it('suggesting 이면 기본 항목 뒤에 빈 줄 두 개가 들어간다', () => {
        const out = getStopStrings(ctx({ userPrefix: 'U:' }, { username: 'Bob' }), true)
        expect(out.slice(0, 8)).toEqual(['GPT4 User', '</s>', '<|end', '<|im_end', 'U:', 'Bob:', '\n\n', 'user:'])
        expect(out.length).toBe(7 + 5 * 9)
    })
    it('중복은 처음 나온 자리만 남긴다', () => {
        const out = getStopStrings(ctx({ userPrefix: 'user:' }, { username: 'User' }))
        // userPrefix 'user:' 와 `User:` (이름) 가 뒤의 생성 항목과 겹친다
        expect(out.indexOf('user:')).toBe(4)
        expect(out.indexOf('User:')).toBe(5)
        expect(out.filter(s => s === 'user:').length).toBe(1)
        expect(out.length).toBe(6 + 5 * 9 - 2)
    })
    it('사용자 이름이 비면 ":" 항목이 들어간다', () => {
        expect(getStopStrings(ctx({ userPrefix: 'U:' }, { username: '' }))[5]).toBe(':')
    })
})

describe('getUnstringlizerChunks', () => {
    it('normal: 시스템 4개 + 캐릭터 4개 + 사용자 4개 + 새 이름마다 4개, extChunk 는 이름들 + chunks', () => {
        const r = getUnstringlizerChunks(ctx({}, { userName: 'U' }), [msg('user', 'a', { name: 'N' }), msg('user', 'b', { name: 'N' }), msg('user', 'c', { name: 'C' })], 'C')
        expect(r.chunks).toEqual([
            'system note:', 'system:', 'system note：', 'system：',
            'C:', 'C：', 'C: ', 'C： ',
            'U:', 'U：', 'U: ', 'U： ',
            'N:', 'N：', 'N: ', 'N： ',
        ])
        expect(r.extChunk.slice(0, 5)).toEqual(['C', 'U', 'N', 'N', 'C'])
        expect(r.extChunk.slice(5)).toEqual(r.chunks)
    })
    it('ain: 이름 뒤에 공백과 전각 공백', () => {
        const r = getUnstringlizerChunks(ctx({}, { userName: 'U' }), [msg('user', 'a', { name: 'N' })], 'C', 'ain')
        expect(r.chunks).toEqual([
            'system note:', 'system:', 'system note：', 'system：',
            'C ', 'C　', 'U ', 'U　', 'N ', 'N　',
        ])
    })
    it('캐릭터 이름과 사용자 이름이 비면 시스템 항목만', () => {
        const r = getUnstringlizerChunks(ctx({}, { userName: '' }), [msg('user', 'a', { name: '' })], '')
        expect(r.chunks).toEqual(['system note:', 'system:', 'system note：', 'system：'])
        expect(r.extChunk).toEqual(r.chunks)
    })
})

describe('unstringlizeChat', () => {
    const c = ctx({}, { userName: 'Bob' })
    it('가장 앞에서 나타나는 이름 표지 앞까지만 남기고 trim', () => {
        expect(unstringlizeChat(c, 'Hello there.\nBob: next', [], 'Alice')).toBe('Hello there.')
        expect(unstringlizeChat(c, 'a Alice: b Bob: c', [], 'Alice')).toBe('a')
        expect(unstringlizeChat(c, 'a Bob: b Alice: c', [], 'Alice')).toBe('a')
    })
    it('전각 콜론과 메시지의 이름, system 표지도 자른다', () => {
        expect(unstringlizeChat(c, 'text Alice：x', [], 'Alice')).toBe('text')
        expect(unstringlizeChat(c, 'x\nNarrator: y', [msg('user', 'q', { name: 'Narrator' })], 'Alice')).toBe('x')
        expect(unstringlizeChat(c, 'ok system: no', [], 'Alice')).toBe('ok')
        expect(unstringlizeChat(c, 'ok system note: no', [], 'Alice')).toBe('ok')
    })
    it('표지가 없으면 글을 그대로 (trim 도 하지 않음)', () => {
        expect(unstringlizeChat(c, ' plain text ', [], 'Alice')).toBe(' plain text ')
    })
    it('맨 앞에 표지가 있으면 빈 문자열', () => {
        expect(unstringlizeChat(c, 'Bob: only', [], 'Alice')).toBe('')
    })
    it('캐릭터 이름 기본값은 빈 문자열', () => {
        expect(unstringlizeChat(c, 'a Bob: b', [])).toBe('a')
    })
})

describe('stringlizeAINChat', () => {
    const c = ctx({}, { userName: 'Bob' })
    const list = [msg('system', 'sys'), msg('user', 'Hello "world" there'), msg('assistant', 'Hi')]

    it('끝에 "캐릭터이름 「" 가 붙는다 (원본 결함 수정: NaN 이 붙지 않는다)', () => {
        const out = stringlizeAINChat(c, list, 'Alice', false)
        expect(out).toBe('sys\n\nHello \n\nBob 「world」\n\n there\n\nHi\n\nAlice 「')
        expect(out).not.toContain('NaN')
    })
    it('빈 목록에서도 NaN 없이 캐릭터 이름 + 「', () => {
        expect(stringlizeAINChat(c, [], 'Alice', false)).toBe('\n\nAlice 「')
    })
    it('continued 이면 공백 + 「 만 붙는다', () => {
        expect(stringlizeAINChat(c, list, 'Alice', true)).toBe('sys\n\nHello \n\nBob 「world」\n\n there\n\nHi 「')
    })
    it('memo 가 newChat 으로 시작하거나 내용이 [Start a new chat] 이면 새 채팅 표시', () => {
        const out = stringlizeAINChat(c, [msg('system', 'x', { memo: 'newChat1' }), msg('system', '[Start a new chat]'), msg('system', 'y', { memo: 'NewChatExample' })], 'A', true)
        expect(out).toBe('[新しいチャットの始まり]\n\n[新しいチャットの始まり]\n\ny 「')
    })
    it('이름이 있는 assistant 와 이름만 있는 다른 역할은 그 이름으로 대사를 만든다', () => {
        const out = stringlizeAINChat(c, [msg('assistant', '"hi"', { name: 'Eve' }), msg('function', '"f"', { name: 'Fn' }), msg('function', 'plain')], 'A', true)
        expect(out).toBe('Eve 「hi」\n\nFn 「f」\n\nplain 「')
    })
    it('user 는 이름이 있어도 사용자 이름을 쓴다. 짝이 안 맞는 따옴표는 「 만 남는다', () => {
        const out = stringlizeAINChat(c, [msg('user', 'say "hi', { name: 'Zed' })], 'A', true)
        expect(out).toBe('say 「hi 「')
    })
    it('따옴표가 짝수 개: 홀수번째는 「, 짝수번째는 」', () => {
        const out = stringlizeAINChat(c, [msg('assistant', '"a" b "c"')], 'A', true)
        // 「a」 b 「c」 → 대사 a, 바깥 " b ", 대사 c
        expect(out).toBe('A 「a」\n\n b \n\nA 「c」 「')
    })
    it('빈 내용은 항목을 만들지 않는다', () => {
        expect(stringlizeAINChat(c, [msg('user', '')], 'A', true)).toBe(' 「')
    })
    it('원래 「」 가 든 내용도 대사로 본다', () => {
        expect(stringlizeAINChat(c, [msg('assistant', '前「こんにちは」後')], 'A', true)).toBe('前\n\nA 「こんにちは」\n\n後 「')
    })
})

describe('unstringlizeAIN', () => {
    const c = ctx({}, { userName: 'Bob' })

    it('대사와 지문을 나눈다. 지문은 앞 항목 뒤에 줄바꿈으로 붙고, 사용자 이름의 대사는 user', () => {
        expect(unstringlizeAIN(c, 'Nice day.」 She smiled. Bob 「Thanks」', [], 'Alice')).toEqual([
            ['char', '「Nice day.」\nShe smiled.'],
            ['user', '「Thanks」'],
        ])
    })
    it('닫는 」 가 없으면 끝까지 한 대사', () => {
        expect(unstringlizeAIN(c, 'Narration only', [], 'Alice')).toEqual([['char', '「Narration only」']])
    })
    it('끝에 이름 표지가 남아 있으면 떼어 낸다', () => {
        expect(unstringlizeAIN(c, 'Hi」 Bob ', [], 'Alice')).toEqual([['char', '「Hi」\n']])
    })
    it('캐릭터 이름이 비어 있고 대사 표지를 못 찾으면 지문 하나가 char 로 나온다', () => {
        expect(unstringlizeAIN(c, 'x', [], '')).toEqual([['char', '「x']])
    })
    it('메시지의 이름도 대사 표지로 쓴다 (대사 사이의 공백은 빈 지문이 되어 앞 항목에 줄바꿈을 붙인다)', () => {
        expect(unstringlizeAIN(c, 'Hi」 Eve 「yo」', [msg('user', 'q', { name: 'Eve' })], 'Alice')).toEqual([
            ['char', '「Hi」\n'],
            ['char', '「yo」'],
        ])
    })
    it('전각 공백 표지', () => {
        expect(unstringlizeAIN(c, 'Hi」 Bob　「yo」', [], 'Alice')).toEqual([
            ['char', '「Hi」\n'],
            ['user', '「yo」'],
        ])
    })
    it('대사 사이에 붙은 대사는 지문 없이 이어진다', () => {
        expect(unstringlizeAIN(c, 'Hi」Bob 「yo」', [], 'Alice')).toEqual([
            ['char', '「Hi」'],
            ['user', '「yo」'],
        ])
    })
    it('빈 입력은 "캐릭터 「" 하나', () => {
        expect(unstringlizeAIN(c, '', [], 'Alice')).toEqual([['char', '「」']])
    })
})

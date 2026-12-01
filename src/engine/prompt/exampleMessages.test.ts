import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import { exampleMessage } from './exampleMessages'
import type { ExampleMessageContext } from './exampleMessages'

function makeChar(name: string, exampleMessage: string): character {
    return { name, exampleMessage } as unknown as character
}

function ctx(language = 'en-US', chatParser: ExampleMessageContext['chatParser'] = (s) => s): ExampleMessageContext {
    return { chatParser, client: { language } }
}

describe('exampleMessage', () => {
    it('예시 메시지가 빈 문자열이면 빈 목록', () => {
        expect(exampleMessage(ctx(), makeChar('Alice', ''), 'Bob')).toEqual([])
    })

    it('공백이나 줄바꿈만 있으면 만들어지는 메시지가 없다', () => {
        expect(exampleMessage(ctx(), makeChar('Alice', ' \n  \n'), 'Bob')).toEqual([])
    })

    it('<START> 는 새 채팅 표시, {{user}}: 와 {{char}}: 로 메시지를 나누고, 그 밖의 줄은 앞 메시지에 줄바꿈으로 이어 붙는다', () => {
        const text = [
            '<START>',
            '{{user}}: Hello there',
            '{{char}}: Hi!',
            'continued line',
            '<START>',
            '<BOT>: x: y',
        ].join('\n')
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob')).toStrictEqual([
            { role: 'system', content: '[Start a new chat]', name: undefined, memo: 'NewChatExample' },
            { role: 'user', content: 'Hello there', name: 'example_user', memo: undefined },
            { role: 'assistant', content: 'Hi!\ncontinued line', name: 'example_assistant', memo: undefined },
            { role: 'system', content: '[Start a new chat]', name: undefined, memo: 'NewChatExample' },
            // 콜론으로 나눈 뒤 두 조각만 쓰므로 두 번째 콜론 이후는 사라진다 (원본 동작)
            { role: 'assistant', content: 'x', name: 'example_assistant', memo: undefined },
        ])
    })

    it('대소문자 무시: <start>, {{CHAR}}:, <User>: 도 인식한다', () => {
        const text = '<Start>\n{{CHAR}}: a\n<User>: b'
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob').map(m => [m.role, m.content])).toEqual([
            ['system', '[Start a new chat]'],
            ['assistant', 'a'],
            ['user', 'b'],
        ])
    })

    it('첫 메시지 표지 전의 줄은 버린다', () => {
        const text = 'preamble line\nmore preamble\n{{user}}: hi'
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob').map(m => m.content)).toEqual(['hi'])
    })

    it('<START> 바로 뒤의 이어 붙는 줄도 현재 메시지가 없으므로 버린다', () => {
        const text = '{{user}}: a\n<START>\nstray\n{{char}}: b'
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob').map(m => m.content)).toEqual(['a', '[Start a new chat]', 'b'])
    })

    it('줄 앞뒤 공백을 자르고, 콜론 뒤 공백도 지운다', () => {
        const text = '   {{char}}:   spaced out   \n   more   '
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob')[0].content).toBe('spaced out\nmore')
    })

    it('중간의 빈 줄은 빈 줄로 이어 붙는다', () => {
        const text = '{{char}}: a\n\n{{user}}: b'
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob').map(m => m.content)).toEqual(['a\n', 'b'])
    })

    it('콜론 바로 뒤에 내용이 없으면 빈 내용, 공백 없이 붙어도 인식', () => {
        const text = '{{user}}:\n{{char}}:hello'
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob').map(m => [m.role, m.content])).toEqual([
            ['user', ''],
            ['assistant', 'hello'],
        ])
    })

    it('캐릭터 이름 + 콜론으로 시작하는 줄은 캐릭터 메시지 (소문자로 바뀐 줄과 비교하므로 이름이 소문자일 때만 맞는다)', () => {
        const lower = exampleMessage(ctx(), makeChar('alice', 'Alice: Hi'), 'Bob')
        expect(lower.map(m => [m.role, m.content])).toEqual([['assistant', 'Hi']])
        const mixed = exampleMessage(ctx(), makeChar('Alice', 'Alice: Hi'), 'Bob')
        expect(mixed).toEqual([])
    })

    it('캐릭터 이름에 콜론이 있으면 두 번째 조각이 내용이 된다 (원본 동작)', () => {
        const out = exampleMessage(ctx(), makeChar('a:b', 'a:b: hello'), 'Bob')
        expect(out.map(m => m.content)).toEqual(['b'])
    })

    it('줄바꿈은 \\n 으로만 나누고 \\r 은 trim 으로 지워진다', () => {
        const text = '{{user}}: a\r\n{{char}}: b\r'
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob').map(m => m.content)).toEqual(['a', 'b'])
    })

    it('끝의 줄바꿈 뒤에 생기는 빈 조각은 마지막 메시지에 줄바꿈으로 이어 붙는다', () => {
        const text = '{{user}}: a\r\n{{char}}: b\r\n'
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob').map(m => m.content)).toEqual(['a', 'b\n'])
    })

    it('유니코드 대리 쌍이 든 내용을 그대로 보존한다', () => {
        const text = '{{user}}: 😀 hi 😀'
        expect(exampleMessage(ctx(), makeChar('Alice', text), 'Bob')[0].content).toBe('😀 hi 😀')
    })

    it('내용은 chatParser 에 {chara: 캐릭터} 와 함께 넘어가고, 새 채팅 표시도 거친다', () => {
        const calls: [string, unknown][] = []
        const char = makeChar('Alice', '<START>\n{{user}}: u')
        const parser: ExampleMessageContext['chatParser'] = (s, arg) => {
            calls.push([s, arg?.chara])
            return s.toUpperCase()
        }
        const out = exampleMessage(ctx('en-US', parser), char, 'Bob')
        expect(out.map(m => m.content)).toEqual(['[START A NEW CHAT]', 'U'])
        expect(calls).toEqual([['[Start a new chat]', char], ['u', char]])
    })

    it('language 가 빈 문자열이거나 올바르지 않은 태그여도 예외 없이 변환한다', () => {
        const char = makeChar('Bob', '<START>\n{{user}}: hi\n{{char}}: yo')
        const expected = [
            { role: 'system', content: '[Start a new chat]', memo: 'NewChatExample', name: undefined },
            { role: 'user', content: 'hi', name: 'example_user', memo: undefined },
            { role: 'assistant', content: 'yo', name: 'example_assistant', memo: undefined },
        ]
        expect(exampleMessage(ctx(''), char, 'User')).toStrictEqual(expected)
        expect(exampleMessage(ctx('not a tag'), char, 'User')).toStrictEqual(expected)
    })

    it('소문자 변환은 ClientInfo.language 를 따른다 (tr 에서 I 는 ı)', () => {
        // 캐릭터 이름이 dotless ı 이면 tr 에서만 "I:" 줄이 이름 + 콜론으로 시작한다
        const char = makeChar('ı', 'I: hi')
        expect(exampleMessage(ctx('tr-TR'), char, 'Bob').map(m => [m.role, m.content])).toEqual([['assistant', 'hi']])
        expect(exampleMessage(ctx('en-US'), char, 'Bob')).toEqual([])
    })
})

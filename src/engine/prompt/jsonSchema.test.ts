import { describe, expect, it } from 'vitest'
import {
    convertInterfaceToSchema,
    extractJSON,
    getGeneralJSONSchema,
    getOpenAIJSONSchema,
} from './jsonSchema'
import type { JsonSchemaContext } from './jsonSchema'

const identity = (s: string) => s

function thrown(fn: () => unknown): unknown {
    try {
        fn()
    } catch (e) {
        return e
    }
    return undefined
}

describe('convertInterfaceToSchema', () => {
    it('interface 로 시작하지 않으면 JSON 으로 읽는다 (CBS 해석기는 부르지 않는다)', () => {
        let called = 0
        const parser = (s: string) => { called++; return s }
        expect(convertInterfaceToSchema(parser, '{"a":1}')).toEqual({ a: 1 })
        expect(called).toBe(0)
    })

    it('앞에 공백이 있는 interface 는 interface 로 보지 않아 JSON 오류', () => {
        expect(thrown(() => convertInterfaceToSchema(identity, ' interface X {\n a: string\n}'))).toBeInstanceOf(SyntaxError)
    })

    it('기본 형식, 배열, 문자열 열거와 상수', () => {
        const src = [
            'interface Output {',
            '  name: string',
            '  age: number;',
            '  ok: boolean,',
            '  tags: string[]',
            '  nums: number[]',
            '  flags: boolean[]',
            '  mood: "happy" | "sad"',
            "  kind: 'single'",
            '}',
        ].join('\n')
        expect(convertInterfaceToSchema(identity, src)).toEqual({
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            type: 'object',
            additionalProperties: false,
            properties: {
                name: { type: 'string' },
                age: { type: 'number' },
                ok: { type: 'boolean' },
                tags: { type: 'array', items: { type: 'string' } },
                nums: { type: 'array', items: { type: 'number' } },
                flags: { type: 'array', items: { type: 'boolean' } },
                mood: { type: 'string', enum: ['happy', 'sad'] },
                kind: { type: 'string', const: 'single' },
            },
            required: ['name', 'age', 'ok', 'tags', 'nums', 'flags', 'mood', 'kind'],
        })
    })

    it('export interface 도 받는다. 빈 interface 는 속성이 없다', () => {
        expect(convertInterfaceToSchema(identity, 'export interface A {\n}')).toEqual({
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            type: 'object',
            additionalProperties: false,
            properties: {},
            required: [],
        })
    })

    it('줄 끝 주석은 떼고, 줄 전체가 주석이면 오류 (원본 동작)', () => {
        const ok = convertInterfaceToSchema(identity, 'interface A {\n  x: string // note\n}')
        expect(ok.properties).toEqual({ x: { type: 'string' } })
        expect(thrown(() => convertInterfaceToSchema(identity, 'interface A {\n  // just a comment\n  x: string\n}'))).toBe('SyntaxError Found')
    })

    it('따옴표 안의 //, 콜론, 공백, | 는 보호된다', () => {
        const src = 'interface A {\n  u: "http://x"\n  t: "a:b"\n  s: "a b | c"\n}'
        expect(convertInterfaceToSchema(identity, src).properties).toEqual({
            u: { type: 'string', const: 'http://x' },
            t: { type: 'string', const: 'a:b' },
            s: { type: 'string', const: 'a b | c' },
        })
    })

    it('큰따옴표 안의 \\" 이스케이프는 문자로 복원한다', () => {
        const src = 'interface A {\n  m: "say \\"hi\\""\n}'
        expect(convertInterfaceToSchema(identity, src).properties).toEqual({ m: { type: 'string', const: 'say "hi"' } })
    })

    it("작은따옴표 안의 \\' 이스케이프는 JSON 으로 읽을 수 없어 오류 (원본 동작)", () => {
        const src = "interface A {\n  m: 'it\\'s'\n}"
        expect(thrown(() => convertInterfaceToSchema(identity, src))).toBeInstanceOf(SyntaxError)
    })

    it('잘못된 줄은 문자열 오류를 던진다', () => {
        expect(thrown(() => convertInterfaceToSchema(identity, 'interface A {\n  a: string: x\n}'))).toBe('SyntaxError Found')
        expect(thrown(() => convertInterfaceToSchema(identity, 'interface A {\n  a string\n}'))).toBe('SyntaxError Found')
        expect(thrown(() => convertInterfaceToSchema(identity, 'interface A {\n  a: Date\n}'))).toBe('Unsupported Type Detected')
        expect(thrown(() => convertInterfaceToSchema(identity, 'interface A {\n  a: "x" | number\n}'))).toBe('Unsupported Type Detected')
        expect(thrown(() => convertInterfaceToSchema(identity, 'interface A {\n  a: string | number\n}'))).toBe('Unsupported Type Detected')
    })

    it('속성 이름에 ? 가 있으면 그대로 이름의 일부이고 필수로 들어간다 (원본 동작)', () => {
        const s = convertInterfaceToSchema(identity, 'interface A {\n  a?: string\n}')
        expect(s.properties).toEqual({ 'a?': { type: 'string' } })
        expect(s.required).toEqual(['a?'])
    })

    it('같은 이름이 두 번 나오면 뒤의 형식이 앞을 덮어쓰고 required 에는 두 번 들어간다', () => {
        const s = convertInterfaceToSchema(identity, 'interface A {\n  a: string\n  a: number\n}')
        expect(s.properties).toEqual({ a: { type: 'number' } })
        expect(s.required).toEqual(['a', 'a'])
    })

    it('CRLF 줄바꿈도 줄 끝의 \\r 을 trim 으로 지운다', () => {
        const s = convertInterfaceToSchema(identity, 'interface A {\r\n  a: string\r\n  b: number[]\r\n}\r\n')
        expect(s.properties).toEqual({ a: { type: 'string' }, b: { type: 'array', items: { type: 'number' } } })
    })

    it('유니코드(한글, 이모지 대리 쌍)가 든 상수', () => {
        const s = convertInterfaceToSchema(identity, 'interface A {\n  e: "😀 안녕"\n}')
        expect(s.properties).toEqual({ e: { type: 'string', const: '😀 안녕' } })
    })

    it('CBS 해석기는 interface 본문 전체에 한 번 적용된다', () => {
        const seen: string[] = []
        const parser = (s: string) => { seen.push(s); return s.replace('{{k}}', "'v'") }
        const s = convertInterfaceToSchema(parser, 'interface A {\n  x: {{k}}\n}')
        expect(seen).toEqual(['interface A {\n  x: {{k}}\n}'])
        expect(s.properties).toEqual({ x: { type: 'string', const: 'v' } })
    })
})

describe('getOpenAIJSONSchema, getGeneralJSONSchema', () => {
    const ctx = (over: Partial<JsonSchemaContext['db']> = {}): JsonSchemaContext => ({
        chatParser: identity,
        db: { strictJsonSchema: true, jsonSchema: 'interface A {\n  n: string\n}', ...over },
    })

    it('getOpenAIJSONSchema: name format, strict 는 설정값, schema 는 변환 결과 (인자가 없으면 설정의 스키마)', () => {
        const out = getOpenAIJSONSchema(ctx())
        expect(out).toEqual({
            name: 'format',
            strict: true,
            schema: {
                $schema: 'https://json-schema.org/draft/2020-12/schema',
                type: 'object',
                additionalProperties: false,
                properties: { n: { type: 'string' } },
                required: ['n'],
            },
        })
        expect(getOpenAIJSONSchema(ctx({ strictJsonSchema: false }), '{"x":1}')).toEqual({ name: 'format', strict: false, schema: { x: 1 } })
    })

    it('getGeneralJSONSchema: excludes 에 든 키를 모든 깊이에서 지운다', () => {
        expect(getGeneralJSONSchema(ctx(), undefined, ['$schema', 'additionalProperties'])).toEqual({
            type: 'object',
            properties: { n: { type: 'string' } },
            required: ['n'],
        })
        expect(getGeneralJSONSchema(ctx(), undefined, ['type'])).toEqual({
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            additionalProperties: false,
            properties: { n: {} },
            required: ['n'],
        })
    })

    it('getGeneralJSONSchema: excludes 가 비면 변환 결과 그대로', () => {
        expect(getGeneralJSONSchema(ctx(), '{"a":{"b":1}}')).toEqual({ a: { b: 1 } })
    })

    it('getGeneralJSONSchema: 속성 이름이 excludes 와 같으면 그 속성이 사라진다 (원본 동작)', () => {
        const c = ctx({ jsonSchema: 'interface A {\n  type: string\n  other: number\n}' })
        const out = getGeneralJSONSchema(c, undefined, ['type'])
        expect(out.properties).toEqual({ other: {} })
    })

    it('getGeneralJSONSchema: JSON 스키마에 null 값이 있으면 TypeError (원본 동작)', () => {
        expect(thrown(() => getGeneralJSONSchema(ctx(), '{"a":null}'))).toBeInstanceOf(TypeError)
    })
})

describe('extractJSON', () => {
    const c = { chatParser: identity }

    it('{ 로 시작하지 않으면 앞뒤 공백을 자른 글을 그대로 돌려준다', () => {
        expect(extractJSON(c, '  hello ', 'a')).toBe('hello')
        expect(extractJSON(c, '', 'a')).toBe('')
        expect(extractJSON(c, '```json\n{"a":"x"}\n```', 'a')).toBe('```json\n{"a":"x"}\n```')
    })

    it('최상위 키 값을 문자열로', () => {
        expect(extractJSON(c, '{"a":"x"}', 'a')).toBe('x')
        expect(extractJSON(c, ' {"a":"x"}\n', 'a')).toBe('x')
        expect(extractJSON(c, '{"a":5}', 'a')).toBe('5')
        expect(extractJSON(c, '{"a":0}', 'a')).toBe('0')
        expect(extractJSON(c, '{"a":false}', 'a')).toBe('false')
        expect(extractJSON(c, '{"a":null}', 'a')).toBe('')
        expect(extractJSON(c, '{"a":[1,2]}', 'a')).toBe('1,2')
        expect(extractJSON(c, '{"a":{"b":1}}', 'a')).toBe('[object Object]')
    })

    it('없는 키는 빈 문자열', () => {
        expect(extractJSON(c, '{"a":"x"}', 'b')).toBe('')
    })

    it('점이 있는 키: 값이 객체이면 그 객체를 그대로 돌려준다 (원본 동작: 안쪽 호출이 실패해 바깥 catch 가 객체를 돌려줌)', () => {
        expect(extractJSON(c, '{"a":{"b":"v"}}', 'a.b')).toEqual({ b: 'v' })
        expect(extractJSON(c, '{"a":[1,2]}', 'a.0')).toEqual([1, 2])
        expect(extractJSON(c, '{"a":null}', 'a.b')).toBeNull()
    })

    it('점이 있는 키: 값이 객체가 아니면 그 값을 문자열로', () => {
        expect(extractJSON(c, '{"a":"zz"}', 'a.b')).toBe('zz')
        expect(extractJSON(c, '{"a":7}', 'a.b')).toBe('7')
    })

    it('JSON 이 깨졌으면 trim 한 글을 돌려준다', () => {
        expect(extractJSON(c, ' {bad ', 'a')).toBe('{bad')
    })

    it('생각 태그는 JSON 문자열 안에 있어도 먼저 지운다', () => {
        expect(extractJSON(c, '{"a":"<Thoughts>t</Thoughts>x"}', 'a')).toBe('x')
    })

    it('format 은 chatParser 를 거친다', () => {
        const parser = (s: string) => s.replace('{{k}}', 'a')
        expect(extractJSON({ chatParser: parser }, '{"a":"x"}', '{{k}}')).toBe('x')
    })

    it('chatParser 가 오류를 던지면 trim 하기 전의 원문을 돌려준다', () => {
        const parser = () => { throw new Error('x') }
        expect(extractJSON({ chatParser: parser }, ' {"a":1} ', 'a')).toBe(' {"a":1} ')
    })

    it('유니코드 값', () => {
        expect(extractJSON(c, '{"a":"😀 안녕"}', 'a')).toBe('😀 안녕')
    })
})

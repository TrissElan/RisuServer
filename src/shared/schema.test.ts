import { describe, expect, it } from 'vitest'
import { simplifySchema } from './schema'

describe('simplifySchema', () => {
    it('객체가 아니면 그대로 돌려준다', () => {
        expect(simplifySchema(null)).toBe(null)
        expect(simplifySchema(undefined)).toBe(undefined)
        expect(simplifySchema('x')).toBe('x')
        expect(simplifySchema(5)).toBe(5)
    })

    it('type 배열에서 null 을 빼 nullable 로 바꾸고 입력 객체도 바꾼다', () => {
        const input: any = { type: ['string', 'null'] }
        expect(simplifySchema(input)).toEqual({ type: 'string', nullable: true })
        expect(input.nullable).toBe(true)
        expect(input.type).toBe('string')
    })

    it("type 배열이 ['null'] 뿐이면 type 이 없어진다", () => {
        expect(simplifySchema({ type: ['null'] })).toEqual({ nullable: true })
    })

    it('type 배열에서 null 이 아닌 첫 항목을 고른다', () => {
        expect(simplifySchema({ type: ['integer', 'string'] })).toEqual({ type: 'integer' })
    })

    it('type 은 소문자로 바꾸지만, 그 뒤 판정은 바뀌기 전 값으로 한다', () => {
        // 'STRING' !== 'string' 이라 enum 이 따라오지 않는다.
        expect(simplifySchema({ type: 'STRING', enum: ['a'] })).toEqual({ type: 'string' })
        expect(simplifySchema({ type: 'string', enum: ['a'] })).toEqual({ type: 'string', enum: ['a'] })
    })

    it('빈 enum 은 뺀다. enum 과 format 은 string 에만 붙는다', () => {
        expect(simplifySchema({ type: 'string', enum: [] })).toEqual({ type: 'string' })
        expect(simplifySchema({ type: 'integer', enum: [1], format: 'int32' })).toEqual({ type: 'integer' })
        expect(simplifySchema({ type: 'string', format: 'date' })).toEqual({ type: 'string', format: 'date' })
    })

    it('객체는 properties 를 재귀로 줄이고 required 는 비어 있지 않을 때만 남긴다', () => {
        expect(simplifySchema({
            type: 'object',
            properties: { a: { type: 'string', title: 'drop' }, b: { type: ['number', 'null'] } },
            required: ['a'],
            additionalProperties: false,
        })).toEqual({
            type: 'object',
            properties: { a: { type: 'string' }, b: { type: 'number', nullable: true } },
            required: ['a'],
        })
        expect(simplifySchema({ type: 'object', properties: {}, required: [] })).toEqual({ type: 'object', properties: {} })
    })

    it('properties 가 없는 객체는 빈 properties', () => {
        expect(simplifySchema({ type: 'object' })).toEqual({ type: 'object', properties: {} })
    })

    it('배열은 items 를 줄인다. items 가 없으면 items 키가 undefined 로 남는다', () => {
        expect(simplifySchema({ type: 'array', items: { type: 'string' } })).toEqual({ type: 'array', items: { type: 'string' } })
        expect(simplifySchema({ type: 'array' })).toStrictEqual({ type: 'array', items: undefined })
    })

    it('길이·개수 제한은 0 이어도 남고, null 이면 뺀다', () => {
        expect(simplifySchema({
            maxLength: 0, minLength: 0, minProperties: 0, maxProperties: 0,
        })).toEqual({ maxLength: 0, minLength: 0, minProperties: 0, maxProperties: 0 })
        expect(simplifySchema({ maxLength: null, minLength: null, minProperties: null, maxProperties: null })).toEqual({})
    })

    it('description 은 비어 있지 않을 때만', () => {
        expect(simplifySchema({ description: 'd' })).toEqual({ description: 'd' })
        expect(simplifySchema({ description: '' })).toEqual({})
    })

    it('anyOf 는 각각 줄인다. 빈 anyOf 는 뺀다', () => {
        expect(simplifySchema({ anyOf: [{ type: 'string' }, { type: ['null', 'integer'] }] })).toEqual({
            anyOf: [{ type: 'string' }, { type: 'integer', nullable: true }],
        })
        expect(simplifySchema({ anyOf: [] })).toEqual({})
    })

    it('upperType 인자는 결과에 영향이 없다', () => {
        expect(simplifySchema({ type: 'string' }, { upperType: true })).toEqual({ type: 'string' })
    })
})

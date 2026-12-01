import { describe, expect, it, vi } from 'vitest'
import type { character, groupChat } from './character'
import type { Chat } from './chat'
import { createBlankChar } from './characterLookup'
import type { CharacterOnboarding, OnboardingQuestion } from './onboarding'
import {
    applyOnboardingAnswers,
    createOnboarding,
    createOnboardingQuestion,
    getActiveOnboarding,
    getOptionValue,
    isOnboardingPending,
    isQuestionAnswered,
    normalizeOnboarding,
    onboardingVarNameAttr,
    onboardingVarValueAttr,
    parseMultipleValue,
    readFormAnswers,
    readOnboardingVar,
    stringifyMultipleValue,
} from './onboardingModel'

// 기대값은 reference/src/ts/onboarding.ts 를 읽고 손으로 적었다.
function question(over: Partial<OnboardingQuestion> = {}): OnboardingQuestion {
    return { id: 'q', title: '', type: 'single', varName: 'v', options: [], ...over }
}

function charWith(onboarding: CharacterOnboarding | undefined): character {
    const c = createBlankChar(() => 'cid')
    c.onboarding = onboarding
    return c
}

const emptyChat = (): Chat => ({ message: [], note: '', name: 'c', localLore: [] })

describe('상수와 생성', () => {
    it('속성 이름', () => {
        expect(onboardingVarNameAttr).toBe('risu-change-var-name')
        expect(onboardingVarValueAttr).toBe('risu-change-var-value')
    })

    it('createOnboarding', () => {
        expect(createOnboarding()).toEqual({ enabled: true, mode: 'form', title: '', description: '', questions: [], html: '' })
        expect(Object.keys(createOnboarding())).toEqual(['enabled', 'mode', 'title', 'description', 'questions', 'html'])
    })

    it('createOnboardingQuestion 은 식별자를 받아 쓰고 호출마다 새 옵션 배열', () => {
        const newId = vi.fn(() => 'qid')
        const a = createOnboardingQuestion(newId)
        const b = createOnboardingQuestion(newId)
        expect(a).toEqual({ id: 'qid', title: '', description: '', type: 'single', varName: '', required: false, options: [{ label: '', value: '' }] })
        expect(Object.keys(a)).toEqual(['id', 'title', 'description', 'type', 'varName', 'required', 'options'])
        expect(a.options).not.toBe(b.options)
        expect(newId).toHaveBeenCalledTimes(2)
    })
})

describe('getActiveOnboarding', () => {
    it('없는 캐릭터, 그룹은 null', () => {
        expect(getActiveOnboarding(undefined)).toBeNull()
        expect(getActiveOnboarding({ type: 'group', onboarding: { enabled: true, mode: 'form', questions: [question()] } } as unknown as groupChat)).toBeNull()
    })

    it('onboarding 이 없거나 enabled 가 거짓이면 null', () => {
        expect(getActiveOnboarding(charWith(undefined))).toBeNull()
        expect(getActiveOnboarding(charWith({ enabled: false, mode: 'form', questions: [question()] }))).toBeNull()
    })

    it('form 모드는 질문이 하나 이상이어야 한다', () => {
        const ok: CharacterOnboarding = { enabled: true, mode: 'form', questions: [question()] }
        expect(getActiveOnboarding(charWith(ok))).toBe(ok)
        expect(getActiveOnboarding(charWith({ enabled: true, mode: 'form', questions: [] }))).toBeNull()
    })

    it('질문 배열이 없으면 form 모드는 null', () => {
        expect(getActiveOnboarding(charWith({ enabled: true, mode: 'form' } as unknown as CharacterOnboarding))).toBeNull()
    })

    it('html 모드는 공백이 아닌 html 이 있어야 한다', () => {
        const ok: CharacterOnboarding = { enabled: true, mode: 'html', questions: [], html: ' <b>x</b> ' }
        expect(getActiveOnboarding(charWith(ok))).toBe(ok)
        expect(getActiveOnboarding(charWith({ enabled: true, mode: 'html', questions: [question()], html: '   ' }))).toBeNull()
        expect(getActiveOnboarding(charWith({ enabled: true, mode: 'html', questions: [question()] }))).toBeNull()
    })
})

describe('isOnboardingPending', () => {
    const active: CharacterOnboarding = { enabled: true, mode: 'form', questions: [question()] }

    it('채팅이 있고 아직 끝나지 않았고 온보딩이 있을 때만 참', () => {
        expect(isOnboardingPending(charWith(active), emptyChat())).toBe(true)
        expect(isOnboardingPending(charWith(active), undefined)).toBe(false)
        expect(isOnboardingPending(charWith(active), { ...emptyChat(), onboardingDone: true })).toBe(false)
        expect(isOnboardingPending(charWith(undefined), emptyChat())).toBe(false)
        expect(isOnboardingPending(undefined, emptyChat())).toBe(false)
    })
})

describe('readOnboardingVar', () => {
    it("문자열 'null' 은 undefined, 그 밖은 그대로(빈 문자열 포함)", () => {
        expect(readOnboardingVar('a', () => 'null')).toBeUndefined()
        expect(readOnboardingVar('a', () => '')).toBe('')
        expect(readOnboardingVar('a', () => 'x')).toBe('x')
    })

    it('변수 이름을 읽기 함수에 넘긴다', () => {
        const get = vi.fn(() => 'v')
        readOnboardingVar('name1', get)
        expect(get).toHaveBeenCalledWith('name1')
    })
})

describe('parseMultipleValue / stringifyMultipleValue', () => {
    it('빈 값은 빈 배열', () => {
        expect(parseMultipleValue(undefined)).toEqual([])
        expect(parseMultipleValue('')).toEqual([])
    })

    it('JSON 배열은 문자열로 바꿔 돌려준다', () => {
        expect(parseMultipleValue('["a","b"]')).toEqual(['a', 'b'])
        expect(parseMultipleValue('[1,true,null]')).toEqual(['1', 'true', 'null'])
        expect(parseMultipleValue('[]')).toEqual([])
    })

    it('배열이 아닌 JSON 이나 JSON 이 아닌 값은 값 하나짜리 배열', () => {
        expect(parseMultipleValue('plain')).toEqual(['plain'])
        expect(parseMultipleValue('{"a":1}')).toEqual(['{"a":1}'])
        expect(parseMultipleValue('"str"')).toEqual(['"str"'])
        expect(parseMultipleValue('123')).toEqual(['123'])
        expect(parseMultipleValue('[broken')).toEqual(['[broken'])
    })

    it('stringify 는 JSON 배열 문자열', () => {
        expect(stringifyMultipleValue(['a', 'b'])).toBe('["a","b"]')
        expect(stringifyMultipleValue([])).toBe('[]')
        expect(parseMultipleValue(stringifyMultipleValue(['x"y', '한글']))).toEqual(['x"y', '한글'])
    })
})

describe('getOptionValue', () => {
    it('value 가 비어 있지 않으면 value, 비면 label', () => {
        expect(getOptionValue({ label: 'L', value: 'V' })).toBe('V')
        expect(getOptionValue({ label: 'L', value: '' })).toBe('L')
        expect(getOptionValue({ label: '', value: '' })).toBe('')
        expect(getOptionValue({ label: 'L', value: ' ' })).toBe(' ')
    })
})

describe('readFormAnswers', () => {
    it('varName 이 비었거나 값이 없는(null) 질문은 건너뛴다', () => {
        const vars: Record<string, string> = { a: '1', b: 'null', c: '', d: 'x' }
        const get = vi.fn((n: string) => vars[n] ?? 'null')
        const answers = readFormAnswers([
            question({ varName: 'a' }),
            question({ varName: '' }),
            question({ varName: 'b' }),
            question({ varName: 'c' }),
            question({ varName: 'missing' }),
        ], get)
        expect(answers).toEqual({ a: '1', c: '' })
        // varName 이 빈 질문은 읽지도 않는다
        expect(get.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c', 'missing'])
    })

    it('같은 varName 의 질문이 둘이면 뒤의 값이 이긴다(같은 값을 다시 읽는다)', () => {
        let n = 0
        const answers = readFormAnswers([question({ varName: 'a' }), question({ varName: 'a' })], () => String(++n))
        expect(answers).toEqual({ a: '2' })
    })
})

describe('isQuestionAnswered', () => {
    it('single, text: 공백만 있으면 답이 아니다', () => {
        expect(isQuestionAnswered(question({ type: 'single' }), { v: 'x' })).toBe(true)
        expect(isQuestionAnswered(question({ type: 'text' }), { v: '  ' })).toBe(false)
        expect(isQuestionAnswered(question({ type: 'text' }), { v: '' })).toBe(false)
        expect(isQuestionAnswered(question({ type: 'text' }), {})).toBe(false)
    })

    it('multiple: 파싱한 배열이 비어 있지 않아야 한다', () => {
        const q = question({ type: 'multiple' })
        expect(isQuestionAnswered(q, { v: '["a"]' })).toBe(true)
        expect(isQuestionAnswered(q, { v: '[]' })).toBe(false)
        expect(isQuestionAnswered(q, {})).toBe(false)
        // 공백 문자열은 JSON 이 아니라 값 하나로 취급되어 답이 된다
        expect(isQuestionAnswered(q, { v: ' ' })).toBe(true)
    })
})

describe('applyOnboardingAnswers', () => {
    it('빈 이름은 건너뛰고 나머지를 쓰고 onboardingDone 을 참으로', () => {
        const chat = emptyChat()
        const set = vi.fn()
        applyOnboardingAnswers(chat, { a: '1', '': 'ignored', b: '' }, set)
        expect(set.mock.calls).toEqual([['a', '1'], ['b', '']])
        expect(chat.onboardingDone).toBe(true)
    })

    it('답이 없어도 완료로 표시한다', () => {
        const chat = emptyChat()
        const set = vi.fn()
        applyOnboardingAnswers(chat, {}, set)
        expect(set).not.toHaveBeenCalled()
        expect(chat.onboardingDone).toBe(true)
    })
})

describe('normalizeOnboarding', () => {
    const noId = () => 'gen'

    it('객체가 아니면 undefined', () => {
        for (const raw of [undefined, null, 0, 1, '', 'x', true, false]) {
            expect(normalizeOnboarding(raw, noId)).toBeUndefined()
        }
    })

    it('빈 객체는 꺼진 form 온보딩', () => {
        expect(normalizeOnboarding({}, noId)).toEqual({
            enabled: false, mode: 'form', title: '', description: '', html: '', floatingButton: false, questions: [],
        })
    })

    it('배열도 객체라 받아들여 기본값이 된다', () => {
        expect(normalizeOnboarding([], noId)).toEqual({
            enabled: false, mode: 'form', title: '', description: '', html: '', floatingButton: false, questions: [],
        })
    })

    it('필드 순서', () => {
        expect(Object.keys(normalizeOnboarding({}, noId)!)).toEqual(['enabled', 'mode', 'title', 'description', 'html', 'floatingButton', 'questions'])
    })

    it('enabled, floatingButton 은 정확히 true 일 때만 참', () => {
        expect(normalizeOnboarding({ enabled: 'true', floatingButton: 1 }, noId)).toMatchObject({ enabled: false, floatingButton: false })
        expect(normalizeOnboarding({ enabled: true, floatingButton: true }, noId)).toMatchObject({ enabled: true, floatingButton: true })
    })

    it('mode 는 html 만 html, 나머지는 form', () => {
        expect(normalizeOnboarding({ mode: 'html' }, noId)!.mode).toBe('html')
        expect(normalizeOnboarding({ mode: 'HTML' }, noId)!.mode).toBe('form')
        expect(normalizeOnboarding({ mode: 'other' }, noId)!.mode).toBe('form')
    })

    it('문자열이 아닌 title, description, html 은 빈 문자열', () => {
        const r = normalizeOnboarding({ title: 5, description: null, html: {} }, noId)!
        expect(r.title).toBe('')
        expect(r.description).toBe('')
        expect(r.html).toBe('')
        const r2 = normalizeOnboarding({ title: 'T', description: 'D', html: '<p>' }, noId)!
        expect([r2.title, r2.description, r2.html]).toEqual(['T', 'D', '<p>'])
    })

    it('questions 가 배열이 아니면 빈 배열', () => {
        expect(normalizeOnboarding({ questions: 'x' }, noId)!.questions).toEqual([])
        expect(normalizeOnboarding({ questions: { a: 1 } }, noId)!.questions).toEqual([])
    })

    it('객체가 아닌 질문은 버린다', () => {
        const r = normalizeOnboarding({ questions: [null, 0, 'x', undefined, false, { id: 'a' }] }, noId)!
        expect(r.questions).toHaveLength(1)
        expect(r.questions[0].id).toBe('a')
    })

    it('질문 필드 정규화', () => {
        const r = normalizeOnboarding({
            questions: [
                { id: 'i1', title: 't', description: 'd', type: 'multiple', varName: 'v', required: true, placeholder: 'ph', options: [{ label: 'L', value: 'V' }] },
                { id: 5, type: 'weird', required: 'yes', options: 'nope' },
                { type: 'text', varName: 7 },
            ],
        }, () => 'gen')!
        expect(r.questions).toEqual([
            { id: 'i1', title: 't', description: 'd', type: 'multiple', varName: 'v', required: true, placeholder: 'ph', options: [{ label: 'L', value: 'V' }] },
            { id: 'gen', title: '', description: '', type: 'single', varName: '', required: false, placeholder: '', options: [] },
            { id: 'gen', title: '', description: '', type: 'text', varName: '', required: false, placeholder: '', options: [] },
        ])
        expect(Object.keys(r.questions[0])).toEqual(['id', 'title', 'description', 'type', 'varName', 'required', 'placeholder', 'options'])
    })

    it('id 가 있으면 식별자 함수를 부르지 않고, 빈 문자열이거나 없을 때만 부른다', () => {
        const newId = vi.fn(() => 'gen')
        normalizeOnboarding({ questions: [{ id: 'keep' }, { id: '' }, {}, { id: 3 }] }, newId)
        expect(newId).toHaveBeenCalledTimes(3)
    })

    it('질문 type 은 multiple, text 만 받는다', () => {
        const r = normalizeOnboarding({ questions: [{ type: 'multiple' }, { type: 'text' }, { type: 'single' }, { type: 'Text' }] }, noId)!
        expect(r.questions.map((q) => q.type)).toEqual(['multiple', 'text', 'single', 'single'])
    })

    it('옵션은 객체만 받고 label, value 를 문자열로 맞춘다', () => {
        const r = normalizeOnboarding({
            questions: [{ id: 'a', options: [null, 'x', { label: 'A' }, { value: 'B' }, { label: 1, value: 2 }, []] }],
        }, noId)!
        // 배열 [] 도 객체이므로 남는다
        expect(r.questions[0].options).toEqual([
            { label: 'A', value: '' },
            { label: '', value: 'B' },
            { label: '', value: '' },
            { label: '', value: '' },
        ])
    })

    it('JSON 으로 왕복해도 같은 결과(이미 정규화된 입력)', () => {
        const first = normalizeOnboarding({
            enabled: true, mode: 'form', title: 'T', questions: [{ id: 'x', type: 'text', varName: 'v', options: [{ label: 'a', value: 'b' }] }],
        }, noId)!
        const second = normalizeOnboarding(JSON.parse(JSON.stringify(first)), noId)
        expect(second).toEqual(first)
    })
})

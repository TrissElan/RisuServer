import { describe, expect, it } from 'vitest'
import {
    applyAdditionalParameters,
    applyParameters,
    getAdditionalParameters,
    isReasoningCapabilityParameter,
    setObjectValue,
} from './shared'
import type { AdditionalParamSettings, LLMParameter, ParameterSettings } from './shared'
import { LLMFlags, LLMFormat, LLMTokenizer } from '../../../domain/llm'

function settings(over: Partial<ParameterSettings> = {}): ParameterSettings {
    return {
        temperature: 70,
        top_k: 40,
        repetition_penalty: 1.1,
        min_p: 0.05,
        top_a: 0.2,
        top_p: 0.9,
        frequencyPenalty: 30,
        PresensePenalty: -20,
        reasoningEffort: 1,
        verbosity: 2,
        thinkingTokens: 2048,
        seperateParametersEnabled: false,
        seperateParametersByModel: false,
        seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        ...over,
    }
}

const none = { modelId: 'm1' }

describe('isReasoningCapabilityParameter', () => {
    it('세 가지 능력 표시만 참', () => {
        expect(isReasoningCapabilityParameter('reasoning_effort_min_medium')).toBe(true)
        expect(isReasoningCapabilityParameter('reasoning_effort_none')).toBe(true)
        expect(isReasoningCapabilityParameter('reasoning_effort_xhigh')).toBe(true)
        expect(isReasoningCapabilityParameter('reasoning_effort')).toBe(false)
        expect(isReasoningCapabilityParameter('temperature')).toBe(false)
    })
})

describe('setObjectValue', () => {
    it('점으로 이어진 키는 안쪽 객체를 만들며 값을 넣는다', () => {
        expect(setObjectValue({}, 'a.b.c', 1)).toEqual({ a: { b: { c: 1 } } })
    })
    it('이미 있는 객체는 유지하고 다른 키를 더한다', () => {
        expect(setObjectValue({ a: { x: 1 } }, 'a.y', 2)).toEqual({ a: { x: 1, y: 2 } })
    })
    it('앞 키의 값이 거짓(0, 빈 문자열, null)이면 새 객체로 바꾼다', () => {
        expect(setObjectValue({ a: 0 }, 'a.b', 1)).toEqual({ a: { b: 1 } })
        expect(setObjectValue({ a: '' }, 'a.b', 1)).toEqual({ a: { b: 1 } })
        expect(setObjectValue({ a: null }, 'a.b', 1)).toEqual({ a: { b: 1 } })
    })
    it('앞 키의 값이 문자열(참)이면 그 위에 쓰려다 오류가 난다 (엄격 모드)', () => {
        expect(() => setObjectValue({ a: 'text' }, 'a.b', 1)).toThrow(TypeError)
    })
    it('빈 조각이 끼면 빈 문자열 키를 쓴다', () => {
        expect(setObjectValue({}, 'a..b', 1)).toEqual({ a: { '': { b: 1 } } })
    })
    it('같은 객체를 돌려준다', () => {
        const o = {}
        expect(setObjectValue(o, 'k', 'v')).toBe(o)
    })
})

describe('getAdditionalParameters', () => {
    const custom = {
        id: 'xcustom:::1', internalId: 'i', url: '', format: LLMFormat.OpenAICompatible,
        tokenizer: LLMTokenizer.Unknown, key: '', name: 'n', params: '', flags: [LLMFlags.hasStreaming],
    }
    function db(over: Partial<AdditionalParamSettings> = {}): AdditionalParamSettings {
        return {
            additionalParams: [['a', '1'], ['b', '2']],
            applyAdditionalParamsToAll: false,
            customModels: [],
            ...over,
        }
    }

    it('모델이 없으면 빈 목록', () => {
        expect(getAdditionalParameters(db(), undefined)).toEqual([])
        expect(getAdditionalParameters(db(), '')).toEqual([])
    })
    it('reverse_proxy 는 설정의 목록을 복사해 돌려준다', () => {
        const d = db()
        const r = getAdditionalParameters(d, 'reverse_proxy')
        expect(r).toEqual([['a', '1'], ['b', '2']])
        expect(r).not.toBe(d.additionalParams)
    })
    it('reverse_proxy 에서 목록이 없으면 빈 목록', () => {
        expect(getAdditionalParameters(db({ additionalParams: undefined as unknown as [string, string][] }), 'reverse_proxy')).toEqual([])
    })
    it('다른 모델은 applyAdditionalParamsToAll 이 참일 때만', () => {
        expect(getAdditionalParameters(db(), 'gpt4o')).toEqual([])
        expect(getAdditionalParameters(db({ applyAdditionalParamsToAll: true }), 'gpt4o')).toEqual([['a', '1'], ['b', '2']])
        expect(getAdditionalParameters(db({ applyAdditionalParamsToAll: true, additionalParams: undefined as unknown as [string, string][] }), 'gpt4o')).toEqual([])
    })
    it('xcustom::: 은 사용자 지정 모델의 params 를 줄마다 첫 = 기준으로 나눈다', () => {
        const d = db({ customModels: [{ ...custom, params: 'a=1\nb=x=y\nc\n=d\n\ne=' }] })
        expect(getAdditionalParameters(d, 'xcustom:::1')).toEqual([
            ['a', '1'],
            ['b', 'x=y'],
            ['', 'd'],
            ['e', ''],
        ])
    })
    it('xcustom::: 에서 모델이 없거나 params 가 비면 빈 목록 (applyAdditionalParamsToAll 과 무관)', () => {
        expect(getAdditionalParameters(db({ applyAdditionalParamsToAll: true }), 'xcustom:::none')).toEqual([])
        expect(getAdditionalParameters(db({ customModels: [custom] }), 'xcustom:::1')).toEqual([])
    })
})

describe('applyAdditionalParameters', () => {
    it('키나 값이 비어 있으면 건너뛴다', () => {
        const body: Record<string, any> = {}
        applyAdditionalParameters(body, {}, [['', 'x'], ['k', ''], ['', '']])
        expect(body).toEqual({})
    })

    it('{{none}} 은 본문 키를 지우고, header:: 키는 헤더를 지운다', () => {
        const body: Record<string, any> = { a: 1, b: 2 }
        const headers: Record<string, string> = { X: '1', Y: '2' }
        applyAdditionalParameters(body, headers, [['a', '{{none}}'], ['header::X', '{{none}}'], ['nokey', '{{none}}']])
        expect(body).toEqual({ b: 2 })
        expect(headers).toEqual({ Y: '2' })
    })

    it('header:: 는 값을 문자열 그대로 헤더에 넣는다 (따옴표·숫자 해석 없음)', () => {
        const body: Record<string, any> = {}
        const headers: Record<string, string> = {}
        applyAdditionalParameters(body, headers, [['header::X-A', '"quoted"'], ['header::X-N', '12'], ['header::X-J', 'json::{}']])
        expect(headers).toEqual({ 'X-A': '"quoted"', 'X-N': '12', 'X-J': 'json::{}' })
        expect(body).toEqual({})
    })

    it('json:: 은 JSON(파이썬식 True/None 포함)을 읽어 넣고, 읽지 못하면 건너뛴다', () => {
        const body: Record<string, any> = {}
        applyAdditionalParameters(body, {}, [
            ['a', 'json::{"x":1}'],
            ['b', 'json::[True, None]'],
            ['c', 'json::not json'],
            ['d', 'json::'],
            ['e', 'json::null'],
        ])
        expect(body).toEqual({ a: { x: 1 }, b: [true, null], e: null })
        expect('c' in body).toBe(false)
        expect('d' in body).toBe(false)
    })

    it('따옴표로 감싼 값은 따옴표를 벗긴 문자열', () => {
        const body: Record<string, any> = {}
        applyAdditionalParameters(body, {}, [['a', '"abc"'], ['b', "'x y'"], ['c', '""'], ['d', '"mixed\'']])
        expect(body.a).toBe('abc')
        expect(body.b).toBe('x y')
        expect(body.c).toBe('')
        // 짝이 맞지 않으면 따옴표 규칙이 아니므로 숫자 변환도 실패해 원문 그대로
        expect(body.d).toBe('"mixed\'')
    })

    it('따옴표 한 글자짜리 값은 시작과 끝이 같은 글자라 빈 문자열이 된다', () => {
        const body: Record<string, any> = {}
        applyAdditionalParameters(body, {}, [['a', '"'], ['b', "'"]])
        expect(body.a).toBe('')
        expect(body.b).toBe('')
    })

    it('true, false, null 과 숫자 변환', () => {
        const body: Record<string, any> = {}
        applyAdditionalParameters(body, {}, [
            ['t', 'true'], ['f', 'false'], ['n', 'null'],
            ['i', '12'], ['d', '1.5'], ['neg', '-3'], ['hex', '0x10'], ['exp', '1e3'],
            ['inf', 'Infinity'], ['sp', ' '],
            ['s', 'abc'], ['tt', 'True'], ['nan', 'NaN'],
        ])
        expect(body).toEqual({
            t: true, f: false, n: null,
            i: 12, d: 1.5, neg: -3, hex: 16, exp: 1000,
            inf: Infinity, sp: 0,
            s: 'abc', tt: 'True', nan: 'NaN',
        })
    })

    it('점으로 이어진 키는 안쪽에 쓰고, 뒤의 항목이 앞의 같은 키를 덮어쓴다', () => {
        const body: Record<string, any> = { thinking: { type: 'x' } }
        applyAdditionalParameters(body, {}, [['thinking.budget', '100'], ['thinking.type', 'enabled'], ['k', '1'], ['k', '2']])
        expect(body).toEqual({ thinking: { type: 'enabled', budget: 100 }, k: 2 })
    })

    it('받은 본문 객체를 그대로 돌려준다', () => {
        const body: Record<string, any> = {}
        expect(applyAdditionalParameters(body, {}, [['a', '1']])).toBe(body)
    })
})

describe('applyParameters: 분리 설정을 쓰지 않을 때', () => {
    it('각 파라미터를 설정값에서 가져온다 (온도·빈도·존재 페널티는 100으로 나눔)', () => {
        const params: LLMParameter[] = [
            'temperature', 'top_k', 'repetition_penalty', 'min_p', 'top_a', 'top_p',
            'frequency_penalty', 'presence_penalty', 'thinking_tokens',
        ]
        const out = applyParameters(settings(), {}, params, {}, 'model', none)
        expect(out).toEqual({
            temperature: 0.7,
            top_k: 40,
            repetition_penalty: 1.1,
            min_p: 0.05,
            top_a: 0.2,
            top_p: 0.9,
            frequency_penalty: 0.3,
            presence_penalty: -0.2,
            thinking_tokens: 2048,
        })
    })

    it('값이 -1000 이면 그 파라미터를 넣지 않는다 (top_k 등 나누지 않는 값에도 적용)', () => {
        const out = applyParameters(
            settings({ temperature: -1000, frequencyPenalty: -1000, PresensePenalty: -1000, top_k: -1000, top_p: -1000 }),
            {},
            ['temperature', 'frequency_penalty', 'presence_penalty', 'top_k', 'top_p', 'min_p'],
            {}, 'model', none,
        )
        expect(out).toEqual({ min_p: 0.05 })
    })

    it('rename 으로 키 이름을 바꾸고, 점이 있으면 안쪽에 넣는다', () => {
        const out = applyParameters(
            settings(), {}, ['top_p', 'thinking_tokens', 'temperature'],
            { top_p: 'topP', thinking_tokens: 'thinking.budget_tokens' }, 'model', none,
        )
        expect(out).toEqual({ topP: 0.9, thinking: { budget_tokens: 2048 }, temperature: 0.7 })
    })

    it('받은 data 에 이어서 쓰고 같은 객체를 돌려준다', () => {
        const data = { model: 'x', temperature: 5 }
        const out = applyParameters(settings(), data, ['temperature'], {}, 'model', none)
        expect(out).toBe(data)
        expect(data).toEqual({ model: 'x', temperature: 0.7 })
    })

    it('ignoreTopKIfZero: top_k 가 0 이면 넣지 않고, 아니면 0 도 넣는다', () => {
        const s = settings({ top_k: 0 })
        expect(applyParameters(s, {}, ['top_k'], {}, 'model', { modelId: 'm', ignoreTopKIfZero: true })).toEqual({})
        expect(applyParameters(s, {}, ['top_k'], {}, 'model', { modelId: 'm' })).toEqual({ top_k: 0 })
        expect(applyParameters(settings({ top_k: 5 }), {}, ['top_k'], {}, 'model', { modelId: 'm', ignoreTopKIfZero: true })).toEqual({ top_k: 5 })
    })

    it('reasoning_effort 값 변환: -1 은 minimal (reasoning_effort_none 이 있으면 none)', () => {
        const s = settings({ reasoningEffort: -1 })
        expect(applyParameters(s, {}, ['reasoning_effort'], {}, 'model', none)).toEqual({ reasoning_effort: 'minimal' })
        expect(applyParameters(s, {}, ['reasoning_effort', 'reasoning_effort_none'], {}, 'model', none)).toEqual({ reasoning_effort: 'none' })
    })

    it('reasoning_effort 값 변환: 0 은 low (reasoning_effort_min_medium 이 있으면 medium)', () => {
        const s = settings({ reasoningEffort: 0 })
        expect(applyParameters(s, {}, ['reasoning_effort'], {}, 'model', none)).toEqual({ reasoning_effort: 'low' })
        expect(applyParameters(s, {}, ['reasoning_effort', 'reasoning_effort_min_medium'], {}, 'model', none)).toEqual({ reasoning_effort: 'medium' })
    })

    it('reasoning_effort 값 변환: 1 medium, 2 high, 3 high (reasoning_effort_xhigh 가 있으면 xhigh), 그 밖은 medium', () => {
        const p: LLMParameter[] = ['reasoning_effort']
        const px: LLMParameter[] = ['reasoning_effort', 'reasoning_effort_xhigh']
        const eff = (v: number, params: LLMParameter[]) => applyParameters(settings({ reasoningEffort: v }), {}, params, {}, 'model', none).reasoning_effort
        expect(eff(1, p)).toBe('medium')
        expect(eff(2, p)).toBe('high')
        expect(eff(3, p)).toBe('high')
        expect(eff(3, px)).toBe('xhigh')
        expect(eff(2, px)).toBe('high')
        expect(eff(4, px)).toBe('medium')
        expect(eff(-2, p)).toBe('medium')
        expect(eff(1.5, p)).toBe('medium')
    })

    it('능력 표시 파라미터(reasoning_effort_none 등)는 본문에 넣지 않는다', () => {
        const out = applyParameters(
            settings(), {}, ['reasoning_effort_none', 'reasoning_effort_min_medium', 'reasoning_effort_xhigh'], {}, 'model', none,
        )
        expect(out).toEqual({})
    })

    it('verbosity: 0 low, 1 medium, 2 high, 범위 밖은 medium', () => {
        const v = (n: number) => applyParameters(settings({ verbosity: n }), {}, ['verbosity'], {}, 'model', none).verbosity
        expect(v(0)).toBe('low')
        expect(v(1)).toBe('medium')
        expect(v(2)).toBe('high')
        expect(v(3)).toBe('medium')
        expect(v(-1)).toBe('medium')
    })

    it('설정값이 없거나 숫자가 아니면 NaN·undefined 도 그대로 넣는다 (-1000 만 건너뜀)', () => {
        const out = applyParameters(
            settings({ temperature: undefined as unknown as number, top_k: undefined as unknown as number }),
            {}, ['temperature', 'top_k'], {}, 'model', none,
        )
        expect(Object.keys(out).sort()).toEqual(['temperature', 'top_k'])
        expect(Number.isNaN(out.temperature)).toBe(true)
        expect(out.top_k).toBeUndefined()
    })

    it('seperateParametersEnabled 가 거짓이면 분리 설정은 무시', () => {
        const s = settings({
            seperateParametersEnabled: false,
            seperateParameters: { memory: { temperature: 10 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        })
        expect(applyParameters(s, {}, ['temperature'], {}, 'memory', none)).toEqual({ temperature: 0.7 })
    })

    it("분리 설정이 켜져 있어도 modelMode 가 'model' 이고 모델별 설정이 꺼져 있으면 기본 설정을 쓴다", () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParameters: { memory: { temperature: 10 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        })
        expect(applyParameters(s, {}, ['temperature'], {}, 'model', none)).toEqual({ temperature: 0.7 })
    })
})

describe('applyParameters: 분리 설정을 쓸 때', () => {
    const sep = {
        temperature: 50, top_k: 10, repetition_penalty: 1.2, min_p: 0.1, top_a: 0.3, top_p: 0.8,
        frequency_penalty: -1000, presence_penalty: 10, reasoning_effort: 2, thinking_tokens: 100, verbosity: 0,
    }

    it('modelMode 에 맞는 분리 설정에서 읽는다', () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParameters: { memory: sep, emotion: { temperature: 20 }, translate: { temperature: 30 }, otherAx: { temperature: 40 }, overrides: {} },
        })
        const params: LLMParameter[] = [
            'temperature', 'top_k', 'repetition_penalty', 'min_p', 'top_a', 'top_p',
            'frequency_penalty', 'presence_penalty', 'reasoning_effort', 'thinking_tokens', 'verbosity',
        ]
        expect(applyParameters(s, {}, params, {}, 'memory', none)).toEqual({
            temperature: 0.5,
            top_k: 10,
            repetition_penalty: 1.2,
            min_p: 0.1,
            top_a: 0.3,
            top_p: 0.8,
            // frequency_penalty 는 -1000 이라 빠짐
            presence_penalty: 0.1,
            reasoning_effort: 'high',
            thinking_tokens: 100,
            verbosity: 'low',
        })
        expect(applyParameters(s, {}, ['temperature'], {}, 'emotion', none)).toEqual({ temperature: 0.2 })
        expect(applyParameters(s, {}, ['temperature'], {}, 'translate', none)).toEqual({ temperature: 0.3 })
        expect(applyParameters(s, {}, ['temperature'], {}, 'otherAx', none)).toEqual({ temperature: 0.4 })
    })

    it("modelMode 'submodel' 은 otherAx 의 설정을 쓴다", () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: { temperature: 40 }, overrides: {} },
        })
        expect(applyParameters(s, {}, ['temperature'], {}, 'submodel', none)).toEqual({ temperature: 0.4 })
    })

    it('값이 없어 NaN·undefined 가 되는 숫자 파라미터는 건너뛰고, 변환 값(reasoning_effort, verbosity)은 기본으로 채운다', () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        })
        const out = applyParameters(
            s, {}, ['temperature', 'top_k', 'frequency_penalty', 'reasoning_effort', 'verbosity'], {}, 'memory', none,
        )
        expect(out).toEqual({ reasoning_effort: 'medium', verbosity: 'medium' })
    })

    it('분리 설정의 -1000 은 건너뛴다. 0 은 넣는다', () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParameters: { memory: { temperature: -1000, top_p: 0, top_k: -1000 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        })
        expect(applyParameters(s, {}, ['temperature', 'top_p', 'top_k'], {}, 'memory', none)).toEqual({ top_p: 0 })
    })

    it('ignoreTopKIfZero 는 분리 설정의 top_k 에도 적용', () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParameters: { memory: { top_k: 0 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        })
        expect(applyParameters(s, {}, ['top_k'], {}, 'memory', { modelId: 'm', ignoreTopKIfZero: true })).toEqual({})
        expect(applyParameters(s, {}, ['top_k'], {}, 'memory', { modelId: 'm' })).toEqual({ top_k: 0 })
    })

    it('능력 표시 파라미터는 분리 설정에서도 넣지 않고, rename 은 적용', () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParameters: { memory: { top_p: 0.5, reasoning_effort: -1 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        })
        const out = applyParameters(
            s, {}, ['top_p', 'reasoning_effort', 'reasoning_effort_none'], { top_p: 'p.top' }, 'memory', none,
        )
        expect(out).toEqual({ p: { top: 0.5 }, reasoning_effort: 'none' })
    })

    it('모델별 설정(seperateParametersByModel)은 모델 id 의 overrides 를 쓴다 (modelMode 가 model 이어도)', () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParametersByModel: true,
            seperateParameters: { memory: { temperature: 10 }, emotion: {}, translate: {}, otherAx: {}, overrides: { gpt4o: { temperature: 90 } } },
        })
        expect(applyParameters(s, {}, ['temperature'], {}, 'model', { modelId: 'gpt4o' })).toEqual({ temperature: 0.9 })
        expect(applyParameters(s, {}, ['temperature'], {}, 'memory', { modelId: 'gpt4o' })).toEqual({ temperature: 0.9 })
    })

    it('모델별 설정이 없으면 오류', () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParametersByModel: true,
            seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        })
        expect(() => applyParameters(s, {}, ['temperature'], {}, 'model', { modelId: 'zzz' })).toThrow(
            'No seperate parameters found for model zzz in model mode model. Please set parameters for this model',
        )
        expect(() => applyParameters(s, {}, ['temperature'], {}, 'submodel', { modelId: 'zzz' })).toThrow(
            'No seperate parameters found for model zzz in model mode submodel. Please set parameters for this model',
        )
    })

    it("모델별 설정이 있어도 'submodel' 이면 마지막에 otherAx 로 바뀐다", () => {
        const s = settings({
            seperateParametersEnabled: true,
            seperateParametersByModel: true,
            seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: { temperature: 40 }, overrides: { a: { temperature: 90 } } },
        })
        expect(applyParameters(s, {}, ['temperature'], {}, 'submodel', { modelId: 'a' })).toEqual({ temperature: 0.4 })
    })
})

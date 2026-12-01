import { describe, expect, test, vi } from 'vitest'
import { detectPromptJSONType, stChatConvert } from './promptJson'

describe('detectPromptJSONType', () => {
    test('STCHAT: chat_completion_source, prompts 배열, prompt_order 배열이 모두 있다', () => {
        expect(detectPromptJSONType(JSON.stringify({ chat_completion_source: 'openai', prompts: [], prompt_order: [] }))).toBe('STCHAT')
        // chat_completion_source 는 null 이 아니면 되므로 빈 문자열, 0 도 된다
        expect(detectPromptJSONType(JSON.stringify({ chat_completion_source: '', prompts: [], prompt_order: [] }))).toBe('STCHAT')
        // 배열이 아니면 아니다
        expect(detectPromptJSONType(JSON.stringify({ chat_completion_source: 'x', prompts: {}, prompt_order: [] }))).toBe('NOTSUPPORTED')
        expect(detectPromptJSONType(JSON.stringify({ chat_completion_source: null, prompts: [], prompt_order: [] }))).toBe('NOTSUPPORTED')
    })

    test('PARAMETERS: temp, rep_pen, min_length', () => {
        expect(detectPromptJSONType(JSON.stringify({ temp: 1, rep_pen: 1, min_length: 0 }))).toBe('PARAMETERS')
        expect(detectPromptJSONType(JSON.stringify({ temp: 1, rep_pen: 1 }))).toBe('NOTSUPPORTED')
        expect(detectPromptJSONType(JSON.stringify({ temp: 1, rep_pen: null, min_length: 0 }))).toBe('NOTSUPPORTED')
    })

    test('STCONTEXT: story_string, chat_start', () => {
        expect(detectPromptJSONType(JSON.stringify({ story_string: '', chat_start: '' }))).toBe('STCONTEXT')
        expect(detectPromptJSONType(JSON.stringify({ story_string: 'a' }))).toBe('NOTSUPPORTED')
    })

    test('STINST: input_sequence, output_sequence', () => {
        expect(detectPromptJSONType(JSON.stringify({ input_sequence: 'a', output_sequence: 'b' }))).toBe('STINST')
        expect(detectPromptJSONType(JSON.stringify({ input_sequence: 'a' }))).toBe('NOTSUPPORTED')
    })

    test('여러 종류가 겹치면 STCHAT, PARAMETERS, STCONTEXT, STINST 순으로 먼저 맞는 것', () => {
        const all = { chat_completion_source: 'x', prompts: [], prompt_order: [], temp: 1, rep_pen: 1, min_length: 0, story_string: '', chat_start: '', input_sequence: '', output_sequence: '' }
        expect(detectPromptJSONType(JSON.stringify(all))).toBe('STCHAT')
        const { chat_completion_source, ...noChat } = all
        expect(detectPromptJSONType(JSON.stringify(noChat))).toBe('PARAMETERS')
        const { temp, ...noParam } = noChat
        expect(detectPromptJSONType(JSON.stringify(noParam))).toBe('STCONTEXT')
        const { story_string, ...noContext } = noParam
        expect(detectPromptJSONType(JSON.stringify(noContext))).toBe('STINST')
    })

    test('JSON 이 아니거나 객체가 아니면 NOTSUPPORTED', () => {
        expect(detectPromptJSONType('not json')).toBe('NOTSUPPORTED')
        expect(detectPromptJSONType('null')).toBe('NOTSUPPORTED')
        expect(detectPromptJSONType('[]')).toBe('NOTSUPPORTED')
        expect(detectPromptJSONType('3')).toBe('NOTSUPPORTED')
        expect(detectPromptJSONType('{}')).toBe('NOTSUPPORTED')
    })
})

describe('stChatConvert', () => {
    const prompts = [
        { identifier: 'main', content: 'MAIN', role: 'assistant' },
        { identifier: 'jailbreak', content: 'JB', role: 'weird' },
        { identifier: 'nsfw', role: 'user' },
        { identifier: 'dialogueExamples' },
        { identifier: 'charPersonality' },
        { identifier: 'scenario' },
        { identifier: 'chatHistory' },
        { identifier: 'worldInfoBefore' },
        { identifier: 'worldInfoAfter' },
        { identifier: 'charDescription' },
        { identifier: 'personaDescription' },
        { identifier: 'custom1', content: 'C1', role: 'char' },
        { identifier: 'custom2', role: 'system' },
        { identifier: 'off', content: 'OFF' },
    ]
    const ids = prompts.map((p) => p.identifier)

    test('항목마다 종류별로 바뀐다', () => {
        const order = [...ids.filter((i) => i !== 'off').map((identifier) => ({ identifier, enabled: true })), { identifier: 'off', enabled: false }, { identifier: 'missing', enabled: true }]
        const logger = { info: vi.fn() }
        const result = stChatConvert({ prompts, prompt_order: [{ order }] }, logger)
        expect(result).toEqual([
            { type: 'plain', type2: 'main', text: 'MAIN', role: 'bot' },
            { type: 'jailbreak', type2: 'normal', text: 'JB', role: 'system' },
            { type: 'jailbreak', type2: 'normal', text: '', role: 'user' },
            { type: 'chat', rangeEnd: 'end', rangeStart: 0 },
            { type: 'lorebook' },
            { type: 'description' },
            { type: 'persona' },
            { type: 'plain', type2: 'normal', text: 'C1', role: 'bot' },
            { type: 'plain', type2: 'normal', text: '', role: 'system' },
        ])
        // 알 수 없는 항목은 그 항목을, 목록에 없는 것은 "Prompt not found" 와 순서 항목을 남긴다
        expect(logger.info).toHaveBeenCalledTimes(3)
        expect(logger.info).toHaveBeenNthCalledWith(1, prompts[11])
        expect(logger.info).toHaveBeenNthCalledWith(2, prompts[12])
        expect(logger.info).toHaveBeenNthCalledWith(3, 'Prompt not found', { identifier: 'missing', enabled: true })
    })

    test('assistant_prefill 이 있으면 postEverything 과 prefill 조건문이 뒤에 붙는다', () => {
        const result = stChatConvert({ prompts: [], prompt_order: [{ order: [] }], assistant_prefill: 'Sure' })
        expect(result).toEqual([
            { type: 'postEverything' },
            { type: 'plain', type2: 'main', text: '{{#if {{prefill_supported}}}}Sure{{/if}}', role: 'bot' },
        ])
    })

    test('prompt_order 가 없으면 빈 목록, prefill 이 빈 문자열이면 붙이지 않는다', () => {
        expect(stChatConvert({ prompts: [], assistant_prefill: '' })).toEqual([])
        expect(stChatConvert({ prompts: [] })).toEqual([])
    })

    test('역할 이름: user, bot, system 은 그대로, assistant 와 char 는 bot, 그 밖은 system', () => {
        const p = ['user', 'bot', 'system', 'assistant', 'char', 'x', undefined].map((role, i) => ({ identifier: `p${i}`, content: String(i), role }))
        const result = stChatConvert({ prompts: p, prompt_order: [{ order: p.map((x) => ({ identifier: x.identifier, enabled: true })) }] })
        expect(result.map((r: any) => r.role)).toEqual(['user', 'bot', 'system', 'bot', 'bot', 'system', 'system'])
    })
})

import { describe, expect, test, vi } from 'vitest'
import type { botPreset } from '../../domain/botpreset'
import { createPresetTemplate } from '../../domain/preset'
import { safeStructuredClone } from '../../shared/clone'
import { promptConvertion } from './promptConvertion'

function setup() {
    const db = { botPresets: [] as botPreset[] }
    const dialog = { alertError: vi.fn(), alertNormal: vi.fn() }
    const presetTemplate = createPresetTemplate()
    const before = safeStructuredClone(presetTemplate)
    return { db, dialog, presetTemplate, before, ctx: { db, dialog, presetTemplate } }
}
const file = (type: string, data: unknown) => ({ name: type, type, content: JSON.stringify(data) })
const DONE = 'Preset converted successfully. You can find it in bot setting presets'

describe('promptConvertion', () => {
    test('STCHAT 만 있으면 샘플러를 쓰지 않는 값(-1000)과 변환한 프롬프트 목록을 가진 프리셋을 더한다', () => {
        const { db, dialog, ctx, presetTemplate, before } = setup()
        promptConvertion(ctx, [file('STCHAT', {
            temperature: 0.7, top_p: 1, top_k: 40, repetition_penalty: 1.1, frequency_penalty: 0.5, presence_penalty: 0.2,
            chat_completion_source: 'openai',
            prompts: [{ identifier: 'main', content: 'M', role: 'system' }, { identifier: 'chatHistory' }],
            prompt_order: [{ order: [{ identifier: 'main', enabled: true }, { identifier: 'chatHistory', enabled: true }] }],
        })])
        expect(db.botPresets).toHaveLength(1)
        const p = db.botPresets[0]
        expect(p.name).toBe('')
        expect(p.aiModel).toBe('openrouter')
        expect(p.subModel).toBe('openrouter')
        for (const key of ['temperature', 'top_p', 'top_k', 'top_a', 'min_p', 'repetition_penalty', 'frequencyPenalty', 'PresensePenalty'] as const) {
            expect(p[key]).toBe(-1000)
        }
        expect(p.promptTemplate).toEqual([
            { type: 'plain', type2: 'main', text: 'M', role: 'system' },
            { type: 'chat', rangeEnd: 'end', rangeStart: 0 },
        ])
        // 틀에서 가져온 값은 그대로, 틀 자체는 바뀌지 않는다
        expect(p.maxContext).toBe(before.maxContext)
        expect(p.useInstructPrompt).toBe(false)
        expect(presetTemplate).toEqual(before)
        expect(dialog.alertNormal).toHaveBeenCalledExactlyOnceWith(DONE)
        expect(dialog.alertError).not.toHaveBeenCalled()
    })

    test('STINST 와 STCHAT 를 함께 주면 오류를 알리고 아무것도 더하지 않는다', () => {
        const { db, dialog, ctx } = setup()
        const result = promptConvertion(ctx, [
            file('STCHAT', { prompts: [], prompt_order: [] }),
            file('STINST', { input_sequence: 'a', output_sequence: 'b' }),
        ])
        expect(result).toBeUndefined()
        expect(dialog.alertError).toHaveBeenCalledExactlyOnceWith('Both STINST and STCHAT are not supported together.')
        expect(dialog.alertNormal).not.toHaveBeenCalled()
        expect(db.botPresets).toEqual([])
    })

    test('STINST, PARAMETERS, STCONTEXT 는 종류 순서대로 처리되고 jinja 틀과 샘플러 값이 만들어진다', () => {
        const { db, dialog, ctx } = setup()
        promptConvertion(ctx, [
            file('STCONTEXT', { story_string: '{{system}}\n\n\n\nHello {{user}}{{#if foo}}x{{/if}}{{other}}', chat_start: 'START' }),
            file('NOTSUPPORTED', { anything: 1 }),
            file('PARAMETERS', { temp: 0.8, top_k: 40, min_p: 0.05, seed: 5, top_p: 0.9, samplers: ['temp', 'top_k', 'min_p', 'seed'] }),
            file('STINST', {
                name: 'MyInst', system_prompt: 'SYS', input_sequence: '<U>', input_suffix: '</U>', output_sequence: '<A>', output_suffix: '</A>',
                system_sequence: '<S>', system_sequence_prefix: '', system_sequence_suffix: '', system_suffix: '</S>', system_same_as_user: false,
            }),
        ])
        expect(db.botPresets).toHaveLength(1)
        const p = db.botPresets[0]
        // 이름은 STINST 를 읽은 다음 파일을 시작할 때 instData.name 에서 가져온다
        expect(p.name).toBe('MyInst')
        expect(p.temperature).toBe(80)
        expect(p.top_k).toBe(40)
        expect(p.min_p).toBe(0.05)
        expect(p.top_p).toBe(-1000)
        expect(p.top_a).toBe(-1000)
        expect(p.repetition_penalty).toBe(-1000)
        expect(p.frequencyPenalty).toBe(-1000)
        expect(p.PresensePenalty).toBe(-1000)
        expect(p.reverseProxyOobaArgs).toEqual({ mode: 'instruct', top_k: 40, min_p: 0.05, seed: 5 })
        expect(p.instructChatTemplate).toBe('jinja')
        expect(p.useInstructPrompt).toBe(true)
        expect(p.aiModel).toBe('openrouter')
        expect(p.subModel).toBe('openrouter')
        expect(p.JinjaTemplate).toBe(
            "SYS\n\nHello START"
            + "{% for message in messages %}"
            + "{% if message.role == 'user' %}<U>{{ message.content }}</U>{% endif %}"
            + "{% if message.role == 'assistant' %}<A>{{ message.content }}</A>{% endif %}"
            + "{% if message.role == 'system' %}<S>{{ message.content }}</S>{% endif %}"
            + "{% endfor %}<A>"
        )
        expect(p.promptTemplate).toEqual([
            { type: 'plain', type2: 'main', text: '', role: 'system' },
            { type: 'description' },
            { type: 'persona' },
            { type: 'lorebook' },
            { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
            { type: 'authornote' },
            { type: 'plain', type2: 'globalNote', text: '', role: 'system' },
        ])
        expect(dialog.alertNormal).toHaveBeenCalledExactlyOnceWith(DONE)
    })

    test('system_same_as_user 이면 시스템 접두·접미를 입력·출력 시퀀스로 바꾼다. 이름이 없으면 Converted from JSON', () => {
        const { db, ctx } = setup()
        promptConvertion(ctx, [file('STINST', {
            input_sequence: 'I>', output_sequence: 'O>', input_suffix: '', output_suffix: '', system_sequence: 'IGNORED',
            system_sequence_prefix: 'ignored', system_sequence_suffix: 'ignored', system_suffix: '!', system_same_as_user: true, system_prompt: '',
        })])
        const p = db.botPresets[0]
        expect(p.name).toBe('Converted from JSON')
        expect(p.JinjaTemplate).toBe(
            "{% for message in messages %}"
            + "{% if message.role == 'user' %}I>{{ message.content }}{% endif %}"
            + "{% if message.role == 'assistant' %}O>{{ message.content }}{% endif %}"
            + "{% if message.role == 'system' %}I>{{ message.content }}O>!{% endif %}"
            + "{% endfor %}O>"
        )
    })

    test('지원하지 않는 파일만 있으면 기본값으로 만든다', () => {
        const { db, ctx } = setup()
        promptConvertion(ctx, [file('NOTSUPPORTED', { a: 1 })])
        const p = db.botPresets[0]
        expect(p.name).toBe('Converted from JSON')
        expect(p.reverseProxyOobaArgs).toEqual({ mode: 'instruct' })
        expect(p.JinjaTemplate).toBe(
            "{% for message in messages %}{% if message.role == 'user' %}{{ message.content }}{% endif %}"
            + "{% if message.role == 'assistant' %}{{ message.content }}{% endif %}"
            + "{% if message.role == 'system' %}{{ message.content }}{% endif %}{% endfor %}"
        )
    })

    test('JSON 이 아닌 내용은 예외를 그대로 던진다', () => {
        const { ctx } = setup()
        expect(() => promptConvertion(ctx, [{ name: 'x', type: 'STCONTEXT', content: 'not json' }])).toThrow(SyntaxError)
    })
})

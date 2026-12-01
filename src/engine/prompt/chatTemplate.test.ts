import { describe, expect, it } from 'vitest'
import type { OpenAIChat } from '../../domain/chat'
import { applyChatTemplate, chatTemplates, templateEffect } from './chatTemplate'
import type { ChatTemplateContext } from './chatTemplate'

function ctx(over: { template?: string, jinja?: string } = {}): ChatTemplateContext {
    return {
        db: { instructChatTemplate: over.template ?? 'chatml', JinjaTemplate: over.jinja ?? '' },
        currentCharName: 'Alice',
        userName: 'Bob',
    }
}

const msg = (role: OpenAIChat['role'], content: string): OpenAIChat => ({ role, content })

describe('chatTemplates, templateEffect', () => {
    it('내장 템플릿 이름 8개', () => {
        expect(Object.keys(chatTemplates)).toEqual(['llama3', 'llama2', 'chatml', 'gpt2', 'gemma', 'mistral', 'vicuna', 'alpaca'])
    })
    it('chatml 과 gpt2 는 같은 템플릿', () => {
        expect(chatTemplates.chatml).toBe(chatTemplates.gpt2)
    })
    it('효과가 있는 템플릿은 gemma, mistral', () => {
        expect(templateEffect).toEqual({
            gemma: ['no_system_messages'],
            mistral: ['no_system_messages', 'alter_user_assistant_roles'],
        })
    })
})

describe('applyChatTemplate: 선택과 오류', () => {
    it('템플릿 종류가 비어 있으면 오류', () => {
        expect(() => applyChatTemplate(ctx({ template: '' }), [msg('user', 'a')])).toThrow('Template type is not set')
        // 빈 문자열은 ?? 가 대체하지 않으므로 arg.type 이 빈 문자열이어도 오류
        expect(() => applyChatTemplate(ctx(), [msg('user', 'a')], { type: '' })).toThrow('Template type is not set')
    })

    it('arg.type 이 설정의 템플릿보다 우선', () => {
        const out = applyChatTemplate(ctx({ template: 'gemma' }), [msg('user', 'a')], { type: 'chatml' })
        expect(out).toBe('<|im_start|>user\na<|im_end|>\n<|im_start|>assistant\n')
    })

    it('모르는 템플릿 이름은 오류', () => {
        expect(() => applyChatTemplate(ctx({ template: 'nonexistent' }), [msg('user', 'a')])).toThrow()
    })
})

describe('applyChatTemplate: 내장 템플릿', () => {
    it('chatml: 역할마다 im_start/im_end, 끝에 assistant 시작', () => {
        const out = applyChatTemplate(ctx(), [msg('system', 'S'), msg('user', 'U'), msg('assistant', 'A')])
        expect(out).toBe(
            '<|im_start|>system\nS<|im_end|>\n' +
            '<|im_start|>user\nU<|im_end|>\n' +
            '<|im_start|>assistant\nA<|im_end|>\n' +
            '<|im_start|>assistant\n',
        )
    })

    it('gpt2 도 chatml 과 같은 결과', () => {
        const list = [msg('user', 'U')]
        expect(applyChatTemplate(ctx({ template: 'gpt2' }), list)).toBe(applyChatTemplate(ctx(), list))
    })

    it('빈 목록: 생성 시작만', () => {
        expect(applyChatTemplate(ctx(), [])).toBe('<|im_start|>assistant\n')
    })

    it('system, user, assistant 가 아닌 역할은 건너뛴다', () => {
        const out = applyChatTemplate(ctx(), [msg('function', 'F'), msg('user', 'U')])
        expect(out).toBe('<|im_start|>user\nU<|im_end|>\n<|im_start|>assistant\n')
    })

    it('llama3: 처음에 bos, 내용은 trim, 끝에 assistant 헤더', () => {
        const out = applyChatTemplate(ctx({ template: 'llama3' }), [msg('user', '  hi  '), msg('assistant', 'yo')])
        expect(out).toBe(
            '<|begin_of_text|><|start_header_id|>user<|end_header_id|>\n\nhi<|eot_id|>' +
            '<|start_header_id|>assistant<|end_header_id|>\n\nyo<|eot_id|>' +
            '<|start_header_id|>assistant<|end_header_id|>\n\n',
        )
    })

    it('gemma: 역할이 번갈아야 하고 assistant 는 model, system 은 앞에 "System: " 이 붙은 user 가 된다', () => {
        const out = applyChatTemplate(ctx({ template: 'gemma' }), [msg('user', 'U'), msg('assistant', ' A ')])
        expect(out).toBe(
            '<start_of_turn>user\nU<end_of_turn>\n' +
            '<start_of_turn>model\nA<end_of_turn>\n' +
            '<start_of_turn>model\n',
        )
        // system 이 user 로 바뀐 뒤 user 가 이어지면 번갈아 나오지 않는다는 오류
        expect(() => applyChatTemplate(ctx({ template: 'gemma' }), [msg('system', 'S'), msg('user', 'U')])).toThrow(
            'Conversation roles must alternate',
        )
        const sysOnly = applyChatTemplate(ctx({ template: 'gemma' }), [msg('system', 'S')])
        expect(sysOnly).toBe('<start_of_turn>user\nSystem: S<end_of_turn>\n<start_of_turn>model\n')
    })

    it('mistral: system 은 "System: " 이 붙은 user 로 합치고, 같은 쪽 메시지는 줄바꿈으로 합친다', () => {
        const out = applyChatTemplate(ctx({ template: 'mistral' }), [
            msg('system', 'S'), msg('user', 'U'), msg('assistant', 'A'), msg('user', 'U2'),
        ])
        expect(out).toBe(' [INST] System: S\nU [/INST] A  [INST] U2 [/INST]')
    })

    it('mistral: assistant 로 시작하면 빈 user 를 앞에 넣는다', () => {
        const out = applyChatTemplate(ctx({ template: 'mistral' }), [msg('assistant', 'A')])
        expect(out).toBe(' [INST]  [/INST] A ')
    })

    it('mistral: assistant 가 연달아 나오면 줄바꿈으로 합친다', () => {
        const out = applyChatTemplate(ctx({ template: 'mistral' }), [msg('user', 'U'), msg('assistant', 'A'), msg('assistant', 'B')])
        expect(out).toBe(' [INST] U [/INST] A\nB ')
    })

    it('mistral: 빈 목록은 빈 문자열 (생성 시작 표지가 없다)', () => {
        expect(applyChatTemplate(ctx({ template: 'mistral' }), [])).toBe('')
    })

    it('llama2: system 이 첫 user 에 <<SYS>> 로 들어간다', () => {
        const out = applyChatTemplate(ctx({ template: 'llama2' }), [msg('system', 'S'), msg('user', ' U ')])
        expect(out).toBe('<|begin_of_text|>[INST] <<SYS>>\nS\n<</SYS>>\n\n U [/INST]')
    })

    it('vicuna: system 이 없으면 기본 안내문이 앞에 붙는다', () => {
        const out = applyChatTemplate(ctx({ template: 'vicuna' }), [msg('user', 'U')])
        expect(out).toBe(
            "A chat between a curious user and an artificial intelligence assistant. The assistant gives helpful, detailed, and polite answers to the user's questions.\n\n" +
            'USER: U\n' +
            'ASSISTANT:',
        )
    })

    it('vicuna: system 이 있으면 그 내용이 앞에 온다', () => {
        const out = applyChatTemplate(ctx({ template: 'vicuna' }), [msg('system', 'S'), msg('user', 'U'), msg('assistant', 'A')])
        expect(out).toBe('S\n\nUSER: U\nASSISTANT: A</s>\nASSISTANT:')
    })

    it('alpaca: system 이 없으면 기본 안내문', () => {
        const out = applyChatTemplate(ctx({ template: 'alpaca' }), [msg('user', 'U')])
        expect(out).toBe(
            'Below is an instruction that describes a task. Write a response that appropriately completes the request.\n\n' +
            '### Instruction:\nU\n\n' +
            '### Response:\n',
        )
    })
})

describe('applyChatTemplate: jinja', () => {
    it('type 이 jinja 이면 arg.custom 을 템플릿으로 쓰고 risu_char, risu_user, messages, add_generation_prompt 를 넘긴다', () => {
        const custom = '{{ risu_char }}-{{ risu_user }}:{% for m in messages %}[{{ m.role }}={{ m.content }}]{% endfor %}{% if add_generation_prompt %}G{% endif %}<{{ eos_token }}{{ bos_token }}>'
        const out = applyChatTemplate(ctx(), [msg('user', 'hi'), msg('assistant', 'yo')], { type: 'jinja', custom })
        expect(out).toBe('Alice-Bob:[user=hi][assistant=yo]G<>')
    })

    it('arg.custom 이 없으면 설정의 JinjaTemplate 을 쓴다', () => {
        const out = applyChatTemplate(ctx({ template: 'jinja', jinja: '{{ risu_char }}/{{ messages|length }}' }), [msg('user', 'a'), msg('user', 'b'), msg('function', 'c')])
        expect(out).toBe('Alice/2')
    })

    it('arg.custom 이 빈 문자열이면 그 빈 템플릿을 쓴다 (설정으로 대체하지 않음)', () => {
        const out = applyChatTemplate(ctx({ template: 'jinja', jinja: 'X' }), [msg('user', 'a')], { custom: '' })
        expect(out).toBe('')
    })
})

describe('applyChatTemplate: 입력 보존', () => {
    it('받은 메시지 배열과 객체를 바꾸지 않는다 (복사본에서 system 을 user 로 바꿈)', () => {
        const list = [msg('system', 'S'), msg('user', 'U')]
        const snapshot = JSON.parse(JSON.stringify(list))
        applyChatTemplate(ctx({ template: 'mistral' }), list)
        expect(list).toEqual(snapshot)
    })
})

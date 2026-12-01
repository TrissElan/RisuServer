// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte
//
// 따로 쓰는 매개변수 중 Claude·DeepSeek 생각 설정. 동작은 src/app/actions/Setting/Pages/Bot/ClaudeThinkingSeparateParamsActions.ts 에 있다.
// 원본과 다른 점(props)
// - value 는 부모가 bind:value 로 묶은 DB 의 객체(원본 $bindable)이다. 서버판은 값(value)을 받아 그리고, 고치는 동작은 그 객체의 위치로 DB 를 찾는다.
//   위치는 paramKey 와 override 이다(src/app/actions/Setting/Pages/Bot/separateParamsModel.ts). override 가 참이면 seperateParameters.overrides[paramKey], 아니면 seperateParameters[paramKey].
//   paramKey 를 주지 않으면 위치를 모르므로 고치는 칸의 동작이 달리지 않는다(원본의 두 부모는 항상 paramKey 를 준다).
// - 원본 28-35행의 $effect(xhigh 를 못 받는 모델이면 high 로)는 view 가 아니라 동작이다: 이 컴포넌트가 만들어질 때 부모가 ClaudeThinkingSeparateParams.svelte#mount 를 부르고,
//   값을 고친 동작도 같은 일을 한다.
// - select 의 bind:value 가 undefined 일 때 svelte 가 첫 option 을 값으로 되써 넣는 일은 view 가 아니라 동작(mount, setField)이 한다(applyBindSelectDefaults). 화면에는 첫 option 이 골라진 것으로 그린다.
import { CLAUDE_THINKING_ACTION } from '../../../app/actions/Setting/Pages/Bot/ClaudeThinkingSeparateParamsActions'
import { effectiveSeparateModel, separateParamsPath } from '../../../app/actions/Setting/Pages/Bot/separateParamsModel'
import { LLMFlags } from '../../../domain/llm'
import type { Database } from '../../../domain/database'
import { html } from '../../core'
import type { ActRef, Component, Html, ViewContext } from '../../core'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { SliderInput } from '../../UI/GUI/SliderInput'

export type SeparateParametersValue = Database['seperateParameters']['memory']

export interface ClaudeThinkingSeparateParamsProps {
    value: SeparateParametersValue
    paramKey?: string
    // 서버만 쓰는 prop: 값이 seperateParameters.overrides[paramKey] 에 있다
    override?: boolean
}

async function options(entries: { value: string, label: string }[], current: unknown, ctx: ViewContext): Promise<Html> {
    const parts: Html[] = []
    for (const entry of entries) {
        parts.push(await OptionInput({ value: entry.value, bound: entry.value === current, children: html`${entry.label}` }, ctx))
    }
    return html`${parts}`
}

// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte
export const ClaudeThinkingSeparateParams: Component<ClaudeThinkingSeparateParamsProps> = async (props, ctx) => {
    const { value, paramKey, override = false } = props
    const language = ctx.language as unknown as Record<string, string | undefined>
    const db = ctx.getDatabase()!
    const modelInfo = ctx.services.getModelInfo(effectiveSeparateModel(db, paramKey))
    // 원본 22행
    const hasXHighEffort = modelInfo.flags.includes(LLMFlags.claudeXHighEffort)
    // 원본 24-31행
    const adaptiveThinkingEffortOptions = [
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' },
        ...(hasXHighEffort ? [{ value: 'xhigh', label: 'XHigh' }] : []),
        { value: 'max', label: 'Max' },
    ]
    const bind = (field: string): ActRef | undefined => (paramKey === undefined
        ? undefined
        : { name: CLAUDE_THINKING_ACTION.setField, args: { path: [...separateParamsPath({ key: paramKey, override }), field] } })

    const thinkingType = await SelectInput({
        value: value.thinking_type ?? 'off',
        bind: bind('thinking_type'),
        children: await options([
            { value: 'off', label: 'Off' },
            { value: 'budget', label: 'Budget (Manual Tokens)' },
            { value: 'adaptive', label: 'Adaptive' },
        ], value.thinking_type, ctx),
    }, ctx)

    const budget = value.thinking_type === 'budget'
        ? html`<span class="text-textcolor">${language.thinkingTokens}</span>${await SliderInput({
            min: 0, max: 64000, marginBottom: true, step: 200, fixed: 0, value: value.thinking_tokens, bind: bind('thinking_tokens'), disableable: true,
        }, ctx)}`
        : ''

    const adaptive = value.thinking_type === 'adaptive'
        ? html`<span class="text-textcolor">${language.adaptiveThinkingEffort ?? 'Adaptive Thinking Effort'}</span>${await SelectInput({
            value: value.adaptive_thinking_effort ?? adaptiveThinkingEffortOptions[0].value,
            bind: bind('adaptive_thinking_effort'),
            children: await options(adaptiveThinkingEffortOptions, value.adaptive_thinking_effort, ctx),
        }, ctx)}`
        : ''

    const deepseek = value.deepseek_thinking_type !== undefined
        ? html`<span class="text-textcolor">DeepSeek Thinking Mode</span>${await SelectInput({
            value: value.deepseek_thinking_type,
            bind: bind('deepseek_thinking_type'),
            children: await options([{ value: 'off', label: 'Off' }, { value: 'enabled', label: 'Enabled' }], value.deepseek_thinking_type, ctx),
        }, ctx)}`
        : ''

    const deepseekEffort = value.deepseek_thinking_type === 'enabled'
        ? html`<span class="text-textcolor">DeepSeek Reasoning Effort</span>${await SelectInput({
            value: value.deepseek_reasoning_effort ?? 'high',
            bind: bind('deepseek_reasoning_effort'),
            children: await options([{ value: 'high', label: 'High' }, { value: 'max', label: 'Max' }], value.deepseek_reasoning_effort, ctx),
        }, ctx)}`
        : ''

    return html`<span class="text-textcolor">${language.thinkingType ?? 'Thinking Mode'}</span>${thinkingType}${budget}${adaptive}${deepseek}${deepseekEffort}`
}


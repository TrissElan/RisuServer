// 원본: reference/src/lib/Others/AllSeperateParameters.svelte
//
// 따로 쓰는 매개변수 전체 칸. 동작은 src/app/actions/Others/AllSeperateParametersActions.ts 에 있다.
// 옮긴 방식
// - 원본 props 의 value(bind:value)는 그대로 받는다. 값을 고치는 자리는 서버가 안다: paramKey 와 override 로 정해지는 위치(separateParamsModel.ts)를 bind 의 경로로 넘긴다.
//   paramKey 를 주지 않으면 위치가 없으므로 칸에 bind 를 달지 않는다(원본의 두 부모는 항상 paramKey 를 준다. ClaudeThinkingSeparateParams 와 같은 방식).
// - $derived(effectiveModel, modelInfo, hasTemperature, hasReasoningEffort, hasVerbosity, reasoningEffortOptions)는 그릴 때 계산한다.
// - 원본 $effect(63-69행, reasoning_effort 보정)는 view 에 두지 않는다. 칸이 열릴 때(mount)와 값을 쓴 뒤에 동작이 돈다.
// - 가져오기 단추의 실패 알림(브라우저 alert)은 이 서버판에 그 수단이 없어 띄우지 않는다(보고 참고).
import { ALL_SEPARATE_PARAMETERS_ACTION } from '../../app/actions/Others/AllSeperateParametersActions'
import { effectiveSeparateModel, separateParamsPath } from '../../app/actions/Setting/Pages/Bot/separateParamsModel'
import type { SeparateParamsTarget } from '../../app/actions/Setting/Pages/Bot/separateParamsModel'
import type { Database } from '../../domain/database'
import { act, html, icon } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import { Help } from './Help'
import { SegmentedControl } from '../UI/GUI/SegmentedControl'
import type { SegmentOption } from '../UI/GUI/SegmentedControl'
import { SliderInput } from '../UI/GUI/SliderInput'
import { ClaudeThinkingSeparateParams } from '../Setting/Pages/ClaudeThinkingSeparateParams'
import type { SeparateParametersValue } from '../Setting/Pages/ClaudeThinkingSeparateParams'

export interface AllSeperateParametersProps {
    value: SeparateParametersValue
    withImportExport?: boolean
    paramKey?: string
    // 서버만 쓰는 prop: 값이 seperateParameters.overrides[paramKey] 에 있다(EasyPanel). 주지 않으면 seperateParameters[paramKey].
    override?: boolean
}

const verbosityOptions: SegmentOption[] = [
    { value: 0, label: 'Low' },
    { value: 1, label: 'Medium' },
    { value: 2, label: 'High' },
]

// 원본: reference/src/lib/Others/AllSeperateParameters.svelte
export const AllSeperateParameters: Component<AllSeperateParametersProps> = async (props, ctx) => {
    const { value, withImportExport = false, paramKey, override = false } = props
    const language = ctx.language
    const db = ctx.getDatabase() as Database
    // 원본 27-37행 (effectiveModel, modelInfo)
    const modelInfo = ctx.services.getModelInfo(effectiveSeparateModel(db, paramKey))
    // 원본 38-45행
    const hasTemperature = modelInfo.parameters.includes('temperature')
    const hasReasoningEffort = modelInfo.parameters.includes('reasoning_effort')
        || modelInfo.parameters.includes('reasoning_effort_min_medium')
        || modelInfo.parameters.includes('reasoning_effort_none')
        || modelInfo.parameters.includes('reasoning_effort_xhigh')
    const hasVerbosity = modelInfo.parameters.includes('verbosity')
    // 원본 51-60행
    const minMedium = modelInfo.parameters.includes('reasoning_effort_min_medium')
    const reasoningEffortOptions: SegmentOption[] = [
        ...(!minMedium ? [{ value: -1, label: modelInfo.parameters.includes('reasoning_effort_none') ? 'None' : 'Minimal' }] : []),
        ...(!minMedium ? [{ value: 0, label: 'Low' }] : []),
        { value: 1, label: 'Medium' },
        { value: 2, label: 'High' },
        ...(modelInfo.parameters.includes('reasoning_effort_xhigh') ? [{ value: 3, label: 'XHigh' }] : []),
    ]

    const target: SeparateParamsTarget | null = paramKey === undefined ? null : { key: paramKey, override }
    // 원본 bind:value={value.<칸>} 의 자리: 위치 + 칸 이름
    const bind = (field: string): ActRef | undefined => (target === null
        ? undefined
        : { name: ALL_SEPARATE_PARAMETERS_ACTION.setField, args: { path: [...separateParamsPath(target), field] } })
    const helpTempature = await Help({ key: 'tempature' }, ctx)

    const parts: Html[] = []
    if (hasTemperature) {
        parts.push(html`<span class="text-textcolor">${language.temperature} ${helpTempature}</span>${await SliderInput({ min: 0, max: 200, marginBottom: true, multiple: 0.01, fixed: 2, value: value.temperature, bind: bind('temperature'), disableable: true }, ctx)}`)
    }
    parts.push(html`<span class="text-textcolor">Top K</span>${await SliderInput({ min: 0, max: 100, marginBottom: true, step: 1, value: value.top_k, bind: bind('top_k'), disableable: true }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${'Repetition Penalty'}</span>${await SliderInput({ min: 0, max: 2, marginBottom: true, step: 0.01, fixed: 2, value: value.repetition_penalty, bind: bind('repetition_penalty'), disableable: true }, ctx)}`)
    parts.push(html`<span class="text-textcolor">Min P</span>${await SliderInput({ min: 0, max: 1, marginBottom: true, step: 0.01, fixed: 2, value: value.min_p, bind: bind('min_p'), disableable: true }, ctx)}`)
    parts.push(html`<span class="text-textcolor">Top A</span>${await SliderInput({ min: 0, max: 1, marginBottom: true, step: 0.01, fixed: 2, value: value.top_a, bind: bind('top_a'), disableable: true }, ctx)}`)
    parts.push(html`<span class="text-textcolor">Top P</span>${await SliderInput({ min: 0, max: 1, marginBottom: true, step: 0.01, fixed: 2, value: value.top_p, bind: bind('top_p'), disableable: true }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.frequencyPenalty}</span>${await SliderInput({ min: 0, max: 200, marginBottom: true, step: 0.01, fixed: 2, value: value.frequency_penalty, bind: bind('frequency_penalty'), disableable: true }, ctx)}`)
    parts.push(html`<span class="text-textcolor">${language.presensePenalty}</span>${await SliderInput({ min: 0, max: 200, marginBottom: true, step: 0.01, fixed: 2, value: value.presence_penalty, bind: bind('presence_penalty'), disableable: true }, ctx)}`)
    parts.push(await ClaudeThinkingSeparateParams({ value, paramKey, override }, ctx))
    if (hasReasoningEffort) {
        parts.push(html`<span class="text-textcolor">Reasoning Effort</span>${await SegmentedControl({ value: value.reasoning_effort, options: reasoningEffortOptions, bind: bind('reasoning_effort') }, ctx)}`)
    }
    if (hasVerbosity) {
        parts.push(html`<span class="text-textcolor">${'Verbosity'}</span>${await SegmentedControl({ value: value.verbosity, options: verbosityOptions, bind: bind('verbosity') }, ctx)}`)
    }

    if (withImportExport) {
        // 원본 102-105행. 위치가 없으면 동작을 달지 않는다.
        const at = target === null ? undefined : { key: target.key, override: target.override === true }
        parts.push(html`<div class="flex"><button class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded"${at ? act({ name: ALL_SEPARATE_PARAMETERS_ACTION.download, args: at, event: 'click' }) : ''}>${icon('FileDownIcon')}</button><button class="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded ml-2"${at ? act({ name: ALL_SEPARATE_PARAMETERS_ACTION.upload, args: at, event: 'click' }) : ''}>${icon('FileUpIcon')}</button></div>`)
    }
    return html`${parts}`
}

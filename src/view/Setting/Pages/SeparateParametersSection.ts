// 원본: reference/src/lib/Setting/Pages/SeparateParametersSection.svelte
//
// 따로 쓰는 매개변수 칸. 동작은 src/app/actions/Setting/Pages/Bot/SeparateParametersSectionActions.ts 에 있다.
// 옮긴 방식
// - 바깥 칸(Accordion)과 매개변수마다의 칸은 원본처럼 열렸을 때만 안쪽을 만든다(지역 상태 open 을 읽어 닫혀 있으면 안쪽 마크업을 만들지 않는다. 안쪽 칸의 열림 상태도 바깥이 닫히면 사라진다).
//   그래서 이 영역은 Accordion 의 지역 상태가 바뀌면 다시 그린다.
// - 안쪽 AllSeperateParameters(lib/Others/AllSeperateParameters.svelte)는 원본 bind:value={DBState.db.seperateParameters[param]} 의 값과 paramKey 를 받는다(src/view/Others/AllSeperateParameters.ts).
// - 매개변수 칸이 펼쳐질 때의 일은 칸의 onOpen 으로 AllSeperateParameters.svelte#mount 를 부르는 것으로 옮겼다. 그 동작이 ClaudeThinkingSeparateParams.svelte#mount 를 먼저 부르고(원본 ClaudeThinkingSeparateParams 의 $effect 첫 실행),
//   이어서 AllSeperateParameters 의 $effect(reasoning_effort 보정)를 한다.
// - paramLabels 로 이름을 못 찾는 칸(seperateParameters 안의 overrides 등)은 원본처럼 키 이름 그대로 나온다.
import { ACCORDION, accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import { ALL_SEPARATE_PARAMETERS_ACTION } from '../../../app/actions/Others/AllSeperateParametersActions'
import { SEPARATE_PARAMETERS_SECTION, SEPARATE_PARAMETERS_SECTION_ACTION } from '../../../app/actions/Setting/Pages/Bot/SeparateParametersSectionActions'
import { SEPARATE_SECTION_INSTANCE, separateParamAccordionInstance } from '../../../app/actions/Setting/Pages/Bot/separateParamsModel'
import { dep, EMPTY, html, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { Accordion } from '../../UI/Accordion'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { AllSeperateParameters } from '../../Others/AllSeperateParameters'
import type { AllSeperateParametersProps } from '../../Others/AllSeperateParameters'
import type { SeparateParametersValue } from './ClaudeThinkingSeparateParams'

// 원본 8-13행
const paramLabels: Record<string, string> = {
    memory: 'longTermMemory',
    emotion: 'emotionImage',
    translate: 'translator',
    otherAx: 'others',
}

export interface SeparateParametersSectionProps {
    // 서버만 쓰는 prop: AllSeperateParameters 를 바꿔 끼울 자리(주지 않으면 진짜 AllSeperateParameters)
    allSeparateParameters?: Component<AllSeperateParametersProps>
}

// 원본: reference/src/lib/Setting/Pages/SeparateParametersSection.svelte
export const SeparateParametersSection: Component<SeparateParametersSectionProps> = async (props, ctx) => {
    return ctx.region(regionId(SEPARATE_PARAMETERS_SECTION), [dep.db, dep.local(ACCORDION)], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const open = accordionLocalState(c.local, instanceKey(SEPARATE_SECTION_INSTANCE)).open.get()
        let inner = EMPTY
        if (open) {
            const check = await CheckInput({
                check: db.seperateParametersEnabled,
                name: language.seperateParametersEnabled,
                bind: { name: SEPARATE_PARAMETERS_SECTION_ACTION.setField, args: { path: ['seperateParametersEnabled'] } },
            }, c)
            let params = EMPTY
            if (db.seperateParametersEnabled) {
                const parts = await Promise.all(Object.keys(db.seperateParameters).map(async (param) => {
                    const instance = separateParamAccordionInstance(param)
                    const paramOpen = accordionLocalState(c.local, instanceKey(instance)).open.get()
                    // 원본 AllSeperateParameters: bind:value={DBState.db.seperateParameters[param]} paramKey={param}
                    const value = db.seperateParameters[param as keyof typeof db.seperateParameters] as SeparateParametersValue
                    const children = paramOpen ? await (props.allSeparateParameters ?? AllSeperateParameters)({ value, paramKey: param }, c) : EMPTY
                    return Accordion({
                        name: (language as unknown as Record<string, string | undefined>)[paramLabels[param]] ?? param,
                        styled: true,
                        instance,
                        onOpen: { name: ALL_SEPARATE_PARAMETERS_ACTION.mount, args: { key: param } },
                        children,
                    }, c)
                }))
                params = html`${parts}`
            }
            inner = html`${check}${params}`
        }
        return Accordion({ name: language.seperateParameters, styled: true, instance: SEPARATE_SECTION_INSTANCE, children: inner }, c)
    })
}

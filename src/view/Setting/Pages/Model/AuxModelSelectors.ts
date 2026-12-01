// 원본: reference/src/lib/Setting/Pages/Model/AuxModelSelectors.svelte
//
// 보조 모델 고르기. 동작은 src/app/actions/Setting/Pages/Bot/AuxModelSelectorsActions.ts 에 있다.
// 옮긴 방식: '보조 모델 정의' 칸(Accordion)은 원본처럼 열렸을 때만 안쪽(ModelList 넷)을 만든다. 그래서 이 영역은 Accordion 의 지역 상태가 바뀌면 다시 그린다.
// 안쪽 ModelList 는 instance 를 칸마다 준다(한 화면에 넷이 있다).
import { ACCORDION, accordionLocalState } from '../../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../../app/actions/UI/model/modelArgs'
import { AUX_MODEL_SELECTORS, AUX_MODEL_SELECTORS_ACTION } from '../../../../app/actions/Setting/Pages/Bot/AuxModelSelectorsActions'
import { dep, EMPTY, html, regionId } from '../../../core'
import type { Component } from '../../../core'
import { Accordion } from '../../../UI/Accordion'
import { CheckInput } from '../../../UI/GUI/CheckInput'
import { ModelList } from '../../../UI/ModelList'

const ACCORDION_INSTANCE = 'AuxModelSelectors'

// 원본: reference/src/lib/Setting/Pages/Model/AuxModelSelectors.svelte
export const AuxModelSelectors: Component<Record<string, never>> = async (_props, ctx) => {
    return ctx.region(regionId(AUX_MODEL_SELECTORS), [dep.db, dep.local(ACCORDION)], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const field = (path: string[]) => ({ name: AUX_MODEL_SELECTORS_ACTION.setField, args: { path } })

        const forAx = await CheckInput({ check: db.seperateModelsForAxModels, name: language.seperateModelsForAxModels, bind: field(['seperateModelsForAxModels']) }, c)
        let rest = EMPTY
        if (db.seperateModelsForAxModels) {
            const doNotChange = await CheckInput({ check: db.doNotChangeSeperateModels, name: language.doNotChangeSeperateModels, bind: field(['doNotChangeSeperateModels']) }, c)
            const open = accordionLocalState(c.local, instanceKey(ACCORDION_INSTANCE)).open.get()
            let children = EMPTY
            if (open) {
                const list = (key: 'memory' | 'translate' | 'emotion' | 'otherAx') => ModelList({
                    value: db.seperateModels[key], bind: field(['seperateModels', key]), blankable: true, instance: `AuxModelSelectors/${key}`,
                }, c)
                const [memory, translate, emotion, otherAx] = await Promise.all([list('memory'), list('translate'), list('emotion'), list('otherAx')])
                children = html`<span class="text-textcolor mt-4"> Memory </span>${memory}<span class="text-textcolor mt-4"> Translations </span>${translate}<span class="text-textcolor mt-4"> Emotion </span>${emotion}<span class="text-textcolor mt-4"> OtherAx </span>${otherAx}`
            }
            const accordion = await Accordion({ name: language.axModelsDef, styled: true, instance: ACCORDION_INSTANCE, children }, c)
            rest = html`${doNotChange}${accordion}`
        }
        return html`<div class="flex items-center mt-4">${forAx}</div>${rest}`
    })
}

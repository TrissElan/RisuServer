// 원본: reference/src/lib/Others/ProTools/EasyPanel.svelte (전체, 150행)
//
// 쉬운 설정 창. 동작은 src/app/actions/Others/ProTools/EasyPanelActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 영역: 'lib/Others/ProTools/EasyPanel.svelte'. 열고 닫는 것은 App 이 easyPanelStore.open 으로 정한다(props 없음).
//
// 옮긴 방식
// - 원본 $state(selectedOption, selectedParameterOption, parameterModelSelection)은 ctx.local(easyPanelLocalState)에 둔다.
// - 원본 $derived hasEPRequirements 는 그릴 때 계산한다.
// - 원본의 {#if !hasEPRequirements} … {:else if selectedOption === 'models'} … {/if} 와, 그 아래 따로 있는 {#if selectedOption === 'parameters'} … {:else if 'customModels'} … {:else if 'settings'} 를 원본 그대로 두 덩이로 나눈다.
//   둘째 덩이는 첫째 덩이의 조건과 상관없이 그려진다.
// - ModelList 마다 instance 를 다르게 준다('EasyPanel/…'). 같은 화면의 다른 ModelList(설정 화면 등)와 영역 id 가 겹치지 않게 하려는 것이다.
// - 매개변수 모델 칸의 값은 overrides[모델]이다. 값 객체가 없으면(separateParamsValue 가 null) 칸을 그리지 않는다. 원본은 그 자리에서 깨진다(보고 참고).
// - 원본 bind 의 바깥 값(overrides, seperateParameters 의 칸)은 AllSeperateParameters 가 override 와 paramKey 로 위치를 정해 쓴다.
import { EASY_PANEL, EASY_PANEL_ACTION as A, easyPanelLocalState } from '../../../app/actions/Others/ProTools/EasyPanelActions'
import { separateParamsValue } from '../../../app/actions/Setting/Pages/Bot/separateParamsModel'
import { act, dep, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html } from '../../core'
import { AllSeperateParameters } from '../AllSeperateParameters'
import type { SeparateParametersValue } from '../../Setting/Pages/ClaudeThinkingSeparateParams'
import { CustomModelsSettings } from '../../Setting/Pages/Advanced/CustomModelsSettings'
import { Button } from '../../UI/GUI/Button'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { SegmentedControl } from '../../UI/GUI/SegmentedControl'
import { ModelList } from '../../UI/ModelList'

// 원본: reference/src/lib/Others/ProTools/EasyPanel.svelte
export const EasyPanel: Component = async (_props, ctx) => {
    return ctx.region(regionId(EASY_PANEL), [dep.db, dep.local(EASY_PANEL)], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const state = easyPanelLocalState(c.local)
        const selectedOption = state.selectedOption.get()
        const selectedParameterOption = state.selectedParameterOption.get()
        const parameterModelSelection = state.parameterModelSelection.get()

        // 원본 21-27행 ($derived hasEPRequirements)
        const hasEPRequirements = Boolean(db.seperateParametersEnabled
            && db.doNotChangeSeperateModels
            && db.seperateModels
            && db.epEnabled
            && db.disableSeperateParameterChangeOnPresetChange)

        // 원본 37-45행: 제목 줄과 닫기 단추
        const header = html`<h2 class="text-lg font-bold mb-2 flex items-center">${language.easyPanel}<div class="ml-2 bg-blue-800 p-1 rounded text-sm">Beta</div><button class="ml-auto p-1 rounded hover:bg-selected"${act({ name: A.close })}>${icon('XIcon', { size: 28, class: 'ml-auto hover:bg-selected rounded' })}</button></h2>`

        // 원본 46-55행: 갈래 단추 네 개
        const optionSegment = await SegmentedControl({
            options: [
                { label: language.model, value: 'models' },
                { label: language.parameters, value: 'parameters' },
                { label: language.customModels, value: 'customModels' },
                { label: language.settings, value: 'settings' },
            ],
            value: selectedOption,
            size: 'md',
            bind: { name: A.selectOption },
        }, c)

        // 원본 57-106행: 조건이 안 맞으면 안내와 조건 맞추기 단추, 맞으면 모델 여섯 칸
        let requirementsOrModels: Html = EMPTY
        if (!hasEPRequirements) {
            const runButton = await Button({ className: 'mt-4', onclick: { name: A.runRequirements }, children: html`${language.run}` }, c)
            requirementsOrModels = html`<div class="mt-4 p-4 bg-yellow-100 text-yellow-800 rounded">${language.epRequirementsNotMet}</div>${runButton}`
        } else if (selectedOption === 'models') {
            const cell = async (label: string, value: string, path: (string | number)[], instance: string) => html`<div class="col-span-1"><span class="text-textcolor">${label}</span>${await ModelList({
                value,
                blankable: true,
                excludesPrefix: 'plugin',
                bind: { name: A.setModel, args: { path } },
                instance,
            }, c)}</div>`
            requirementsOrModels = html`<div class="w-full grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 justify-center items-center">${await cell(language.mainModel, db.aiModel, ['aiModel'], 'EasyPanel/aiModel')}${await cell(language.submodel, db.subModel, ['subModel'], 'EasyPanel/subModel')}${await cell(language.longTermMemory, db.seperateModels.memory, ['seperateModels', 'memory'], 'EasyPanel/memory')}${await cell(language.translator, db.seperateModels.translate, ['seperateModels', 'translate'], 'EasyPanel/translate')}${await cell(language.emotionImage, db.seperateModels.emotion, ['seperateModels', 'emotion'], 'EasyPanel/emotion')}${await cell(language.others, db.seperateModels.otherAx, ['seperateModels', 'otherAx'], 'EasyPanel/otherAx')}</div>`
        }

        // 원본 107-148행: 매개변수 갈래
        let parameters: Html = EMPTY
        if (selectedOption === 'parameters') {
            if (db.seperateParametersByModel) {
                // 원본 111-119행: 모델을 고르고, 고른 모델의 칸
                const modelPick = await ModelList({
                    value: parameterModelSelection,
                    blankable: true,
                    excludesPrefix: 'plugin',
                    bind: { name: A.setParameterModel },
                    onChange: { name: A.ensureOverride },
                    instance: 'EasyPanel/parameterModel',
                }, c)
                let perModel: Html = EMPTY
                const override = parameterModelSelection !== '' ? separateParamsValue(db, { key: parameterModelSelection, override: true }) : null
                if (override) {
                    perModel = await AllSeperateParameters({
                        value: override as unknown as SeparateParametersValue,
                        withImportExport: true,
                        paramKey: parameterModelSelection,
                        override: true,
                    }, c)
                }
                parameters = html`${modelPick}${perModel}`
            } else {
                // 원본 121-141행: 보조 모델 네 칸
                const paramSegment = await SegmentedControl({
                    options: [
                        { label: language.longTermMemory, value: 'memory' },
                        { label: language.translator, value: 'translate' },
                        { label: language.emotionImage, value: 'emotion' },
                        { label: language.others, value: 'otherAx' },
                    ],
                    value: selectedParameterOption,
                    size: 'md',
                    bind: { name: A.selectParameterOption },
                }, c)
                let body: Html = EMPTY
                if (selectedParameterOption === 'memory') {
                    body = await AllSeperateParameters({ value: db.seperateParameters.memory as unknown as SeparateParametersValue, withImportExport: true, paramKey: 'memory' }, c)
                } else if (selectedParameterOption === 'translate') {
                    body = await AllSeperateParameters({ value: db.seperateParameters.translate as unknown as SeparateParametersValue, withImportExport: true, paramKey: 'translate' }, c)
                } else if (selectedParameterOption === 'emotion') {
                    body = await AllSeperateParameters({ value: db.seperateParameters.emotion as unknown as SeparateParametersValue, withImportExport: true, paramKey: 'emotion' }, c)
                } else if (selectedParameterOption === 'otherAx') {
                    body = await AllSeperateParameters({ value: db.seperateParameters.otherAx as unknown as SeparateParametersValue, withImportExport: true, paramKey: 'otherAx' }, c)
                }
                parameters = html`${paramSegment}<div class="w-full mt-4 flex flex-col">${body}</div>`
            }
        }

        // 원본 144-148행: 사용자 지정 모델, 설정 갈래. 둘째 덩이라 첫째 덩이 조건과 상관없다.
        let rest: Html = EMPTY
        if (selectedOption === 'customModels') {
            rest = await CustomModelsSettings({ noAccordion: true }, c)
        } else if (selectedOption === 'settings') {
            rest = await CheckInput({
                name: language.seperateParametersByModel,
                check: db.seperateParametersByModel,
                bind: { name: A.setParametersByModel, args: { path: ['seperateParametersByModel'] } },
            }, c)
        }

        return html`<div class="fixed z-50 w-dvw h-dvh top-0 left-0 pointer-events-none flex justify-stretch items-stretch"><div class="m-4 p-4 bg-bgcolor/80 backdrop-blur-sm rounded-lg shadow-lg pointer-events-auto flex-1 flex flex-col overflow-y-auto">${header}${optionSegment}${requirementsOrModels}${parameters}${rest}</div></div>`
    })
}

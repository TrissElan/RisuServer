// 원본: reference/src/lib/UI/ModelList.svelte
//
// 모델 고르기 단추와 고르는 창. 한 화면에 여럿일 수 있으므로 서버판은 instance(서버만 쓰는 prop)로 지역 상태와 영역을 가른다. 주지 않으면 'default'.
// 한 화면에 같은 instance 가 둘 있으면 영역 id 가 겹쳐 던진다.
// 원본과 다른 점(props)
// - value 는 값이고, 원본의 bind:value 는 동작 참조 bind 이다. 고르면 bind 가 고른 모델 id 를 입력으로 받아 부모의 변수(DB 의 모델 설정)를 고친다. onChange, onclick 도 동작 참조이다.
// - 원본이 모듈 전역으로 부르던 getModelList, getModelInfo 는 ctx.services 에서 부른다.
// - bind 를 주지 않으면 고른 값이 어디에도 가지 않는다(원본은 $bindable 이라 부모가 묶지 않아도 칸 안에 기억했다).
// 원본의 $state openOptions, showUnrec 는 지역 상태이고, Horde 목록은 Horde 칸(Accordion)이 펼쳐질 때 부르는 동작이 받아 와 지역 상태 horde 에 둔다(동작 파일 머리 주석).
// Accordion 은 칸마다 instance 를 `<이 화면의 instance>/<칸 이름>` 으로 준다(여러 모델 고르기가 한 화면에 있어도 칸이 겹치지 않게).
// 모델 목록에 hf::: 로컬 모델은 없다(AGENTS.md 제외하는 기능). 목록은 ctx.services 가 준 그대로 그린다.
import {
    MODEL_LIST, MODEL_LIST_ACTION, modelListHordeState, modelListLocalState,
} from '../../app/actions/UI/model/ModelListActions'
import { instanceKey } from '../../app/actions/UI/model/modelArgs'
import type { LLMModel } from '../../engine/llm/catalog/types'
import { act, classAttr, dep, each, EMPTY, html, icon, regionId, when } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import { Accordion } from './Accordion'
import { CheckInput } from './GUI/CheckInput'
import { argsWithout, refArg } from '../core/refArg'

export interface ModelListProps {
    value?: string
    bind?: ActRef
    onChange?: ActRef
    onclick?: ActRef
    blankable?: boolean
    excludesPrefix?: string
    noMargin?: boolean
    // 서버만 쓰는 prop
    instance?: string
}

export const ModelList: Component<ModelListProps> = async (props, ctx) => {
    const key = instanceKey(props.instance ?? 'default')
    return ctx.region(regionId(MODEL_LIST, key), [dep.local(MODEL_LIST), dep.dbField('customModels')], (c) => renderModelList(props, key, c))
}

async function renderModelList(props: ModelListProps, key: string, ctx: ViewContext): Promise<Html> {
    const { value = '', bind, onChange, onclick, blankable, excludesPrefix, noMargin } = props
    const language = ctx.language
    const state = modelListLocalState(ctx.local, key)
    // 지역 상태는 창이 닫혀 있어도 읽어 둔다(원본의 $state 는 컴포넌트가 사는 동안 남는다. 안 읽으면 그리기 구간이 끝날 때 지워진다).
    const openOptions = state.openOptions.get()
    const showUnrec = state.showUnrec.get()

    let modal: Html = EMPTY
    if (openOptions) {
        // 원본 31-34행
        const providers = ctx.services.getModelList({ recommendedOnly: !showUnrec, groupedByProvider: true })
        // 원본 25-29행 changeModel: 값 → 닫기 → onChange
        const pick = (id: string) => act({
            name: MODEL_LIST_ACTION.pick,
            args: argsWithout({ instance: key, id, bind: bind ? refArg(bind) : undefined, onChange: onChange ? refArg(onChange) : undefined }),
        })
        const modelButton = (model: LLMModel) => html`<button class="hover:bg-selected px-6 py-2 text-lg"${pick(model.id)}>${model.name}</button>`
        const close = act({ name: MODEL_LIST_ACTION.close, args: { instance: key } })
        // 원본 42-45행: e.stopPropagation(); onclick?.(e)
        const inner = onclick
            ? act({ name: MODEL_LIST_ACTION.innerClick, args: { onclick: refArg(onclick) }, stop: true })
            : act({ name: '', stop: true })

        // 원본 60-72행
        const groups = await Promise.all(providers.map(async (provider) => {
            if (provider.providerName === '@as-is') {
                return html`${each(provider.models, modelButton)}`
            }
            const children = html`${each(provider.models.filter((m) => !excludesPrefix || !m.id.startsWith(excludesPrefix)), modelButton)}`
            return Accordion({ name: provider.providerName, instance: `${key}/${provider.providerName}`, children }, ctx)
        }))

        // 원본 73-88행: Horde. 받는 중(또는 아직 시작 전)이면 Loading...
        const horde = modelListHordeState(ctx.local, key).get()
        const hordeChildren = horde.status === 'done'
            ? html`<button${pick('horde:::' + 'auto')} class="p-2 hover:text-green-500">Auto Model <br><span class="text-textcolor2 text-sm">Performace: Auto</span></button>${each(horde.models, (model) => html`<button${pick('horde:::' + model.name)} class="p-2 hover:text-green-500">${model.name.trim()} <br><span class="text-textcolor2 text-sm">Performace: ${model.performance.toFixed(1)}</span></button>`)}`
            : html`<button class="p-2">Loading...</button>`
        const hordeAccordion = await Accordion({ name: 'Horde', instance: `${key}/Horde`, children: hordeChildren, onOpen: { name: MODEL_LIST_ACTION.loadHorde, args: { instance: key } } }, ctx)

        // 원본 90-97행
        const customModels = ctx.getDatabase()?.customModels
        const customAccordion = customModels && customModels.length > 0
            ? await Accordion({
                name: language.customModels,
                instance: `${key}/customModels`,
                children: html`${each(customModels, (model) => html`<button class="hover:bg-selected px-6 py-2 text-lg"${pick(model.id)}>${model.name ?? 'Unnamed'}</button>`)}`,
            }, ctx)
            : EMPTY

        // 원본 105행
        const unrecommended = await CheckInput({
            name: language.showUnrecommended,
            grayText: true,
            check: showUnrec,
            bind: { name: MODEL_LIST_ACTION.setShowUnrec, args: { instance: key } },
        }, ctx)

        modal = html`<div class="fixed top-0 w-full h-full left-0 bg-black/50 z-50 flex justify-center items-center" role="button" tabindex="0"${close}><div class="w-96 max-w-full max-h-full overflow-y-auto overflow-x-hidden bg-bgcolor p-4 flex flex-col" role="button" tabindex="0"${inner}><div class="flex items-center gap-3 mb-4"><button class="flex items-center justify-center p-2 rounded-lg hover:bg-selected transition-colors shrink-0"${close} title="Back">${icon('ArrowLeft', { size: 20 })}</button><h1 class="font-bold text-xl flex-1">${language.model}</h1></div><div class="border-t-1 border-y-selected mb-2"></div>${groups}${hordeAccordion}${customAccordion}${when(blankable, () => html`<button class="hover:bg-selected px-6 py-2 text-lg"${pick('')}>${language.none}</button>`)}<div class="text-textcolor2 text-xs">${unrecommended}</div></div></div>`
    }

    // 원본 112-118행
    return html`${modal}<button${act({ name: MODEL_LIST_ACTION.open, args: { instance: key } })}${classAttr({
        'drop-shadow-lg p-3 flex justify-center items-center ml-2 mr-2 rounded-lg bg-darkbutton border-darkborderc border': true,
        'my-4': !noMargin,
    })}>${ctx.services.getModelInfo(value)?.fullName || language.none}</button>`
}

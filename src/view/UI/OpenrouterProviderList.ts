// 원본: reference/src/lib/UI/OpenrouterProviderList.svelte
//
// OpenRouter 공급자 고르기 단추와 고르는 창. 한 화면에 여럿일 수 있으므로 서버판은 instance(서버만 쓰는 prop)로 지역 상태와 영역을 가른다. 주지 않으면 'default'.
// 같은 instance 가 한 화면에 둘 있으면 영역 id 가 겹쳐 던진다.
// 원본과 다른 점(props)
// - value 는 값이고, 원본의 bind:value 는 동작 참조 bind 이다. 고르면 bind 가 고른 값을 입력으로 받아 부모의 변수(DB 의 openrouterProvider 목록의 한 칸)를 고친다. onChange, onclick 도 동작 참조이다.
// - bind 를 주지 않으면 고른 값이 어디에도 가지 않는다(원본은 $bindable 이라 부모가 묶지 않아도 칸 안에 기억했다).
// 원본의 $state openOptions, custom 은 지역 상태이다.
import {
    OPENROUTER_PROVIDER_LIST, OPENROUTER_PROVIDER_LIST_ACTION, openrouterProviderListLocalState,
} from '../../app/actions/UI/model/OpenrouterProviderListActions'
import { instanceKey } from '../../app/actions/UI/model/modelArgs'
import { act, dep, each, EMPTY, html, icon, regionId } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import { TextInput } from './GUI/TextInput'
import { argsWithout, refArg } from '../core/refArg'

export interface OpenrouterProviderListProps {
    value?: string
    options?: { name: string, slug: string }[]
    bind?: ActRef
    onChange?: ActRef
    onclick?: ActRef
    // 서버만 쓰는 prop
    instance?: string
}

export const OpenrouterProviderList: Component<OpenrouterProviderListProps> = async (props, ctx) => {
    const key = instanceKey(props.instance ?? 'default')
    return ctx.region(regionId(OPENROUTER_PROVIDER_LIST, key), [dep.local(OPENROUTER_PROVIDER_LIST)], (c) => renderList(props, key, c))
}

async function renderList(props: OpenrouterProviderListProps, key: string, ctx: ViewContext): Promise<Html> {
    const { value = '', options = [], bind, onChange, onclick } = props
    const language = ctx.language
    const state = openrouterProviderListLocalState(ctx.local, key)
    // 지역 상태는 창이 닫혀 있어도 읽어 둔다(원본의 $state 는 컴포넌트가 사는 동안 남는다. 안 읽으면 그리기 구간이 끝날 때 지워진다).
    const openOptions = state.openOptions.get()
    const custom = state.custom.get()

    let modal: Html = EMPTY
    if (openOptions) {
        const refs = { instance: key, bind: bind ? refArg(bind) : undefined, onChange: onChange ? refArg(onChange) : undefined }
        const close = act({ name: OPENROUTER_PROVIDER_LIST_ACTION.close, args: { instance: key } })
        // 원본 32-35행: e.stopPropagation(); onclick?.(e)
        const inner = onclick
            ? act({ name: OPENROUTER_PROVIDER_LIST_ACTION.innerClick, args: { onclick: refArg(onclick) }, stop: true })
            : act({ name: '', stop: true })
        // 원본 50행
        const customInput = await TextInput({
            value: custom,
            bind: { name: OPENROUTER_PROVIDER_LIST_ACTION.setCustom, args: { instance: key } },
            onchange: { name: OPENROUTER_PROVIDER_LIST_ACTION.changeCustom, args: argsWithout(refs) },
        }, ctx)
        modal = html`<div class="fixed top-0 w-full h-full left-0 bg-black/50 z-50 flex justify-center items-center" role="button" tabindex="0"${close}><div class="w-96 max-w-full max-h-full overflow-y-auto overflow-x-hidden bg-bgcolor p-4 flex flex-col" role="button" tabindex="0"${inner}><div class="flex items-center gap-3 mb-4"><button class="flex items-center justify-center p-2 rounded-lg hover:bg-selected transition-colors shrink-0"${close} title="Back">${icon('ArrowLeft', { size: 20 })}</button><h1 class="font-bold text-xl flex-1">${language.provider}</h1></div><div class="border-t-1 border-y-selected mb-2"></div>${customInput}${each(options, (provider) => html`<button class="hover:bg-selected px-6 py-2 text-lg"${act({ name: OPENROUTER_PROVIDER_LIST_ACTION.pick, args: argsWithout({ ...refs, slug: provider.slug }) })}>${provider.name} (${provider.slug})</button>`)}</div></div>`
    }

    // 원본 60-63행
    return html`${modal}<button${act({ name: OPENROUTER_PROVIDER_LIST_ACTION.open, args: { instance: key } })} class="mt-4 drop-shadow-lg p-3 flex justify-center items-center ml-2 mr-2 rounded-lg bg-darkbutton mb-4 border-darkborderc border">${value}</button>`
}

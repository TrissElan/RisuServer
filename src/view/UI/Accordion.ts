// 원본: reference/src/lib/UI/Accordion.svelte
//
// 원본의 open 은 칸마다 따로인 $state 라, 서버판은 칸마다 영역과 지역 상태를 가진다(영역 id 와 지역 상태의 항목 식별자가 instance).
// instance 는 서버만 쓰는 prop 이다. 주지 않으면 name 을 쓴다. 한 화면에 같은 instance 가 둘 있으면 영역 id 가 겹쳐 던진다.
// disabled 이면 원본처럼 children 만 그린다(영역 없음).
// children 은 원본의 {@render children?.()} 이고 이미 그려진 Html 이다.
// styled 이고 help 가 있으면 원본은 머리 단추 <button> 안에 도움말 <button>(Help)을 넣는다. 단추 안의 단추는 HTML 글로는 쓸 수 없어(브라우저 파서가 바깥 단추를 닫는다)
// 이때의 머리 단추는 nested('button', ...)(src/view/core/clientElements.ts)로 낸다. 브라우저 JS 가 진짜 button 으로 바꿔, 원본처럼 도움말 단추가 머리 단추 안에 놓인다.
import { ACCORDION, ACCORDION_ACTION, accordionLocalState } from '../../app/actions/UI/AccordionActions'
import { act, dep, EMPTY, html, regionId } from '../core'
import { nested } from '../core/clientElements'
import type { ActRef, Component, Html } from '../core'
import { argsWithout, refArg } from '../core/refArg'
import type { LanguageTable } from '../../shared/lang'
import { Help } from '../Others/Help'

export interface AccordionProps {
    name?: string
    styled?: boolean
    help?: keyof LanguageTable['help'] | ''
    disabled?: boolean
    children?: Html
    className?: string
    instance?: string
    // 서버만 쓰는 prop: 칸이 펼쳐질 때 부를 부모의 동작 참조(원본은 칸 안의 내용이 그려질 때 하던 일을 이것으로 받는다)
    onOpen?: ActRef
}

// 영역 id 에 쓸 수 있는 글자만 남긴다(regionId 가 % 를 @ 로 바꾸므로, encodeURIComponent 가 그대로 두는 느낌표 따옴표 괄호 별표 물결도 % 꼴로 바꾼다)
export function safeInstance(value: string): string {
    return encodeURIComponent(value).replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}

export const Accordion: Component<AccordionProps> = async (props, ctx) => {
    const { name = '', styled = false, help = '', disabled = false, children, className = '' } = props
    if (disabled) {
        return children ?? EMPTY
    }
    const instance = props.instance ?? name
    const key = safeInstance(instance)
    return ctx.region(regionId(ACCORDION, key), [dep.local(ACCORDION)], async (c) => {
        const open = accordionLocalState(c.local, key).open.get()
        const toggle = act({ name: ACCORDION_ACTION.toggle, args: argsWithout({ instance: key, onOpen: props.onOpen ? refArg(props.onOpen) : undefined }) })
        if (styled) {
            const helpHtml = help ? await Help({ key: help }, c) : EMPTY
            const headClass = `hover:bg-selected px-6 py-2 text-lg rounded-t-md border-selected border${open ? ' bg-selected' : ''}${open ? '' : ' rounded-b-md'}`
            const head = help
                ? nested('button', html`${toggle} class="${headClass}"`, html`<span class="mr-2">${name}</span> ${helpHtml}`)
                : html`<button${toggle} class="${headClass}"><span class="mr-2">${name}</span> </button>`
            return html`<div class="flex flex-col mt-2">${head}${open ? html`<div class="flex flex-col border border-selected p-2 rounded-b-md ${className}">${children}</div>` : EMPTY}</div>`
        }
        return html`<div class="flex flex-col"><button${toggle} class="hover:bg-selected px-6 py-2 text-lg${open ? ' bg-selected' : ''}">${name}</button>${open ? html`<div class="flex flex-col bg-darkbg">${children}</div>` : EMPTY}</div>`
    })
}

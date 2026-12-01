// 원본: reference/src/lib/SideBars/DropList.svelte
//
// 프롬프트 형식 순서를 위·아래로 바꾸는 목록. 원본의 list 는 $bindable 이라 컴포넌트가 그 자리에서 바꿨다.
// 서버판은 부모가 목록을 들고 있으므로, 위·아래 단추의 동작이 새 목록을 만들어 부모의 bind 동작에 넘긴다(TextInput 의 bind 와 같은 규약).
// 원본 핸들러 → 동작: 위 단추 onclick(13-28행) → moveUp, 아래 단추 onclick(29-44행) → moveDown.
import { DROP_LIST_ACTION } from '../../app/actions/SideBars/DropListActions'
import { act, each, html, icon } from '../core'
import type { ActRef, Component } from '../core'
import { refArg } from '../core/refArg'

export interface DropListProps {
    list: string[]
    // 원본의 bind:list. 새 목록(글 목록)을 입력으로 받는다.
    bind?: ActRef
}

export const DropList: Component<DropListProps> = async (props, ctx) => {
    const { list, bind } = props
    // 원본의 language.formating[n]. 목록 값은 formating 의 키이다.
    const formating = ctx.language.formating as unknown as Record<string, string | undefined>
    const move = (name: string, index: number) => act({ name, args: { index, list, bind: refArg(bind) } })
    return html`<div class="list flex flex-col rounded-md border border-selected">${each(list, (n, i) => html`<div class="w-full h-10 flex items-center"><span class="ml-2 grow">${formating[n]}</span><button class="mr-1"${move(DROP_LIST_ACTION.moveUp, i)}>${icon('ChevronUp')}</button><button class="mr-1"${move(DROP_LIST_ACTION.moveDown, i)}>${icon('ChevronDown')}</button></div>${i !== list.length - 1 ? html`<div class="border-t w-full border-selected"></div>` : ''}`)}</div>`
}

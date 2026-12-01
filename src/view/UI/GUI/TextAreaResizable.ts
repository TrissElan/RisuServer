// 원본: reference/src/lib/UI/GUI/TextAreaResizable.svelte
//
// 쓰는 방법: value 는 지금 글, bind 는 원본의 bind:value(입력할 때마다 이 동작이 새 글을 입력으로 받는다. input 이벤트이다).
// 원본의 부수 효과와 행선지
//   onMount(resize), oninput(handleInput → resize): 글 높이를 재서 style.height 를 calc(scrollHeight + 1rem) 으로 맞춘다 → 브라우저가 한다.
//     render 이벤트(그려졌을 때)와 input 이벤트에 data-client="autosize" 를 단다(input 에서는 원본처럼 scrollHeight 가 지난번과 다를 때만).
//   use:longpress={handleLongPress}: mousedown 뒤 500ms 안에 mouseup·window mousemove 가 없으면 콜백을 부른다 → longpress 이벤트에 handleLongPress 동작을 단다.
//     handleLongPress 가 없으면 원본의 기본값(아무것도 하지 않는 함수)과 같게 아무것도 달지 않는다.
// 원본과 다른 것: 서버가 그리는 textarea 에는 style 의 height 가 없다(원본은 mount 뒤 브라우저가 정한 calc(... + 1rem) 이 붙는다. 브라우저가 render 때 붙인다).
import { act, attr, html, styleAttr } from '../../core'
import type { ActRef, Component } from '../../core'

export interface TextAreaResizableProps {
    value?: string
    bind?: ActRef
    // 원본의 handleLongPress(길게 누르면 부르는 콜백).
    handleLongPress?: ActRef
}

export const TextAreaResizable: Component<TextAreaResizableProps> = async ({ value = '', bind, handleLongPress }, ctx) => {
    const db = ctx.getDatabase()
    // 원본: style:font-size="{0.875 * (DBState.db.zoomsize / 100)}rem", style:line-height="{(DBState.db.lineHeight ?? 1.25) * (DBState.db.zoomsize / 100)}rem"
    const zoom = (db?.zoomsize as number) / 100
    return html`<textarea${act({ ...(bind ?? { name: '' }), event: 'input', ...(bind ? { value: 'self' as const } : {}), client: 'autosize' })}${act({ name: '', event: 'render', client: 'autosize' })}${handleLongPress ? act({ ...handleLongPress, event: 'longpress' }) : ''} class="rounded-md p-2 text-textcolor bg-transparent resize-none overflow-y-hidden border border-darkborderc w-full message-edit-area"${styleAttr(undefined, {
        'font-size': `${0.875 * zoom}rem`,
        'line-height': `${(db?.lineHeight ?? 1.25) * zoom}rem`,
    })}>${value.startsWith('\n') ? '\n' : ''}${value}</textarea>`
}

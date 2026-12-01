// 원본: reference/src/lib/ChatScreens/Chat.svelte:1008-1034 (senderIcon 스니펫)
import { classAttr, html, icon, EMPTY } from '../../core'
import type { Html, ViewContext } from '../../core'
import type { ChatProps } from './types'

export function renderSenderIcon(props: ChatProps, ctx: ViewContext, state: { blankMessage: boolean }, opts: { rounded?: boolean, styleFix?: string } = {}): Html {
    const db = ctx.getDatabase()!
    const selected = ctx.stores.selectedCharID.get()
    const char = db.characters[selected]

    if (state.blankMessage || ctx.stores.HideIconStore.get()) return EMPTY

    const iconSize = db.iconsize * 3.5 / 100
    const defaultStyle = opts.styleFix ?? `height:${iconSize}rem;width:${iconSize}rem;min-width:${iconSize}rem`

    // 원본: 1010-1018 (놀이터 캐릭터). 원본은 class:rounded-md={options?.rounded} class:rounded-full={options?.rounded} 라
    // rounded 가 참이면 두 class 가 모두 붙고, 거짓이면 둘 다 붙지 않는다(원본의 그대로).
    if (char?.chaId === '§playground') {
        const iconName = props.name === 'assistant' ? 'BotIcon' : 'UserIcon'
        return html`<div${classAttr('shadow-lg border-textcolor2 border flex justify-center items-center text-textcolor2', { 'rounded-md': opts.rounded, 'rounded-full': opts.rounded })} style="${defaultStyle}">${icon(iconName)}</div>`
    }

    // 원본: 1020-1031 (일반 캐릭터). class:rounded-md={!options?.rounded} class:rounded-full={options?.rounded}.
    const img = typeof props.img === 'string' ? props.img : ''
    const portraitStyle = props.largePortrait && !opts.rounded
        ? `height:${iconSize / 0.75}rem;width:${iconSize}rem;min-width:${iconSize}rem`
        : defaultStyle

    return html`<div${classAttr('shadow-lg bg-textcolor2', { 'rounded-md': !opts.rounded, 'rounded-full': opts.rounded })} style="${img}${opts.styleFix ?? portraitStyle}"></div>`
}

// 원본: reference/src/lib/ChatScreens/CreatorQuote.svelte
import { act, html, icon } from '../core'
import type { ActRef, Component } from '../core'
import { MultiLangDisplay } from '../UI/GUI/MultiLangDisplay'

export interface CreatorQuoteProps {
    onRemove: ActRef
    quote: string
}

export const CreatorQuote: Component<CreatorQuoteProps> = async (props, ctx) => {
    const quote = await MultiLangDisplay({ value: props.quote, markdown: true, instance: 'creator-quote' }, ctx)
    return html`<div class="flex w-full justify-center mt-4 max-w-100vw"><div class="w-5/6 max-w-80vw bg-darkbg rounded-md p-3 text-textcolor text-sm"><h1 class="font-bold mb-2">${ctx.language.creatorNotes}<button class="float-right"${act({ ...props.onRemove })}>${icon('XIcon')}</button></h1>${quote}</div></div>`
}

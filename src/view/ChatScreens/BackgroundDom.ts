// 원본: reference/src/lib/ChatScreens/BackgroundDom.svelte
import { dep, EMPTY, raw } from '../core'
import type { Component } from '../core'
import { chatScreenServices, requireRisuChatParser } from './DefaultChat/services'

const BACKGROUND_DOM = 'lib/ChatScreens/BackgroundDom.svelte'

export const BackgroundDom: Component = async (_props, ctx) => {
    return ctx.region(BACKGROUND_DOM, [dep.db, dep.session('selIdState'), dep.session('moduleBackgroundEmbedding'), dep.session('ReloadGUIPointer')], async (c) => {
        const db = c.getDatabase()
        const selected = c.stores.selIdState.selId
        const currentChar = db?.characters?.[selected]
        const backgroundHTML = currentChar?.backgroundHTML
        const moduleHTML = c.stores.moduleBackgroundEmbedding.get()
        if ((!backgroundHTML && !moduleHTML) || selected <= -1 || !currentChar) return EMPTY
        const parsed = requireRisuChatParser(c)((backgroundHTML || '') + '\n' + (moduleHTML || ''), { chara: currentChar })
        const md = await chatScreenServices(c).parseMarkdown(parsed, currentChar, 'back')
        return raw(`<div class="absolute top-0 left-0 w-full h-full">${md}</div>`)
    })
}

// 원본: reference/src/lib/ChatScreens/Suggestion.svelte
import { SUGGESTION_ACTION as A, suggestionViewState } from '../../app/actions/ChatScreens/SuggestionActions'
import { suggestionState } from '../../app/chat'
import { act, classAttr, dep, each, icon, raw, regionId, scopeClass, when } from '../core'
import type { Component, Html } from '../core'
import { createScopedHtml } from './DefaultChat/scope'

const SCOPE = scopeClass('lib/ChatScreens/Suggestion.svelte')
const html = createScopedHtml(SCOPE)
const SUGGESTION = 'lib/ChatScreens/Suggestion.svelte'

export const Suggestion: Component = async (_props, ctx) => {
    const selected = ctx.stores.selectedCharID.get()
    const key = `${selected}:${ctx.getDatabase()?.characters[selected]?.chatPage ?? -1}`
    return ctx.region(regionId(SUGGESTION, key), [dep.local(SUGGESTION), dep.local('lib/ChatScreens/DefaultChatScreen.svelte'), dep.session('doingChat'), dep.session('selectedCharID'), dep.db], async (c) => {
        const db = c.getDatabase()!
        const char = db.characters[selected]
        const chat = char?.chats[char.chatPage]
        const state = suggestionState(c.local, { suggestMessages: chat?.suggestMessages })
        const synced = suggestionViewState(c.local, key).key.get() === key
        const suggests = (synced ? state.suggestMessages.get() : undefined) ?? chat?.suggestMessages ?? []
        const translated = synced ? state.suggestMessagesTranslated.get() : undefined
        const toggle = state.toggleTranslate.get()
        const rendered = await Promise.all(suggests.map(async (suggest, i) => {
            const text = db.translator !== '' && toggle && translated && translated.length > 0 ? translated[i] ?? suggest : suggest
            return { suggest, md: await c.services.parseMarkdown(text) }
        }))
        let body: Html = html``
        if (synced && state.progress.get()) {
            body = html`<div class="flex bg-textcolor2 p-2 rounded-lg items-center"><div class="loadmove mx-2 ${SCOPE}"></div><div>${c.language.creatingSuggestions}</div></div>`
        }
        else if (!c.stores.doingChat.get()) {
            body = html`${when(db.translator !== '', () => html`<div class="flex mr-2 mb-2"><button${classAttr('bg-textcolor2 hover:bg-darkbutton font-bold py-2 px-4 rounded-sm ' + (toggle ? 'text-green-500' : 'text-textcolor'))}${act({ name: A.toggleTranslate })}>${icon('LanguagesIcon')}</button></div>`)}<div class="flex mr-2 mb-2"><button class="bg-textcolor2 hover:bg-darkbutton font-bold py-2 px-4 rounded-sm text-textcolor"${act({ name: A.refreshSuggestions, detach: true })}>${icon('RefreshCcwIcon')}</button></div>${each(rendered, ({ suggest, md }) => html`<div class="flex mr-2 mb-2"><button class="bg-textcolor2 hover:bg-darkbutton text-textcolor font-bold py-2 px-4 rounded-sm"${act({ name: A.useSuggestion, args: suggest, detach: true })}>${raw(md)}</button><button class="bg-textcolor2 hover:bg-darkbutton text-textcolor font-bold py-2 px-4 rounded-sm ml-1"${act({ name: A.copySuggestion, args: suggest })}>${icon('CopyIcon')}</button></div>`)}`
        }
        return html`<div class="ml-4 flex flex-wrap"${act({ name: A.updateSuggestions, event: 'visible', args: { key } })}>${body}</div>`
    })
}

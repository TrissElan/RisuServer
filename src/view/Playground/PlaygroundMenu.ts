// 원본: reference/src/lib/Playground/PlaygroundMenu.svelte
//
// 다중 사용자 방 단추는 제외 기능이라 그리지 않는다.
import { PLAYGROUND_MENU, PLAYGROUND_MENU_ACTION as A, playgroundMenuLocalState } from '../../app/actions/Playground/PlaygroundMenuActions'
import { act, classAttr, dep, EMPTY, html, icon, regionId } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { PlaygroundDocs } from './PlaygroundDocs'
import { PlaygroundEmbedding } from './PlaygroundEmbedding'
import { PlaygroundImageGen } from './PlaygroundImageGen'
import { PlaygroundImageTrans } from './PlaygroundImageTrans'
import { PlaygroundInlayExplorer } from './PlaygroundInlayExplorer'
import { PlaygroundJinja } from './PlaygroundJinja'
import { PlaygroundMCP } from './PlaygroundMCP'
import { PlaygroundParser } from './PlaygroundParser'
import { PlaygroundSubtitle } from './PlaygroundSubtitle'
import { PlaygroundSyntax } from './PlaygroundSyntax'
import { PlaygroundTokenizer } from './PlaygroundTokenizer'
import { PlaygroundTranslation } from './PlaygroundTranslation'
import { ToolConversion } from './ToolConversion'

export const PlaygroundMenu: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_MENU), [dep.local(PLAYGROUND_MENU), dep.session('PlaygroundStore'), dep.session('SizeStore')], (c) => renderMenu(c))
}

async function renderMenu(ctx: ViewContext): Promise<Html> {
    const page = ctx.stores.PlaygroundStore.get()
    if (page !== 1) {
        let content: Html = EMPTY
        switch (page) {
            case 2: break
            case 3: content = await PlaygroundEmbedding({}, ctx); break
            case 4: content = await PlaygroundTokenizer({}, ctx); break
            case 5: content = await PlaygroundSyntax({}, ctx); break
            case 6: content = await PlaygroundJinja({}, ctx); break
            case 7: content = await PlaygroundImageGen({}, ctx); break
            case 8: content = await PlaygroundParser({}, ctx); break
            case 9: content = await PlaygroundSubtitle({}, ctx); break
            case 10: content = await PlaygroundImageTrans({}, ctx); break
            case 11: content = await PlaygroundTranslation({}, ctx); break
            case 12: content = await PlaygroundMCP({}, ctx); break
            case 13: content = await PlaygroundDocs({}, ctx); break
            case 14: content = await PlaygroundInlayExplorer({}, ctx); break
            case 101: content = await ToolConversion({}, ctx); break
        }
        return html`<div class="h-full w-full flex flex-col overflow-y-auto items-center">${ctx.stores.SizeStore.get().w < 1024 ? html`<div class="mt-14"></div>` : ''}<div class="w-full max-w-4xl flex flex-col p-2"><div class="flex items-center mt-4"><button class="mr-2 text-textcolor2 hover:text-green-500"${act({ name: A.setPage, args: { page: 1 } })}>${icon('ArrowLeft')}</button></div>${content}</div></div>`
    }

    const language = ctx.language
    const touch = playgroundMenuLocalState(ctx.local).easterEggTouch.get()
    const menuButton = (page: number, label: Html, wide = false) => html`<button${classAttr('bg-darkbg rounded-md p-6 flex flex-col transition-shadow hover:ring-1', { 'md:col-span-2': wide })}${act({ name: A.setPage, args: { page } })}><h1 class="text-2xl font-bold text-start">${label}</h1></button>`
    return html`<div class="h-full w-full flex flex-col overflow-y-auto items-center"><h2 class="text-4xl text-textcolor my-6 font-black relative">${language.playground.playground}</h2><div class="grid grid-cols-1 gap-4 md:grid-cols-2 w-full max-w-4xl p-2"><button class="bg-darkbg rounded-md p-6 flex flex-col transition-shadow hover:ring-1 md:col-span-2"${act({ name: A.playgroundChat })}><h1 class="text-2xl font-bold text-start">${language.Chat}</h1></button>${menuButton(13, html`CBS Doc`)}${menuButton(3, html`${language.embedding}`)}${menuButton(4, html`${language.tokenizer}`)}${menuButton(5, html`${language.syntax}`)}${menuButton(6, html`Jinja`)}${menuButton(7, html`${language.imageGeneration}`)}${menuButton(8, html`Parser`)}${menuButton(9, html`${language.subtitles}`)}${menuButton(10, html`${language.imageTranslation}`)}${menuButton(11, html`${language.translator}`)}${menuButton(12, html`MCP`)}${menuButton(14, html`${language.playground.inlayExplorer}`)}${menuButton(101, html`${language.promptConvertion}`)}<button class="bg-darkbg rounded-md p-6 flex flex-col transition-shadow hover:ring-1"${act({ name: A.easterEgg })}><h1 class="text-2xl font-bold text-start">${touch <= 10 ? html`🤗 Coming soon` : touch <= 30 ? html`🤗 Still coming soon` : touch <= 50 ? html`😇 Really soon` : ''}</h1></button></div></div>`
}

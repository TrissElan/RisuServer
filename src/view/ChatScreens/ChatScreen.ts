// 원본: reference/src/lib/ChatScreens/ChatScreen.svelte
import { CHAT_SCREEN, CHAT_SCREEN_ACTION as A, chatScreenState } from '../../app/actions/ChatScreens/ChatScreenActions'
import { getCustomBackground } from '../../domain/emotionImages'
import { classAttr, dep, EMPTY, html, scopeClass, styleAttr, when } from '../core'
import type { ActRef, Component } from '../core'
import { ChatList } from '../Others/ChatList'
import { ModuleChatMenu } from '../Setting/Pages/Module/ModuleChatMenu'
import { SideBarArrow } from '../UI/GUI/SideBarArrow'
import { BackgroundDom } from './BackgroundDom'
import { DefaultChatScreen } from './DefaultChatScreen'
import type { DefaultChatScreenProps } from './DefaultChatScreen'
import { currentEmotion } from './DefaultChat/services'
import { ResizeBox } from './ResizeBox'
import { TransitionImage } from './TransitionImage'

const SCOPE = scopeClass(CHAT_SCREEN)
const WALLPAPER = 'background: url(/bg.webp)'

export interface ChatScreenProps {
    // 시험에서 ChatList 와 DefaultChatScreen 의 자식을 바꿔 끼우는 자리.
    chatList?: Component<{ close: ActRef }>
    defaultChatParts?: Partial<DefaultChatScreenProps>
}

// 원본: ChatScreen.svelte:82-83 (<ChatList close={() => {openChatList = false}}/>). close 동작 참조는 부모가 넘긴다.
const defaultChatList: Component<{ close: ActRef }> = ChatList

export const ChatScreen: Component<ChatScreenProps> = async (props, ctx) => {
    return ctx.region(CHAT_SCREEN, [dep.local(CHAT_SCREEN), dep.db, dep.session('selectedCharID'), dep.session('CharEmotion')], async (c) => {
        const db = c.getDatabase()!
        const selected = c.stores.selectedCharID.get()
        const current = db.characters[selected]
        const bgImg = await getCustomBackground(db.customBackground, async (loc, type) => (await c.services.getCharImage(loc, type)) ?? '')
        const externalStyles = ('background: ' + (db.textScreenColor ? db.textScreenColor + '80' : 'rgba(0,0,0,0.8)') + ';\n')
            + (db.textBorder ? 'text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000;' : '')
            + (db.textScreenRounded ? 'border-radius: 2rem; padding: 1rem;' : '')
            + (db.textScreenBorder ? `border: 0.3rem solid ${db.textScreenBorder};` : '')
        const state = chatScreenState(c.local)
        const side = await SideBarArrow({}, c)
        const background = await BackgroundDom({}, c)
        const chatProps: DefaultChatScreenProps = {
            ...props.defaultChatParts,
            openChatList: { name: A.setOpenChatList },
            openModuleList: { name: A.setOpenModuleList },
        }
        let body
        if (db.theme === 'waifu') {
            const emotion = selected >= 0 && current?.viewScreen !== 'none'
                ? await TransitionImage({ classType: 'waifu', src: await currentEmotion(c, 'plain'), instance: 'waifu' }, c)
                : EMPTY
            body = html`<div class="grow h-full flex justify-center relative"${styleAttr(bgImg.length < 4 ? WALLPAPER : bgImg)}>${side}${background}${
                selected >= 0 && current?.viewScreen !== 'none'
                    ? html`<div class="h-full mr-10 flex justify-end halfw ${SCOPE}"${styleAttr('', { width: `${42 * (db.waifuWidth2 / 100)}rem` })}>${emotion}</div>`
                    : EMPTY
            }<div${classAttr(`h-full w-2xl ${SCOPE}`, { halfwp: selected >= 0 && current?.viewScreen !== 'none' })}${styleAttr('', { width: `${42 * (db.waifuWidth / 100)}rem` })}>${await DefaultChatScreen({ ...chatProps, customStyle: `${externalStyles}backdrop-filter: blur(4px);` }, c)}</div></div>`
        }
        else if (db.theme === 'waifuMobile') {
            const showEmotion = selected >= 0 && current?.viewScreen !== 'none'
            body = html`<div class="grow h-full relative"${styleAttr(bgImg.length < 4 ? WALLPAPER : bgImg)}>${side}${background}<div${classAttr(`w-full absolute z-10 bottom-0 left-0 ${SCOPE}`, { per33: showEmotion, 'h-full': !showEmotion })}>${await DefaultChatScreen({ ...chatProps, customStyle: `${externalStyles}backdrop-filter: blur(4px);` }, c)}</div>${
                showEmotion ? html`<div class="h-full w-full absolute bottom-0 left-0 max-w-full">${await TransitionImage({ classType: 'mobile', src: await currentEmotion(c, 'plain'), instance: 'mobile' }, c)}</div>` : EMPTY
            }</div>`
        }
        else {
            body = html`<div class="grow h-full min-w-0 relative justify-center flex">${side}${background}<div${classAttr('h-full w-full', { 'max-w-6xl': db.classicMaxWidth })}${styleAttr(bgImg)}>${
                selected >= 0 && current?.viewScreen !== 'none' && (current?.type === 'group' || !current?.inlayViewScreen) ? await ResizeBox({}, c) : EMPTY
            }${await DefaultChatScreen({ ...chatProps, customStyle: bgImg.length > 2 ? externalStyles : '' }, c)}</div></div>`
        }
        const overlay = state.openChatList.get()
            ? await (props.chatList ?? defaultChatList)({ close: { name: A.closeChatList } }, c)
            : state.openModuleList.get()
                ? await ModuleChatMenu({ close: { name: A.closeModuleList } }, c)
                : EMPTY
        return html`${body}${overlay}`
    })
}

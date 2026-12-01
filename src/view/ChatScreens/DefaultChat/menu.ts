import { DEFAULT_CHAT_ACTION as A } from '../../../app/actions/ChatScreens/DefaultChatScreenActions'
import { defaultChatScreenState } from '../../../app/chat'
import type { ActionValue } from '../../../app/session/actions'
import type { character, groupChat } from '../../../domain/character'
import { getActiveOnboarding } from '../../../domain/onboardingModel'
import { act, classAttr, each, EMPTY, icon, scopeClass, when } from '../../core'
import type { Html, ViewContext } from '../../core'
import { refArg } from '../../core/refArg'
import type { DefaultChatScreenProps } from './types'
import { createScopedHtml } from './scope'

const SCOPE = scopeClass('lib/ChatScreens/DefaultChatScreen.svelte')
const html = createScopedHtml(SCOPE)

function row(action: string, content: Html, options: { className?: string, detach?: boolean, args?: ActionValue } = {}): Html {
    return html`<div${classAttr(`flex items-center cursor-pointer ${options.className ?? 'hover:text-green-500 transition-colors'}`)}${act({ name: action, args: options.args, detach: options.detach })}>${content}</div>`
}

export async function renderChatMenu(ctx: ViewContext, currentCharacter: character | groupChat, props: DefaultChatScreenProps): Promise<Html> {
    const db = ctx.getDatabase()!
    const state = defaultChatScreenState(ctx.local, db)
    if (!state.openMenu.get()) return EMPTY
    const messages = currentCharacter.chats[currentCharacter.chatPage].message
    const continueDisabled = messages.length < 2 || messages[messages.length - 1].role !== 'char'
    const pluginIcon = props.pluginIcon!
    const pluginMenus = await Promise.all(ctx.stores.additionalChatMenu.map(async (menu, index) => ({ menu, index, ico: await pluginIcon(menu, ctx) })))
    const continueRow = html`<div${classAttr(`flex items-center cursor-pointer hover:text-green-500 transition-colors ${SCOPE}`, { 'text-textcolor2': continueDisabled })}${act({ name: A.sendContinue, detach: true })}>${icon('StepForwardIcon')}<span class="ml-2">${ctx.language.continueResponse}</span></div>`
    return html`<div class="${db.fixedChatTextarea ? 'fixed' : 'absolute'} right-2 bottom-16 p-5 bg-darkbg flex flex-col gap-3 text-textcolor rounded-md"${act({ name: '', stop: true })}>${
        when(currentCharacter.type === 'group', () => row(A.runAutoMode, html`${icon('DicesIcon')}<span class="ml-2">${ctx.language.autoMode}</span>`, { detach: true }))
    }${
        when(currentCharacter.ttsMode === 'webspeech' || currentCharacter.ttsMode === 'elevenlab', () => row(A.stopTTS, html`${icon('MicOffIcon')}<span class="ml-2">${ctx.language.ttsStop}</span>`))
    }${continueRow}${
        when(db.showMenuChatList, () => row(A.openChatList, html`${icon('DatabaseIcon')}<span class="ml-2">${ctx.language.chatList}</span>`, { args: { ref: refArg(props.openChatList) } }))
    }${
        when(db.enableRisuaiProTools, () => row(A.toggleEasyPanel, html`${icon('SparkleIcon')}<span class="ml-2">${ctx.language.easyPanel}</span>`))
    }${each(pluginMenus, ({ menu, index, ico }) => row(A.pluginMenu, html`${ico}<span class="ml-2">${menu.name}</span>`, { args: { index } }))}${
        html`<a href="/chat/${encodeURIComponent(currentCharacter.chaId)}/memory" data-nav class="flex items-center cursor-pointer hover:text-green-500 transition-colors">${icon('BrainIcon')}<span class="ml-2">하이파V3 메모리 요약</span></a>`
    }${
        when(db.translator !== '', () => row(A.toggleAutoTranslateInput, html`${icon('GlobeIcon')}<span class="ml-2">${ctx.language.autoTranslateInput}</span>`, { className: db.useAutoTranslateInput ? 'text-green-500' : 'lg:hover:text-green-500' }))
    }${row(A.screenShot, html`${icon('CameraIcon')}<span class="ml-2">${ctx.language.screenshot}</span>`, { detach: true })}${row(A.postFileFromMenu, html`${icon('ImagePlusIcon')}<span class="ml-2">${ctx.language.postFile}</span>`)}${row(A.toggleAutoSuggestions, html`${icon('ReplyIcon')}<span class="ml-2">${ctx.language.autoSuggest}</span>`, { className: db.useAutoSuggestions ? 'text-green-500' : 'lg:hover:text-green-500' })}${row(A.openModuleList, html`${icon('PackageIcon')}<span class="ml-2">${ctx.language.modules}</span>`, { args: { ref: refArg(props.openModuleList) } })}${
        when(getActiveOnboarding(currentCharacter), () => row(A.openOnboarding, html`${icon('CompassIcon')}<span class="ml-2">${ctx.language.onboarding}</span>`, { args: { closeMenu: true } }))
    }${
        // 메시지 우하단의 재생성 단추와 같은 동작이다(후보 이동 없이 새 응답을 만든다. AGENTS.md 바꾸는 기능 > 재생성과 응답 후보 이동).
        when(db.sideMenuRerollButton, () => row(A.regenerate,html`${icon('RefreshCcwIcon')}<span class="ml-2">${ctx.language.reroll}</span>`, { detach: true }))
    }</div>`
}

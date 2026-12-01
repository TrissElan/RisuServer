// 원본: reference/src/lib/Others/WelcomeRisu.svelte (533줄: 스크립트 1-297행, 마크업 299-445행, 스니펫 447-473행, CSS 475-533행)
// 처음 설정 화면(언어 → 이름 → 안내 → 제공자 → API 키 → 채팅 언어 → 기억 방식 → 완료).
//
// 화면은 지역 상태(step, history, provider, input, chatLang, chatMemorySelection, moreBelow, autoLangDone)를 읽어 그린다.
// 상태를 바꾸는 일은 모두 동작이다(src/app/actions/Others/WelcomeRisuActions.ts). 원본 핸들러마다 data-act 를 단다.
//
// 범위 class: 원본 svelte 컴파일 결과(node tools/gen-component-css.mjs --show lib/Others/WelcomeRisu.svelte)는 이 컴포넌트 템플릿의 모든 요소에
// svelte-17vjzic 을 단다(안내 글의 {@html} 안은 예외). 그래서 아래의 모든 요소에 C() 로 범위 class 를 붙인다.
//
// 원본에서 브라우저에서만 되던 것 → 여기
//   bind:value 입력칸                       → data-act-input(setInput, data-val="self"). 값은 지역 상태 input 으로 그린다.
//   onkeydown Enter                        → data-act-keydown(send), data-key="Enter", data-fields="isComposing", data-val-keydown="self"
//   trackOverflow(ResizeObserver, scroll)  → 스크롤 영역에 elresize 와 scroll 을 단다(measure self). 서버가 moreBelow 를 정한다.
//   MediaQuery 'max-height: 32rem'         → ClientInfo.screenHeight 가 512 이하인지로 정한다(rem 을 16px 로 본다. 추정).
//   scroll-hint 단추 scrollDown            → data-client="scroll-to"(by, top = 0.7 clientHeight, 대상은 스크롤 영역의 동작 속성으로 찾는다)
//   마크다운 링크 onMarkdownClick          → 각 링크에 data-client="open-url"(WelcomeRisu/guide.ts)
//   transition:fly, in:fly, fade           → 옮기지 않는다(움직이는 효과. 정적 요소 구조만 옮긴다).
//   생성 때 navigator.language 블록         → 처음 step 은 지역 상태의 처음 값으로 정한다(welcomeLocalState). 바꾸는 일은 autoLanguage 동작이
//                                             루트 요소의 elresize(처음 지켜보기)로 한 번 한다.
//
// 제외하는 기능: 자동 번역 선택(원본 step 5 의 두 번째 선택, chatLang = 1)은 그리지 않는다(AGENTS.md '제외하는 기능 > 자동 번역').
//   그 선택이 있던 자리에 다른 선택이 올라오지 않는다. 나머지 두 선택(chatLang 0, 2)만 그린다.
import { acts, act, attr, av, dep, html, icon, raw, scopeClass, each } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { WELCOME_LANGUAGE_CODES, WELCOME_RISU, WELCOME_RISU_ACTION, welcomeLocalState } from '../../app/actions/Others/WelcomeRisuActions'
import { renderWelcomeBackground } from './WelcomeBackground'
import { renderGuideMarkdown } from './WelcomeRisu/guide'

const SCOPE = scopeClass('lib/Others/WelcomeRisu.svelte')

// 원본의 요소 class 글 뒤에 범위 class 를 붙인다(원본 svelte 의 순서: 글, 해시).
function C(classes: string): string {
    return classes === '' ? SCOPE : `${classes} ${SCOPE}`
}

// 원본 import Airisu from '../../etc/Airisu.webp'. 서버가 내려 주는 주소. 이 파일을 resources/public 에 복사하는 일은 남은 일이다.
const AIRISU_SRC = '/Airisu.webp'

// 원본 shortScreen: new MediaQuery('max-height: 32rem'). rem 을 16px 로 보고 512px 이하이면 짧은 화면이다(추정).
const SHORT_SCREEN_HEIGHT = 512

// 원본 languages (24-32행)
const LANGUAGES: { code: (typeof WELCOME_LANGUAGE_CODES)[number], label: string }[] = [
    { code: 'de', label: 'Deutsch' },
    { code: 'en', label: 'English' },
    { code: 'es', label: 'Español' },
    { code: 'ko', label: '한국어' },
    { code: 'cn', label: '中文' },
    { code: 'zh-Hant', label: '中文(繁體)' },
    { code: 'vi', label: 'Tiếng Việt' },
]

// 원본 stepOrder (35행)
const STEP_ORDER = [0, 1, 2, 3, 4, 5, 6, 10]

const INPUT_CLASS = 'w-full rounded-2xl bg-bgcolor px-5 py-4 text-center text-lg text-textcolor outline-hidden ring-textcolor/40 transition-shadow placeholder:text-textcolor2/50 focus:ring-2'

// 스크롤 영역의 동작 속성 선택자(scroll-hint 가 이 영역을 스크롤하려고 찾는다)
const SCROLL_AREA_SELECTOR = `[data-act-scroll="${WELCOME_RISU_ACTION.measureOverflow}"]`

export const WelcomeRisu: Component = async (_props, ctx) => {
    return ctx.region(WELCOME_RISU, [dep.db, dep.clientInfo, dep.local(WELCOME_RISU)], (c) => renderWelcomeRisu(c))
}

// 원본 title(126-137행)
function titleOf(L: ViewContext['language'], step: number): string {
    switch (step) {
        case 0: return 'Choose your language'
        case 1: return L.setup.welcomeTitleName
        case 2: return L.setup.welcomeTitleGuide
        case 3: return L.setup.welcomeTitleProvider
        case 4: return L.setup.welcomeTitleApiKey
        case 5: return L.setup.welcomeTitleChatLang
        case 6: return L.setup.welcomeTitleMemory
        default: return L.setup.welcomeTitleDone
    }
}

// 원본 speech(140-157행)
function speechOf(L: ViewContext['language'], step: number, provider: string, username: string): string {
    switch (step) {
        case 0: return 'Hello! 안녕하세요! 你好! Xin chào! Hallo! ¡Hola!'
        case 1: return L.setup.welcome
        case 2: return L.setup.setupLaterMessage.replace('{username}', username)
        case 3: return L.setup.welcome2.replace('{username}', username)
        case 4: {
            if (provider === 'claude') {
                return L.setup.setupClaude
            }
            const guide = provider === 'openai' ? L.setup.setupOpenAI : L.setup.setupOpenRouter
            return guide.split('\n')[0].trim()
        }
        case 5: return L.setup.chooseChatType
        case 6: return L.setup.chooseCheapOrMemory
        default: return L.setup.allDone
    }
}

// 원본 apiKeyGuide(159-169행)
function apiKeyGuide(L: ViewContext['language'], provider: string): string[] {
    if (provider === 'claude') {
        return L.setup.setupClaudeSteps.map((text, i) =>
            `![](/welcome/claude/ant_${i}.webp)\n\n${i === 0 ? 'https://console.anthropic.com/login?returnTo=%2F%3F\n\n' : ''}` + text,
        )
    }
    const guide = provider === 'openai' ? L.setup.setupOpenAI : L.setup.setupOpenRouter
    return [guide.split('\n').slice(1).map((line) => line.trim()).join('\n')]
}

// 원본 textInput 스니펫(456-473행): 입력칸 다음에 계속 단추
function textInput(type: string, placeholder: string, focus: boolean, input: string, continueLabel: string): Html {
    const field = html`<input class="${C(INPUT_CLASS)}"${attr('value', input)}${attr('autofocus', focus, true)}${attr('type', type)}${attr('placeholder', placeholder)}${acts(
        { name: WELCOME_RISU_ACTION.send, event: 'keydown', keys: ['Enter'], value: 'self', fields: ['isComposing'] },
        { name: WELCOME_RISU_ACTION.setInput, event: 'input', value: 'self' },
    )} />`
    const button = html`<button class="${C('mt-3 w-full rounded-2xl bg-textcolor py-4 font-semibold text-bgcolor transition-opacity hover:opacity-90 disabled:opacity-30')}"${attr('disabled', input.length === 0, true)}${act({ name: WELCOME_RISU_ACTION.send })}>${continueLabel}</button>`
    // 원본 스니펫은 입력칸 뒤에 줄바꿈이 있어 두 요소 사이에 공백 글이 남는다(플렉스 상자 밖에서는 보인다)
    return html`${field} ${button}`
}

// 원본 option 스니펫(447-454행)
function option(title: string, desc: string, primary: boolean, click: Html): Html {
    const cls = `flex flex-col items-center rounded-2xl px-5 py-4 text-center transition-all hover:shadow-lg ${primary ? 'bg-textcolor text-bgcolor hover:opacity-90' : 'bg-bgcolor hover:bg-selected'}`
    const descCls = `mt-1 text-xs leading-relaxed ${primary ? 'opacity-70' : 'text-textcolor2'}`
    return html`<button class="${C(cls)}"${click}><span class="${C('font-semibold')}">${title}</span>${desc ? html`<span class="${C(descCls)}">${desc}</span>` : ''}</button>`
}

function choose(name: string, args: Record<string, string | number>): Html {
    return act({ name, args })
}

// 원본 단계마다의 내용(339-418행)
function stepBody(ctx: ViewContext, step: number, provider: string, input: string, shortScreen: boolean, username: string): Html {
    const L = ctx.language
    const S = WELCOME_RISU_ACTION
    switch (step) {
        case 0:
            return html`<div class="${C('grid grid-cols-2 gap-2')}">${each(LANGUAGES, (lang) => html`<button class="${C('rounded-2xl bg-bgcolor px-4 py-3.5 font-medium transition-colors hover:bg-selected')}"${choose(S.selectLanguage, { code: lang.code })}>${lang.label}</button>`)}</div>`
        case 1:
            return textInput('text', username || 'Name', true, input, L.setup.welcomeContinue)
        case 2:
            return html`${option(L.setup.setupMessageOption1, L.setup.setupMessageOption1Desc, true, choose(S.chooseSetupMessage, { option: 1 }))}${option(L.setup.setupMessageOption2, '', false, choose(S.chooseSetupMessage, { option: 2 }))}`
        case 3:
            return html`${option('Claude', L.setup.claudeDesc, true, choose(S.chooseProvider, { provider: 'claude' }))}${option('OpenAI', L.setup.openAIDesc, false, choose(S.chooseProvider, { provider: 'openai' }))}${option('OpenRouter', L.setup.openRouterProvider, false, choose(S.chooseProvider, { provider: 'openrouter' }))}${option('Horde', L.setup.hordeProvider, false, choose(S.chooseProvider, { provider: 'horde' }))}`
        case 4: {
            const items = apiKeyGuide(L, provider)
            const guide = html`<ol class="${C('guide flex flex-col gap-3')}">${each(items, (item) => html`<li class="${C('rounded-2xl bg-bgcolor p-4 text-sm leading-relaxed')}">${raw(renderGuideMarkdown(item))}</li>`)}</ol>`
            return shortScreen
                ? html`${guide}<div class="${C('pt-3')}">${textInput('password', 'sk-...', false, input, L.setup.welcomeContinue)}</div>`
                : guide
        }
        case 5:
            // 원본의 두 번째 선택(chatLang 1, 자동 번역)은 그리지 않는다(위 주석).
            return html`${option(L.setup.chooseChatTypeOption1, L.setup.chooseChatTypeOption1Desc, false, choose(S.chooseChatLang, { value: 0 }))}${option(L.setup.chooseChatTypeOption3, L.setup.chooseChatTypeOption3Desc, false, choose(S.chooseChatLang, { value: 2 }))}`
        case 6:
            return html`${option(L.setup.chooseCheapOrMemoryOption3, L.setup.chooseCheapOrMemoryOption3Desc, true, choose(S.chooseMemory, { memory: 2 }))}${option(L.setup.chooseCheapOrMemoryOption1, L.setup.chooseCheapOrMemoryOption1Desc, false, choose(S.chooseMemory, { memory: 0 }))}${option(L.setup.chooseCheapOrMemoryOption2, L.setup.chooseCheapOrMemoryOption2Desc, false, choose(S.chooseMemory, { memory: 1 }))}${option(L.setup.chooseCheapOrMemoryOption4, L.setup.chooseCheapOrMemoryOption4Desc, false, choose(S.chooseMemory, { memory: 3 }))}`
        default:
            return html`<div class="${C('flex justify-center py-6')}"><div class="${C('h-8 w-8 animate-spin rounded-full border-2 border-textcolor/20 border-t-textcolor')}"></div></div>`
    }
}

// 원본 상단 줄(299-311행): 배경, 비네트, 그림자, 에이리수
function backdrop(): Html {
    return html`${renderWelcomeBackground()}<div class="${C('vignette pointer-events-none absolute inset-0')}"></div><div class="${C('pointer-events-none absolute inset-0 bg-linear-to-t from-black/60 via-black/10 to-black/20 lg:bg-linear-to-r lg:from-black/40 lg:via-transparent lg:to-transparent')}"></div><img src="${av(AIRISU_SRC)}" alt="" class="${C('airisu pointer-events-none absolute bottom-0 right-[6%] hidden h-[44%] max-h-[22rem] w-auto lg:block')}" draggable="false">`
}

function header(): Html {
    return html`<header class="${C('relative z-20 flex shrink-0 items-center p-[clamp(1rem,2.4vmin,1.75rem)]')}"><div class="${C('rounded-[clamp(1rem,2.4vmin,1.5rem)] bg-darkbg/85 px-[clamp(1rem,2.2vmin,1.5rem)] py-[clamp(0.625rem,1.6vmin,1rem)] shadow-xl backdrop-blur')}"><img src="/logo_typo_trans.png" alt="Risuai" class="${C('h-[clamp(1.5rem,5.5vmin,3.25rem)] w-auto')}"></div></header>`
}

async function renderWelcomeRisu(ctx: ViewContext): Promise<Html> {
    const L = ctx.language
    const S = WELCOME_RISU_ACTION
    const db = ctx.getDatabase()
    const s = welcomeLocalState(ctx.local, ctx.clientInfo.language)
    const step = s.step.get()
    const provider = s.provider.get()
    const input = s.input.get()
    const moreBelow = s.moreBelow.get()
    const shortScreen = ctx.clientInfo.screenHeight <= SHORT_SCREEN_HEIGHT
    const username = db?.username ?? ''
    const canGoBack = step !== 0 && step !== 10

    const progress = STEP_ORDER.map((st) => {
        const cls = st === step
            ? 'w-5 bg-textcolor'
            : STEP_ORDER.indexOf(st) < STEP_ORDER.indexOf(step) ? 'w-1.5 bg-textcolor/60' : 'w-1.5 bg-textcolor/15'
        return html`<span class="${C(`h-1.5 rounded-full transition-all duration-300 ${cls}`)}"></span>`
    })

    const nav = html`<div class="${C('flex items-center justify-between px-7 pt-6')}"><button class="${C('-ml-2 flex h-9 w-9 items-center justify-center rounded-full text-textcolor2 transition-colors hover:bg-textcolor/10 hover:text-textcolor disabled:invisible')}"${attr('disabled', !canGoBack, true)}${act({ name: S.goBack })}${attr('aria-label', L.goback)}>${icon('ArrowLeft', { size: 20 })}</button><div class="${C('flex items-center gap-1.5')}">${progress}</div><div class="${C('w-9')}"></div></div>`

    // 원본 스크롤 영역(332행). 크기와 스크롤 위치를 서버로 보내 moreBelow 를 정한다(원본 trackOverflow).
    const scrollArea = html`<div class="${C('flex min-h-0 flex-1 flex-col overflow-y-auto px-7 pb-7 pt-4')}"${acts(
        { name: S.measureOverflow, event: 'elresize', measure: ['self'] },
        { name: S.measureOverflow, event: 'scroll', measure: ['self'] },
    )}><h1 class="${C('text-center text-3xl font-bold leading-tight tracking-tight lg:text-[clamp(1.875rem,3.6vmin,2.75rem)]')}">${titleOf(L, step)}</h1><div class="${C('mt-3 flex items-start justify-center gap-2 text-center text-textcolor2 lg:mt-4 lg:text-[clamp(1rem,1.9vmin,1.375rem)] lg:leading-relaxed')}"><span class="${C('')}">${speechOf(L, step, provider, username)}</span></div><div class="${C('mt-7 flex flex-col gap-3')}">${stepBody(ctx, step, provider, input, shortScreen, username)}</div>${step !== 4 && step !== 10 ? html`<p class="${C('mt-auto pt-6 text-center text-xs text-textcolor2')}">${step === 0 ? 'You can change it later in settings.' : L.setup.welcomeChangeLater}</p>` : ''}</div>`

    const scrollHint = moreBelow
        ? html`<div class="${C(`pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-linear-to-t from-darkbg via-darkbg/80 to-transparent pb-3 ${step === 4 && !shortScreen ? '' : 'lg:rounded-b-[2rem]'}`)}"><button class="${C('scroll-hint pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full bg-bgcolor text-textcolor2 shadow-lg transition-colors hover:bg-selected hover:text-textcolor')}" tabindex="-1" aria-hidden="true"${act({
            name: '',
            client: 'scroll-to',
            clientArg: JSON.stringify({ target: SCROLL_AREA_SELECTOR, top: { client: 0.7 }, by: true, behavior: 'smooth' }),
        })}>${icon('ChevronDown', { size: 20 })}</button></div>`
        : ''

    const bottomInput = step === 4 && !shortScreen
        ? html`<div class="${C('shrink-0 rounded-b-[2rem] px-7 pb-7 pt-4 shadow-[0_-12px_24px_-12px_rgb(0_0_0/0.4)]')}">${textInput('password', 'sk-...', true, input, L.setup.welcomeContinue)}</div>`
        : ''

    // 원본 {#key step} 안의 줄(330-440행)
    const modal = html`<div class="${C('relative z-10 flex max-h-[78%] w-full flex-col rounded-t-[2rem] bg-darkbg shadow-2xl lg:absolute lg:left-1/4 lg:top-1/2 lg:h-[clamp(30rem,62%,40rem)] lg:max-h-[calc(100%-2.5rem)] lg:w-[clamp(26rem,32vw,36rem)] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[2rem]')}"><img src="${av(AIRISU_SRC)}" alt="" class="${C('airisu pointer-events-none absolute bottom-full right-4 -mb-3 h-44 w-auto lg:hidden')}" draggable="false">${nav}<div class="${C('flex min-h-0 flex-1 flex-col')}"><div class="${C('relative flex min-h-0 flex-1 flex-col')}">${scrollArea}${scrollHint}</div>${bottomInput}</div></div>`

    return html`<div class="${C('relative h-full w-full overflow-hidden bg-bgcolor text-textcolor sm:p-3 lg:p-4')}"${act({ name: S.autoLanguage, event: 'elresize' })}><div class="${C('relative flex h-full w-full flex-col overflow-hidden sm:rounded-[2rem]')}">${backdrop()}${header()}<main class="${C('relative z-10 flex min-h-0 flex-1 items-end')}">${modal}</main></div></div>`
}

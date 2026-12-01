// 원본: reference/src/lib/Others/AlertComp.svelte (1148줄 전체)
//
// alertStore.type 마다의 화면(24가지 전부). 원본 줄 범위와 이 파일의 함수는 아래와 같다.
//   error, ask, pluginconfirm, selectChar, input  제목(h2)은 192-202행. 아래 본문·단추는 종류별
//   none                       그리지 않는다(App 이 type !== 'none' 일 때만 부른다)
//   error                      본문 span + 자세히 보기(259-287행) + OK 단추(352행)
//   normal, wait, wait2, progress(+진행 막대 289-296행), login(본문만)   본문 span (253-257행). normal·error·markdown 은 OK 단추
//   markdown                   203-210행 + OK
//   tos                        211-234행 + (legalConfigured 일 때) Accept / Do not Accept (313-327행)
//   pluginconfirm              235-252행 + YES/NO
//   ask                        본문 span + YES/NO (298-312행)
//   select                     328-351행
//   input                      359-377행
//   selectChar                 383-409행
//   requestdata                410-550행
//   hypaV2                     551-585행
//   addchar                    586-662행
//   chatOptions                663-719행
//   cardexport                 724-804행
//   toast                      806-814행
//   selectModule               815-821행 (ModuleChatMenu 를 그린다)
//   pukmakkurit                822-831행
//   branches                   832-903행
//   requestlogs                904-1045행
// 제외: login 의 iframe(378-382행)과 svelte:window onmessage(178-187행)는 Risu 계정 동기화(AGENTS.md 제외 기능)라 옮기지 않았다.
// <style>(1048-1147행)은 CSS 의 일이다. client/styles.css 가 싣는다(.plugin-confirm-content 등).
// 원본의 `onclick={close}`(cardexport 바깥 배경, 726행)는 svelte 템플릿에서 전역 window.close 를 가리킨다. 같은 동작을 data-client="window-close" 로 둔다.
import hljs from 'highlight.js/lib/core'
import json from 'highlight.js/lib/languages/json'
import {
    ALERT_ACTION, ALERT_COMP, alertLocalState,
} from '../../app/session/alertCompActions'
import { TOS2_GRACE_END } from '../../app/session/userDialog'
import { act, attr, av, classAttr, dep, each, html, icon, join, raw, styleAttr, when } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import { isCharacterHasAssets } from '../../formats/card/common/isCharacterHasAssets'
import { BarIcon } from '../SideBars/BarIcon'
import { Button } from '../UI/GUI/Button'
import { OptionInput } from '../UI/GUI/OptionInput'
import { SelectInput } from '../UI/GUI/SelectInput'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'
import { TextInput } from '../UI/GUI/TextInput'
import { ModuleChatMenu } from '../Setting/Pages/Module/ModuleChatMenu'
import { Help } from './Help'

// 원본 AlertComp.svelte:78-80 (모듈 한 번만 등록. 라이브러리의 언어 등록이며 앱 데이터가 아니다)
function ensureJson() {
    if (!hljs.getLanguage('json')) {
        hljs.registerLanguage('json', json)
    }
}

// 원본 86-92행
function highlightJson(code: string): string {
    try {
        ensureJson()
        return hljs.highlight(code, { language: 'json' }).value
    } catch {
        return code.replace(/</g, '&lt;').replace(/>/g, '&gt;')
    }
}

// 원본 169-175행
function beautifyJSON(data: string): string {
    try {
        return JSON.stringify(JSON.parse(data), null, 2)
    } catch {
        return data
    }
}

// 원본이 alertStore.set({type:'none', msg}) 를 부르는 단추에 다는 동작. forType 은 그 단추가 속한 알림 종류, n 은 그 알림창의 번호(묵은 클릭 방지: 다르면 서버가 무시한다).
function answer(n: number, forType: string, msg?: string): ActRef {
    return { name: ALERT_ACTION.answer, args: msg === undefined ? { for: forType, n } : { for: forType, msg, n } }
}

export const AlertComp: Component = async (_props, ctx) => {
    return ctx.region(ALERT_COMP, [
        dep.session('alertStore'),
        dep.session('alertGenerationInfoStore'),
        dep.session('selectedCharID'),
        dep.session('disableHighlight'),
        dep.shared('ColorSchemeTypeStore'),
        dep.shared('textAreaSize'),
        dep.shared('textAreaTextSize'),
        dep.local(ALERT_COMP),
        dep.db,
    ], (c) => renderAlert(c))
}

async function renderAlert(ctx: ViewContext): Promise<Html> {
    // 이 알림창의 번호. 단추가 이 번호를 실어 보내고, 서버는 지금 번호와 다르면 무시한다.
    const n = ctx.session.alertNumber()
    const alert = ctx.stores.alertStore.get()
    const type = alert.type

    if (type !== 'none' && type !== 'toast' && type !== 'cardexport' && type !== 'branches' && type !== 'selectModule' && type !== 'pukmakkurit' && type !== 'requestlogs') {
        return renderDialog(ctx, n)
    }
    if (type === 'cardexport') {
        return renderCardExport(ctx, n)
    }
    if (type === 'toast') {
        return html`<div${classAttr('toast-anime absolute right-0 bottom-0 bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl  max-h-11/12 overflow-y-auto z-50 text-textcolor')}${act({ ...answer(n, 'toast', ''), event: 'animationend', name: ALERT_ACTION.answer })}>${alert.msg}</div>`
    }
    if (type === 'selectModule') {
        // 원본: <ModuleChatMenu alertMode close={(d) => alertStore.set({type:'none', msg:d})} />
        // close 는 answer 동작(for: 'selectModule')으로 넘기고 d 는 입력으로 받는다(answer 동작이 입력을 msg 로 쓴다).
        return ModuleChatMenu({ alertMode: true, close: answer(n, 'selectModule') }, ctx)
    }
    if (type === 'pukmakkurit') {
        // Log Generator by dootaang, GPL3 (원본 822-824행의 저작자 표시)
        // Svelte, Typescript version by Kwaroran
        return html`<div class="absolute w-full h-full z-50 bg-black/50 flex justify-center items-center"><div class="bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl  max-h-full overflow-y-auto"><h2 class="text-green-700 mt-0 mb-2 w-40 max-w-full">${ctx.language.preview}</h2></div></div>`
    }
    if (type === 'branches') {
        return renderBranches(ctx, n)
    }
    if (type === 'requestlogs') {
        return renderRequestLogs(ctx, n)
    }
    // type === 'none'
    return html``
}

// 원본 189-722행
async function renderDialog(ctx: ViewContext, n: number): Promise<Html> {
    const L = ctx.language
    const alert = ctx.stores.alertStore.get()
    const type = alert.type
    const s = alertLocalState(ctx.local)

    // 제목(192-202)
    const heading: Html =
        type === 'error' ? html`<h2 class="text-red-700 mt-0 mb-2 w-40 max-w-full">Error</h2>`
        : type === 'ask' ? html`<h2 class="text-green-700 mt-0 mb-2 w-40 max-w-full">Confirm</h2>`
        : type === 'pluginconfirm' ? html`<h2 class="text-green-700 mt-0 mb-2 w-40 max-w-full">Plugin Import</h2>`
        : type === 'selectChar' ? html`<h2 class="text-green-700 mt-0 mb-2 w-40 max-w-full">Select</h2>`
        : type === 'input' ? html`<h2 class="text-green-700 mt-0 mb-2 w-40 max-w-full">Input</h2>`
        : html``

    // 본문(203-288)
    let body: Html
    if (type === 'markdown') {
        const parsed = await ctx.services.parseMarkdown(alert.msg)
        body = html`<div class="overflow-y-auto"><span${classAttr('text-gray-300 chattext prose chattext2', { 'prose-invert': ctx.stores.ColorSchemeTypeStore.get() })}>${raw(parsed)}</span></div>`
    } else if (type === 'tos') {
        const showGrace = (await ctx.services.readLocalStorage('tos2')) && ctx.clock.now() - TOS2_GRACE_END < 0
        const link = (url: string, label: string) => html`<a role="button" tabindex="0" class="text-green-600 hover:text-green-500 transition-colors duration-200 cursor-pointer"${act({ name: '', client: 'open-url', clientArg: url })}>${label}</a>`
        body = html`<div class="text-textcolor">You should accept ${link('https://account.sionyw.com/terms', 'Terms of Service')} and ${link('https://account.sionyw.com/privacy', 'Privacy Policy')} to continue</div>${when(showGrace, () => html`<div class="text-gray-500 mt-4 text-sm">You can still continue using Risuai using original terms until ${new Date(TOS2_GRACE_END).toLocaleDateString(ctx.clientInfo.language, { timeZone: ctx.clientInfo.timeZone })}.</div>`)}`
    } else if (type === 'pluginconfirm') {
        const parts = alert.msg.split('\n\n')
        const mainPart = parts[0]
        const confirmMessage = parts[1]
        const mainParts = mainPart.split('\n')
        const pluginName = mainParts[0]
        const warnings = mainParts.slice(1)
        body = html`<div class="plugin-confirm-content"><p class="plugin-name">${pluginName}</p>${when(warnings.length > 0, () => html`<ul class="warnings-list">${each(warnings, (warning) => html`<li class="warning-item">${warning}</li>`)}</ul>`)}<p class="confirm-message">${confirmMessage}</p></div>`
    } else if (type !== 'select' && type !== 'requestdata' && type !== 'addchar' && type !== 'hypaV2' && type !== 'chatOptions') {
        let details: Html = html``
        if (type === 'error' && alert.stackTrace) {
            const showDetails = s.showDetails.get()
            const copiedKey = s.copiedKey.get()
            let trace: Html = html``
            if (showDetails) {
                const env = ctx.services.getEnvironmentInfo()
                const osLabel = env.detailedOSLabel ?? env.fallbackOSLabel
                const displayedStackTrace = s.translatedStackTrace.get() || alert.stackTrace || ''
                const lines = [
                    `Risu version: ${env.risuVersion}`,
                    `OS: ${osLabel}`,
                    `User-Agent: ${env.userAgent}`,
                    `Risu environment: ${env.risuEnvironment}`,
                ]
                if (s.stackTraceTranslationFailed.get()) {
                    lines.push(L.stackTraceTranslationFailed)
                } else if (s.isTranslating.get()) {
                    lines.push(L.translating)
                }
                if (displayedStackTrace) {
                    lines.push('', displayedStackTrace)
                }
                const stackTraceCodeBlock = lines.join('\n')
                trace = html`<div class="stack-trace-wrap"><button class="stack-trace-copy"${act({ name: ALERT_ACTION.copy, args: { key: 'stack-trace' }, client: 'copy-text', clientArg: stackTraceCodeBlock })}${attr('title', L.copy)}${attr('aria-label', L.copy)}>${copiedKey === 'stack-trace' ? icon('CheckIcon', { size: 14 }) : icon('CopyIcon', { size: 14 })}</button><pre class="stack-trace">${stackTraceCodeBlock}</pre></div>`
            }
            const toggle = await Button({
                styled: 'outlined', size: 'sm', onclick: { name: ALERT_ACTION.toggleDetails },
                children: html`${showDetails ? L.hideErrorDetails : L.showErrorDetails} ${showDetails ? icon('XIcon', { class: 'inline ml-2' }) : icon('ChevronRightIcon', { class: 'inline ml-2' })}`,
            }, ctx)
            details = html`<div class="mt-4">${toggle}${trace}</div>`
        }
        body = html`<span class="text-gray-300 whitespace-pre-wrap">${alert.msg}</span>${when(alert.submsg && type !== 'progress', () => html`<span class="text-gray-500 text-sm">${alert.submsg}</span>`)}${details}`
    } else {
        body = html``
    }

    // 진행 막대(289-296)
    const progress = type === 'progress'
        ? html`<div class="w-full min-w-64 md:min-w-138 h-2 bg-darkbg border border-darkborderc rounded-md mt-6"><div${classAttr('h-full bg-linear-to-r from-blue-500 to-purple-800 saving-animation transition-[width]')}${styleAttr(undefined, { width: alert.submsg + '%' })}></div></div><div class="w-full flex justify-center mt-6"><span class="text-gray-500 text-sm">${alert.submsg + '%'}</span></div>`
        : html``

    // 아래쪽 단추와 종류별 내용(298-719)
    const bottom = await renderDialogBottom(ctx, n)

    return html`<div${classAttr('absolute w-full h-full z-1100 bg-black/50 flex justify-center items-center', { vis: type === 'wait2' })}><div class="bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl  max-h-full overflow-y-auto">${heading}${body}${progress}${bottom}</div></div>`
}

// 원본 298-719행
async function renderDialogBottom(ctx: ViewContext, n: number): Promise<Html> {
    const L = ctx.language
    const alert = ctx.stores.alertStore.get()
    const type = alert.type
    const s = alertLocalState(ctx.local)

    if (type === 'ask' || type === 'pluginconfirm') {
        const yes = await Button({ className: 'mt-4 grow', onclick: answer(n, type, 'yes'), children: html`YES` }, ctx)
        const no = await Button({ className: 'mt-4 grow', onclick: answer(n, type, 'no'), children: html`NO` }, ctx)
        return html`<div class="flex gap-2 w-full">${yes}${no}</div>`
    }
    if (type === 'tos' && ctx.config.legalConfigured) {
        const accept = await Button({ className: 'mt-4 grow', onclick: answer(n, 'tos', 'yes'), children: html`Accept` }, ctx)
        const decline = await Button({ styled: 'outlined', className: 'mt-4 grow', onclick: answer(n, 'tos', 'no'), children: html`Do not Accept` }, ctx)
        return html`<div class="flex gap-2 w-full">${accept}${decline}</div>`
    }
    if (type === 'select') {
        const hasDisplay = alert.msg.startsWith('__DISPLAY__')
        if (hasDisplay) {
            const parts = alert.msg.substring(11).split('||')
            const buttons = await Promise.all(parts.slice(1).map((label, i) => Button({ className: 'mt-4', onclick: answer(n, 'select', i.toString()), children: html`${label}` }, ctx)))
            return html`<div class="mb-4 text-textcolor">${parts[0]}</div>${buttons}`
        }
        const parts = alert.msg.split('||')
        const buttons = await Promise.all(parts.map((label, i) => Button({ className: 'mt-4', onclick: answer(n, 'select', i.toString()), children: html`${label}` }, ctx)))
        return html`${buttons}`
    }
    if (type === 'error' || type === 'normal' || type === 'markdown') {
        return Button({ className: 'mt-4', onclick: answer(n, type, ''), children: html`OK` }, ctx)
    }
    if (type === 'input') {
        const input = await TextInput({ value: alert.defaultValue, id: 'alert-input', autocomplete: 'off', marginTop: true, list: 'alert-input-list' }, ctx)
        const ok = await Button({ className: 'mt-4', onclick: { name: ALERT_ACTION.inputOk, args: { n }, value: '#alert-input' }, children: html`OK` }, ctx)
        const datalist = alert.datalist
            ? html`<datalist id="alert-input-list">${each(alert.datalist, (item) => html`<option${attr('value', item[0])}${attr('label', item[1] ? item[1] : item[0])}>${item[1] ? item[1] : item[0]}</option>`)}</datalist>`
            : html``
        return html`${input}${ok}${datalist}`
    }
    if (type === 'login') {
        // 원본 378-382행의 로그인 iframe 은 Risu 계정 동기화(제외 기능)라 옮기지 않았다.
        return html``
    }
    if (type === 'selectChar') {
        const db = ctx.getDatabase()!
        const icons = await Promise.all(db.characters.map(async (char, i) => {
            if (char.type === 'group') {
                return html``
            }
            const onClick = answer(n, 'selectChar', char.chaId)
            if (char.image) {
                const im = await ctx.services.getCharImage(db.characters[i].image as string, 'css')
                return BarIcon({ onClick, additionalStyle: im ?? '' }, ctx)
            }
            return BarIcon({ onClick, children: icon('User') }, ctx)
        }))
        return html`<div class="flex w-full items-start flex-wrap gap-2 justify-start">${icons}</div>`
    }
    if (type === 'requestdata') {
        return renderRequestData(ctx, n)
    }
    if (type === 'hypaV2') {
        const db = ctx.getDatabase()!
        const char = db.characters[ctx.stores.selectedCharID.get()] as unknown as {
            chatPage: number
            chats: { hypaV2Data: { chunks: { text: string }[], mainChunks: { text: string }[] } }[]
        }
        const hypa = char.chats[char.chatPage].hypaV2Data
        const index = s.generationInfoMenuIndex.get()
        const tab = (n: number, label: string) => Button({ selected: index === n, size: 'sm', onclick: { name: ALERT_ACTION.setMenuIndex, args: { index: n } }, children: html`${label}` }, ctx)
        const tabs = html`<div class="flex flex-wrap gap-2 mb-4 max-w-full w-124">${await tab(0, 'Chunks')}${await tab(1, 'Summarized')}<button class="ml-auto"${act({ ...answer(n, 'hypaV2', ''), name: ALERT_ACTION.answer })}>✖</button></div>`
        let content: Html
        if (index === 0) {
            const areas = await Promise.all(hypa.chunks.map((chunk, i) => TextAreaInput({
                value: chunk.text, instance: `hypaV2-chunk-${i}`,
                bind: { name: ALERT_ACTION.setHypaChunk, args: { kind: 'chunks', index: i } },
            }, ctx)))
            content = html`<div class="flex flex-col gap-2 w-full">${areas}</div>`
        } else {
            const rows = await Promise.all(hypa.mainChunks.map(async (chunk, i) => {
                const area = await TextAreaInput({
                    value: chunk.text, instance: `hypaV2-main-${i}`,
                    bind: { name: ALERT_ACTION.setHypaChunk, args: { kind: 'mainChunks', index: i } },
                }, ctx)
                return html`<div class="flex flex-col p-2 rounded-md border-darkborderc border">${i === 0 ? html`<span class="text-green-500">Active</span>` : html`<span>Inactive</span>`}${area}</div>`
            }))
            content = html`${rows}`
        }
        return html`${tabs}${content}`
    }
    if (type === 'addchar') {
        const item = (msg: string, label: string, big: boolean) => html`<button class="${av(big ? 'border-darkborderc border py-12 px-8 flex rounded-md hover:ring-2 justify-center items-center' : msg === 'cancel' ? 'border-darkborderc border py-2 px-8 flex rounded-md hover:ring-2 items-center mt-2' : 'border-darkborderc border py-2 px-8 flex rounded-md hover:ring-2 items-center mt-2')}"${act({ ...answer(n, 'addchar', msg), prevent: true, stop: true })}>${big
            ? html`<div class="flex flex-col justify-start items-start"><span class="text-2xl font-bold">${label}</span><span class="text-textcolor2">${L.importFromRealmDesc}</span></div><div class="ml-9 float-right flex-1 flex justify-end">${icon('ChevronRight')}</div>`
            : msg === 'cancel'
                ? html`<div class="flex flex-col justify-start items-start"><span>${label}</span></div>`
                : html`<div class="flex flex-col justify-start items-start"><span>${label}</span></div><div class="ml-9 float-right flex-1 flex justify-end">${icon('ChevronRight')}</div>`
        }</button>`
        return html`<div class="w-2xl flex flex-col max-w-full">${item('importFromRealm', L.importFromRealm, true)}${item('importCharacter', L.importCharacter, false)}${item('createfromScratch', L.createfromScratch, false)}${item('createGroup', L.createGroup, false)}${item('cancel', L.cancel, false)}</div>`
    }
    if (type === 'chatOptions') {
        const db = ctx.getDatabase()!
        const row = (msg: string, content: Html, withArrow: boolean) => html`<button class="border-darkborderc border py-2 px-8 flex rounded-md hover:ring-2 items-center mt-2"${act(answer(n, 'chatOptions', msg))}><div class="flex flex-col justify-start items-start">${content}</div>${withArrow ? html`<div class="ml-9 float-right flex-1 flex justify-end">${icon('ChevronRight')}</div>` : html``}</button>`
        const experimental = db.useExperimental
            ? row('2', html`<span>${L.createMultiuserRoom} ${await Help({ key: 'experimental' }, ctx)}</span>`, true)
            : html``
        return html`<div class="w-2xl flex flex-col max-w-full"><h1 class="text-xl mb-4 font-bold">${L.chatOptions}</h1>${row('0', html`<span>${L.createCopy}</span>`, true)}${row('1', html`<span>${L.bindPersona}</span>`, true)}${experimental}${row('cancel', html`<span>${L.cancel}</span>`, false)}</div>`
    }
    return html``
}

// 원본 410-550행
async function renderRequestData(ctx: ViewContext, n: number): Promise<Html> {
    const L = ctx.language
    const alert = ctx.stores.alertStore.get()
    const s = alertLocalState(ctx.local)
    const info = ctx.stores.alertGenerationInfoStore.get()!
    const index = s.generationInfoMenuIndex.get()
    // 원본은 이 식을 쓰는 자리에서만 계산한다(탭 0 에서는 DB 의 메시지를 읽지 않는다). 쓰는 자리에서 부른다.
    const message = () => {
        const db = ctx.getDatabase()!
        const char = db.characters[ctx.stores.selectedCharID.get()] as unknown as {
            chatPage: number
            chats: { message: { chatId?: string, saying?: string, time?: number, data: string, promptInfo?: { promptName?: string, promptToggles: { key: string, value: string }[], promptText?: { role: string, content: string }[] } }[] }[]
        }
        return char.chats[char.chatPage].message[info.idx]
    }

    const tab = (n: number, label: string) => Button({ selected: index === n, size: 'sm', onclick: { name: ALERT_ACTION.setMenuIndex, args: { index: n } }, children: html`${label}` }, ctx)
    const disclaimer = ctx.services.aiLawApplies() ? html`<div>${L.generatedByAIDisclaimer}</div>` : html``
    const tabs = html`<div class="flex flex-wrap gap-2">${await tab(0, L.tokens)}${await tab(1, L.metaData)}${await tab(2, L.log)}${await tab(3, L.prompt)}<button class="ml-auto"${act({ ...answer(n, 'requestdata', ''), name: ALERT_ACTION.answer })}>✖</button></div>`

    const g = info.genInfo
    let tab0 = html``
    if (index === 0) {
        const inP = (g.inputTokens! / g.maxContext!) * 100
        const outP = ((g.outputTokens! + g.inputTokens!) / g.maxContext!) * 100
        const gradient = `linear-gradient(0deg,
                            rgb(59,130,246) 0%,
                            rgb(59,130,246) ${inP}%,
                            rgb(34 197 94) ${inP}%,
                            rgb(34 197 94) ${outP}%,
                            rgb(156 163 175) ${outP}%,
                            rgb(156 163 175) 100%)`
        tab0 = html`<div class="mt-4 flex justify-center w-full"><div class="w-32 h-32 border-darkborderc border-4 rounded-lg"${styleAttr(undefined, { background: gradient })}></div></div><div class="grid grid-cols-2 gap-y-2 gap-x-4 mt-4"><span class="text-blue-500">${L.inputTokens}</span><span class="text-blue-500 justify-self-end">${g.inputTokens ?? '?'} ${L.tokens}</span><span class="text-green-500">${L.outputTokens}</span><span class="text-green-500 justify-self-end">${g.outputTokens ?? '?'} ${L.tokens}</span><span class="text-gray-400">${L.maxContextSize}</span><span class="text-gray-400 justify-self-end">${g.maxContext ?? '?'} ${L.tokens}</span></div><span class="text-textcolor2 text-sm">${L.tokenWarning}</span>`
    }

    let tab1 = html``
    if (index === 1) {
        const m = message()
        let timing = html``
        if (g.stageTiming) {
            const stage1 = parseFloat((((g.stageTiming.stage1 ?? 0) / 1000).toFixed(1)))
            const stage2 = parseFloat((((g.stageTiming.stage2 ?? 0) / 1000).toFixed(1)))
            const stage3 = parseFloat((((g.stageTiming.stage3 ?? 0) / 1000).toFixed(1)))
            const stage4 = parseFloat((((g.stageTiming.stage4 ?? 0) / 1000).toFixed(1)))
            const totalRounded = (stage1 + stage2 + stage3 + stage4).toFixed(1)
            timing = html`<span class="text-gray-400">Timing</span><span class="text-gray-400 justify-self-end"><span style="color: #60a5fa;">${stage1}</span> + <span style="color: #db2777;">${stage2}</span> + <span style="color: #34d399;">${stage3}</span> + <span style="color: #8b5cf6;">${stage4}</span> = <span class="text-white font-bold">${totalRounded}s</span></span>`
        }
        const tokens = await ctx.services.tokenize(m.data)
        tab1 = html`<div class="grid grid-cols-2 gap-y-2 gap-x-4 mt-4"><span class="text-blue-500">Index</span><span class="text-blue-500 justify-self-end">${info.idx}</span><span class="text-amber-500">Model</span><span class="text-amber-500 justify-self-end">${g.model}</span><span class="text-green-500">ID</span><span class="text-green-500 justify-self-end">${m.chatId ?? 'None'}</span><span class="text-red-500">GenID</span><span class="text-red-500 justify-self-end">${g.generationId}</span><span class="text-cyan-500">Saying</span><span class="text-cyan-500 justify-self-end">${m.saying}</span><span class="text-purple-500">Size</span><span class="text-purple-500 justify-self-end">${JSON.stringify(m).length} Bytes</span><span class="text-yellow-500">Time</span><span class="text-yellow-500 justify-self-end">${(new Date(m.time ?? 0)).toLocaleString(ctx.clientInfo.language, { timeZone: ctx.clientInfo.timeZone })}</span>${timing}<span class="text-green-500">Tokens</span><span class="text-green-500 justify-self-end">${tokens}</span></div>`
    }

    let tab2 = html``
    if (index === 2) {
        const data = ctx.services.getFetchData(alert.msg)
        if (!data) {
            tab2 = html`<span class="text-gray-300 text-lg mt-2">${L.errors.requestLogRemoved}</span><span class="text-gray-500">${L.errors.requestLogRemovedDesc}</span>`
        } else {
            tab2 = html`<h1 class="text-2xl font-bold my-4">URL</h1><code class="text-gray-300 border border-darkborderc p-2 rounded-md whitespace-pre-wrap">${data.url}</code><h1 class="text-2xl font-bold my-4">Request Body</h1><code class="text-gray-300 border border-darkborderc p-2 rounded-md whitespace-pre-wrap">${beautifyJSON(data.body)}</code><h1 class="text-2xl font-bold my-4">Response</h1><code class="text-gray-300 border border-darkborderc p-2 rounded-md whitespace-pre-wrap">${beautifyJSON(data.response)}</code>`
        }
    }

    let tab3 = html``
    if (index === 3) {
        const m = message()
        if (Object.keys(m.promptInfo || {}).length === 0) {
            tab3 = html`<div class="text-gray-300 text-lg mt-2">${L.promptInfoEmptyMessage}</div>`
        } else {
            const p = m.promptInfo!
            const toggles = p.promptToggles.length === 0
                ? html`<div class="text-gray-500 italic text-center py-4">${L.promptInfoEmptyToggle}</div>`
                : html`<div class="grid grid-cols-2 gap-y-2 gap-x-4">${each(p.promptToggles, (toggle) => html`<span class="text-gray-200 truncate">${toggle.key}</span><span class="text-gray-200 justify-self-end truncate">${toggle.value}</span>`)}</div>`
            const text = !p.promptText
                ? html`<div class="text-gray-500 italic text-center py-4">${L.promptInfoEmptyText}</div>`
                : html`${each(p.promptText, (block) => html`<div class="mb-2"><div class="font-bold text-gray-600">${block.role}</div><pre class="whitespace-pre-wrap text-sm bg-stone-900 p-2 rounded-sm border border-stone-500">${block.content}</pre></div>`)}`
            tab3 = html`<div class="grid grid-cols-2 gap-y-2 gap-x-4 mt-4"><span class="text-blue-500">Preset Name</span><span class="text-blue-500 justify-self-end">${p.promptName}</span><span class="text-purple-500">Toggles</span><div class="col-span-2 max-h-32 overflow-y-auto border border-stone-500 rounded-sm p-2 bg-gray-900">${toggles}</div><span class="text-red-500">Prompt Text</span><div class="col-span-2 max-h-80 overflow-y-auto border border-stone-500 rounded-sm p-4 bg-gray-900">${text}</div></div>`
        }
    }
    return html`${disclaimer}${tabs}${tab0}${tab1}${tab2}${tab3}`
}

// 원본 724-804행
async function renderCardExport(ctx: ViewContext, n: number): Promise<Html> {
    const L = ctx.language
    const alert = ctx.stores.alertStore.get()
    const s = alertLocalState(ctx.local)
    const db = ctx.getDatabase()!
    const cardExportType = s.cardExportType.get()
    const cardExportType2 = s.cardExportType2.get()
    const submsg = alert.submsg

    let desc: Html
    if (cardExportType === '') {
        if (submsg === 'module') {
            desc = html`<span class="text-textcolor2 text-sm">${L.risuMDesc}</span>`
        } else if (submsg === 'preset') {
            const preset = db.botPresets[db.botPresetsId]
            desc = html`<span class="text-textcolor2 text-sm">${L.risupresetDesc}</span>${when(cardExportType2 === 'preset' && (preset.image || (preset.regex?.length ?? 0) > 0), () => html`<span class="text-red-500 text-sm">Use RisuRealm to share the preset. Preset with image or regexes cannot be exported for now.</span>`)}`
        } else {
            desc = html`<span class="text-textcolor2 text-sm">${L.ccv3Desc}</span>${when(cardExportType2 !== 'charx' && cardExportType2 !== 'charxJpeg' && isCharacterHasAssets(db.characters[ctx.stores.selectedCharID.get()] as never), () => html`<span class="text-red-500 text-sm">${L.notCharxWarn}</span>`)}`
        }
    } else if (cardExportType === 'json') {
        desc = html`<span class="text-textcolor2 text-sm">${L.jsonDesc}</span>`
    } else if (cardExportType === 'ccv2') {
        desc = html`<span class="text-textcolor2 text-sm">${L.ccv2Desc}</span><span class="text-red-500 text-sm">${L.v2Warning}</span>`
    } else {
        desc = html`<span class="text-textcolor2 text-sm">${L.realmDesc}</span>`
    }

    const typeButton = (cls: string, ring: boolean, label: string, spec: ActRef) => html`<button${classAttr(cls, { 'ring-1': ring })}${act({ ...spec, event: 'click' })}>${label}</button>`
    const setType = (type: string, type2?: string): ActRef => ({ name: ALERT_ACTION.setCardExportType, args: type2 === undefined ? { type } : { type, type2 } })
    let typeRow: Html
    if (submsg === 'preset') {
        typeRow = html`${typeButton('bg-bgcolor px-2 py-4 rounded-lg flex-1', cardExportType === 'realm', 'RisuRealm', setType('realm'))}${typeButton('bg-bgcolor px-2 py-4 rounded-lg ml-2 flex-1', cardExportType === '', 'Risupreset', setType(''))}`
    } else if (submsg === 'module') {
        typeRow = html`${typeButton('bg-bgcolor px-2 py-4 rounded-lg ml-2 flex-1', cardExportType === 'realm', 'RisuRealm', setType('realm'))}${typeButton('bg-bgcolor px-2 py-4 rounded-lg flex-1', cardExportType === '', 'RisuM', setType(''))}`
    } else {
        typeRow = html`${typeButton('bg-bgcolor px-2 py-4 rounded-lg flex-1', cardExportType === 'realm', 'RisuRealm', setType('realm'))}${typeButton('bg-bgcolor px-2 py-4 rounded-lg ml-2 flex-1', cardExportType === '', 'Character Card V3', setType('', 'charxJpeg'))}${typeButton('bg-bgcolor px-2 py-4 rounded-lg ml-2 flex-1', cardExportType === 'ccv2', 'Character Card V2', setType('ccv2'))}`
    }

    let format = html``
    if (submsg === '' && cardExportType === '') {
        const options = await Promise.all([['charx', 'CHARX'], ['charxJpeg', 'CHARX-JPEG'], ['', 'PNG'], ['json', 'JSON']].map(([value, label]) => OptionInput({ value, bound: cardExportType2 === value, children: html`${label}` }, ctx)))
        const select = await SelectInput({ value: cardExportType2, className: 'mt-2', children: html`${options}`, bind: { name: ALERT_ACTION.setCardExportType2 } }, ctx)
        format = html`<span class="text-textcolor mt-4">${L.format}</span>${select}`
    }
    const exportButton = await Button({ className: 'mt-4', onclick: { name: ALERT_ACTION.cardExportOk, args: { n } }, children: html`${cardExportType === 'realm' ? L.shareCloud : L.export}` }, ctx)

    return html`<div class="fixed top-0 left-0 h-full w-full bg-black/50 flex flex-col z-50 items-center justify-center" role="button" tabindex="0"${act({ name: '', client: 'window-close' })}><div class="bg-darkbg rounded-md p-4 max-w-full flex flex-col w-2xl" role="button" tabindex="0"${act({ name: '', stop: true })}><h1 class="font-bold text-2xl w-full"><span>${L.shareExport}</span><button class="float-right text-textcolor2 hover:text-green-500"${act({ name: ALERT_ACTION.cardExportCancel, args: { n } })}>${icon('XIcon')}</button></h1><span class="text-textcolor mt-4">${L.type}</span>${desc}<div class="flex items-center flex-wrap mt-2">${typeRow}</div>${format}${exportButton}</div></div>`
}

// 원본 832-903행
async function renderBranches(ctx: ViewContext, n: number): Promise<Html> {
    const s = alertLocalState(ctx.local)
    const hover = s.branchHover.get()
    const branches = ctx.services.getChatBranches()
    const nodes = branches.map((obj) => {
        const setHover = { name: ALERT_ACTION.branchHoverSet, args: { x: obj.x, y: obj.y, chatId: obj.chatId } }
        const node = html`<div role="table" class="peer w-12 h-12 z-20 bg-bgcolor border border-darkborderc rounded-full flex justify-center items-center overflow-y-auto absolute" style="top: ${av(obj.y * 80 + 24)}px; left: ${av(obj.x * 80 + 24)}px"${act({ ...setHover, event: 'mouseenter' })}${act(setHover)}${act({ name: ALERT_ACTION.branchHoverClear, event: 'mouseleave' })}></div>`
        let line = html``
        if (obj.connectX === obj.x) {
            line = obj.multiChild
                ? html`<div class="w-0 h-20 border-x border-x-red-500 absolute" style="top: ${av((obj.y - 1) * 80 + 24)}px; left: ${av(obj.x * 80 + 45)}px"></div>`
                : html`<div class="w-0 h-20 border-x border-x-blue-500 absolute" style="top: ${av((obj.y - 1) * 80 + 24)}px; left: ${av(obj.x * 80 + 45)}px"></div>`
        } else if (obj.connectX !== -1) {
            line = html`<div class="w-0 h-10 border-x border-x-red-500 absolute" style="top: ${av(obj.y * 80)}px; left: ${av(obj.x * 80 + 45)}px"></div><div${classAttr('h-0 border-y border-y-red-500 absolute')}${styleAttr(`top: ${obj.y * 80}px; left: ${obj.connectX * 80 + 46}px`, { width: Math.abs((obj.x - obj.connectX) * 80) + 'px' })}></div>`
        }
        return html`${node}${line}`
    })
    return html`<div class="absolute w-full h-full z-50 bg-black/80 flex justify-center items-center overflow-x-auto overflow-y-auto">${hover !== null ? html`<div class="z-30 whitespace-pre-wrap p-4 text-textcolor bg-darkbg border-darkborderc border rounded-md absolute" style="top: ${av(hover.y * 80 + 24)}px; left: ${av((hover.x + 1) * 80 + 24)}px">${hover.content}</div>` : html``}<div class="x-50 right-2 top-2 absolute"><button class="bg-darkbg border-darkborderc border p-2 rounded-md"${act(answer(n, 'branches', ''))}>${icon('XIcon')}</button></div>${nodes}</div>`
}

// 원본 904-1045행
async function renderRequestLogs(ctx: ViewContext, n: number): Promise<Html> {
    const L = ctx.language
    const s = alertLocalState(ctx.local)
    const logs = ctx.services.getFetchLogs()
    const expandedLogs = s.expandedLogs.get()
    const allExpanded = s.allExpanded.get()
    const copiedKey = s.copiedKey.get()

    const toggleAll = await Button({ size: 'sm', onclick: { name: ALERT_ACTION.toggleAllLogs }, children: html`${allExpanded ? L.collapseAll : L.expandAll}` }, ctx)

    const copyButton = (key: string, text: string) => html`<button class="${av('p-1 rounded hover:bg-bgcolor transition-colors ' + (copiedKey === key ? 'text-green-500' : 'text-textcolor2 hover:text-textcolor'))}"${act({ name: ALERT_ACTION.copy, args: { key }, stop: true, client: 'copy-text', clientArg: text })} title="Copy">${copiedKey === key ? icon('CheckIcon', { size: 14 }) : icon('CopyIcon', { size: 14 })}</button>`
    const section = (label: string, key: string, text: string, pre: Html) => html`<div><div class="flex items-center justify-between mb-2"><span class="text-textcolor text-sm font-semibold">${label}</span>${copyButton(key, text)}</div>${pre}</div>`

    const items = logs.map((log, i) => {
        const isExpanded = expandedLogs.has(i)
        const header = html`<button class="w-full flex items-center justify-between p-3 hover:bg-bgcolor/50 transition-colors"${act({ name: ALERT_ACTION.toggleLog, args: { index: i } })}><div class="flex items-center gap-3 min-w-0 flex-1"><span class="${av('px-2 py-1 rounded text-xs font-bold font-mono ' + (log.success ? 'bg-green-600 text-white' : 'bg-red-600 text-white'))}">${log.status ?? (log.success ? 'OK' : 'ERR')}</span><span class="text-textcolor text-sm truncate flex-1 text-left font-mono"${attr('title', log.url)}>${log.url}</span><span class="text-textcolor text-xs whitespace-nowrap opacity-70">${log.date}</span></div><div class="ml-2 text-textcolor">${isExpanded ? icon('ChevronUpIcon', { size: 20 }) : icon('ChevronDownIcon', { size: 20 })}</div></button>`
        const detail = isExpanded
            ? html`<div class="border-t border-darkborderc p-4 bg-bgcolor/30"><div class="space-y-4">${section('URL', `${i}-url`, log.url, html`<pre class="request-log-code hljs text-sm">${log.url}</pre>`)}${section('Request Body', `${i}-body`, log.body, html`<pre class="request-log-code hljs">${raw(highlightJson(log.body))}</pre>`)}${section('Request Header', `${i}-header`, log.header, html`<pre class="request-log-code hljs max-h-32">${raw(highlightJson(log.header))}</pre>`)}${section('Response', `${i}-response`, log.response, html`<pre class="request-log-code hljs max-h-64">${raw(highlightJson(log.response))}</pre>`)}</div></div>`
            : html``
        return html`<div class="border border-darkborderc rounded-lg overflow-hidden">${header}${detail}</div>`
    })

    const content = logs.length === 0
        ? html`<div class="text-textcolor2 text-center py-8">${L.noRequestLogs}</div>`
        : html`<div class="flex flex-col gap-2">${join(items)}</div>`

    return html`<div class="fixed inset-0 z-50 bg-black/80 flex justify-center items-start overflow-y-auto p-4"><div class="bg-darkbg rounded-lg w-full max-w-4xl my-4 flex flex-col max-h-[90vh]"><div class="flex items-center justify-between p-4 border-b border-darkborderc sticky top-0 bg-darkbg z-10"><h1 class="text-xl font-bold text-textcolor">${L.ShowLog}</h1><div class="flex items-center gap-2">${toggleAll}<button class="text-textcolor2 hover:text-textcolor p-1"${act(answer(n, 'requestlogs', ''))}>${icon('XIcon')}</button></div></div><div class="flex-1 overflow-y-auto p-4">${content}</div></div></div>`
}

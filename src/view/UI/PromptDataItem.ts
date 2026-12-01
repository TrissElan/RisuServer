// 원본: reference/src/lib/UI/PromptDataItem.svelte
//
// 프롬프트 템플릿 항목 하나를 고치는 화면. 동작은 src/app/actions/UI/PromptDataItemActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - promptItem 은 부모가 bind:promptItem={DBState.db.promptTemplate[순번]} 으로 묶어 준 값이다. 서버판은 값(promptItem)을 받아 그리고,
//   고치는 동작은 currentIndex(= 원본 부모가 넘기는 순번)로 DB 의 promptTemplate 을 찾아 고친다. 그래서 고치려면 currentIndex 가 DB 의 순번이어야 한다.
// - onRemove, moveUp, moveDown, onDrop: 부모의 동작 참조. 삭제·위로·아래로 단추의 click 에 바로 달린다(원본도 stopPropagation 뒤에 부르기만 한다).
// - draggedIndex, dragOverIndex, openedItemIndices 는 $bindable 이다. 값(prop)과, 바뀌면 부를 동작 참조(bindDraggedIndex, bindDragOverIndex, bindOpenedItemIndices)로 받는다.
//   참조는 새 값(수, 수, 수 목록)을 입력으로 받는다.
// - displayIndex 는 원본에서 받기만 하고 쓰지 않는다.
// - 종류가 바뀌면 보이는 칸이 바뀐다. 종류별 칸(원본 280-372행):
//     plain·jailbreak·cot  특별 종류, 프롬프트 글, 역할        chatML  프롬프트 글        cache  깊이, 역할
//     chat  범위 시작·끝, 채팅 끝까지, (sendChatAsSystem 이면) chatAsOriginalOnSystem, 고급
//     authornote  기본 글      persona·description·authornote·memory  안쪽 형식, 블록 역할      lorebook·postEverything  종류 칸 외에 없다
//
// 끌기(원본 125-136, 138-246행)
// - 항목 끌기인지 가리는 isPromptDrag 는 dragover·drop 에 data-dragtype 조건으로 건다. 파일 같은 다른 끌기는 막지도 멈추지도 않아 App 의 파일 가져오기에 닿는다.
// - markPromptDrag 는 맨 위 줄과 헤더의 dragstart 에 data-client="drag-set-data"(effectAllowed, text/plain, 항목 끌기 종류, prompt)로 단다.
// - 끌기 중 dropEffect = 'move' 는 dragover 에 data-client="drop-effect". 바깥 칸의 dragover 는 요소의 위치와 높이(data-measure="self")와 clientY 를 서버로 보낸다.
// 원본과 다른 점(보고에도 적는다)
// - 헤더의 dragstart 에서 원본은 항목 이름만 든 작은 상자를 만들어 끌기 그림으로 쓴다(setDragImage). 규약에 그런 수단이 없어 브라우저의 기본 끌기 그림(끌고 있는 헤더 줄)이 쓰인다.
// - 종류·역할 칸은 원본 svelte 가 mount 때 값이 undefined 이면 첫 option 을 값으로 되써 넣는다(bind:value 의 규칙). 서버판은 DB 를 쓰지 않고 첫 option 을 보여 준다.
import {
    PROMPT_DATA_ITEM_ACTION as A,
} from '../../app/actions/UI/PromptDataItemActions'
import { hasPromptBlockRole, RISU_PROMPT_DRAG_TYPE } from '../../app/actions/UI/promptDataItemModel'
import { act, acts, classAttr, EMPTY, html, icon, styleAttr } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import type { ActionValue } from '../../app/session/actions'
import type { PromptItem } from '../../domain/prompt'
import { CheckInput } from './GUI/CheckInput'
import { NumberInput } from './GUI/NumberInput'
import { OptionInput } from './GUI/OptionInput'
import { SelectInput } from './GUI/SelectInput'
import { TextAreaInput } from './GUI/TextAreaInput'
import { TextInput } from './GUI/TextInput'
import { refArg } from '../core/refArg'

export interface PromptDataItemProps {
    promptItem: PromptItem
    onRemove?: ActRef
    moveUp?: ActRef
    moveDown?: ActRef
    onDrop?: ActRef
    isDragging?: boolean
    isOpened?: boolean
    draggedIndex?: number
    dragOverIndex?: number
    openedItemIndices?: ReadonlySet<number> | readonly number[]
    currentIndex?: number
    displayIndex?: number
    // 원본의 bind:draggedIndex, bind:dragOverIndex, bind:openedItemIndices 에서 값을 받는 동작 참조
    bindDraggedIndex?: ActRef
    bindDragOverIndex?: ActRef
    bindOpenedItemIndices?: ActRef
}

type Loose = Record<string, unknown> & { type: string }

// 원본 64-123행
function getName(item: Loose, ctx: ViewContext): string {
    const language = ctx.language
    if (item.name) {
        return String(item.name)
    }
    switch (item.type) {
        case 'plain': return language.formating.plain
        case 'jailbreak': return language.formating.jailbreak
        case 'chat': return language.Chat
        case 'persona': return language.formating.personaPrompt
        case 'description': return language.formating.description
        case 'authornote': return language.formating.authorNote
        case 'lorebook': return language.formating.lorebook
        case 'memory': return language.formating.memory
        case 'postEverything': return language.formating.postEverything
        case 'cot': return language.cot
        case 'chatML': return 'ChatML'
        default: return ''
    }
}

// select 안의 option 들. current 와 값이 같은 것이 골라진다.
async function options(entries: [string, string][], current: unknown, ctx: ViewContext): Promise<Html> {
    const parts: Html[] = []
    for (const [value, label] of entries) {
        parts.push(await OptionInput({ value, bound: value === current, children: html`${label}` }, ctx))
    }
    return html`${parts}`
}

export const PromptDataItem: Component<PromptDataItemProps> = async (props, ctx) => {
    const {
        promptItem, onRemove, moveUp, moveDown, onDrop, isDragging = false, isOpened = false, draggedIndex = -1,
        openedItemIndices = new Set<number>(), currentIndex = -1, bindDraggedIndex, bindDragOverIndex, bindOpenedItemIndices,
    } = props
    const item = promptItem as unknown as Loose
    const language = ctx.language
    const db = ctx.getDatabase()
    const index = currentIndex
    const ref = (name: string, extra: Record<string, ActionValue> = {}): ActRef => ({ name, args: { index, ...extra } })
    const dropArgs = { onDrop: refArg(onDrop) }
    // 원본 markPromptDrag(131-136행)
    const markPromptDrag = JSON.stringify({
        data: { 'text/plain': 'prompt', [RISU_PROMPT_DRAG_TYPE]: 'true', prompt: JSON.stringify(item) },
        effectAllowed: 'move',
    })

    // 맨 위 줄(원본 138-163행)
    const top = html`<div class="first:mt-0 w-full h-2" role="doc-pagebreak"${acts(
        { name: A.drop, event: 'drop', args: dropArgs, fields: ['dataTransferTypes'], dragtype: RISU_PROMPT_DRAG_TYPE, prevent: true, stop: true },
        { name: '', event: 'dragover', dragtype: RISU_PROMPT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: '', event: 'dragstart', client: 'drag-set-data', clientArg: markPromptDrag },
    )} draggable="true"></div>`

    // 헤더(원본 197-246행)
    const stopped = (target: ActRef | undefined) => act({ ...(target ?? { name: '' }), event: 'click', stop: true })
    const header = html`<div class="flex items-center w-full" draggable="true"${styleAttr(undefined, { cursor: 'grab' })}${acts(
        { name: A.dragStart, event: 'dragstart', args: { index, bindDraggedIndex: refArg(bindDraggedIndex) }, client: 'drag-set-data', clientArg: markPromptDrag },
        { name: A.dragEnd, event: 'dragend', args: { bindDraggedIndex: refArg(bindDraggedIndex), bindDragOverIndex: refArg(bindDragOverIndex) } },
        { name: A.toggleOpen, event: 'click', args: { index, isOpened, openedItemIndices: [...openedItemIndices], bindOpenedItemIndices: refArg(bindOpenedItemIndices) } },
    )}><span>${getName(item, ctx)}</span><div class="flex flex-1 justify-end"><button${stopped(onRemove)}>${icon('XIcon')}</button><button${stopped(moveDown)}>${icon('ArrowDown')}</button><button${stopped(moveUp)}>${icon('ArrowUp')}</button></div></div>`

    let body: Html = EMPTY
    if (isOpened) {
        const parts: Html[] = []
        const type = item.type
        const isPlainKind = type === 'plain' || type === 'jailbreak' || type === 'cot'

        parts.push(html`<span class="mt-6">${language.name}</span>`)
        parts.push(await TextInput({ value: item.name as string | undefined, bind: ref(A.setName) }, ctx))
        parts.push(html`<span class="mt-2">${language.type} </span>`)
        const typeEntries: [string, string][] = [
            ['plain', language.formating.plain],
            ['jailbreak', language.formating.jailbreak],
            ['chat', language.Chat],
            ['persona', language.formating.personaPrompt],
            ['description', language.formating.description],
            ['authornote', language.formating.authorNote],
            ['lorebook', language.formating.lorebook],
            ['memory', language.formating.memory],
            ['postEverything', language.formating.postEverything],
            ['chatML', 'chatML'],
            ['cache', language.cachePoint],
        ]
        if (db?.promptSettings.customChainOfThought) {
            typeEntries.push(['cot', language.cot])
        }
        parts.push(await SelectInput({ value: type, bind: ref(A.setType), children: await options(typeEntries, type, ctx) }, ctx))

        if (isPlainKind) {
            parts.push(html`<span>${language.specialType}</span>`)
            parts.push(await SelectInput({
                value: item.type2 as string,
                bind: ref(A.setType2),
                children: await options([['normal', language.noSpecialType], ['main', language.mainPrompt], ['globalNote', language.globalNote]], item.type2, ctx),
            }, ctx))
            parts.push(html`<span>${language.prompt}</span>`)
            parts.push(await TextAreaInput({ highlight: true, value: item.text as string, bind: ref(A.setText), instance: `prompt-${index}-text` }, ctx))
            parts.push(html`<span>${language.role}</span>`)
            parts.push(await SelectInput({
                value: item.role as string,
                bind: ref(A.setRole),
                children: await options([['user', language.user], ['bot', language.character], ['system', language.systemPrompt]], item.role, ctx),
            }, ctx))
        }
        if (type === 'chatML') {
            parts.push(html`<span>${language.prompt}</span>`)
            parts.push(await TextAreaInput({ highlight: true, value: item.text as string, bind: ref(A.setText), instance: `prompt-${index}-text` }, ctx))
        }
        if (type === 'cache') {
            parts.push(html`<span>${language.depth}</span>`)
            parts.push(await NumberInput({ value: item.depth as number, bind: ref(A.setDepth) }, ctx))
            parts.push(html`<span>${language.role}</span>`)
            parts.push(await SelectInput({
                value: item.role as string,
                bind: ref(A.setRole),
                children: await options([['all', language.all], ['user', language.user], ['assistant', language.character], ['system', language.systemPrompt]], item.role, ctx),
            }, ctx))
        }
        if (type === 'chat') {
            if (item.rangeStart !== -1000) {
                parts.push(html`<span>${language.rangeStart}</span>`)
                parts.push(await NumberInput({ value: item.rangeStart as number, bind: ref(A.setRangeStart) }, ctx))
                parts.push(html`<span>${language.rangeEnd}</span>`)
                if (item.rangeEnd === 'end') {
                    parts.push(await NumberInput({ value: 0, marginBottom: true, disabled: true }, ctx))
                    parts.push(await CheckInput({ name: language.untilChatEnd, check: true, onChange: ref(A.setUntilChatEnd, { untilEnd: false }) }, ctx))
                } else {
                    parts.push(await NumberInput({ value: item.rangeEnd as number, bind: ref(A.setRangeEnd), marginBottom: true }, ctx))
                    parts.push(await CheckInput({ name: language.untilChatEnd, check: false, onChange: ref(A.setUntilChatEnd, { untilEnd: true }) }, ctx))
                }
                if (db?.promptSettings.sendChatAsSystem) {
                    parts.push(await CheckInput({ name: language.chatAsOriginalOnSystem, check: item.chatAsOriginalOnSystem as boolean | undefined, bind: ref(A.setChatAsOriginalOnSystem) }, ctx))
                }
            }
            parts.push(await CheckInput({ name: language.advanced, check: item.rangeStart !== -1000, onChange: ref(A.chatPromptChange), className: 'my-2' }, ctx))
        }
        if (type === 'authornote') {
            parts.push(html`<span>${language.defaultPrompt}</span>`)
            parts.push(await TextInput({ value: item.defaultText as string | undefined, bind: ref(A.setDefaultText) }, ctx))
        }
        if (hasPromptBlockRole(item)) {
            if (!item.innerFormat) {
                parts.push(await CheckInput({ name: language.customInnerFormat, check: false, className: 'mt-2', onChange: ref(A.enableInnerFormat) }, ctx))
            } else {
                parts.push(html`<span>${language.innerFormat}</span>`)
                parts.push(await TextAreaInput({ highlight: true, value: item.innerFormat as string, bind: ref(A.setInnerFormat), instance: `prompt-${index}-innerFormat` }, ctx))
                parts.push(await CheckInput({ name: language.customInnerFormat, check: true, className: 'mt-2', onChange: ref(A.disableInnerFormat) }, ctx))
            }
            const role2 = (item.role2 as string | undefined) ?? 'system'
            parts.push(html`<span>${language.role}</span>`)
            parts.push(await SelectInput({
                value: role2,
                onchange: ref(A.setRole2),
                children: await options([['user', language.user], ['bot', language.character], ['system', language.systemPrompt]], role2, ctx),
            }, ctx))
        }
        body = html`${parts}`
    }

    // 바깥 칸(원본 164-250행)
    const main = html`<div${classAttr('flex flex-col border border-selected p-4 rounded-md bg-darkbg transition-all duration-200', { 'opacity-50': isDragging, 'scale-95': isDragging })}${acts(
        { name: A.dragOver, event: 'dragover', args: { index, draggedIndex, bindDragOverIndex: refArg(bindDragOverIndex) }, fields: ['dataTransferTypes', 'clientY'], measure: ['self'], dragtype: RISU_PROMPT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.drop, event: 'drop', args: dropArgs, fields: ['dataTransferTypes'], dragtype: RISU_PROMPT_DRAG_TYPE, prevent: true, stop: true },
    )}>${header}${body}</div>`
    return html`${top}${main}`
}

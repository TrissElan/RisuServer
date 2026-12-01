// 원본: reference/src/lib/SideBars/Scripts/RegexData.svelte
//
// 정규식 스크립트 편집 줄 하나. 동작은 src/app/actions/SideBars/Scripts/RegexDataActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - props: value(그릴 스크립트), onRemove·onClose·onOpen(부모의 동작 참조), idx(배열 안의 순번).
//   서버만 쓰는 prop source 는 이 스크립트가 DB 어디에 있는지(동작이 DB 를 고칠 때 찾는다)이다.
// - 원본의 value 는 부모가 bind:value={value[i]} 로 묶은 DB 의 스크립트다. 서버판은 영역을 그릴 때 source+idx 로 DB 에서 다시 읽는다
//   (영역이 다시 그려질 때 처음 받은 낡은 prop 을 쓰지 않는다). DB 에 그 자리가 없으면 받은 value 로 그린다.
// - 원본의 $state open 은 항목마다 따로이므로 지역 상태의 항목 식별자를 source+idx 로 준다.
// - <style> 의 범위 class(svelte-16lerlb)는 원본 svelte 가 단 요소(.seperator div, .endflex·.valuer 단추 둘)에만 단다.
// - 끌기: 원본은 SortableJS 가 항목 전체를 끌게 한다. 서버판은 머리 줄을 끌기 손잡이로 삼고(draggable), 바깥 칸을 놓는 자리로 삼는다.
//   끌기 데이터는 PromptDataItem·LoreBookData 와 같은 JSON 모양이다. SortableJS 의 chosenClass·ghostClass 표시는 HTML5 끌기로는 나오지 않는다(보고에 적었다).
import {
    REGEX_DATA, REGEX_DATA_ACTION as A, getOrder, regexDataLocalState, resolveRegexScript,
} from '../../../app/actions/SideBars/Scripts/RegexDataActions'
import { REGEX_DRAG_TYPE, REGEX_LIST_ACTION } from '../../../app/actions/SideBars/Scripts/RegexListActions'
import type { RegexListSource } from '../../../app/actions/SideBars/Scripts/RegexListActions'
import type { customscript } from '../../../domain/script'
import { act, acts, attr, classAttr, dep, EMPTY, html, icon, regionId, scopeClass } from '../../core'
import type { ActRef, Component, Html, ViewContext } from '../../core'
import { refArg } from '../../core/refArg'
import { Accordion } from '../../UI/Accordion'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'

const SCOPE = scopeClass('lib/SideBars/Scripts/RegexData.svelte')

export interface RegexDataProps {
    value: customscript
    onRemove?: ActRef
    onClose?: ActRef
    onOpen?: ActRef
    idx: number
    // 서버만 쓰는 값: 이 스크립트가 DB 어디에 있는지(동작이 DB 를 고칠 때 찾는다)
    source: RegexListSource
    // 서버만 쓰는 prop: 원본은 항목이 열려 있으면 SortableJS 를 없앤다. 목록이 그 값을 넘긴다.
    dragDisabled?: boolean
}

type Args = {
    source: RegexListSource
    idx: number
}

// 원본 RegexData.svelte:65-79 의 flags 배열(표시 이름, 값).
const FLAGS: readonly [string, string][] = [
    ['Global (g)', 'g'],
    ['Case Insensitive (i)', 'i'],
    ['Multi Line (m)', 'm'],
    ['Unicode (u)', 'u'],
    ['Dot All (s)', 's'],
    ['Move Top', '<move_top>'],
    ['Move Bottom', '<move_bottom>'],
    ['Repeat Back', '<repeat_back>'],
    ['IN CBS Parsing', '<cbs>'],
    ['No Newline Subfix', '<no_end_nl>'],
]

// 원본 31-36행: 플래그가 들어 있는지. 한 글자 플래그는 <...> 꼬리표를 뺀 글에서 찾는다.
function checkFlagContain(flag: string, matchFlag: string): boolean {
    if (flag.length === 1) {
        matchFlag = matchFlag.replace(/<(.+?)>/g, '')
    }
    return matchFlag.includes(flag)
}

// select 안의 option 들. current 와 값이 같은 것이 골라진다.
async function options(entries: [string, string][], current: unknown, ctx: ViewContext): Promise<Html> {
    const parts: Html[] = []
    for (const [value, label] of entries) {
        parts.push(await OptionInput({ value, bound: value === current, children: html`${label}` }, ctx))
    }
    return html`${parts}`
}

export const RegexData: Component<RegexDataProps> = async (props, ctx) => {
    const key = JSON.stringify([props.source, props.idx])
    return ctx.region(regionId(REGEX_DATA, key), [dep.local(REGEX_DATA), dep.db], (c) => renderRegexData(props, c))
}

async function renderRegexData(props: RegexDataProps, ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const args: Args = { source: props.source, idx: props.idx }
    const value = resolveRegexScript(ctx.getDatabase(), ctx.session, props.source, props.idx) ?? props.value
    const open = regexDataLocalState(ctx.local, props.source, props.idx).open.get()
    const dragEnabled = !(props.dragDisabled ?? false)
    const flag = value.flag ?? ''

    // 끌기 데이터(원본에는 없다. PromptDataItem·LoreBookData 와 같은 모양). 끌린 항목의 배열 순번을 담는다.
    const dragData = JSON.stringify({
        data: { [REGEX_DRAG_TYPE]: JSON.stringify({ idx: props.idx }) },
        effectAllowed: 'move',
    })
    const dragActs = dragEnabled ? act({ name: '', event: 'dragstart', client: 'drag-set-data', clientArg: dragData }) : EMPTY
    const dropActs = dragEnabled ? acts(
        { name: REGEX_LIST_ACTION.drop, event: 'drop', args: { source: props.source, index: props.idx }, fields: ['dataTransferTypes', 'dragData', 'clientY'], measure: ['self'], dragtype: REGEX_DRAG_TYPE, prevent: true, stop: true },
        { name: '', event: 'dragover', dragtype: REGEX_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
    ) : EMPTY

    // 머리 줄(원본 84-108행)
    const header = html`<div class="flex items-center transition-colors w-full "${dragEnabled ? attr('draggable', 'true') : ''}${dragActs}><button${classAttr('endflex valuer border-borderc ' + SCOPE)}${act({ name: A.toggleOpen, args: { ...args, onOpen: refArg(props.onOpen), onClose: refArg(props.onClose) } })}><span>${(value.comment ?? '').length === 0 ? 'Unnamed Script' : value.comment}</span></button><button${classAttr('valuer ' + SCOPE)}${act({ name: A.remove, args: { ...args, onRemove: refArg(props.onRemove), onClose: refArg(props.onClose) } })}>${icon('XIcon')}</button></div>`

    let body: Html = EMPTY
    if (open) {
        const parts: Html[] = []
        // 이름(원본 111-114행)
        parts.push(html`<span class="text-textcolor mt-6">${language.name}</span>`)
        parts.push(await TextInput({ size: 'sm', value: value.comment, bind: { name: A.setField, args: { ...args, field: 'comment' } }, onchange: { name: A.reloadGuiOnCommentChange } }, ctx))
        // 종류(원본 115-125행)
        parts.push(html`<span class="text-textcolor mt-4">Modification Type</span>`)
        parts.push(await SelectInput({
            value: value.type,
            bind: { name: A.setField, args: { ...args, field: 'type' } },
            children: await options([
                ['editinput', language.editInput],
                ['editoutput', language.editOutput],
                ['editprocess', language.editProcess],
                ['editdisplay', language.editDisplay],
                ['edittrans', language.editTranslationDisplay],
                ['disabled', language.disabled],
            ], value.type, ctx),
        }, ctx))
        // IN(원본 126-127행)
        parts.push(html`<span class="text-textcolor mt-6">IN:</span>`)
        parts.push(await TextInput({ size: 'sm', value: value.in, bind: { name: A.setField, args: { ...args, field: 'in' } } }, ctx))
        // OUT(원본 128-131행)
        parts.push(html`<span class="text-textcolor mt-6">OUT:</span>`)
        parts.push(await TextAreaInput({ highlight: true, autocomplete: 'off', size: 'sm', value: value.out, bind: { name: A.setField, args: { ...args, field: 'out' } }, onInput: { name: A.reloadGuiOnOutInput }, instance: `regex-${JSON.stringify([props.source, props.idx])}-out` }, ctx))
        // 플래그(원본 132-159행)
        if (value.ableFlag) {
            const flagButtons: Html[] = []
            for (let i = 0; i < FLAGS.length; i++) {
                const [label, flagValue] = FLAGS[i]
                const on = checkFlagContain(flagValue, flag)
                flagButtons.push(html`<button${classAttr('w-full bg-darkbg border-darkborderc text-sm py-1', {
                    'border-r-1': i % 2 === 0,
                    'border-b-1': i < FLAGS.length - 2,
                    'text-textcolor2': !on,
                    'text-textcolor': on,
                })}${act({ name: A.toggleFlag, args: { ...args, flag: flagValue } })}><span>${label}</span></button>`)
            }
            const accordion = await Accordion({
                styled: true,
                name: 'FLAGS',
                instance: `regex-flags-${JSON.stringify([props.source, props.idx])}`,
                children: html`<span class="text-textcolor mt-3">Normal Flag</span><div class="grid w-full grid-cols-2 rounded-md border border-darkborderc">${flagButtons}</div><span class="text-textcolor mt-3">Order Flag</span>${await NumberInput({ value: getOrder(flag), onChange: { name: A.changeOrder, args } }, ctx)}`,
            }, ctx)
            parts.push(accordion)
        }
        // Custom Flag(원본 160-167행)
        parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: value.ableFlag, bind: { name: A.setAbleFlag, args } }, ctx)}<span>Custom Flag</span></div>`)
        body = html`<div class="seperator p-2 ${SCOPE}">${parts.map((p) => html`${p} `)}</div>`
    }

    return html`<div class="w-full flex flex-col pt-2 mt-2 border-t border-t-selected first:pt-0 first:mt-0 first:border-0"${attr('data-risu-idx', props.idx)}${dropActs}>${header}${body}</div>`
}

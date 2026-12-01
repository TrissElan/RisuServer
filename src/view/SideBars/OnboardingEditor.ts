// 원본: reference/src/lib/SideBars/OnboardingEditor.svelte
//
// 캐릭터의 온보딩(채팅 시작 전 선택지)을 고치는 사이드바 칸. 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽고 그 자리에서 고쳤다.
// 서버판은 DB 와 selectedCharID 스토어를 읽고, 고치는 일은 동작(src/app/actions/SideBars/OnboardingEditorActions.ts)이 한다.
// 원본의 showPreview $state 는 ctx.local 이다. 미리보기 창(OnboardingModal)은 아직 옮겨지지 않아 notMoved 이다(보고의 남은 것).
// 원본 핸들러 → 동작은 OnboardingEditorActions.ts 머리 주석에 있다.
import { ONBOARDING_EDITOR, ONBOARDING_EDITOR_ACTION as A, onboardingEditorLocalState } from '../../app/actions/SideBars/OnboardingEditorActions'
import type { character } from '../../domain/character'
import type { CharacterOnboarding, OnboardingQuestion } from '../../domain/onboarding'
import { act, attr, dep, html, icon, notMoved, regionId, when } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import { Help } from '../Others/Help'
import { Button } from '../UI/GUI/Button'
import { CheckInput } from '../UI/GUI/CheckInput'
import { OptionInput } from '../UI/GUI/OptionInput'
import { SegmentedControl } from '../UI/GUI/SegmentedControl'
import { SelectInput } from '../UI/GUI/SelectInput'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'
import { TextInput } from '../UI/GUI/TextInput'

type Field = (path: (string | number)[]) => ActRef

export const OnboardingEditor: Component = async (_props, ctx) => {
    return ctx.region(regionId(ONBOARDING_EDITOR), [dep.db, dep.session('selectedCharID'), dep.local(ONBOARDING_EDITOR)], (c) => renderOnboardingEditor(c))
}

async function renderOnboardingEditor(ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()
    if (!db) {
        return html``
    }
    const language = ctx.language
    const char = db.characters[ctx.stores.selectedCharID.get()] as character
    const state = onboardingEditorLocalState(ctx.local)
    const showPreview = state.showPreview.get()
    const onboarding = char.onboarding
    const field: Field = (path) => ({ name: A.setField, args: { path } })

    const header = html`<span class="text-textcolor mt-4">${language.onboarding} ${await Help({ key: 'onboarding' }, ctx)}</span>`
    const enable = await CheckInput({
        check: !!onboarding?.enabled,
        name: language.onboardingEnable,
        onChange: { name: A.setEnabled },
    }, ctx)
    const body = onboarding?.enabled ? await enabledBody(ctx, onboarding, char.name, field) : html``
    // AGENTS.md 제외하는 기능 > OnboardingModal
    const preview = html``
    return html`${header}${enable}${body}${preview}`
}

// 원본 51-139행
async function enabledBody(ctx: ViewContext, onboarding: CharacterOnboarding, charName: string, field: Field): Promise<Html> {
    const language = ctx.language
    const modeOptions = [
        { value: 'form', label: language.onboardingModeForm },
        { value: 'html', label: language.onboardingModeHTML },
    ]
    const modeControl = await SegmentedControl({ value: onboarding.mode, options: modeOptions, size: 'sm', bind: field(['mode']) }, ctx)
    const previewButton = await Button({
        size: 'sm',
        styled: 'outlined',
        onclick: { name: A.openPreview },
        children: html`<span class="flex items-center gap-1.5">${icon('EyeIcon', { size: 14 })}${language.preview}</span>`,
    }, ctx)
    const floating = await CheckInput({ check: onboarding.floatingButton, name: language.onboardingFloatingButton, margin: false, bind: field(['floatingButton']) }, ctx)
    const title = await TextInput({ size: 'sm', fullwidth: true, value: onboarding.title, bind: field(['title']), placeholder: charName }, ctx)
    const content = onboarding.mode === 'html' ? await htmlBranch(ctx, onboarding, field) : await formBranch(ctx, onboarding, field)
    return html`<div class="flex flex-col gap-2 mt-2 p-3 rounded-md border border-darkborderc"><div class="flex items-center gap-2 flex-wrap">${modeControl}<div class="flex-1"></div>${previewButton}</div>${floating}<span class="text-textcolor2 text-sm">${language.onboardingTitle}</span>${title}${content}</div>`
}

// 원본 66-69행
async function htmlBranch(ctx: ViewContext, onboarding: CharacterOnboarding, field: Field): Promise<Html> {
    const language = ctx.language
    const area = await TextAreaInput({
        highlight: true,
        margin: 'none',
        autocomplete: 'off',
        value: onboarding.html,
        bind: field(['html']),
        placeholder: '<button risu-change-var-name="route" risu-change-var-value="a">A</button>',
        instance: 'onboarding/html',
    }, ctx)
    return html`<span class="text-textcolor2 text-sm">HTML</span>${area}<span class="text-xs text-textcolor2">${language.onboardingHTMLHint}</span>`
}

// 원본 70-137행
async function formBranch(ctx: ViewContext, onboarding: CharacterOnboarding, field: Field): Promise<Html> {
    const language = ctx.language
    const description = await TextAreaInput({
        margin: 'none',
        autocomplete: 'off',
        value: onboarding.description,
        bind: field(['description']),
        instance: 'onboarding/description',
    }, ctx)
    const questions = await Promise.all(onboarding.questions.map((question, i) => questionCard(ctx, question, i, onboarding.questions.length, field)))
    const addQuestion = html`<button class="mt-2 flex items-center justify-center gap-1 w-full py-2 rounded-md border border-dashed border-darkborderc text-sm text-textcolor2 hover:text-green-500 hover:border-green-500 transition-colors"${act({ name: A.addQuestion })}>${icon('PlusIcon', { size: 16 })}${language.onboardingAddQuestion}</button>`
    return html`<span class="text-textcolor2 text-sm">${language.description}</span>${description}${questions}${addQuestion}`
}

// 원본 74-132행의 질문 하나
async function questionCard(ctx: ViewContext, question: OnboardingQuestion, i: number, total: number, field: Field): Promise<Html> {
    const language = ctx.language
    const qField = (name: string): ActRef => field(['questions', i, name])
    const optionField = (j: number, name: string): ActRef => field(['questions', i, 'options', j, name])
    const up = html`<button class="text-textcolor2 hover:text-textcolor transition-colors disabled:opacity-30"${attr('disabled', i === 0, true)}${act({ name: A.moveQuestionUp, args: { index: i } })}>${icon('ArrowUp', { size: 16 })}</button>`
    const down = html`<button class="text-textcolor2 hover:text-textcolor transition-colors disabled:opacity-30"${attr('disabled', i === total - 1, true)}${act({ name: A.moveQuestionDown, args: { index: i } })}>${icon('ArrowDown', { size: 16 })}</button>`
    const remove = html`<button class="text-textcolor2 hover:text-draculared transition-colors"${act({ name: A.removeQuestion, args: { index: i } })}>${icon('TrashIcon', { size: 16 })}</button>`
    const title = await TextInput({ size: 'sm', fullwidth: true, value: question.title, bind: qField('title'), placeholder: language.onboardingQuestion }, ctx)
    const description = await TextInput({ size: 'sm', fullwidth: true, value: question.description, bind: qField('description'), placeholder: language.description }, ctx)
    const varName = await TextInput({ size: 'sm', fullwidth: true, value: question.varName, bind: qField('varName'), placeholder: 'varname' }, ctx)
    const typeSelect = await SelectInput({
        size: 'sm',
        value: question.type,
        bind: qField('type'),
        children: html`${await OptionInput({ value: 'single', bound: question.type === 'single', children: html`${language.onboardingTypeSingle}` }, ctx)}${await OptionInput({ value: 'multiple', bound: question.type === 'multiple', children: html`${language.onboardingTypeMultiple}` }, ctx)}${await OptionInput({ value: 'text', bound: question.type === 'text', children: html`${language.onboardingTypeText}` }, ctx)}`,
    }, ctx)
    const missing = when(!question.varName, () => html`<span class="text-xs text-draculared">${language.onboardingVarNameMissing}</span>`)
    let answer: Html
    if (question.type === 'text') {
        answer = await TextInput({ size: 'sm', fullwidth: true, value: question.placeholder, bind: qField('placeholder'), placeholder: language.onboardingPlaceholder }, ctx)
    } else {
        const options = await Promise.all(question.options.map(async (option, j) => html`<div class="flex items-center gap-2">${await TextInput({ size: 'sm', className: 'flex-1 min-w-0', value: option.label, bind: optionField(j, 'label'), placeholder: language.onboardingOptionLabel }, ctx)}${await TextInput({ size: 'sm', className: 'flex-1 min-w-0', value: option.value, bind: optionField(j, 'value'), placeholder: option.label || language.onboardingOptionValue }, ctx)}<button class="shrink-0 text-textcolor2 hover:text-draculared transition-colors"${act({ name: A.removeOption, args: { questionIndex: i, optionIndex: j } })}>${icon('XIcon', { size: 16 })}</button></div>`))
        const addOption = html`<button class="self-start flex items-center gap-1 text-sm text-textcolor2 hover:text-green-500 transition-colors"${act({ name: A.addOption, args: { questionIndex: i } })}>${icon('PlusIcon', { size: 14 })}${language.onboardingAddOption}</button>`
        answer = html`<div class="flex flex-col gap-1.5">${options}${addOption}</div>`
    }
    const required = await CheckInput({ check: question.required, name: language.onboardingRequired, margin: false, bind: qField('required') }, ctx)
    return html`<div class="flex flex-col gap-2 mt-2 p-3 rounded-md bg-darkbg border border-darkborderc"><div class="flex items-center gap-2"><span class="text-xs font-medium uppercase tracking-wider text-textcolor2">${language.onboardingQuestion} ${i + 1}</span><div class="flex-1"></div>${up}${down}${remove}</div>${title}${description}<div class="flex gap-2 flex-wrap"><div class="flex flex-col flex-1 min-w-32"><span class="text-xs text-textcolor2 mb-1">${language.onboardingVarName}</span>${varName}</div><div class="flex flex-col flex-1 min-w-32"><span class="text-xs text-textcolor2 mb-1">${language.type}</span>${typeSelect}</div></div>${missing}${answer}${required}</div>`
}

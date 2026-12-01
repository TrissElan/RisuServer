// 원본: reference/src/lib/Playground/PlaygroundTranslation.svelte
import { PLAYGROUND_TRANSLATION, PLAYGROUND_TRANSLATION_ACTION as A, playgroundTranslationLocalState } from '../../app/actions/Playground/PlaygroundTranslationActions'
import { localeLowerCase } from '../../shared/locale'
import { dep, EMPTY, html, join, regionId } from '../core'
import type { Component } from '../core'
import { Button } from '../UI/GUI/Button'
import { CheckInput } from '../UI/GUI/CheckInput'
import { OptionInput } from '../UI/GUI/OptionInput'
import { SelectInput } from '../UI/GUI/SelectInput'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'

interface LanguageCode {
    code: string
    name: string
}

// 원본: reference/src/ts/globalApi.svelte.ts:2355-2385 (getLanguageCodes)
function languageCodes(dbLanguage: string, browserLanguage: string): LanguageCode[] {
    let codes: LanguageCode[] = []
    for (let i = 0x41; i <= 0x5a; i++) {
        for (let j = 0x41; j <= 0x5a; j++) {
            codes.push({ code: String.fromCharCode(i) + String.fromCharCode(j), name: '' })
        }
    }
    const display = new Intl.DisplayNames([dbLanguage === 'cn' ? 'zh' : dbLanguage], { type: 'language', fallback: 'none' })
    codes = codes.map((v) => ({ code: localeLowerCase(v.code, browserLanguage), name: display.of(v.code) ?? '' }))
        .filter((v) => v.name)
    try {
        return codes.sort((a, b) => a.name.localeCompare(b.name, browserLanguage))
    } catch {
        return codes.sort((a, b) => a.name.localeCompare(b.name))
    }
}

export const PlaygroundTranslation: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_TRANSLATION), [dep.local(PLAYGROUND_TRANSLATION), dep.dbField('language'), dep.clientInfo], async (c) => {
        const state = playgroundTranslationLocalState(c.local, c.clientInfo.language)
        const sourceLang = state.sourceLang.get()
        const outputLang = state.outputLang.get()
        const codes = languageCodes(c.getDatabase()!.language, c.clientInfo.language)
        const options = async (selected: string) => {
            const rendered = await Promise.all(codes.map((lang) => OptionInput({
                value: lang.code, bound: selected === lang.code, children: html`${lang.name}`,
            }, c)))
            return join(rendered.flatMap((option, index) => index === 0 ? [option] : [' ', option]))
        }
        const bulk = state.bulk.get()
        const loading = state.loading.get()
        const keepContext = bulk
            ? await CheckInput({ check: state.keepContext.get(), bind: { name: A.setKeepContext }, children: html`Keep Context` }, c)
            : EMPTY
        return html`<span>${c.language.sourceLanguage}</span> ${await SelectInput({
            value: sourceLang, bind: { name: A.setSourceLang }, children: await options(sourceLang),
        }, c)} ${await TextAreaInput({ value: state.r.get(), bind: { name: A.setInput }, instance: 'PlaygroundTranslation/input' }, c)} <span>${c.language.translatorLanguage}</span> ${await SelectInput({
            value: outputLang, bind: { name: A.setOutputLang }, children: await options(outputLang),
        }, c)} ${await TextAreaInput({ value: state.output.get(), instance: 'PlaygroundTranslation/output' }, c)} ${await CheckInput({
            check: bulk, bind: { name: A.setBulk }, children: html`Bulk`,
        }, c)} ${keepContext} ${await Button({
            className: 'mt-4', onclick: { name: A.translate }, children: loading ? html`Loading... ${state.bulkProgressText.get()}` : html`Translate`,
        }, c)} ${await Button({ className: 'mt-4', onclick: { name: A.clearCache }, children: html`Clear Cache` }, c)}`
    })
}

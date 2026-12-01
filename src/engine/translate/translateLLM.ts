// LLM 으로 번역한다(translatorType 'llm').
import type { OpenAIChat } from '../../domain/chat'
import { defaultTranslatorPrompt, getCurrentTranslatorPresetFromState } from '../../domain/translator'
import type { LLMCacheStorage } from './llmCache'
import type { TranslateLLMArg, TranslatorDeps } from './types'

// 원본: reference/src/ts/translator/translator.ts:507-577
export async function translateLLM(
    deps: TranslatorDeps,
    cache: LLMCacheStorage,
    text: string,
    arg: TranslateLLMArg,
): Promise<string> {
    if (!arg.regenerate) {
        const cacheMatch = await cache.getItem(text)
        if (cacheMatch !== null) {
            return cacheMatch as string
        }
    }
    const styleDecodeRegex = /\<risu-style\>(.+?)\<\/risu-style\>/gms
    let styleDecodes: string[] = []
    text = text.replace(styleDecodeRegex, (match, p1) => {
        styleDecodes.push(p1)
        return `<style-data style-index="${styleDecodes.length - 1}"></style-data>`
    })

    const db = deps.getDatabase()
    const currentChar = deps.getSelectedCharacter()
    let translatorNote = ""
    if (arg.translatorNote) {
        translatorNote = arg.translatorNote
    }
    else if (currentChar?.type === "character") {
        translatorNote = currentChar.translatorNote ?? ""
    } else {
        translatorNote = ""
    }

    let formated: OpenAIChat[] = []
    const preset = getCurrentTranslatorPresetFromState(db)
    let prompt = preset.prompt || defaultTranslatorPrompt
    let parsedPrompt = deps.parseChatML(
        prompt.replaceAll('{{slot::from}}', arg.from).replaceAll('{{slot}}', arg.to).replaceAll('{{solt::content}}', text).replaceAll('{{slot::content}}', text).replaceAll('{{slot::tnote}}', translatorNote),
    )
    if (parsedPrompt) {
        formated = parsedPrompt
    }
    else {
        prompt = prompt.replaceAll('{{slot}}', arg.to).replaceAll('{{slot::tnote}}', translatorNote).replaceAll('{{slot::from}}', arg.from)
        formated = [
            {
                'role': 'system',
                'content': prompt
            },
            {
                'role': 'user',
                'content': text
            }
        ]
    }
    const rq = await deps.requestChatData({
        formated,
        bias: {},
        useStreaming: false,
        noMultiGen: true,
        maxTokens: preset.maxResponse,
    }, 'translate')

    if (rq.type === 'fail') {
        deps.dialog.alertError(rq.result)
        return text
    }
    if (rq.type === 'streaming' || rq.type === 'multiline') {
        deps.dialog.alertError('Unexpected response type')
        return text
    }
    const result = rq.result.replace(/<style-data style-index="(\d+)" ?\/?>/g, (match, p1) => {
        return styleDecodes[parseInt(p1)] ?? ''
    }).replace(/<\/style-data>/g, '')
    await cache.setItem(text, result)
    return result
}

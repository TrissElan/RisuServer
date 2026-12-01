// 글 번역: 캐시 확인, 줄 단위로 나누기, 덩어리마다 번역 방식 고르기, 다시 붙이기.
import { UnsupportedFeatureError } from '../../shared/unsupportedFeature'
import type { RunTranslatorExtraArg } from '../contracts/translate'
import { translateDeepL, translateDeepLX, translateGoogle } from './externalServices'
import type { DeepLXWaitState } from './externalServices'
import type { LLMCacheStorage } from './llmCache'
import { translateLLM } from './translateLLM'
import type { TranslateArg, TranslatorDeps } from './types'

// 원본: reference/src/ts/translator/translator.ts:22-25 (cache). 모듈 전역 변수였다. 만드는 함수가 돌려주는 객체 안에 둔다.
export interface TranslateTextCache {
    origin: string[]
    trans: string[]
}

// 원본: reference/src/ts/translator/translator.ts:22-25 (cache 의 처음 값)
export function createTranslateTextCache(): TranslateTextCache {
    return { origin: [''], trans: [''] }
}

// 원본: reference/src/ts/translator/translator.ts:27-28, 180-187 (bergamot). AGENTS.md '제외하는 기능': 브라우저 안에서 모델을 실행하는 기능(Bergamot 번역기).
// 고르는 분기는 남기고 지원하지 않는 기능이라는 오류를 낸다.
export interface TextTranslator {
    translate(text: string, reverse: boolean): Promise<string>
    runTranslator(text: string, reverse: boolean, from: string, target: string, exarg?: RunTranslatorExtraArg): Promise<string>
    translateVox(text: string): Promise<string>
    isExpTranslator(): boolean
}

// 원본에 없음. 조립. 묶는 원본: reference/src/ts/translator/translator.ts:39-255 (translate 39, runTranslator 57, translateVox 243, isExpTranslator 252)
export function createTextTranslator(
    deps: TranslatorDeps,
    llmCache: LLMCacheStorage,
    textCache: TranslateTextCache,
    wait: DeepLXWaitState,
): TextTranslator {
    // 원본: reference/src/ts/translator/translator.ts:121-241
    async function translateMain(text: string, arg: TranslateArg): Promise<string> {
        const db = deps.getDatabase()
        if (db.translatorType === 'llm') {
            const tr = arg.to || 'en'
            return translateLLM(deps, llmCache, text, { to: tr, from: arg.from, translatorNote: arg.translatorNote })
        }
        if (db.translatorType === 'deepl') {
            return translateDeepL(deps, text, arg)
        }
        if (db.translatorType === 'deeplX') {
            return translateDeepLX(deps, wait, text, arg)
        }
        if (db.translatorType == 'bergamot') {
            throw new UnsupportedFeatureError('bergamot', '지원하지 않는 기능: Bergamot 번역기는 브라우저 안에서 모델을 실행하므로 서버판에서 쓸 수 없습니다.')
        }
        return translateGoogle(deps, text, arg)
    }

    // 원본: reference/src/ts/translator/translator.ts:57-119
    async function runTranslator(text: string, reverse: boolean, from: string, target: string, exarg?: RunTranslatorExtraArg): Promise<string> {
        const arg = {

            from: reverse ? from : target,

            to: reverse ? target : from,

            host: 'translate.googleapis.com',

            translatorNote: exarg?.translatorNote
        }
        const texts = text.split('\n')
        let chunks: [string, boolean][] = [['', true]]

        for (let i = 0; i < texts.length; i++) {
            if (texts[i].startsWith('{{img')
                || texts[i].startsWith('{{raw')
                || texts[i].startsWith('{{video')
                || texts[i].startsWith('{{audio')
                && texts[i].endsWith('}}')
                || texts[i].length === 0) {
                chunks.push([texts[i], false])
                chunks.push(["", true])
            }
            else {
                chunks[chunks.length - 1][0] += texts[i]
            }
        }

        let fullResult: string[] = []

        for (const chunk of chunks) {
            if (chunk[1]) {
                const trimed = chunk[0].trim()
                if (trimed.length === 0) {
                    fullResult.push(chunk[0])
                    continue
                }
                const result = await translateMain(trimed, arg)

                if (result.startsWith('ERR::')) {
                    deps.dialog.alertError(result)
                    return text
                }


                fullResult.push(result.trim())
            }
            else {
                fullResult.push(chunk[0])
            }
        }

        const result = fullResult.join("\n").trim()

        textCache.origin.push(reverse ? result : text)

        textCache.trans.push(reverse ? text : result)


        return result
    }

    // 원본: reference/src/ts/translator/translator.ts:39-55
    async function translate(text: string, reverse: boolean): Promise<string> {
        let db = deps.getDatabase()
        if (!reverse) {
            const ind = textCache.origin.indexOf(text)
            if (ind !== -1) {
                return textCache.trans[ind]
            }
        }
        else {
            const ind = textCache.trans.indexOf(text)
            if (ind !== -1) {
                return textCache.origin[ind]
            }
        }

        return runTranslator(text, reverse, db.translator, db.aiModel.startsWith('novellist') ? 'ja' : 'en')
    }

    return {
        translate,
        runTranslator,
        // 원본: reference/src/ts/translator/translator.ts:243-250 (translateVox, jaTrans)
        translateVox: async (text: string) => await runTranslator(text, true, 'en', 'ja'),
        // 원본: reference/src/ts/translator/translator.ts:252-255
        isExpTranslator: () => {
            const db = deps.getDatabase()
            return db.translatorType === 'llm' || db.translatorType === 'deepl' || db.translatorType === 'deeplX'
        },
    }
}

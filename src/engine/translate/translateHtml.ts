// HTML 번역: HTML 을 읽어 글 노드만 번역하고 다시 HTML 로 내보낸다.
import type { character, groupChat } from '../../domain/character'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import { UnsupportedFeatureError } from '../../shared/unsupportedFeature'
import type { HtmlDomNode } from '../../ports/htmlDom'
import type { Translate } from '../contracts/translate'
import { applyEdittransRegex } from './edittransRegex'
import { getNodetextToSentence } from './nodeText'
import type { LLMCacheStorage } from './llmCache'
import { translateLLM } from './translateLLM'
import type { TranslateHtmlDocument, TranslateHtmlElement, TranslatorDeps } from './types'

const TEXT_NODE = 3
const ELEMENT_NODE = 1

export interface HtmlTranslatorParts {
    deps: TranslatorDeps
    llmCache: LLMCacheStorage
    translate: Translate
    isExpTranslator: () => boolean
    getLLMCache: (text: string) => Promise<string | null>
}

// 원본: reference/src/ts/translator/translator.ts:257-501
export function createHtmlTranslator(parts: HtmlTranslatorParts) {
    const { deps, llmCache, translate, isExpTranslator, getLLMCache } = parts
    const edittransCtx = {
        getDatabase: () => deps.getDatabase(),
        getModuleRegexScripts: () => deps.getModuleRegexScripts(),
        parseCbs: deps.parseCbs,
        logger: deps.logger,
    }

    return async function translateHTML(
        html: string,
        reverse: boolean,
        charArg: simpleCharacterArgument | string = '',
        chatID: number = undefined as unknown as number,
        regenerate = false,
    ): Promise<string> {
        if (!html) {
            return html
        }
        let alwaysExistChar: character | groupChat | simpleCharacterArgument
        if (charArg !== '') {
            if (typeof (charArg) === 'string') {
                alwaysExistChar = deps.getSelectedCharacter() as character | groupChat
            }
            else {
                alwaysExistChar = charArg
            }
        } else {
            alwaysExistChar = {
                type: 'simple',
                customscript: [],
                virtualscript: null as unknown as string, // 원본 값 그대로 null
                emotionImages: [],
                chaId: 'simple'
            }
        }
        let db = deps.getDatabase()
        let DoingChat = deps.isDoingChat()
        if (DoingChat) {
            if (isExpTranslator()) {
                if (!(db.translatorType === 'llm' && await getLLMCache(html) !== null)) {
                    return html
                }
            }
        }
        if (db.translatorType === 'llm') {
            const tr = db.translator || 'en'
            const from = db.translatorInputLanguage
            const r = await translateLLM(deps, llmCache, html, { to: tr, from: from as string, regenerate })
            if (db.playMessageOnTranslateEnd) {
                // 원본: audio.play().catch(() => {}). 소리는 사용자 브라우저에서 나므로 실패해도 번역은 계속한다.
                try {
                    Promise.resolve(deps.playTranslateEndSound()).catch(() => {})
                } catch {
                }
            }

            return applyEdittransRegex(edittransCtx, r, charArg, alwaysExistChar, chatID)
        }
        if (db.translatorType == "bergamot" && db.htmlTranslation) {
            throw new UnsupportedFeatureError('bergamot', '지원하지 않는 기능: Bergamot 번역기는 브라우저 안에서 모델을 실행하므로 서버판에서 쓸 수 없습니다.')
        }
        const dom: TranslateHtmlDocument = deps.htmlCodec.parse(html)

        let promises: Promise<void>[] = []
        let translationChunks: {
            chunks: string[],
            resolvers: ((text: string) => void)[]
        }[] = [{
            chunks: [],
            resolvers: []
        }]


        async function translateTranslationChunks(force: boolean = false, additionalChunkLength = 0) {
            if (translationChunks.length === 0 || !needSuperChunkedTranslate()) {
                return
            }

            const currentChunk = translationChunks[translationChunks.length - 1]
            const text: string = currentChunk.chunks.join('\n■\n')

            if (!force && text.length + additionalChunkLength < 5000) {
                return
            }

            translationChunks.push({
                chunks: [],
                resolvers: []
            })

            if (!text) {
                return
            }

            const translated = await translate(text, reverse)

            const split = translated.split('■')

            if (split.length !== currentChunk.chunks.length) {
                //try translating one by one
                for (let i = 0; i < currentChunk.chunks.length; i++) {
                    currentChunk.resolvers[i](
                        await translate(currentChunk.chunks[i]
                            , reverse))
                }
            }

            for (let i = 0; i < split.length; i++) {
                currentChunk.resolvers[i](split[i])
            }


        }

        async function translateNodeText(node: HtmlDomNode, reprocessDisplayScript: boolean = false) {
            if ((node.textContent as string).trim().length !== 0) {
                if (needSuperChunkedTranslate()) {
                    const prm = new Promise<string>((resolve) => {
                        translateTranslationChunks(false, (node.textContent as string).length)
                        translationChunks[translationChunks.length - 1].resolvers.push(resolve)
                        translationChunks[translationChunks.length - 1].chunks.push(node.textContent as string)
                    })

                    node.textContent = await prm
                    return
                }

                const translateChunks = (node.textContent || '').split(/\n\n+/g)
                let translatedChunksPromises: Promise<string>[] = []
                for (const chunk of translateChunks) {
                    const translatedPromise = translate(chunk, reverse)
                    translatedChunksPromises.push(translatedPromise)
                }

                const translatedChunks = await Promise.all(translatedChunksPromises)
                let translated = translatedChunks.join("\n\n")
                if (!reprocessDisplayScript) {
                    node.textContent = translated
                    return
                }

                const { data: processedTranslated } = await deps.processScriptFull(
                    alwaysExistChar,
                    translated,
                    "editdisplay",
                    chatID
                )
                // If the translation is the same, don't replace the node
                if (translated == processedTranslated) {
                    node.textContent = processedTranslated
                    deps.applyMarkdownToNode(node)
                    return
                }

                // Replace the old node with the new one
                const newNode = dom.createElement(
                    node.nodeType === TEXT_NODE ? "span" : node.nodeName
                )
                newNode.innerHTML = processedTranslated;
                node.replaceWith(newNode)
                deps.applyMarkdownToNode(newNode)
            }
        }

        // Recursive function to translate all text nodes
        async function translateNode(node: HtmlDomNode, parent?: HtmlDomNode): Promise<void> {
            if (node.nodeType === TEXT_NODE) {
                // Translate the text content of the node
                if (node.textContent && parent) {
                    const parentName = parent.nodeName.toLowerCase()
                    if (parentName === 'script' || parentName === 'style') {
                        return
                    }
                    if (promises.length > 10) {
                        await Promise.all(promises)
                        promises = []
                    }
                    promises.push(translateNodeText(node))
                }
            } else if (node.nodeType === ELEMENT_NODE) {
                const element = node as TranslateHtmlElement
                // Translate child nodes
                //skip if it's a script or style tag
                if (node.nodeName.toLowerCase() === 'script' || node.nodeName.toLowerCase() === 'style') {
                    return
                }
                // combineTranslation feature
                if (
                    db.combineTranslation &&
                    node.nodeName.toLowerCase() === "p"
                ) {
                    const children = Array.from(node.childNodes)
                    const blacklist = ["img", "iframe", "script", "style", "div", "button", "audio", "video"]
                    const hasBlacklistChild = children.some((child) =>
                        blacklist.includes(child.nodeName.toLowerCase())
                    )
                    if (!hasBlacklistChild && element.getAttribute('translate') !== 'no') {
                        const text = getNodetextToSentence(node)
                        const sentences = text.split("\n")
                        if (sentences.length > 1) {
                            // Multiple sentences seperated by <br> tags
                            // reconstruct the p tag
                            element.innerHTML = ""
                            for (const sentence of sentences) {
                                const newNode = dom.createElement("span")
                                newNode.textContent = sentence
                                element.appendChild(newNode)
                                await translateNodeText(newNode, true)
                                element.appendChild(dom.createElement("br"))
                            }
                        } else {
                            // Single sentence
                            element.innerHTML = sentences[0]
                            await translateNodeText(node, true)
                        }
                        return
                    }
                }

                for (const child of Array.from(node.childNodes)) {
                    if (node.nodeType === ELEMENT_NODE && element.getAttribute('translate') === 'no') {
                        continue
                    }
                    await translateNode(child, node)
                }
            }
        }


        // Start translation from the body element
        await translateNode(dom.body)

        await translateTranslationChunks(true, 0)

        await Promise.all(promises)
        // Serialize the DOM back to HTML
        let translatedHTML = deps.htmlCodec.serialize(dom)
        // Remove the outer <html|body|head> tags
        translatedHTML = translatedHTML.replace(/<\/?(html|body|head)[^>]*>/g, '')

        translatedHTML = applyEdittransRegex(edittransCtx, translatedHTML, charArg, alwaysExistChar, chatID)

        // Return the translated HTML, excluding the outer <body> tags if needed
        return translatedHTML

        // 원본: reference/src/ts/translator/translator.ts:503-505
        function needSuperChunkedTranslate() {
            return deps.getDatabase().translatorType === 'deeplX'
        }
    }
}

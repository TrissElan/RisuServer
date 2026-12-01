// 번역 뒤에 적용하는 edittrans 정규식 스크립트.
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { customscript } from '../../domain/script'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import type { Logger } from '../../ports/logger'
import type { RisuChatParser } from '../contracts/cbs'

// 원본이 전역에서 읽던 것: getDatabase().presetRegex, getModuleRegexScripts(), risuChatParser, console.error
export interface EdittransContext {
    getDatabase(): Pick<Database, 'presetRegex'>
    getModuleRegexScripts(): customscript[] | null | undefined
    parseCbs: RisuChatParser
    logger: Logger
}

// 원본: reference/src/ts/translator/translator.ts:624-629
interface pEdittransScript {
    script: customscript
    flag: string
    order: number
    actions: string[]
}

// 원본: reference/src/ts/translator/translator.ts:631-752
export function applyEdittransRegex(
    ctx: EdittransContext,
    text: string,
    charArg: simpleCharacterArgument | string,
    alwaysExistChar: character | groupChat | simpleCharacterArgument,
    chatID = -1
): string {
    if (charArg === '') return text

    const db = ctx.getDatabase()
    let scripts: customscript[] = []
    scripts = (db.presetRegex ?? []).concat(ctx.getModuleRegexScripts() ?? []).concat(alwaysExistChar?.customscript ?? [])

    const parsedScripts: pEdittransScript[] = []
    let orderChanged = false

    for (const script of scripts) {
        if (script.type !== 'edittrans') {
            continue
        }
        if (!script.in) {
            continue
        }

        let flag = 'g'
        if (script.ableFlag) {
            flag = script.flag || 'g'
        }

        let order = 0
        const actions: string[] = []

        //parse custom flags, same as processScriptFull
        flag = flag.replace(/<(.+?)>/g, (v: string, p1: string) => {
            const meta = p1.split(',').map((v) => v.trim())
            for (const m of meta) {
                if (m.startsWith('order ')) {
                    order = parseInt(m.substring(6))
                    orderChanged = true
                }
                else {
                    actions.push(m)
                }
            }

            return ''
        })

        if (actions.includes('move_top') || actions.includes('move_bottom')) {
            flag = flag.replace('g', '') //temperary fix
        }

        //remove unsupported flag
        flag = flag.trim().replace(/[^dgimsuvy]/g, '')

        //remove repeated flags
        flag = flag.split('').filter((v, i, a) => a.indexOf(v) === i).join('')

        if (flag.length === 0) {
            flag = 'u'
        }

        parsedScripts.push({ script, flag, order, actions })
    }

    if (orderChanged) {
        parsedScripts.sort((a, b) => b.order - a.order) //sort by order
    }

    for (const pscript of parsedScripts) {
        try {
            const script = pscript.script

            let input = script.in
            if (pscript.actions.includes('cbs')) {
                input = ctx.parseCbs(input, { chatID: chatID })
            }

            const reg = new RegExp(input, pscript.flag)
            const outScript = script.out.replaceAll("$n", "\n")

            if (pscript.actions.includes('move_top') || pscript.actions.includes('move_bottom')) {
                const isGlobal = pscript.flag.includes('g')
                const matchAll = isGlobal ? text.matchAll(reg) : [text.match(reg)]
                text = text.replace(reg, "")
                for (const matched of matchAll) {
                    if (matched) {
                        const inData = matched[0]
                        const out = outScript
                            .replace(/(?<!\$)\$[0-9]+/g, (v) => {
                                const index = parseInt(v.substring(1))
                                if (index < matched.length) {
                                    return matched[index]
                                }
                                return v
                            })
                            .replace(/\$\&/g, inData)
                            //kept identical to processScriptFull, where parseInt on a group name never resolves
                            .replace(/(?<!\$)\$<([^>]+)>/g, (v) => {
                                const groupName = parseInt(v.substring(2, v.length - 1))
                                if (matched.groups && matched.groups[groupName]) {
                                    return matched.groups[groupName]
                                }
                                return v
                            })
                        if (pscript.actions.includes('move_top')) {
                            text = out + '\n' + text
                        }
                        else {
                            text = text + '\n' + out
                        }
                    }
                }
            }
            else {
                text = text.replace(reg, outScript)
            }
        } catch (error) {
            ctx.logger.error(error)
        }
    }
    return text
}

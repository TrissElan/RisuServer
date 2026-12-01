// 정규식 스크립트 적용. 원본의 processScriptFull 과 그 캐시.
import { safeStructuredClone } from '../../shared/clone'
import type { customscript } from '../../domain/script'
import { createAssetRegex } from '../../domain/assetSyntax'
import type { CbsConditions } from '../contracts/cbs'
import type { RegexScriptContext, RegexTargetCharacter, ScriptMode } from './types'

// 원본: reference/src/ts/process/scripts.ts:15-15
const dreg = /{{data}}/g

// 원본: reference/src/ts/process/scripts.ts:20-24
type pScript = {
    script: customscript,
    order: number
    actions: string[]
}

// 원본: reference/src/ts/process/scripts.ts:68-97 (모듈 전역 캐시는 만드는 함수가 돌려주는 객체 안에 둔다)
export interface RegexScriptProcessor {
    // 원본: reference/src/ts/process/scripts.ts:26-28
    processScript(ctx: RegexScriptContext, char: RegexTargetCharacter, data: string, mode: ScriptMode, cbsConditions?: CbsConditions): Promise<string>
    // 원본: reference/src/ts/process/scripts.ts:99-387
    processScriptFull(ctx: RegexScriptContext, char: RegexTargetCharacter, data: string, mode: ScriptMode, chatID?: number, cbsConditions?: CbsConditions): Promise<{data: string, emoChanged: boolean}>
    // 원본: reference/src/ts/process/scripts.ts:95-97
    resetScriptCache(): void
}

// 원본: reference/src/ts/process/scripts.ts:68-387 (bestMatchCache, processScriptCache 와 그것을 쓰는 함수들)
export function createRegexScriptProcessor(): RegexScriptProcessor {
    const bestMatchCache = new Map<string, string>()
    let processScriptCache = new Map<string, string>()

    // 원본: reference/src/ts/process/scripts.ts:71-80
    function generateScriptCacheKey(ctx: RegexScriptContext, scripts: customscript[], data: string, mode: ScriptMode, chatID = -1, cbsConditions: CbsConditions = {}) {
        let hash = data + '|||' + mode + '|||';
        for (const script of scripts) {
            if(script.type !== mode){
                continue
            }
            hash += `${script.flag?.includes('<cbs>') ? ctx.parseCbs(script.in, { chatID: chatID, cbsConditions }) : script.in}|||${script.out}${chatID}|||${script.flag ?? ''}|||${script.ableFlag ? 1 : 0}`;
        }
        return hash;
    }

    // 원본: reference/src/ts/process/scripts.ts:82-89
    function cacheScript(hash:string, result:string){
        processScriptCache.set(hash, result)

        if(processScriptCache.size > 1000){
            processScriptCache.delete(processScriptCache.keys().next().value!)
        }

    }

    // 원본: reference/src/ts/process/scripts.ts:91-93
    function getScriptCache(hash:string){
        return processScriptCache.get(hash)
    }

    // 원본: reference/src/ts/process/scripts.ts:95-97
    function resetScriptCache(){
        processScriptCache = new Map()
    }

    // 원본: reference/src/ts/process/scripts.ts:99-387
    async function processScriptFull(ctx: RegexScriptContext, char:RegexTargetCharacter, data:string, mode:ScriptMode, chatID = -1, cbsConditions:CbsConditions = {}){
        const db = ctx.database
        let emoChanged = false
        data = await ctx.runLuaEditTrigger(char, mode, data, { index:chatID })

        if(mode === 'editdisplay'){
            const currentChar = ctx.currentCharacter
            if(currentChar.type !== 'group'){
                try{
                    const d = await ctx.runDisplayTrigger(currentChar, {
                        chat: ctx.currentChat,
                        displayMode: true,
                        displayData: data
                    })

                    data = d?.displayData ?? data
                }
                catch(e){
                    ctx.logger.error(e)
                }
            }
        }

        for(const plugin of ctx.getScriptHandlers(mode)){
            const res = await plugin(data)
            if(res !== null && res !== undefined){
                data = res
            }
        }

        data = ctx.parseCbs(data, { chatID: chatID, cbsConditions })
        const scripts = (db.presetRegex ?? []).concat(char.customscript).concat(ctx.getModuleRegexScripts())
        const hash = generateScriptCacheKey(ctx, scripts, data, mode, chatID, cbsConditions)
        const cached = getScriptCache(hash)
        if(cached){
            return {data: cached, emoChanged: false}
        }

        if(scripts.length === 0){
            cacheScript(hash, data)
            return {data, emoChanged}
        }
        function executeScript(pscript:pScript){
            const script = pscript.script

            if(script.in === ''){
                return
            }

            if(script.type === mode){

                let outScript2 = script.out.replaceAll("$n", "\n")
                let outScript = outScript2.replace(dreg, "$&")
                let flag = 'g'
                if(script.ableFlag){
                    flag = script.flag || 'g'
                }
                if(outScript.startsWith('@@move_top') || outScript.startsWith('@@move_bottom') || pscript.actions.includes('move_top') || pscript.actions.includes('move_bottom')){
                    flag = flag.replace('g', '') //temperary fix
                }
                if(outScript.endsWith('>') && !pscript.actions.includes('no_end_nl')){
                    outScript += '\n'
                }
                //remove unsupported flag
                flag = flag.trim().replace(/[^dgimsuvy]/g, '')

                //remove repeated flags
                flag = flag.split('').filter((v, i, a) => a.indexOf(v) === i).join('')

                if(flag.length === 0){
                    flag = 'u'
                }

                let input = script.in
                if(pscript.actions.includes('cbs')){
                    input = ctx.parseCbs(input, { chatID: chatID, cbsConditions })
                }

                const reg = new RegExp(input, flag)
                if(outScript.startsWith('@@') || pscript.actions.length > 0){
                    if(reg.test(data)){
                        if(outScript.startsWith('@@emo ')){
                            const emoName = script.out.substring(6).trim()
                            let charemotions = ctx.emotions.get()
                            let tempEmotion = charemotions[char.chaId]
                            if(!tempEmotion){
                                tempEmotion = []
                            }
                            if(tempEmotion.length > 4){
                                tempEmotion.splice(0, 1)
                            }
                            if(char.type !== 'simple'){
                                for(const emo of char.emotionImages){
                                    if(emo[0] === emoName){
                                        const emos:[string, string,number] = [emo[0], emo[1], ctx.clock.now()]
                                        tempEmotion.push(emos)
                                        charemotions[char.chaId] = tempEmotion
                                        ctx.emotions.set(charemotions)
                                        emoChanged = true
                                        break
                                    }
                                }
                            }
                        }
                        else if((outScript.startsWith('@@inject') || pscript.actions.includes('inject')) && chatID !== -1){
                            ctx.overwriteMessageData(chatID, data)
                            data = data.replace(reg, "")
                        }
                        else if(
                            outScript.startsWith('@@move_top') || outScript.startsWith('@@move_bottom') ||
                            pscript.actions.includes('move_top') || pscript.actions.includes('move_bottom')
                        ){
                            const isGlobal = flag.includes('g')
                            const matchAll = isGlobal ? data.matchAll(reg) : [data.match(reg)]
                            data = data.replace(reg, "")
                            for(const matched of matchAll){
                                if(matched){
                                    const inData = matched[0]
                                    let out = outScript.replace('@@move_top ', '').replace('@@move_bottom ', '')
                                        .replace(/(?<!\$)\$[0-9]+/g, (v)=>{
                                            const index = parseInt(v.substring(1))
                                            if(index < matched.length){
                                                return matched[index]
                                            }
                                            return v
                                        })
                                        .replace(/\$\&/g, inData)
                                        .replace(/(?<!\$)\$<([^>]+)>/g, (v) => {
                                            const groupName = parseInt(v.substring(2, v.length - 1))
                                            if(matched.groups && matched.groups[groupName]){
                                                return matched.groups[groupName]
                                            }
                                            return v
                                        })
                                    if(outScript.startsWith('@@move_top') || pscript.actions.includes('move_top')){
                                        data = out + '\n' +data
                                    }
                                    else{
                                        data = data + '\n' + out
                                    }
                                }
                            }
                        }
                        else{
                            data = ctx.parseCbs(data.replace(reg, outScript), { chatID: chatID, cbsConditions })
                        }
                    }
                    else{
                        if((outScript.startsWith('@@repeat_back') || pscript.actions.includes('repeat_back'))  && chatID !== -1){
                            const v = outScript.split(' ', 2)[1]
                            const selchar = ctx.currentCharacter
                            const chat = selchar.chats[selchar.chatPage]
                            let lastChat = chat.fmIndex === -1 ? selchar.firstMessage : selchar.alternateGreetings![chat.fmIndex!]
                            let pointer = chatID - 1
                            while(pointer >= 0){
                                if(chat.message[pointer].role === chat.message[chatID].role){
                                    lastChat = chat.message[pointer].data
                                    break
                                }
                                pointer--
                            }

                            const r = lastChat.match(reg)!
                            if(!v){
                                data = data + r[0]
                            }
                            else if(r[0]){
                                switch(v){
                                    case 'end':
                                        data = data + r[0]
                                        break
                                    case 'start':
                                        data = r[0] + data
                                        break
                                    case 'end_nl':
                                        data = data + "\n" + r[0]
                                        break
                                    case 'start_nl':
                                        data = r[0] + "\n" + data
                                        break
                                }

                            }
                        }
                    }
                }
                else{
                    data = ctx.parseCbs(data.replace(reg, outScript), { chatID: chatID, cbsConditions })
                }
            }
        }

        let parsedScripts:pScript[] = []
        let orderChanged = false
        for (const script of scripts){
            if(script.ableFlag && script.flag?.includes('<')){
                const rregex = /<(.+?)>/g
                const scriptData = safeStructuredClone(script)
                let order = 0
                const actions:string[] = []
                scriptData.flag = scriptData.flag?.replace(rregex, (v:string, p1:string) => {
                    const meta = p1.split(',').map((v) => v.trim())
                    for(const m of meta){
                        if(m.startsWith('order ')){
                            order = parseInt(m.substring(6))
                            orderChanged = true
                        }
                        else{
                            actions.push(m)
                        }
                    }

                    return ''
                })
                parsedScripts.push({
                    script: scriptData,
                    order,
                    actions
                })
                continue
            }
            parsedScripts.push({
                script,
                order: 0,
                actions: []
            })
        }

        if(orderChanged){
            parsedScripts.sort((a, b) => b.order - a.order) //sort by order
        }
        for (const script of parsedScripts){
            try {
                executeScript(script)
            } catch (error) {
                ctx.logger.error(error)
            }
        }

        if(db.dynamicAssets && (char.type === 'simple' || char.type === 'character') && char.additionalAssets && char.additionalAssets.length > 0){
            if((!db.dynamicAssetsEditDisplay && mode === 'editdisplay')
                || mode === 'editinput' || mode === 'editprocess'){
                cacheScript(hash, data)
                return {data, emoChanged}
            }
            const assetNames = char.additionalAssets.map((v) => v[0])

            const moduleAssets = ctx.getModuleAssets()
            if(moduleAssets.length > 0){
                for(const asset of moduleAssets){
                    assetNames.push(asset[0])
                }
            }

            const processer = await ctx.createSimilarityIndex(assetNames)
            // 원본: reference/src/ts/process/scripts.ts:362
            const matches = data.matchAll(createAssetRegex())

            for(const match of matches){
                const type = match[1]
                const assetName = match[2]
                const cacheKey = char.chaId + '::' + assetName
                if(type !== 'emotion' && type !== 'source'){
                    if(bestMatchCache.has(cacheKey)){
                        data = data.replaceAll(match[0], `{{${type}::${bestMatchCache.get(cacheKey)}}}`)
                    }
                    else if(!assetNames.includes(assetName)){
                        const searched = await processer.similaritySearch(assetName)
                        const bestMatch = searched[0]
                        if(bestMatch){
                            data = data.replaceAll(match[0], `{{${type}::${bestMatch}}}`)
                            bestMatchCache.set(cacheKey, bestMatch)
                        }
                    }
                }
            }
        }

        cacheScript(hash, data)

        return {data, emoChanged}
    }

    // 원본: reference/src/ts/process/scripts.ts:26-28
    async function processScript(ctx: RegexScriptContext, char:RegexTargetCharacter, data:string, mode:ScriptMode, cbsConditions:CbsConditions = {}){
        return (await processScriptFull(ctx, char, data, mode, -1, cbsConditions)).data
    }

    return { processScript, processScriptFull, resetScriptCache }
}

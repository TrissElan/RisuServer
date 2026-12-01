// CBS 해석기: risuChatParser 와 그것이 쓰는 매처, 블록 문법(#if, #when, #each, #pure, #escape, #func 등).
import type { character } from '../../domain/character'
import { safeStructuredClone } from '../../shared/clone'
import { pickHashRand } from '../../shared/random'
import { localeLowerCase } from '../../shared/locale'
import type { RisuChatParser, RisuChatParserArg } from '../contracts/cbs'
import type { CBSRegisterArg, CbsContext, CbsFunctionEntry, RegisterCallback, matcherArg } from './types'
import { registerCBS } from './registerCbs'
import { calcString } from './calc'
import { getChatVar, getGlobalChatVar, setChatVar } from './chatVar'
import { createDateTimeFormat } from './dateTime'
import { risuEscape } from './escape'

type blockMatch = 'ignore'|'parse'|'nothing'|'ifpure'|'pure'|'each'|'function'|'pure-display'|'normalize'|'escape'|'newif'|'newif-falsy'

type BlockStart = {type:blockMatch,type2?:string,funcArg?:string[],mode?:string}

// 원본: reference/src/ts/parser/parser.svelte.ts:1307,1317 (blockStartMatcher 가 부르던 chatVar.svelte 의 getChatVar, getGlobalChatVar)
// #when 의 ::var, ::toggle 등이 변수를 읽는 곳.
export interface WhenVars {
    getChatVar(key: string): string
    getGlobalChatVar(key: string): string
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1158-1180
const legacyBlockMatcher = (p1:string,matcherArg:matcherArg) => {
    const bn = p1.indexOf('\n')

    if(bn === -1){
        return null
    }

    const logic = p1.substring(0, bn)
    const content = p1.substring(bn + 1)
    const statement = logic.split(" ", 2)

    switch(statement[0]){
        case 'if':{
            if(["","0","-1"].includes(statement[1])){
                return ''
            }

            return content.trim()
        }
    }

    return null
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1184-1194
export function parseArray(p1:string): unknown[]{
    try {
        const arr = JSON.parse(p1)
        if(Array.isArray(arr)){
            return arr
        }
        return p1.split('§')
    } catch (error) {
        return p1.split('§')
    }
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1196-1202
export function parseDict(p1 :string): {[key:string]: unknown}{
    try {
        return JSON.parse(p1)
    } catch (error) {
        return {}
    }
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1204-1211
export function makeArray(p1: unknown[]): string{
    return JSON.stringify(p1.map((f) => {
        if(typeof(f) === 'string'){
            return f.replace(/::/g, '\\u003A\\u003A')
        }
        return f
    }))
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1213-1485
export function blockStartMatcher(p1:string, vars: WhenVars):BlockStart{
    if(p1.startsWith('#if') || p1.startsWith('#if_pure ')){
        const statement = p1.split(' ', 2)
        const state = statement[1]
        if(state === 'true' || state === '1'){
            return {
                type:   p1.startsWith('#if_pure') ? 'ifpure' :
                        'parse'
            }
        }
        return {type:'ignore'}
    }

    if(p1.startsWith('#when')){
        if(p1.startsWith('#when ')){
            const statement = p1.split(' ', 2)
            const state = statement[1]
            return {type: (state === 'true' || state === '1') ? 'newif' : 'newif-falsy'}
        }
        else if(p1.startsWith('#when::')){
            const statement = p1.split('::').slice(1)
            if(statement.length === 1){
                const state = statement[0]
                return {type: (state === 'true' || state === '1') ? 'newif' : 'newif-falsy'}
            }
            let mode: 'normal' | 'keep' | 'legacy' = 'normal'

            const isTruthy = (s:string) => {
                return s === 'true' || s === '1'
            }
            while(statement.length > 1){
                const condition = statement.pop() as string
                const operator = statement.pop()
                switch(operator){
                    case 'not':{
                        if(isTruthy(condition)){
                            statement.push('0')
                        }
                        else{
                            statement.push('1')
                        }
                        break
                    }
                    case 'keep':{
                        mode = 'keep'
                        statement.push(condition)
                        break
                    }
                    case 'legacy':{
                        mode = 'legacy'
                        statement.push(condition)
                        break
                    }
                    case 'and':{
                        const condition2 = statement.pop() as string
                        if(isTruthy(condition) && isTruthy(condition2)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'or':{
                        const condition2 = statement.pop() as string
                        if(isTruthy(condition) || isTruthy(condition2)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'is':{
                        const condition2 = statement.pop() as string
                        if(condition === condition2){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'isnot':{
                        const condition2 = statement.pop() as string
                        if(condition !== condition2){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'var':{
                        const variable = vars.getChatVar(condition)
                        if(isTruthy(variable)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'toggle':{
                        const variable = vars.getGlobalChatVar('toggle_' + condition)
                        if(isTruthy(variable)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'vis':{ //vis = variable is
                        const variable = vars.getChatVar(statement.pop() as string)
                        if(variable === condition){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'visnot':{ //visnot = variable is not
                        const variable = vars.getChatVar(statement.pop() as string)
                        if(variable !== condition){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'tis':{ //tis = toggle is
                        const variable = vars.getGlobalChatVar('toggle_' + statement.pop())
                        if(variable === condition){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case 'tisnot':{ //tisnot = toggle is not
                        const variable = vars.getGlobalChatVar('toggle_' + statement.pop())
                        if(variable !== condition){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case '>':{
                        const condition2 = statement.pop() as string
                        if(parseFloat(condition2) > parseFloat(condition)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case '<':{
                        const condition2 = statement.pop() as string
                        if(parseFloat(condition2) < parseFloat(condition)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case '>=':{
                        const condition2 = statement.pop() as string
                        if(parseFloat(condition2) >= parseFloat(condition)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    case '<=':{
                        const condition2 = statement.pop() as string
                        if(parseFloat(condition2) <= parseFloat(condition)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                    default:{
                        if(isTruthy(condition)){
                            statement.push('1')
                        }
                        else{
                            statement.push('0')
                        }
                        break
                    }
                }
            }

            const finalCondition = statement[0]
            if(isTruthy(finalCondition)){
                switch(mode){
                    case 'keep':{
                        return {type: 'newif', type2: 'keep'}
                    }
                    case 'legacy':{
                        return {type: 'parse'}
                    }
                    default:{
                        return {type: 'newif'}
                    }
                }
            }
            else{
                switch(mode){
                    case 'keep':{
                        return {type: 'newif-falsy', type2: 'keep'}
                    }
                    case 'legacy':{
                        return {type: 'ignore'}
                    }
                    default:{
                        return {type: 'newif-falsy'}
                    }
                }
            }
        }
        else{
            return {type: 'newif-falsy'}
        }
    }
    if(p1 === '#pure'){
        return {type:'pure'}
    }
    if(p1 === '#pure_display' || p1 === '#puredisplay'){
        return {type:'pure-display'}
    }
    if(p1 === '#code'){
        return {type:'normalize'}
    }
    if(p1.startsWith('#escape')){
        const t2 = p1.substring(7).trim()
        const mode = t2 === '::keep' ? 'keep' : undefined
        return {type:'escape', mode}
    }
    if(p1.startsWith('#each')){
        let t2 = p1.substring(5).trim()
        let mode: string | undefined
        if(t2.startsWith('::keep ')){
            mode = 'keep'
            t2 = t2.substring(7).trim()
        }
        if(t2.startsWith('as ')){
            t2 = t2.substring(3).trim()
        }
        return {type:'each', type2:t2, mode}
    }
    if(p1.startsWith('#func')){
        const statement = p1.split(' ')
        if(statement.length > 1){
            return {type:'function',funcArg:statement.slice(1)}
        }

    }

    return {type:'nothing'}
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1487-1491
function trimLines(p1:string){
    return p1.split('\n').map((v) => {
        return v.trimStart()
    }).join('\n').trim()
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1493-1597
export function blockEndMatcher(p1:string,type:{type:blockMatch,type2?:string,mode?:string},matcherArg:matcherArg):string{
    const p1Trimmed = p1.trim()
    switch(type.type){
        case 'pure':
        case 'pure-display':
        case 'function':{
            return p1Trimmed
        }
        case 'parse':{
            return trimLines(p1Trimmed)
        }
        case 'each':{
            if(type.mode === 'keep'){
                return p1
            }
            return trimLines(p1Trimmed)
        }
        case 'ifpure':{
            return p1
        }
        case 'newif':
        case 'newif-falsy':{
            const lines =  p1.split("\n")

            if(lines.length === 1){
                const elseIndex = p1.indexOf('{{:else}}')
                if(elseIndex !== -1){
                    if(type.type === 'newif'){
                        return p1.substring(0, elseIndex)
                    }
                    if(type.type === 'newif-falsy'){
                        return p1.substring(elseIndex + 9)
                    }
                }
                else{
                    if(type.type === 'newif'){
                        return p1
                    }
                    if(type.type === 'newif-falsy'){
                        return ''
                    }
                }
            }

            const elseLine = lines.findIndex((v) => {
                return v.trim() === '{{:else}}'
            })

            if(elseLine !== -1 && type.type === 'newif'){
                lines.splice(elseLine) //else line and everything after it is removed
            }
            if(elseLine !== -1 && type.type === 'newif-falsy'){
                lines.splice(0, elseLine + 1) //everything before else line is removed
            }
            if(elseLine === -1 && type.type === 'newif-falsy'){
                return ''
            }

            if(type.type2 !== 'keep'){
                while(lines.length > 0 && lines[0].trim() === ''){
                    lines.shift()
                }
                while(lines.length > 0 && lines[lines.length - 1].trim() === ''){
                    lines.pop()
                }
            }
            return lines.join('\n')
        }

        case 'normalize':{
            return p1Trimmed.trim().replaceAll('\n','').replaceAll('\t','')
            .replaceAll(/\\u([0-9A-Fa-f]{4})/g, (match, p1) => {
                return String.fromCharCode(parseInt(p1, 16))
            })
            .replaceAll(/\\(.)/g, (match, p1) => {
                switch(p1){
                    case 'n':
                        return '\n'
                    case 'r':
                        return '\r'
                    case 't':
                        return '\t'
                    case 'b':
                        return '\b'
                    case 'f':
                        return '\f'
                    case 'v':
                        return '\v'
                    case 'a':
                        return '\a'
                    case 'x':
                        return '\x00'
                    default:
                        return p1
                }
            })
        }
        case 'escape':{
            return risuEscape(type.mode === 'keep' ? p1 : p1Trimmed)
        }
        default:{
            return ''
        }
    }
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1043 (matcherMap), 1096 (matcher), 1599 (risuChatParser)
// CBS 해석기. 함수 등록표(matcherMap)와 risuChatParser 를 컨텍스트에 묶어 돌려준다.
export interface CbsParser {
    // 원본: reference/src/ts/parser/parser.svelte.ts:1599-1873
    risuChatParser: RisuChatParser
    // 원본: reference/src/ts/parser/parser.svelte.ts:1096-1125
    matcher(p1: string, matcherArg: matcherArg, vars?: { [key: string]: string } | null): { text: string, var: { [key: string]: string } } | string | null
    // 이름·별칭(원본 그대로의 철자)과 호출 함수. doc_only 항목은 들어 있지 않다.
    matcherMap: Map<string, RegisterCallback>
    // registerFunction 에 들어온 항목 전부(설명 전용 항목 포함, 들어온 순서)
    functionTable: CbsFunctionEntry[]
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1040-1125 (initMatcher, matcher), 1599-1873 (risuChatParser)
// 원본의 모듈 전역 matcherMap 과 matcherInitialized 는 이 함수가 돌려주는 객체 안에 둔다.
export function createCbsParser(ctx: CbsContext): CbsParser {
    const matcherMap = new Map<string, RegisterCallback>()
    const functionTable: CbsFunctionEntry[] = []

    const dateTimeFormat = (main: string, time?: number) => {
        return createDateTimeFormat(() => ctx.clock.now(), ctx.clientInfo.timeZone)(main, time)
    }

    const varHost = {
        getChatVar: (key: string) => getChatVar(ctx, key),
        getGlobalChatVar: (key: string) => getGlobalChatVar(ctx, key),
    }
    const calc = (text: string) => calcString(varHost, text)

    function matcher(p1:string,matcherArg:matcherArg,vars:{[key:string]:string}|null = null ):{
        text:string,
        var:{[key:string]:string}
    }|string|null {
        try {
            if(p1.startsWith('? ')){
                const substring = p1.substring(2)
                return calc(substring).toString()
            }
            const colonIndex = p1.indexOf(':')
            let splited: string[]
            if(colonIndex !== -1 && p1[colonIndex + 1] === ':'){
                splited = p1.split('::')
            }
            else{
                splited = p1.split(':')
            }
            const name = localeLowerCase(splited[0], ctx.clientInfo.language).replace(/[\s_-]/g, '')
            const args = splited.slice(1)
            const callback = matcherMap.get(name)
            if(callback){
                return callback(p1, matcherArg, args,vars)
            }
        } catch (error) {}

        return null
    }

    function risuChatParser(da:string, arg:RisuChatParserArg = {}):string{
        const chatID = arg.chatID ?? -1
        const db = arg.db ?? ctx.db
        const aChara = arg.chara
        let chara:character|string|null = null

        if(aChara){
            if(typeof(aChara) !== 'string' && aChara.type === 'group'){
                if(aChara.chats[aChara.chatPage].message.length > 0){
                    const gc = ctx.findCharacterById(aChara.chats[aChara.chatPage].message.at(-1)!.saying ?? '')
                    if(gc.name !== 'Unknown Character'){
                        chara = gc
                    }
                }
                else{
                    chara = 'bot'
                }
            }
            else{
                chara = aChara as character | string
            }
        }
        if(arg.tokenizeAccurate){
            const db = arg.db ?? ctx.db
            const selchar = chara ?? db.characters[ctx.selectedCharID]
            if(!selchar){
                chara = 'bot'
            }
        }

        let pointer = 0;
        let nested:string[] = [""]
        let stackType = new Uint8Array(512)
        let pureModeNest:Map<number,boolean> = new Map()
        let pureModeNestType:Map<number,string> = new Map()
        let blockNestType:Map<number,BlockStart> = new Map()
        let tempVar:{[key:string]:string} = {}
        let functions:Map<string,{
            data:string,
            arg:string[]
        }> = arg.functions ?? (new Map())

        arg.callStack = (arg.callStack ?? 0) + 1

        if(arg.callStack > 20){
            return 'ERROR: Call stack limit reached'
        }

        const matcherObj: matcherArg = {
            chatID: chatID,
            chara: chara,
            rmVar: arg.rmVar ?? false,
            db: db,
            var: arg.var ?? null,
            tokenizeAccurate: arg.tokenizeAccurate ?? false,
            displaying: arg.visualize ?? false,
            role: arg.role,
            runVar: arg.runVar ?? false,
            consistantChar: arg.consistantChar ?? false,
            cbsConditions: arg.cbsConditions ?? {},
            callStack: arg.callStack,
            getNested: () => {
                return nested
            },
            setNestedRoot: (val:string) => {
                nested[0] = val
            }
        }

        da = da.replace(/\<(user|char|bot)\>/gi, '{{$1}}')

        const isPureMode = () => {
            return pureModeNest.size > 0
        }

        while(pointer < da.length){
            switch(da[pointer]){
                case '{':{
                    if(da[pointer + 1] !== '{' && da[pointer + 1] !== '#'){
                        nested[0] += da[pointer]
                        break
                    }
                    pointer++
                    nested.unshift('')
                    stackType[nested.length] = 1
                    break
                }
                case '#':{
                    //legacy if statement, deprecated
                    if(da[pointer + 1] !== '}' || nested.length === 1 || stackType[nested.length] !== 1){
                        nested[0] += da[pointer]
                        break
                    }
                    pointer++
                    const dat = nested.shift() as string
                    const mc = legacyBlockMatcher(dat, matcherObj)
                    nested[0] += mc ?? `{#${dat}#}`
                    break
                }
                case '}':{
                    if(da[pointer + 1] !== '}' || nested.length === 1 || stackType[nested.length] !== 1){
                        nested[0] += da[pointer]
                        break
                    }
                    pointer++
                    const dat = nested.shift() as string
                    if(dat.startsWith('#') || dat.startsWith(':')){
                        if(isPureMode()){
                            nested[0] += `{{${dat}}}`
                            if (dat !== ':else') {
                                nested.unshift('')
                                stackType[nested.length] = 6
                            }
                            break
                        }
                        const matchResult = blockStartMatcher(dat, varHost)
                        if(matchResult.type === 'nothing'){
                            nested[0] += `{{${dat}}}`
                            break
                        }
                        else{
                            nested.unshift('')
                            stackType[nested.length] = 5
                            blockNestType.set(nested.length, matchResult)
                            if( matchResult.type === 'ignore' || matchResult.type === 'pure' ||
                                matchResult.type === 'each' || matchResult.type === 'function' ||
                                matchResult.type === 'pure-display' || matchResult.type === 'escape'
                            ){
                                pureModeNest.set(nested.length, true)
                                pureModeNestType.set(nested.length, "block")
                            }
                            break
                        }
                    }
                    if(dat.startsWith('/') && !dat.startsWith('//')){
                        if(stackType[nested.length] === 5){
                            const blockType = blockNestType.get(nested.length) as BlockStart
                            if( blockType.type === 'ignore' || blockType.type === 'pure' ||
                                blockType.type === 'each' || blockType.type === 'function' ||
                                blockType.type === 'pure-display' || blockType.type === 'escape'
                            ){
                                pureModeNest.delete(nested.length)
                                pureModeNestType.delete(nested.length)
                            }
                            blockNestType.delete(nested.length)
                            const dat2 = nested.shift() as string
                            const matchResult = blockEndMatcher(dat2, blockType, matcherObj)
                            if(blockType.type === 'each'){
                                const type2 = blockType.type2 as string
                                const asIndex = type2.lastIndexOf(' as ')
                                let sub = type2.substring(asIndex + 4).trim()
                                let array = parseArray(type2.substring(0, asIndex))
                                if(asIndex === -1){
                                    //compability mode
                                    const subind = type2.lastIndexOf(' ')
                                    if(subind === -1){
                                        break
                                    }
                                    sub = type2.substring(subind + 1)
                                    array = parseArray(type2.substring(0, subind))
                                }
                                let added = ''
                                for(let i = 0; i < array.length; i++) {
                                    added += matchResult.replaceAll(`{{slot::${sub}}}`, typeof(array[i]) === 'string' ? array[i] as string : JSON.stringify(array[i]))
                                }
                                da = da.substring(0, pointer + 1) + (blockType.mode === 'keep' ? added : added.trim()) + da.substring(pointer + 1)
                                break
                            }
                            if(blockType.type === 'function'){
                                functions.set((blockType.funcArg as string[])[0], {
                                    data: matchResult,
                                    arg: (blockType.funcArg as string[]).slice(1)
                                })
                                break
                            }
                            if(blockType.type === 'pure-display'){
                                nested[0] += matchResult.replaceAll('{{', '\\{\\{').replaceAll('}}', '\\}\\}')
                                break
                            }
                            if(matchResult === ''){
                                break
                            }
                            nested[0] += matchResult
                            break
                        }
                        if(stackType[nested.length] === 6){
                            const sft = nested.shift()
                            nested[0] += sft + `{{${dat}}}`
                            break
                        }
                    }
                    if(dat.startsWith('call::')){
                        if(arg.callStack && arg.callStack > 20){
                            nested[0] += `ERROR: Call stack limit reached`
                            break
                        }
                        const argData = dat.split('::').slice(1)
                        const funcName = argData[0]
                        const func = functions.get(funcName)
                        if(func){
                            let data = func.data
                            for(let i = 0;i < argData.length;i++){
                                data = data.replaceAll(`{{arg::${i}}}`, argData[i])
                            }
                            arg.functions = functions
                            nested[0] += risuChatParser(data, arg)
                            break
                        }
                    }
                    const mc = isPureMode() ? null :matcher(dat, matcherObj, tempVar)
                    if(!mc && mc !== ''){
                        nested[0] += `{{${dat}}}`
                    }
                    else if(typeof(mc) === 'string'){
                        nested[0] += mc
                    }
                    else{
                        nested[0] += mc.text
                        tempVar = mc.var
                        if(tempVar['__force_return__']){
                            return tempVar['__return__'] ?? 'null'
                        }
                    }
                    break
                }
                default:{
                    nested[0] += da[pointer]
                    break
                }
            }
            pointer++
        }
        if(nested.length === 1){
            return nested[0]
        }
        let result = ''
        while(nested.length > 1){
            let dat = (stackType[nested.length] === 1) ? '{{' : "<"
            dat += nested.shift()
            result = dat + result
        }
        return nested[0] + result
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:1045-1094 (initMatcher)
    const registerArg: CBSRegisterArg = {
        registerFunction: function (entry: CbsFunctionEntry): void | Promise<void> {
            functionTable.push(entry)
            const callback = entry.callback
            if(callback === 'doc_only') {
                return
            }
            const names = [entry.name, ...entry.alias]
            for (const name of names) {
                matcherMap.set(name, callback)
            }
        },
        getDatabase: () => ctx.db,
        getUserName: () => ctx.getUserName(),
        getPersonaPrompt: () => ctx.getPersonaPrompt(),
        risuChatParser: risuChatParser as CBSRegisterArg['risuChatParser'],
        makeArray: makeArray,
        safeStructuredClone: safeStructuredClone,
        parseArray: parseArray,
        parseDict: parseDict,
        getChatVar: (key: string) => getChatVar(ctx, key),
        setChatVar: (key: string, value: string) => { setChatVar(ctx, key, value) },
        getGlobalChatVar: (key: string) => getGlobalChatVar(ctx, key),
        calcString: calc,
        dateTimeFormat: dateTimeFormat,
        getModules: () => ctx.getModules(),
        getModuleLorebooks: () => ctx.getModuleLorebooks(),
        pickHashRand: pickHashRand,
        getSelectedCharID: () => {
            return ctx.selectedCharID
        },
        getModelInfo: (model: string) => ctx.getModelInfo(model),
        callInternalFunction: function (args: string[]): string {
            return ''
        },
        // Node 서버판: isTauri 거짓, isNodeServer 참 (AGENTS.md "원본과 다르게 가는 것" 앞의 구조 규칙)
        isTauri: false,
        isNodeServer: true,
        isMobile: false,
        appVer: ctx.appVer,
        now: () => ctx.clock.now(),
        random: () => ctx.random.random(),
        clientInfo: {
            get screenWidth() { return ctx.clientInfo.screenWidth },
            get screenHeight() { return ctx.clientInfo.screenHeight },
            get language() { return ctx.clientInfo.language },
            get timeZone() { return ctx.clientInfo.timeZone },
        },
        getCurrentTriggerId: () => ctx.currentTriggerId,
    }
    registerCBS(registerArg)

    return { risuChatParser, matcher, matcherMap, functionTable }
}

// V2 트리거 효과 중 채팅·캐릭터·페르소나·노트·표시/요청 상태·알림·화면·AI.
// setVar(parse(outputVar), 값식) 의 인자 평가 순서(출력 변수 이름을 먼저 해석)를 원본 그대로 지키려고 값식을 setVar 호출 안에 둔다.
import type { OpenAIChat } from '../../domain/chat'
import type { character } from '../../domain/character'
import { processMultiCommand } from './command'
import { getCurrentCharacter, setCurrentCharacter } from './dbWrite'
import { parseText, readTyped, type EffectHandlerMap, type EffectSignal } from './runState'
import type { StreamResponseChunk } from '../contracts/llmRequest'

// 원본: reference/src/ts/process/triggers.ts:1038-1056
async function collectStreamingText(stream: ReadableStream<StreamResponseChunk>): Promise<string> {
    const reader = stream.getReader()
    let lastChunk = ''

    while (true) {
        const { done, value } = await reader.read()
        if (value) {
            const firstKey = Object.keys(value)[0]
            if (firstKey) {
                lastChunk = value[firstKey] ?? lastChunk
            }
        }
        if (done) {
            break
        }
    }

    return lastChunk
}

// 원본: reference/src/ts/process/triggers.ts:1830-2472 중 채팅·캐릭터·상태·AI 효과
export const v2StateHandlers: EffectHandlerMap = {
    // 원본: reference/src/ts/process/triggers.ts:1830-1842
    v2CutChat(run, effect) {
        let start = Number(readTyped(run, effect.start, effect.startType))
        let end = Number(readTyped(run, effect.end, effect.endType))
        if (isNaN(start)) {
            start = 0
        }
        if (isNaN(end)) {
            end = run.chat.message.length
        }

        run.chat.message = run.chat.message.slice(start, end)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1843-1850
    v2ModifyChat(run, effect) {
        const index = Number(readTyped(run, effect.index, effect.indexType))
        const value = readTyped(run, effect.value, effect.valueType)
        if (run.chat.message[index]) {
            run.chat.message[index].data = value
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1851-1855
    v2SystemPrompt(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        run.additonalSysPrompt[effect.location] += value + '\n\n'
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1856-1865
    v2Impersonate(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        if (effect.role === 'user') {
            run.chat.message.push({ role: 'user', data: value })
        }
        else if (effect.role === 'char') {
            run.chat.message.push({ role: 'char', data: value })
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1866-1870
    async v2Command(run, effect): Promise<EffectSignal> {
        const value = readTyped(run, effect.value, effect.valueType)
        await processMultiCommand(run.ctx, run.runTrigger, value)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1871-1877
    v2SendAIprompt(run, _effect, trigger) {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }
        run.sendAIprompt = true
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1878-1896 (generateAIImage, writeInlayImage -> ctx)
    // 그릴 수 없는 그림이면 writeInlayImage 가 reject 한다. 잡지 않는다(AGENTS.md '고치는 원본 결함').
    async v2ImgGen(run, effect, trigger): Promise<EffectSignal> {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }
        const value = readTyped(run, effect.value, effect.valueType)
        const negValue = readTyped(run, effect.negValue, effect.negValueType)
        const gen = await run.ctx.generateAIImage(value, run.char, negValue, 'inlay')
        if (!gen) {
            run.vars.setVar(parseText(run, effect.outputVar), 'null')
            return 'next'
        }
        const inlay = await run.ctx.writeInlayImage(gen)
        const res = `{{inlay::${inlay}}}`
        run.vars.setVar(parseText(run, effect.outputVar), res)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1897-1908 (source 먼저, value 다음)
    async v2CheckSimilarity(run, effect, trigger): Promise<EffectSignal> {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }
        const source = readTyped(run, effect.source, effect.sourceType)
        const value = readTyped(run, effect.value, effect.valueType)
        const processer = await run.ctx.createSimilarityIndex(value.split('§'))
        const val = await processer.similaritySearch(source)
        run.vars.setVar(parseText(run, effect.outputVar), val.join('§'))
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1909-1936
    async v2RunLLM(run, effect, trigger): Promise<EffectSignal> {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }
        const value = readTyped(run, effect.value, effect.valueType)
        let promptbody = run.ctx.parseChatML(value)
        if (!promptbody) {
            promptbody = [{ role: 'user', content: value }]
        }
        const result = await run.ctx.requestChatData({
            formated: promptbody,
            bias: {},
            useStreaming: effect.streaming ?? false,
            noMultiGen: true,
        }, effect.model)

        if (result.type === 'fail' || result.type === 'multiline') {
            run.vars.setVar(parseText(run, effect.outputVar), 'null')
        }
        else if (result.type === 'streaming') {
            const text = await collectStreamingText(result.result)
            run.vars.setVar(parseText(run, effect.outputVar), text)
        }
        else {
            run.vars.setVar(parseText(run, effect.outputVar), result.result)
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1937-1944
    v2ShowAlert(run, effect) {
        if (run.arg.displayMode) {
            return 'abort'
        }
        const value = readTyped(run, effect.value, effect.valueType)
        run.ctx.dialog.alertNormal(value)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1966-1969
    v2GetLastMessage(run, effect) {
        run.vars.setVar(parseText(run, effect.outputVar), run.chat.message[run.chat.message.length - 1]?.data ?? 'null')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1970-1974
    v2GetMessageAtIndex(run, effect) {
        const index = Number(readTyped(run, effect.index, effect.indexType))
        run.vars.setVar(parseText(run, effect.outputVar), run.chat.message[index]?.data ?? 'null')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1975-1978
    v2GetMessageCount(run, effect) {
        run.vars.setVar(parseText(run, effect.outputVar), run.chat.message.length.toString())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2309-2313
    v2GetLastUserMessage(run, effect) {
        const lastUserMessage = run.chat.message.slice().reverse().find((v) => v.role === 'user')
        run.vars.setVar(parseText(run, effect.outputVar), lastUserMessage?.data ?? 'null')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2314-2318
    v2GetLastCharMessage(run, effect) {
        const lastCharMessage = run.chat.message.slice().reverse().find((v) => v.role === 'char')
        run.vars.setVar(parseText(run, effect.outputVar), lastCharMessage?.data ?? 'null')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2319-2322 (fmIndex 가 undefined 면 alternateGreetings[undefined] 그대로)
    v2GetFirstMessage(run, effect) {
        run.vars.setVar(parseText(run, effect.outputVar), run.chat.fmIndex === -1 ? run.char.firstMessage : run.char.alternateGreetings[run.chat.fmIndex as number])
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2323-2332
    async v2GetAlertInput(run, effect): Promise<EffectSignal> {
        if (run.arg.displayMode) {
            return 'abort'
        }
        const value = await run.ctx.dialog.alertInput(
            readTyped(run, effect.display, effect.displayType)
        )
        run.vars.setVar(parseText(run, effect.outputVar), value)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2333-2343
    async v2GetAlertSelect(run, effect): Promise<EffectSignal> {
        if (run.arg.displayMode) {
            return 'abort'
        }
        const display = readTyped(run, effect.display, effect.displayType)
        const value = readTyped(run, effect.value, effect.valueType)
        const options = value.split('|')
        const result = await run.ctx.dialog.alertSelect(options, display)
        run.vars.setVar(parseText(run, effect.outputVar), result)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2119-2122
    v2GetCharacterDesc(run, effect) {
        run.vars.setVar(parseText(run, effect.outputVar), run.char.desc)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2123-2131
    v2SetCharacterDesc(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        run.char.desc = value
        const selectedCharId = run.ctx.getSelectedCharIndex();
        (run.ctx.db.characters[selectedCharId] as character).desc = value
        setCurrentCharacter(run.ctx, run.char, run.store)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2132-2138
    v2GetPersonaDesc(run, effect) {
        const db = run.ctx.db
        const currentPersonaPrompt = db.personaPrompt ?? ''
        const savedPersonaPrompt = db.personas[db.selectedPersona]?.personaPrompt ?? ''
        run.vars.setVar(parseText(run, effect.outputVar), currentPersonaPrompt || savedPersonaPrompt)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2139-2146
    v2SetPersonaDesc(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        const db = run.ctx.db
        if (db.personas[db.selectedPersona]) {
            db.personas[db.selectedPersona].personaPrompt = value
            db.personaPrompt = value
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2147-2150
    v2GetReplaceGlobalNote(run, effect) {
        run.vars.setVar(parseText(run, effect.outputVar), run.char.replaceGlobalNote ?? '')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2151-2159
    v2SetReplaceGlobalNote(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        run.char.replaceGlobalNote = value
        const selectedCharId = run.ctx.getSelectedCharIndex();
        (run.ctx.db.characters[selectedCharId] as character).replaceGlobalNote = value
        setCurrentCharacter(run.ctx, run.char, run.store)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2622-2625
    v2GetAuthorNote(run, effect) {
        run.vars.setVar(parseText(run, effect.outputVar), run.chat.note ?? '')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2626-2639
    v2SetAuthorNote(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        run.chat.note = value

        if (!run.arg.displayMode) {
            const selectedCharId = run.ctx.getSelectedCharIndex()
            const currentCharacter = getCurrentCharacter(run.ctx)
            currentCharacter.chats[currentCharacter.chatPage].note = value
            run.ctx.db.characters[selectedCharId].chats[currentCharacter.chatPage].note = value
            // currentCharacter 는 DB 안의 객체라 그대로 다시 넣는다(dbWrite.ts)
            setCurrentCharacter(run.ctx, currentCharacter, run.store)
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2361-2368
    v2GetDisplayState(run, effect) {
        if (!run.arg.displayMode) {
            return 'abort'
        }

        run.vars.setVar(parseText(run, effect.outputVar), run.arg.displayData ?? 'null')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2369-2375
    v2SetDisplayState(run, effect) {
        if (!run.arg.displayMode) {
            return 'abort'
        }
        run.arg.displayData = readTyped(run, effect.value, effect.valueType)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2376-2379 (ReloadGUIPointer -> ctx.screen.reloadGui)
    v2UpdateGUI(run) {
        run.ctx.screen.reloadGui()
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2380-2386 (ReloadChatPointer -> ctx.screen.reloadChatAt, 해석하지 않은 값 그대로)
    v2UpdateChatAt(run, effect) {
        run.ctx.screen.reloadChatAt(effect.index)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2392-2401
    v2GetRequestState(run, effect) {
        if (!run.arg.displayMode) {
            return 'abort'
        }
        const json = JSON.parse(run.arg.displayData as string) as OpenAIChat[]
        const index = Number(readTyped(run, effect.index, effect.indexType))
        const content = json?.[index]?.content ?? 'null'
        run.vars.setVar(parseText(run, effect.outputVar), content)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2402-2412 (없는 index 면 TypeError 그대로)
    v2SetRequestState(run, effect) {
        if (!run.arg.displayMode) {
            return 'abort'
        }
        const json = JSON.parse(run.arg.displayData as string) as OpenAIChat[]
        const index = Number(readTyped(run, effect.index, effect.indexType))
        const value = readTyped(run, effect.value, effect.valueType)
        json[index].content = value
        run.arg.displayData = JSON.stringify(json)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2413-2422
    v2GetRequestStateRole(run, effect) {
        if (!run.arg.displayMode) {
            return 'abort'
        }
        const json = JSON.parse(run.arg.displayData as string) as OpenAIChat[]
        const index = Number(readTyped(run, effect.index, effect.indexType))
        const content = json?.[index]?.role ?? 'null'
        run.vars.setVar(parseText(run, effect.outputVar), content)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2423-2435 (없는 index 면 TypeError 그대로)
    v2SetRequestStateRole(run, effect) {
        if (!run.arg.displayMode) {
            return 'abort'
        }
        const json = JSON.parse(run.arg.displayData as string) as OpenAIChat[]
        const index = Number(readTyped(run, effect.index, effect.indexType))
        const value = readTyped(run, effect.value, effect.valueType)
        if (value === 'user' || value === 'assistant' || value === 'system') {
            json[index].role = value
        }
        run.arg.displayData = JSON.stringify(json)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2437-2444
    v2GetRequestStateLength(run, effect) {
        if (!run.arg.displayMode) {
            return 'abort'
        }
        const json = JSON.parse(run.arg.displayData as string) as OpenAIChat[]
        run.vars.setVar(parseText(run, effect.outputVar), json.length.toString())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2445-2467
    v2QuickSearchChat(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        const depth = Number(readTyped(run, effect.depth, effect.depthType))
        const condition = effect.condition

        if (isNaN(depth)) {
            run.vars.setVar(parseText(run, effect.outputVar), '0')
            return 'next'
        }
        let pass = false
        const da = run.chat.message.slice(0 - depth).map((v) => v.data).join(' ')
        if (condition === 'strict') {
            pass = da.split(' ').includes(value)
        }
        else if (condition === 'loose') {
            pass = da.toLowerCase().includes(value.toLowerCase())
        }
        else if (condition === 'regex') {
            pass = new RegExp(value).test(da)
        }
        run.vars.setVar(parseText(run, effect.outputVar), pass ? '1' : '0')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2468-2472 (tokenize -> ctx.tokenize)
    async v2Tokenize(run, effect): Promise<EffectSignal> {
        const value = readTyped(run, effect.value, effect.valueType)
        run.vars.setVar(parseText(run, effect.outputVar), (await run.ctx.tokenize(value)).toString())
        return 'next'
    },
}

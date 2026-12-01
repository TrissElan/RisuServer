// 채팅 입력창 명령(/input, /send 등)의 처리.
import { getCurrentCharacter, getCurrentChat, setCurrentChat } from './dbWrite'
import type { TriggerRunner } from '../contracts/trigger'
import type { TriggerContext } from './types'

// 원본: reference/src/ts/process/command.ts:11-39
export async function processMultiCommand(ctx: TriggerContext, runTrigger: TriggerRunner, command: string): Promise<string | false | undefined> {
    let pipe = ''
    const splited: string[] = []
    let lastIndex = 0
    let quoteDepth = false
    for (let i = 0; i < command.length; i++) {
        const char = command[i]
        if (char === '"') {
            quoteDepth = !quoteDepth
        }
        else if (char === '|' && quoteDepth === false) {
            splited.push(command.slice(lastIndex, i))
            lastIndex = i + 1
        }
    }
    splited.push(command.slice(lastIndex))
    ctx.logger.debug(splited)
    for (let i = 0; i < splited.length; i++) {
        const result = await processCommand(ctx, runTrigger, splited[i].trim(), pipe)
        ctx.logger.debug(pipe)
        if (result === false) {
            return false
        }
        else {
            // 원본처럼 undefined 도 그대로 넣는다(다음 명령에서 'undefined' 문자열이 될 수 있다).
            pipe = result as string
        }
    }
    return pipe
}

// 원본: reference/src/ts/process/command.ts:42-302
async function processCommand(ctx: TriggerContext, runTrigger: TriggerRunner, command: string, pipe: string): Promise<false | string | undefined> {
    const db = ctx.db
    const currentChar = db.characters[ctx.getSelectedCharIndex()]
    const currentChat = currentChar.chats[currentChar.chatPage]
    let { commandName, arg, namedArg } = commandParser(command, pipe)

    if (!arg) {
        arg = pipe
    }

    arg = ctx.parseCbs(arg, {
        chara: currentChar.type === 'character' ? currentChar : null
    })

    const namedArgKeys = Object.keys(namedArg)
    for (const key of namedArgKeys) {
        namedArg[key] = ctx.parseCbs(namedArg[key], {
            chara: currentChar.type === 'character' ? currentChar : null
        })
    }

    switch (commandName) {
        //STScript compatibility commands
        case 'input': {
            pipe = await ctx.dialog.alertInput(arg)
            return pipe
        }
        case 'echo':
        case 'popup': {
            ctx.dialog.alertNormal(arg)
            return pipe
        }
        case 'pass': {
            pipe = arg
            return pipe
        }
        case 'buttons': {
            if (namedArg.labels) {
                try {
                    const JSONLabels = JSON.parse(namedArg.labels)
                    if (Array.isArray(JSONLabels)) {
                        pipe = await ctx.dialog.alertSelect(JSONLabels)
                    }
                } catch (error) {}
            }
            return pipe
        }
        case 'setinput': {
            //NOT IMPLEMENTED
            return false
        }
        case 'speak': {
            if (currentChar.type === 'character') {
                await ctx.speak(currentChar, arg)
                return pipe
            }
            if (currentChar.type === 'group') {
                //NOT IMPLEMENTED
                return pipe
            }
            return pipe
        }
        case 'send': {
            currentChat.message.push({
                role: 'user',
                data: arg
            })
            ctx.commitDatabase()
            return pipe
        }
        case 'sendas': {
            //name not implemented
            currentChat.message.push({
                role: 'char',
                data: arg
            })
            ctx.commitDatabase()
            return pipe
        }
        case 'comment': {
            //works differently, but its close enough
            const addition = `<Comment>\n${arg}\n</Comment>`
            currentChat.message[currentChat.message.length - 1].data += addition
            ctx.commitDatabase()
            return pipe
        }
        case 'cut': {
            if (arg.includes('-')) {
                const [start, end] = arg.split('-')
                currentChat.message = currentChat.message.slice(parseInt(start), parseInt(end))
                ctx.commitDatabase()
            }
            else if (!isNaN(parseInt(arg))) {
                const index = parseInt(arg)
                currentChat.message = currentChat.message.splice(index, 1)
                ctx.commitDatabase()
            }
            else { //For risu, doesn'ts work for STScript
                const id = arg
                currentChat.message = currentChat.message.filter((e) => e.chatId !== id)
                ctx.commitDatabase()
            }
            return pipe
        }
        case 'del': {
            const size = parseInt(arg)
            if (!isNaN(size)) {
                currentChat.message = currentChat.message.slice(currentChat.message.length - size)
                ctx.commitDatabase()
            }
            return pipe
        }
        case 'len': {
            try {
                const parsed = JSON.parse(arg)
                if (Array.isArray(parsed)) {
                    pipe = parsed.length.toString()
                }
            } catch (error) {}
            return pipe
        }
        case 'multisend': {
            const splited = arg.split('|||')
            let clearMode = false
            if (splited[0] && splited[0].trim() === 'clear') {
                clearMode = true
                splited.shift()
            }
            for (const e of splited) {
                if (clearMode) {
                    currentChat.message = []
                }
                currentChat.message.push({
                    role: 'user',
                    data: e
                })
                await ctx.sendChat(-1)
            }
            return ''
        }
        case 'setvar': {
            ctx.logger.debug(namedArg, arg)
            const db = ctx.db
            const selectedChar = ctx.getSelectedCharIndex()
            const char = db.characters[selectedChar]
            const chat = char.chats[char.chatPage]
            chat.scriptstate = chat.scriptstate ?? {}
            chat.scriptstate['$' + namedArg['key']] = arg
            ctx.logger.debug(chat.scriptstate)

            char.chats[char.chatPage] = chat
            db.characters[selectedChar] = char
            ctx.commitDatabase()
            return ''
        }
        case 'addvar': {
            const db = ctx.db
            const selectedChar = ctx.getSelectedCharIndex()
            const char = db.characters[selectedChar]
            const chat = char.chats[char.chatPage]
            chat.scriptstate = chat.scriptstate ?? {}
            chat.scriptstate['$' + namedArg['key']] = (Number(chat.scriptstate['$' + namedArg['key']]) + Number(arg)).toString()

            char.chats[char.chatPage] = chat
            db.characters[selectedChar] = char
            ctx.commitDatabase()
            return ''
        }
        case 'getvar': {
            const db = ctx.db
            const selectedChar = ctx.getSelectedCharIndex()
            const char = db.characters[selectedChar]
            const chat = char.chats[char.chatPage]
            chat.scriptstate = chat.scriptstate ?? {}
            // 값이 없으면 원본처럼 TypeError 가 난다.
            pipe = (chat.scriptstate['$' + namedArg['key']]).toString() ?? 'null'
            return pipe
        }
        case 'test_lorebook': {
            const p = await ctx.loadLorebookPrompt()
            ctx.logger.debug(p)
            ctx.dialog.alertNormal(p.actives.map((e) => e.prompt).join('§'))
            return JSON.stringify(p)
        }
        case 'trigger': {
            const currentChar = getCurrentCharacter(ctx)
            if (currentChar.type === 'group') {
                return undefined
            }
            const triggerResult = await runTrigger(currentChar, 'manual', {
                chat: getCurrentChat(ctx),
                manualName: arg
            })

            if (triggerResult) {
                // triggerResult.chat 은 중첩 실행의 복사본이므로 setCurrentChat 이 복사해 넣는다(dbWrite.ts).
                setCurrentChat(ctx, triggerResult.chat)
            }
            return undefined
        }
        case '?': {
            ctx.dialog.alertMd(`
            # /input [text]
            - Show input dialog
            - Return input text
            - Example: /input Hello World
            # /echo [text]
            - Show alert dialog
            - Return input text
            - Example: /echo Hello World
            # /popup [text]
            - Show alert dialog
            - Return input text
            - Example: /popup Hello World
            # /pass [text]
            - Return input text
            - Example: /pass Hello World
            # /buttons [labels]
            - Show select dialog
            - Return selected label
            - Example: /buttons Yes§No
            # /speak [text]
            - Speak text
            - Example: /speak Hello World
            # /send [text]
            - Send text to chat
            - Example: /send Hello World
            # /sendas [text]
            - Send text to chat as character
            - Example: /sendas Hello World
            # /comment [text]
            - Add comment to chat
            - Example: /comment Hello World
            # /cut [index]
            - Cut chat message
            - Example: /cut 1
            # /del [size]
            - Delete chat message
            - Example: /del 1
            # /len [array]
            - Return length of array
            - Example: /len Hello§World
            # /setvar key=[key] [value]
            - Set variable
            - Example: /setvar key=hello world
            # /addvar key=[key] [value]
            - Add value to variable
            - Example: /addvar key=damage 10
            # /getvar key=[key]
            - Get variable
            - Example: /getvar key=damage
            # /trigger [name]
            - Run trigger
            # /?
            - Show help
            `)
            return 'help'
        }


    }
    return false
}

// 원본: reference/src/ts/process/command.ts:305-327
function commandParser(command: string, pipe: string) {
    if (command.startsWith('/')) {
        command = command.slice(1)
    }
    const sliced = command.split(' ').filter((e) => e != '')
    const commandName = sliced[0]
    const argArray: string[] = []
    const namedArg: {[key: string]: string} = {}
    for (let i = 1; i < sliced.length; i++) {
        if (sliced[i].includes('=')) {
            const [key, value] = sliced[i].split('=')
            namedArg[key] = value
        }
        else {
            argArray.push(sliced[i])
        }
    }
    const arg = argArray.join(' ')
        .replace('{{pipe}}', pipe) //STScript compatibility
        .replace('{{slot}}', pipe) //Risu default
    return { commandName, arg, namedArg }
}

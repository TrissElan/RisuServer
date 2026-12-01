import type { Chat } from '../../domain/chat'

export interface PoTranslateDeps {
    // 원본: DBState.db.characters[get(selectedCharID)] 의 chats[chatPage]. 부를 때마다 지금 채팅을 다시 읽는다(원본 23-24, 49-50).
    getCurrentChat(): Chat
    // 원본: doingChat.set(false) (reference/src/ts/process/files/multisend.ts:47)
    resetDoingChat(): void
    // 원본: sendChat(-1) (reference/src/ts/process/index.svelte.ts)
    sendChat(chatProcessIndex: number): Promise<unknown>
    // 원본: downloadFile(name, data) (reference/src/ts/globalApi.svelte.ts). 파일 저장은 연결하는 쪽이 한다.
    downloadFile(name: string, data: string): Promise<void>
}

export interface SendFileArg {
    file: string
    query: string
}

// 원본: reference/src/ts/process/files/multisend.ts:16-109 (sendPofile)
// 원본의 `if(isTauri){ downloadFile }`(61-63)는 Node 서버판에서 isTauri 가 거짓이라 뺀다.
export async function sendPofile(deps: PoTranslateDeps, arg: SendFileArg): Promise<void> {
    let result = ''
    let msgId = ''
    let note = ''
    let speaker = ''
    let parseMode = 0
    let currentChat = deps.getCurrentChat()
    const lines = arg.file.split('\n')
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (line === '') {
            if (msgId === '') {
                result += '\n'
                continue
            }
            let text = msgId
            if (speaker !== '') {
                text = `Speaker: ${speaker}\n${text}`
            }
            if (note !== '') {
                text = `Note: ${note}\n${text}`
            }
            currentChat.message.push({
                role: 'user',
                data: text
            })
            deps.resetDoingChat()
            await deps.sendChat(-1)
            currentChat = deps.getCurrentChat()
            const res = currentChat.message[currentChat.message.length - 1]
            const msgStr = res.data.split('\n').filter((a) => {
                return a !== ''
            }).map((str) => {
                return `"${str.replaceAll('"', '\\"')}"`
            }).join('\n')
            result += `msgstr ""\n${msgStr}\n\n`
            note = ''
            speaker = ''
            msgId = ''
            continue
        }
        if (line.startsWith('#. Note =')) {
            note = line.replace('#. Notes =', '').trim()
            continue
        }
        if (line.startsWith('#. Speaker =')) {
            speaker = line.replace('#. Speaker =', '').trim()
            continue
        }
        if (line.startsWith('msgid')) {
            parseMode = 0
            msgId = line.replace('msgid ', '').trim().replaceAll('\\"', '♠#').replaceAll('"', '').replaceAll('♠#', '\\"')
            if (msgId === '') {
                parseMode = 1
            }
            result += line + '\n'
            continue
        }
        if (parseMode === 1 && line.startsWith('"') && line.endsWith('"')) {
            msgId += line.substring(1, line.length - 1).replaceAll('\\"', '"')
            result += line + '\n'
            continue
        }
        if (line.startsWith('msgstr')) {
            if (msgId === '') {
                result += line + '\n'
                parseMode = 0
            }
            else {
                parseMode = 2
            }
            continue
        }
        if (parseMode === 2 && line.startsWith('"') && line.endsWith('"')) {
            continue
        }
        result += line + '\n'

        if (i > 100) {
            break //prevent too long message in testing
        }

    }
    await deps.downloadFile('translated.po', result)
}

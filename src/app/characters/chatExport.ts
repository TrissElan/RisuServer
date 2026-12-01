// 채팅 내보내기: 채팅 하나(JSON, TXT, HTML 파일, HTML 표 복사)와 캐릭터의 모든 채팅(JSON).
// 원본이 파일을 내려받게 하던 자리는 파일 이름과 바이트를 결과로 돌려주고, 내려받게 하는 것은 화면 계층이 한다.
import type { Chat, ChatFolder } from '../../domain/chat'
import type { Database } from '../../domain/database'
import { findCharacterbyId } from '../../domain/characterLookup'
import type { ParseMarkdownSafe } from '../../engine/contracts/render'
import type { TranslateHTML } from '../../engine/contracts/translate'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { getUserName } from '../../domain/userName'
import type { DownloadFile } from '../shared/fileTransfer'

// 내보내기 결과. file 은 화면이 내려받게 할 파일, clipboard 는 화면이 사용자의 클립보드에 넣을 내용
// (원본의 ClipboardItem 은 text/html 과 text/plain 에 같은 글을 넣는다). null 은 오류로 끝났거나 내보낼 것이 없는 경우.
export type ChatExportResult =
    | ({ kind: 'file' } & DownloadFile)
    | { kind: 'clipboard', html: string, text: string }
    | null

export interface ChatExportDeps {
    db: Database
    dialog: Pick<UserDialog, 'alertSelect' | 'alertWait' | 'alertNormal' | 'alertError'>
    lang: LanguageTable
    // 원본: reference/src/ts/stores.svelte.ts 의 selectedCharID
    stores: { selectedCharID: Store<number> }
    clock: Clock
    ids: IdGenerator
    // 원본: reference/src/ts/parser/parser.svelte.ts:947-954 (parseMarkdownSafe)
    parseMarkdownSafe: ParseMarkdownSafe
    // 원본: reference/src/ts/translator/translator.ts:257 (translateHTML)
    translateHTML: TranslateHTML
}

// 원본: reference/src/ts/characters.ts:192-369
export async function exportChat(deps: ChatExportDeps, page: number): Promise<ChatExportResult> {
    const { db, dialog, lang } = deps
    try {

        const mode = await dialog.alertSelect(['Export as JSON', "Export as TXT", "Export as HTML File", "Export as HTML Embed"])
        const doTranslate = (mode === '2' || mode === '3') ? (await dialog.alertSelect([lang.translateContent, lang.doNotTranslate])) === '0' : false
        const anonymous = (mode === '2' || mode === '3') ? ((await dialog.alertSelect([lang.includePersonaName, lang.hidePersonaName])) === '1') : false
        const selectedID = deps.stores.selectedCharID.get()
        const chat = db.characters[selectedID].chats[page]
        const char = db.characters[selectedID]
        const date = new Date(deps.clock.now()).toJSON();
        const findName = (id: string) => findCharacterbyId(db, id, () => deps.ids.uuid()).name
        const userName = () => getUserName(db, deps.stores.selectedCharID.get())
        const htmlChatParse = async (v: string) => {
            v = deps.parseMarkdownSafe(v)

            if (doTranslate) {
                v = await deps.translateHTML(v, false, '', -1)
            }

            if (anonymous) {
                //case insensitive match, replace all
                const excapedName = char.name.replace(/[-\/\\^$*+\?\.()|[\]{}]/g, '\\$&')

                v = v.replace(new RegExp(`${excapedName}`, 'gi'), '×××')
            }

            return v
        }
        const fileName = (ext: string) => `${char.name}_${date}_chat`.replace(/[<>:"/\\|?*\.\,]/g, "") + ext

        let result: ChatExportResult = null

        if (mode === '0') {
            let folders: ChatFolder[] | undefined = []
            if (chat.folderId) {
                folders = db.characters[selectedID].chatFolders?.filter(f => f.id === chat.folderId)
            }
            const stringl = BrowserBuffer.from(JSON.stringify({
                type: 'risuChat',
                ver: 2,
                data: chat,
                folders: folders
            }), 'utf-8')

            result = { kind: 'file', name: fileName('.json'), data: stringl }

        }
        else if (mode === '2') {

            let chatContentHTML = ''

            let i = 0
            for (const v of chat.message) {
                dialog.alertWait(`Translating... ${i++}/${chat.message.length}`)
                const name = v.saying ? findName(v.saying) : v.role === 'char' ? char.name : anonymous ? '×××' : userName()
                chatContentHTML += `<div class="chat">
                    <h2>${name}</h2>
                    <div>${await htmlChatParse(v.data)}</div>
                </div>`
            }

            const doc = `
                <!DOCTYPE html>
                <html>
                    <head>
                        <title>${char.name} Chat</title>
                        <style>
                            body{
                                font-family: Arial, sans-serif;
                                display: flex;
                                justify-content: center;
                            }
                            .container{
                                max-width: 800px;
                                padding: 1rem;
                                border-radius: 10px;
                                display: flex;
                                flex-direction: column;
                                gap: 1rem;
                            }
                            .chat{
                                background: #f0f0f0;
                                padding: 1rem;
                                border-radius: 10px;
                                display: flex;
                                flex-direction: column;
                            }
                            .idat{
                                display: none;
                            }
                            h2{
                                margin: 0;
                            }
                            .chat div{
                                margin-top: 0.5rem;
                                break-word: break-all;
                            }
                        </style>
                    </head>
                    <body>
                        <div class="container">
                            <div class="chat">
                                <h2>${char.name}</h2>
                                <div>${await htmlChatParse(
                                    (chat.fmIndex === -1 ? char.firstMessage : char.alternateGreetings?.[chat.fmIndex ?? 0]) as string
                                )}</div>
                            </div>
                            ${chatContentHTML}
                        </div>
                        <div class="idat">${
                            JSON.stringify(chat).replace(/</g, '&lt;').replace(/>/g, '&gt;')
                        }</div>
                    </body>
            `

            result = { kind: 'file', name: fileName('.html'), data: BrowserBuffer.from(doc, 'utf-8') }
        }
        else if (mode === '3') {
            //create a html table
            let chatContentHTML = ''

            let i = 0
            for (const v of chat.message) {
                dialog.alertWait(`Translating... ${i++}/${chat.message.length}`)
                const name = v.saying ? findName(v.saying) : v.role === 'char' ? char.name : anonymous ? '×××' : userName()
                chatContentHTML += `<tr>
                    <td>${name}</td>
                    <td>${await htmlChatParse(v.data)}</td>
                </tr>`
            }

            const template = `
                <table>
                    <tr>
                        <th>Character</th>
                        <th>Message</th>
                    </tr>
                    <tr>
                        <td>${char.name}</td>
                        <td>${await htmlChatParse(char.firstMessage)}</td>
                    </tr>
                    ${chatContentHTML}
                </table>
                <p>Chat from Risuai</p>
            `

            //copy to clipboard
            // 클립보드에 쓰는 것은 사용자 브라우저의 일이라 화면 계층이 한다. 원본은 쓴 뒤에 알린다.
            dialog.alertNormal(lang.clipboardSuccess)
            return { kind: 'clipboard', html: template, text: template }

        }
        else {

            let stringl = chat.message.map((v) => {
                if (v.saying) {
                    return `--${findName(v.saying)}\n${v.data}`
                }
                else {
                    return `--${v.role === 'char' ? char.name : userName()}\n${v.data}`
                }
            }).join('\n\n')

            if (char.type !== 'group') {
                stringl = `--${char.name}\n${char.firstMessage}\n\n` + stringl
            }

            result = { kind: 'file', name: fileName('.txt'), data: BrowserBuffer.from(stringl, 'utf-8') }

        }
        dialog.alertNormal(lang.successExport)
        return result
    } catch (error) {
        dialog.alertError(error as Error)
        return null
    }
}

// 원본: reference/src/ts/characters.ts:507-526
export async function exportAllChats(deps: Omit<ChatExportDeps, 'parseMarkdownSafe' | 'translateHTML' | 'ids'>): Promise<ChatExportResult> {
    try {
        const selectedID = deps.stores.selectedCharID.get()
        const char = deps.db.characters[selectedID]
        const date = new Date(deps.clock.now()).toISOString().replace(/[:.]/g, "-")
        const allChats: Chat[] = char.chats
        const allFolders = char.chatFolders
        const stringl = BrowserBuffer.from(JSON.stringify({
            type: 'risuAllChats',
            ver: 2,
            data: allChats,
            folders: allFolders
        }), 'utf-8')
        const fileName = `${char.name}_all_chats_${date}`.replace(/[<>:"/\\|?*.,]/g, "") + '.json'
        deps.dialog.alertNormal(deps.lang.successExport)
        return { kind: 'file', name: fileName, data: stringl }
    } catch (error) {
        deps.dialog.alertError(error as Error)
        return null
    }
}

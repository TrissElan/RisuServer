// 채팅 가져오기: JSONL(Tavern), JSON(Risu 채팅 한 개·전체), 내보낸 HTML 파일.
import type { Chat } from '../../domain/chat'
import type { Database } from '../../domain/database'
import type { HtmlDocumentCodec } from '../../engine/translate/types'
import type { IdGenerator } from '../../ports/id'
import type { ScreenRefresh } from '../../ports/screenRefresh'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import { BrowserBuffer } from '../../shared/browserBuffer'
import type { LanguageTable } from '../../shared/lang'
import { checkNullish } from '../../shared/text'
import type { PickedFile } from '../shared/fileTransfer'
import { getUserName } from '../../domain/userName'

export interface ChatImportDeps {
    db: Database
    dialog: Pick<UserDialog, 'alertError' | 'alertNormal'>
    lang: LanguageTable
    stores: { selectedCharID: Store<number> }
    ids: IdGenerator
    screen: Pick<ScreenRefresh, 'reloadGui'>
    // 원본: new DOMParser().parseFromString(html, 'text/html') (HTML 파일 가져오기)
    htmlCodec: Pick<HtmlDocumentCodec, 'parse'>
}

// 원본: reference/src/ts/characters.ts:528-531
function formatTavernChat(deps: ChatImportDeps, chat: string, charName: string) {
    return chat
        .replace(/<([Uu]ser)>|\{\{([Uu]ser)\}\}/g, getUserName(deps.db, deps.stores.selectedCharID.get()))
        .replace(/((\{\{)|<)([Cc]har)(=.+)?((\}\})|>)/g, charName)
}

// 원본: reference/src/ts/globalApi.svelte.ts:2618-2637 (changeChatTo 중 번호로 부르는 쪽. 여기서는 번호 0 으로만 부른다)
function changeChatToIndex(deps: ChatImportDeps, index: number) {
    deps.db.characters[deps.stores.selectedCharID.get()].chatPage = index
    deps.screen.reloadGui()
}

// 원본: reference/src/ts/characters.ts:371-505
// 원본의 파일 고르기 창(selectSingleFile)은 화면이 하고, 고른 파일을 dat 로 받는다. 고르지 않았으면 null.
// 이름이 jsonl, json, html 로 끝나지 않는 파일은 원본처럼 아무 알림 없이 끝난다.
export async function importChat(deps: ChatImportDeps, dat: PickedFile | null): Promise<void> {
    if (!dat) {
        return
    }
    const { db, dialog, lang, ids } = deps
    try {
        const selectedID = deps.stores.selectedCharID.get()

        if (dat.name.endsWith('jsonl')) {
            const lines = BrowserBuffer.from(dat.data).toString('utf-8').split('\n')
            const newChat: Chat = {
                message: [],
                note: "",
                name: "Imported Chat",
                localLore: [],
                fmIndex: -1,
                id: ids.uuid()
            }

            let isFirst = true
            for (const line of lines) {

                const presedLine = JSON.parse(line)
                // 원본의 조건은 `presedLine.name && presedLine.is_user, presedLine.mes` 로 쉼표 연산자라 마지막 값(mes)만 조건이 된다.
                // 앞의 식은 값을 읽을 뿐이라 presedLine 이 null 일 때 던지는 것도 mes 를 읽을 때와 같다.
                if (presedLine.mes) {
                    if (!isFirst) {
                        newChat.message.push({
                            role: presedLine.is_user ? "user" : 'char',
                            data: formatTavernChat(deps, presedLine.mes, db.characters[selectedID].name)
                        })
                    }
                }

                isFirst = false
            }

            if (newChat.message.length === 0) {
                dialog.alertError(lang.errors.noData)
                return
            }

            if (db.characters[selectedID].chatFolders
                .filter(folder => folder.id === newChat.folderId).length === 0) {
                newChat.folderId = null as unknown as undefined
            }

            db.characters[selectedID].chats.unshift(newChat)
            changeChatToIndex(deps, 0)
            dialog.alertNormal(lang.successImport)
        }
        else if (dat.name.endsWith('json')) {
            const json = JSON.parse(BrowserBuffer.from(dat.data).toString('utf-8'))
            if ((json.type === 'risuAllChats' || json.type === 'risuChat') && json.ver === 2) {
                const folders = json.folders || []
                const chats = Array.isArray(json.data) ? json.data : [json.data]
                const selectedID = deps.stores.selectedCharID.get()
                const folderIdMap: { [key: string]: string } = {}
                folders.forEach((folder: { id: string }) => {
                    if (db.characters[selectedID].chatFolders?.some(f => f.id === folder.id)) {
                        const newId = ids.uuid()
                        folderIdMap[folder.id] = newId
                        folder.id = newId
                    } else {
                        folderIdMap[folder.id] = folder.id
                    }
                })
                if (db.characters[selectedID].chatFolders === undefined) {
                    db.characters[selectedID].chatFolders = []
                }
                db.characters[selectedID].chatFolders.push(...folders)
                chats.forEach((chat: Chat) => {
                    if (chat.folderId && folderIdMap[chat.folderId]) {
                        chat.folderId = folderIdMap[chat.folderId]
                    }
                    chat.id = ids.uuid()
                })
                db.characters[selectedID].chats.unshift(...chats)
                dialog.alertNormal(lang.successImport)
                return
            }
            if (json.type === 'risuAllChats' && json.ver === 1) {
                const chats = json.data
                if (Array.isArray(chats) && chats.length > 0) {
                    db.characters[selectedID].chats.unshift(...(chats.map((v: Chat) => {
                        if (!v.id) {
                            v.id = ids.uuid()
                        }
                        if (!v.localLore) {
                            v.localLore = []
                        }
                        v.fmIndex ??= -1
                        return v
                    })))
                    dialog.alertNormal(lang.successImport)
                    return
                } else {
                    dialog.alertError(lang.errors.noData)
                    return
                }
            }
            if (json.type === 'risuChat' && json.ver === 1) {
                const das: Chat = json.data
                if (!(checkNullish(das.message) || checkNullish(das.note) || checkNullish(das.name) || checkNullish(das.localLore))) {
                    das.fmIndex ??= -1
                    das.id = ids.uuid()
                    db.characters[selectedID].chats.unshift(das)
                    dialog.alertNormal(lang.successImport)
                    return
                }
                else {
                    dialog.alertError(lang.errors.noData)
                    return
                }
            }
            else {
                dialog.alertError(lang.errors.noData)
                return
            }
        }
        else if (dat.name.endsWith('html')) {
            const doc = deps.htmlCodec.parse(BrowserBuffer.from(dat.data).toString('utf-8'))
            const idat = doc.querySelector('.idat')
            if (!idat) {
                // 브라우저가 던지던 것과 같은 문구
                throw new TypeError("Cannot read properties of null (reading 'textContent')")
            }
            const chat = idat.textContent as string
            const json = JSON.parse(chat)
            if (json.message && json.note && json.name && json.localLore) {
                db.characters[selectedID].chats.unshift(json)
                dialog.alertNormal(lang.successImport)
            }
            else {
                dialog.alertError(lang.errors.noData)
            }
        }
    } catch (error) {
        dialog.alertError(error as Error)
    }
}

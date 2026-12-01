// 오래된 캐릭터와 채팅을 보관소로 옮기고, 열 때 다시 불러온다.
// 보관한 자리에는 원본과 같은 표시(캐릭터의 coldstorage·coldStoragedChats, 채팅 첫 메시지의 coldStorageHeader)를 남긴다.
import type { Database } from '../../domain/database'
import type { character } from '../../domain/character'
import { coldStorageHeader } from './data'
import type { ColdStorageDeps } from './types'

type ColdDb = Pick<Database, 'characters'>

// 원본: reference/src/ts/process/coldstorage.svelte.ts:417-475
async function makeColdDataForCharacter(
    deps: Pick<ColdStorageDeps, 'store' | 'clock' | 'ids' | 'logger'>,
    db: ColdDb,
    i: number,
    coldTime: number,
): Promise<boolean> {
    const lastInteraction = db.characters[i].lastInteraction ?? deps.clock.now()
    if (lastInteraction < coldTime && !db.characters[i].coldstorage) {
        deps.logger.info(`Character ${db.characters[i].name ?? i} has not been interacted with since ${new Date(lastInteraction).toISOString().slice(0, 10)}, moving to cold storage`)
        const id = deps.ids.uuid()
        const writeSuccess = await deps.store.set(id, {
            character: db.characters[i]
        })

        if (!writeSuccess) {
            deps.logger.error(`Cold storage write failed for character ${i}, keeping original data`)
            return false
        }

        const verifyData = await deps.store.get(id)
        if (!verifyData || (!Array.isArray(verifyData) && !verifyData.character)) {
            deps.logger.error(`Cold storage verification failed for character ${db.characters[i].chaId ?? i}, keeping original data`, verifyData)
            return false
        }

        //get cold storaged chats in this character
        const coldStoragedChats: string[] = []
        for (let j = 0; j < db.characters[i].chats.length; j++) {
            const chat = db.characters[i].chats[j]
            if (chat.message?.[0]?.data?.startsWith(coldStorageHeader)) {
                const coldDataKey = chat.message[0].data.slice(coldStorageHeader.length)
                coldStoragedChats.push(coldDataKey)
            }
        }

        // Not a full character object,
        // just the data needed to show in the character list and load the chat when clicked. The rest will be loaded back when the character is opened.
        const coldCharacter: character = {
            type: 'character',
            image: db.characters[i].image,
            name: db.characters[i].name,
            chats: [{
                message: [{
                    time: deps.clock.now(),
                    data: '',
                    role: 'char'
                }],
                note: "",
                name: "",
                localLore: []
            }],
            chatPage: 0,
            chaId: db.characters[i].chaId,
            firstMsgIndex: 0,
            coldstorage: id,
            coldStoragedChats: coldStoragedChats
        } as any

        db.characters[i] = coldCharacter
        return true
    }

    return false
}

// 원본: reference/src/ts/process/coldstorage.svelte.ts:477-554
async function makeColdDataForChat(
    deps: Pick<ColdStorageDeps, 'store' | 'clock' | 'ids' | 'logger' | 'dialog' | 'getLanguage'>,
    db: ColdDb,
    i: number,
    j: number,
    coldTime: number,
): Promise<boolean> {

    const chat = db.characters[i].chats[j]
    let greatestTime = chat.lastDate ?? 0

    if (chat.message.length < 4) {
        //it is inefficient to store small data
        return false
    }

    if (chat.message?.[0]?.data?.startsWith(coldStorageHeader)) {
        //already cold storage
        return false
    }

    if (db.characters[i].coldstorage) {
        //character is in cold storage, no need to cold storage individual chats
        return false
    }


    for (let k = 0; k < chat.message.length; k++) {
        const message = chat.message[k]
        const time = message.time
        if (!time) {
            continue
        }

        if (time > greatestTime) {
            greatestTime = time
        }
    }

    if (greatestTime < coldTime) {
        const id = deps.ids.uuid()
        const writeSuccess = await deps.store.set(id, {
            message: chat.message,
            hypaV2Data: chat.hypaV2Data,
            hypaV3Data: chat.hypaV3Data,
            scriptstate: chat.scriptstate,
            localLore: chat.localLore
        })

        if (!writeSuccess) {
            deps.logger.error(`Cold storage write failed for chat ${chat.id ?? j} in character ${i}, keeping original data`)
            deps.dialog.alertError(deps.getLanguage().errors.coldStorageWriteFailed)
            return false
        }

        // Verify the data can be read back before replacing
        const verifyData = await deps.store.get(id)
        if (!verifyData || (!Array.isArray(verifyData) && !verifyData.message)) {
            deps.logger.error(`Cold storage verification failed for chat ${chat.id ?? j}, keeping original data`)
            deps.dialog.alertError(deps.getLanguage().errors.coldStorageVerifyFailed)
            return false
        }

        chat.message = [{
            time: deps.clock.now(),
            data: coldStorageHeader + id,
            role: 'char'
        }]
        chat.hypaV2Data = {
            chunks: [],
            mainChunks: [],
            lastMainChunkID: 0,
        }
        chat.hypaV3Data = {
            summaries: []
        }
        chat.scriptstate = {}
        chat.localLore = []

        return true
    }

    return false
}

/**
 * Migrates legacy plugin storage before plugins are loaded, so no plugin runs while its data is being moved.
 * Only blocks when plugins are installed; otherwise the background load in makeColdData migrates it.
 */
// 원본: reference/src/ts/process/coldstorage.svelte.ts:556-565
export async function migratePluginStorage(
    deps: Pick<ColdStorageDeps, 'pluginStorage'>,
    db: Pick<Database, 'plugins'>,
    onProgress: (message: string | null) => void,
) {
    if (!db?.plugins?.length || !deps.pluginStorage.needsMigration()) {
        return
    }
    await deps.pluginStorage.migrate(onProgress)
}

// 원본: reference/src/ts/process/coldstorage.svelte.ts:567-621
export async function makeColdData(
    deps: Pick<ColdStorageDeps, 'store' | 'clock' | 'ids' | 'logger' | 'dialog' | 'getLanguage' | 'pluginStorage' | 'requestFullEncoderReload'>,
    db: Pick<Database, 'characters' | 'coldstorage'>,
) {
    let didChange = false

    //pluginStorage is always coldstorage-backed, so load (and migrate) it even when the coldstorage setting is off
    //(coldstorage defaults to off for users with plugins, who are exactly the ones with pluginStorage data)
    //runs in the background: it may need a network round-trip (account) and must not block startup.
    //plugin storage calls wait for it themselves.
    deps.pluginStorage.load().catch((error) => {
        deps.logger.error('Failed to load plugin storage:', error)
    })

    if (!db.coldstorage) {
        return
    }

    const currentTime = deps.clock.now()
    const coldTime = currentTime - 1000 * 60 * 60 * 24 * 10 //10 days before now
    const queue: (() => Promise<boolean>)[] = []

    for (let i = 0; i < db.characters.length; i++) {
        queue.push(() => makeColdDataForCharacter(deps, db, i, coldTime))
    }

    while (queue.length > 0) {
        const batch = queue.splice(0, 5) //process 5 at a time to avoid blocking
        deps.dialog.alertWait(`Creating character cold storage data... ${queue.length} items left`)
        const results = await Promise.all(batch.map(fn => fn()))

        if (results.some(Boolean)) {
            didChange = true
        }
    }

    for (let i = 0; i < db.characters.length; i++) {
        for (let j = 0; j < db.characters[i].chats.length; j++) {
            queue.push(() => makeColdDataForChat(deps, db, i, j, coldTime))
        }
    }

    while (queue.length > 0) {
        const batch = queue.splice(0, 5) //process 5 at a time to avoid blocking
        deps.dialog.alertWait(`Creating chat cold storage data... ${queue.length} items left`)
        const results = await Promise.all(batch.map(fn => fn()))

        if (results.some(Boolean)) {
            didChange = true
        }
    }

    if (didChange) {
        deps.requestFullEncoderReload()
    }

    deps.dialog.alertClear()
}

// 원본: reference/src/ts/process/coldstorage.svelte.ts:623-661
export async function preLoadChat(
    deps: Pick<ColdStorageDeps, 'store' | 'clock' | 'logger'>,
    db: ColdDb,
    characterIndex: number,
    chatIndex: number,
) {
    const chat = db?.characters?.[characterIndex]?.chats?.[chatIndex]

    if (!chat) {
        return
    }

    if (chat.message?.[0]?.data?.startsWith(coldStorageHeader)) {
        //bring back from cold storage
        const coldDataKey = chat.message[0].data.slice(coldStorageHeader.length)
        const coldData = await deps.store.get(coldDataKey)
        if (coldData && Array.isArray(coldData)) {
            chat.message = coldData
            chat.lastDate = deps.clock.now()
        }
        else if (coldData?.message) {
            chat.message = coldData.message
            chat.hypaV2Data = coldData.hypaV2Data
            chat.hypaV3Data = coldData.hypaV3Data
            chat.scriptstate = coldData.scriptstate
            chat.localLore = coldData.localLore
            chat.lastDate = deps.clock.now()
        }
        else {
            // Cold storage data is missing or corrupted.
            // Replace with an error message so the user knows what happened
            // instead of silently showing a broken pointer.
            deps.logger.error(`Cold storage data not found for key: ${coldDataKey}`)
            chat.message = [{
                time: deps.clock.now(),
                data: `[Cold storage data could not be loaded. Key: ${coldDataKey}]`,
                role: 'char'
            }]
            chat.lastDate = deps.clock.now()
            return
        }
    }

}

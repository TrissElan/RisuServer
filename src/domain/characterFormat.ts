// 캐릭터·그룹의 보정(빠진 필드 채우기, 옛 필드 옮기기), 새 캐릭터·그룹 만들기, 캐릭터 순서 정리.
import { checkNullish } from '../shared/text'
import type { character, groupChat } from './character'
import { createBlankChar } from './characterLookup'
import type { Database } from './database'
import { defaultSdDataFunc } from './image'
import type { loreBook } from './lorebook'

// 보정이 시각과 식별자를 직접 구하지 않도록 받는 함수들.
export interface CharacterFormatDeps {
    // 원본의 uuidv4() 에 해당. chaId, 채팅 id 에 쓴다.
    newId: () => string
    // 원본의 Date.now() 에 해당. lastInteraction, creation_date 에 쓴다.
    now: () => number
}

// 원본: reference/src/ts/process/inlayScreen.ts:52-97
export function updateInlayScreen(char: character): character {
    switch (char.viewScreen) {
        case 'emotion':
            if (char.inlayViewScreen) {
                char.newGenData = {
                    prompt: '',
                    negative: '',
                    instructions: '',
                    emotionInstructions: `You must always output the character's emotional image as a command at the end of a conversation. The command must be selected from a given list, and it's better to have variety than to repeat images used in previous chats. Use one image, depending on the character's emotion. See the list below. Form: <Emotion="<image command>"> Example: <Emotion="Agree"> List of commands: {{slot}}`,
                }
                return char
            }
            char.newGenData = {
                prompt: '',
                negative: '',
                instructions: '',
                emotionInstructions: `You must always output the character's emotional image as a command. The command must be selected from a given list, only output the command, depending on the character's emotion. List of commands: {{slot}}`
            }
            return char
        case 'imggen':
            if (char.inlayViewScreen) {
                char.newGenData = {
                    prompt: 'best quality, {{slot}}',
                    negative: 'worse quality',
                    instructions: 'You must always output the character\'s image as a keyword-formatted prompts that can be used in stable diffusion  at the end of a conversation. Use one image, depending on character, place, situation, etc. keyword should be long enough. Form: <ImgGen="<keyword-formatted prompt>">',
                    emotionInstructions: ''
                }
                return char
            }
            char.newGenData = {
                prompt: 'best quality, {{slot}}',
                negative: 'worse quality',
                instructions: 'You must always output the character\'s image as a keyword-formatted prompts that can be used in stable diffusion. only output the that prompt, depending on character, place, situation, etc. keyword should be long enough.',
                emotionInstructions: ''
            }
            return char
        default:
            char.newGenData = {
                prompt: '',
                negative: '',
                instructions: '',
                emotionInstructions: ''
            }
            return char
    }
}

// 원본: reference/src/ts/globalApi.svelte.ts:1236-1296
// 원본의 DBState.db 는 db 인자로 받는다.
export function checkCharOrder(db: Pick<Database, 'characters' | 'characterOrder'>): void {
    db.characterOrder = db.characterOrder ?? []
    const ordered = new Set<string>()
    for (let i = 0; i < db.characterOrder.length; i++) {
        const folder = db.characterOrder[i]
        if (typeof (folder) !== 'string' && folder) {
            for (const f of folder.data) {
                ordered.add(f)
            }
        }
        if (typeof (folder) === 'string') {
            ordered.add(folder)
        }
    }

    const charIdSet = new Set<string>()

    for (let i = 0; i < db.characters.length; i++) {
        const char = db.characters[i]
        const charId = char.chaId
        if (!char.trashTime) {
            charIdSet.add(charId)
        }
        if (!ordered.has(charId)) {
            if (charId !== '§temp' && charId !== '§playground' && !char.trashTime) {
                db.characterOrder.push(charId)
            }
        }
    }

    for (let i = 0; i < db.characterOrder.length; i++) {
        const data = db.characterOrder[i]
        if (typeof (data) !== 'string') {
            if (!data) {
                db.characterOrder.splice(i, 1)
                i--
                continue
            }
            if (data.data.length === 0) {
                db.characterOrder.splice(i, 1)
                i--
                continue
            }
            for (let i2 = 0; i2 < data.data.length; i2++) {
                const data2 = data.data[i2]
                if (!charIdSet.has(data2)) {
                    data.data.splice(i2, 1)
                    i2--
                }
            }
            db.characterOrder[i] = data
        }
        else {
            if (!charIdSet.has(data)) {
                db.characterOrder.splice(i, 1)
                i--
            }
        }
    }
}

// 원본: reference/src/ts/characters.ts:18-22
// 더한 캐릭터의 번호를 돌려준다.
export function createNewCharacter(db: Pick<Database, 'characters' | 'characterOrder'>, newId: () => string): number {
    db.characters.push(createBlankChar(newId))
    checkCharOrder(db)
    return db.characters.length - 1
}

// 원본: reference/src/ts/characters.ts:24-52
// 더한 그룹의 번호를 돌려준다.
export function createNewGroup(db: Pick<Database, 'characters' | 'characterOrder'>, newId: () => string): number {
    db.characters.push({
        type: 'group',
        name: '',
        firstMessage: '',
        chats: [{
            message: [],
            note: '',
            name: 'Chat 1',
            localLore: []
        }],
        chatFolders: [],
        chatPage: 0,
        viewScreen: 'none',
        globalLore: [],
        characters: [],
        autoMode: false,
        useCharacterLore: true,
        emotionImages: [],
        customscript: [],
        chaId: newId(),
        firstMsgIndex: -1,
        characterTalks: [],
        characterActive: [],
        realmId: ''
    })
    checkCharOrder(db)
    return db.characters.length - 1
}

// 원본: reference/src/ts/characters.ts:533-646
// 번호로 부르는 형태(db 에서 찾아 다시 넣는다)와 캐릭터를 직접 받는 형태를 모두 받는다.
export function characterFormatUpdate(
    db: Pick<Database, 'characters'>,
    indexOrCharacter: number | character,
    deps: CharacterFormatDeps,
    // 원본의 arg(updateInteraction)는 원본 본문에서 쓰이지 않는다.
    arg: { updateInteraction?: boolean } = {}
): character | groupChat {
    void arg
    let cha: character | groupChat
    if (typeof (indexOrCharacter) === 'number') {
        // 원본: getCharacterByIndex (reference/src/ts/storage/database.svelte.ts:757-764)
        if (!db.characters) {
            db.characters = []
        }
        cha = db.characters[indexOrCharacter]
    }
    else {
        cha = indexOrCharacter
    }
    if (cha.chats.length === 0) {
        cha.chats = [{
            message: [],
            note: '',
            name: 'Chat 1',
            localLore: []
        }]
    }
    if (!cha.chats[cha.chatPage]) {
        cha.chatPage = 0
    }
    if (!cha.chats[cha.chatPage].message) {
        cha.chats[cha.chatPage].message = []
    }
    if (!cha.type) {
        (cha as character).type = 'character'
    }
    if (!cha.chaId) {
        cha.chaId = deps.newId()
    }
    if (cha.type !== 'group') {
        if (checkNullish(cha.sdData)) {
            cha.sdData = defaultSdDataFunc()
        }
        if (checkNullish(cha.utilityBot)) {
            cha.utilityBot = false
        }
        cha.triggerscript = cha.triggerscript ?? []
        cha.alternateGreetings = cha.alternateGreetings ?? []
        cha.exampleMessage = cha.exampleMessage ?? ''
        cha.creatorNotes = cha.creatorNotes ?? ''
        cha.systemPrompt = cha.systemPrompt ?? ''
        cha.tags = cha.tags ?? []
        cha.creator = cha.creator ?? ''
        cha.characterVersion = cha.characterVersion ?? ''
        cha.personality = cha.personality ?? ''
        cha.scenario = cha.scenario ?? ''
        cha.firstMsgIndex = cha.firstMsgIndex ?? -1
        cha.additionalData = cha.additionalData ?? {
            tag: [],
            creator: '',
            character_version: ''
        }
        cha.voicevoxConfig = cha.voicevoxConfig ?? {
            SPEED_SCALE: 1,
            PITCH_SCALE: 0,
            INTONATION_SCALE: 1,
            VOLUME_SCALE: 1
        }
        if (cha.postHistoryInstructions) {
            cha.chats[cha.chatPage].note += '\n' + cha.postHistoryInstructions
            cha.chats[cha.chatPage].note = cha.chats[cha.chatPage].note.trim()
            // 원본은 null 을 넣는다.
            cha.postHistoryInstructions = null as unknown as string
        }
        cha.additionalText ??= ''
        cha.depth_prompt ??= {
            depth: 0,
            prompt: ''
        }
        cha.hfTTS ??= {
            model: '',
            language: 'en'
        }
        cha.backgroundHTML ??= ''
        cha.backgroundCSS ??= ''
        cha.creation_date ??= deps.now()
        cha.globalLore = updateLorebooks(cha.globalLore)
        if (!cha.newGenData) {
            cha = updateInlayScreen(cha)
        }
        // Migrate legacy 'none' value to '' for UI dropdown compatibility
        // Using '' because it's falsy, so `if (ttsMode)` correctly detects enabled TTS
        if (cha.ttsMode === 'none') {
            cha.ttsMode = ''
        }
        cha.ttsMode ??= ''
    }
    else {
        if ((!cha.characterTalks) || cha.characterTalks.length !== cha.characters.length) {
            cha.characterTalks = []
            for (let i = 0; i < cha.characters.length; i++) {
                cha.characterTalks.push(1 / 6 * 4)
            }
        }
        if ((!cha.characterActive) || cha.characterActive.length !== cha.characters.length) {
            cha.characterActive = []
            for (let i = 0; i < cha.characters.length; i++) {
                cha.characterActive.push(true)
            }
        }
    }
    if (checkNullish(cha.customscript)) {
        cha.customscript = []
    }
    cha.lastInteraction = deps.now()
    if (typeof (indexOrCharacter) === 'number') {
        // 원본: setCharacterByIndex (reference/src/ts/storage/database.svelte.ts:766-771)
        if (!db.characters) {
            db.characters = []
        }
        db.characters[indexOrCharacter] = cha
    }
    for (let i = 0; i < cha.chats.length; i++) {
        const chat = cha.chats[i]
        chat.fmIndex ??= cha.firstMsgIndex ?? -1
        if (!chat.id) {
            chat.id = deps.newId()
        }
        if (!chat.localLore) {
            chat.localLore = []
        }
    }
    return cha
}

// 원본: reference/src/ts/characters.ts:648-665
export function updateLorebooks(book: loreBook[]): loreBook[] {
    return book.map((v) => {
        v.bookVersion ??= 1
        if (v.bookVersion >= 2) {
            return v
        }
        if (v.activationPercent) {
            const perc = v.activationPercent
            // 원본은 null 을 넣는다.
            v.activationPercent = null as unknown as undefined

            v.content = `@@probability ${perc}\n${v.content}`
        }
        v.content = v.content.replace(/@@@?end/g, '@@depth 0').replace(/\<(char|bot)\>/g, '{{char}}').replace(/\<(user)\>/g, '{{user}}')
        v.bookVersion = 2
        return v
    })

}

// 캐릭터·채팅 접근 API: getChar, setChar, getCharacter, setCharacter, getCharacterFromIndex, setCharacterToIndex, getChatFromIndex, setChatToIndex,
// getCurrentCharacterIndex, getCurrentChatIndex, getCurrentLorebookEntries, parseRisuChat.
import type { CbsConditions } from '../../contracts/cbs'
import { safeStructuredClone } from '../../../shared/clone'
import type { PluginApiContext } from './context'
import { createWithDbWrite } from './database'

// 원본: reference/src/ts/plugins/plugins.svelte.ts:509-517, reference/src/ts/plugins/apiV3/v3.svelte.ts:730-731, 941-1046
export function createCharactersApi(ctx: PluginApiContext) {
    const { deps } = ctx
    const withDbWrite = createWithDbWrite(ctx)

    // 원본: reference/src/ts/plugins/plugins.svelte.ts:509-511 (oldApis.getChar = getCurrentCharacter({ snapshot: true }))
    // 원본: reference/src/ts/storage/database.svelte.ts:746-764 (getCurrentCharacter, getCharacterByIndex)
    const getChar = () => {
        const db = deps.getDatabase()
        if(!db.characters){
            db.characters = []
        }
        return safeStructuredClone(db.characters[deps.stores.selectedCharID.get()])
    }
    // 원본: plugins.svelte.ts:512-517 (oldApis.setChar)
    const setChar = (char: any) => {
        const db = deps.getDatabase()
        const charid = deps.stores.selectedCharID.get()
        db.characters[charid] = char
        deps.setDatabaseLite(db)
    }

    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:730
        getChar,
        // 원본: v3.svelte.ts:731
        setChar: withDbWrite(setChar),
        // 원본: v3.svelte.ts:941-949
        getCharacterFromIndex: (index:number) => {
            const db = deps.getDatabase()
            const charIds = Object.keys(db.characters);
            const charId = charIds[index];
            if(charId){
                return safeStructuredClone((db.characters as any)[charId]);
            }
            return null;
        },
        // 원본: v3.svelte.ts:950-957
        setCharacterToIndex: withDbWrite((index:number, char:any) => {
            const db = deps.getDatabase()
            const charIds = Object.keys(db.characters);
            const charId = charIds[index];
            if(charId){
                (deps.getDatabase().characters as any)[charId] = char
            }
        }),
        // 원본: v3.svelte.ts:958-969
        getChatFromIndex: (characterIndex:number, chatIndex:number) => {
            const db = deps.getDatabase()
            const charIds = Object.keys(db.characters);
            const charId = charIds[characterIndex];
            if(charId){
                const chats = (db.characters as any)[charId].chats;
                if(chats && chats[chatIndex]){
                    return safeStructuredClone(chats[chatIndex]);
                }
            }
            return null;
        },
        // 원본: v3.svelte.ts:970-1012
        parseRisuChat: async (text:string, options?:{
            messageIndex?: number
            role?: string
            processRegex?: boolean
            runVar?: boolean
            rmVar?: boolean
            tokenizeAccurate?: boolean
            cbsConditions?: CbsConditions
        }) => {
            const db = deps.getDatabase()
            const char = db.characters[deps.stores.selectedCharID.get()];
            if(!char){
                throw new Error('No character selected');
            }
            const chat = char.chats?.[char.chatPage];
            if(!chat){
                throw new Error('No active chat found');
            }
            const chatID = options?.messageIndex ?? -1;
            if(!Number.isInteger(chatID) || chatID < -1 || chatID >= chat.message.length){
                throw new Error(`Invalid messageIndex: ${chatID}`);
            }
            const role = options?.role;
            const cbsConditions:CbsConditions = {
                ...(role ? { chatRole: role } : {}),
                ...(options?.cbsConditions ?? {}),
            };
            const parsed = deps.risuChatParser(text ?? '', {
                chara: char,
                chatID,
                role,
                runVar: options?.runVar,
                rmVar: options?.rmVar,
                tokenizeAccurate: options?.tokenizeAccurate,
                cbsConditions,
            });

            if(!options?.processRegex){
                return parsed;
            }

            return (await deps.processScriptFull(char, parsed, 'editprocess', chatID, cbsConditions)).data;
        },
        // 원본: v3.svelte.ts:1013-1023
        setChatToIndex: withDbWrite((characterIndex:number, chatIndex:number, chat:any) => {
            const db = deps.getDatabase()
            const charIds = Object.keys(db.characters);
            const charId = charIds[characterIndex];
            if(charId){
                const chats = (db.characters as any)[charId].chats;
                if(chats && chats[chatIndex]){
                    (deps.getDatabase().characters as any)[charId].chats[chatIndex] = chat
                }
            }
        }),
        // 원본: v3.svelte.ts:1024-1026
        getCurrentCharacterIndex: () => {
            return deps.stores.selectedCharID.get()
        },
        // 원본: v3.svelte.ts:1027-1031
        getCurrentChatIndex: () => {
            const db = deps.getDatabase()
            const charId = deps.stores.selectedCharID.get()
            return db.characters[charId].chatPage
        },
        // 원본: v3.svelte.ts:1032-1043
        getCurrentLorebookEntries: () => {
            const charId = deps.stores.selectedCharID.get()
            const char = deps.getDatabase().characters[charId]
            if(!char){
                return []
            }
            const page = char.chatPage
            const characterLore = char.globalLore ?? []
            const chatLore = char.chats?.[page]?.localLore ?? []
            const moduleLore = deps.getModuleLorebooks()
            return safeStructuredClone(characterLore.concat(chatLore).concat(moduleLore))
        },
        // 원본: v3.svelte.ts:1045-1046 (새 이름. oldApis.getChar, withDbWrite(oldApis.setChar))
        getCharacter: getChar,
        setCharacter: withDbWrite(setChar),
    }
}

// 캐릭터 카드 사양(V2, V3)이 아닌 옛 Tavern 형식 카드를 캐릭터로 바꾼다.
import type { character } from '../../../domain/character'
import type { loreBook, loreSettings } from '../../../domain/lorebook'
import { defaultSdDataFunc } from '../../../domain/image'
import { convertCharbook } from '../common/convertCharbook'
import type { CardIdMaker } from '../common/interfaces'
import type { CharacterCardV2Risu, OldTavernChar } from '../common/types'

// 원본: reference/src/ts/characterCards.ts:659-718 (convertOffSpecCards)
// 원본의 uuidv4() 는 ids.newId() 로 받는다. imgp 는 이미 저장된 이미지 경로다.
export function convertOffSpecCards(
    charaData: OldTavernChar | CharacterCardV2Risu,
    imgp: string | undefined,
    ids: CardIdMaker,
): character {
    const data = charaData.spec_version === '2.0' ? charaData.data : charaData
    const charbook = charaData.spec_version === '2.0' ? charaData.data.character_book : null
    let lorebook: loreBook[] = []
    let loresettings: undefined | loreSettings = undefined
    let loreExt: undefined | any = undefined
    if (charbook) {
        const a = convertCharbook({
            lorebook,
            charbook,
            loresettings: loresettings as any,
            loreExt,
        })

        lorebook = a.lorebook
        loresettings = a.loresettings
        loreExt = a.loreExt
    }

    return {
        name: data.name ?? 'unknown name',
        firstMessage: data.first_mes ?? 'unknown first message',
        desc: data.description ?? '',
        notes: '',
        chats: [{
            message: [],
            note: '',
            name: 'Chat 1',
            localLore: []
        }],
        chatPage: 0,
        image: imgp,
        emotionImages: [],
        bias: [],
        globalLore: lorebook,
        viewScreen: 'none',
        chaId: ids.newId(),
        sdData: defaultSdDataFunc(),
        utilityBot: false,
        customscript: [],
        exampleMessage: data.mes_example,
        creatorNotes: '',
        systemPrompt: (charaData.spec_version === '2.0' ? charaData.data.system_prompt : '') ?? '',
        postHistoryInstructions: (charaData.spec_version === '2.0' ? charaData.data.post_history_instructions : '') ?? '',
        alternateGreetings: [],
        tags: [],
        creator: "",
        characterVersion: '',
        personality: data.personality ?? '',
        scenario: data.scenario ?? '',
        firstMsgIndex: -1,
        replaceGlobalNote: "",
        triggerscript: [],
        additionalText: '',
        loreExt: loreExt,
        loreSettings: loresettings,
        chatFolders: []
    } as character
}

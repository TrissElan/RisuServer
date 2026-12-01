// 캐릭터의 추가 정보(additionalText) 중 최근 대화와 비슷한 것을 고른다.
import type { Chat } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { SimilarityIndexFactory } from '../contracts/similarity'

// additionalInformations 가 바깥에서 받는 것
export interface AdditionalInformationsContext {
    // 원본: new HypaProcesser() 뒤 addText(후보) (reference/src/ts/process/memory/hypamemory.ts)
    createSimilarityIndex: SimilarityIndexFactory
    // 원본: getUserName (reference/src/ts/util.ts)
    getUserName: () => string
}

// 원본: reference/src/ts/process/embedding/addinfo.ts:5-35
export async function additionalInformations(ctx:AdditionalInformationsContext, char: character,chats:Chat,){
    const info = char.additionalText
    if(info){
        const infos = info.split('\n\n')

        const processer = await ctx.createSimilarityIndex(infos)
        const filteredChat = chats.message.slice(0, 4).map((chat) => {
            let name = chat.saying ?? ''

            if(!name){
                if(chat.role === 'user'){
                    name = ctx.getUserName()
                }
                else{
                    name = char.name
                }
            }

            return `${name}: ${chat.data}`
        }).join("\n\n")
        const searched = await processer.similaritySearch(filteredChat)
        const result = searched.slice(0,3).join("\n\n")
        return result
    }

    return ''

}

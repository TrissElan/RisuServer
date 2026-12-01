// 그룹 채팅에서 이번에 말할 캐릭터의 순서를 정한다.
import type { ClientInfo } from '../../ports/clientInfo'
import type { RandomSource } from '../../ports/random'
import { localeLowerCase } from '../../shared/locale'
import type { FindCharacterById } from '../contracts/character'

// 원본: reference/src/ts/process/group.ts:46-50
export type GroupOrder = {
    id: string,
    talkness: number,
    index: number
}

// groupOrder 가 바깥에서 받는 것
export interface GroupOrderContext {
    // 원본: findCharacterbyId (reference/src/ts/util.ts:242-254)
    findCharacterbyId: FindCharacterById
    // 원본: Math.random (직접 부르는 자리와 lodash/shuffle 안)
    random: RandomSource
    // 원본의 toLocaleLowerCase 는 브라우저의 언어 설정을 따랐다. ClientInfo.language 로 같은 값을 계산한다.
    client: Pick<ClientInfo, 'language'>
}

// lodash/shuffle (node_modules/lodash/_shuffleSelf.js, _baseRandom.js) 와 같은 알고리즘. Math.random 만 RandomSource 로 바꿨다.
function shuffle<T>(random: RandomSource, source: T[]): T[] {
    const array = source.slice()
    const length = array.length
    const lastIndex = length - 1
    let index = -1
    while (++index < length) {
        const rand = index + Math.floor(random.random() * (lastIndex - index + 1))
        const value = array[rand]
        array[rand] = array[index]
        array[index] = value
    }
    return array
}

// 원본: reference/src/ts/process/group.ts:52-90
export function groupOrder(ctx:GroupOrderContext, chars:GroupOrder[], input:string):GroupOrder[] {
    let order:GroupOrder[] = [];
    let ids:string[] = []
    if (input) {
        const words = getWords(ctx, input)

        for (const word of words) {
            for (let char of chars) {
                const charNameChunks = getWords(ctx, ctx.findCharacterbyId(char.id).name)

                if (charNameChunks.includes(word)) {
                    order.push(char);
                    ids.push(char.id)
                    break;
                }
            }
        }
    }

    const shuffled = shuffle(ctx.random, chars)
    for (const char of shuffled) {
        if(ids.includes(char.id)){
            continue
        }

        const chance = char.talkness ?? 0.5

        if (chance >= ctx.random.random()) {
            order.push(char);
            ids.push(char.id)
        }
    }

    while (order.length === 0) {
        order.push(chars[Math.floor(ctx.random.random() * chars.length)]);
    }

    return order;
}

// 원본: reference/src/ts/process/group.ts:92-102 (원본은 내보내지 않는다)
function getWords(ctx:Pick<GroupOrderContext,'client'>, data:string){
    const matches =  data.split(/\n| /g)
    let words:string[] = []
    if(!matches){
        return [data]
    }
    for(const match of matches){
        words.push(localeLowerCase(match, ctx.client.language))
    }
    return words
}

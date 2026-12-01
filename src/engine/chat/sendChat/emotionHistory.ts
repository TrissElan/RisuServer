// 캐릭터별 최근 감정 기록(CharEmotion 스토어)을 읽고 더하는 것. 원본이 감정을 고르는 자리마다 같은 줄을 되풀이하던 것을 한곳에 모았다.
import type { character } from '../../../domain/character'
import type { CharEmotionState, SendChatDeps } from './deps'

// 원본: reference/src/ts/process/index.svelte.ts:1967, 1970-1976, 1998-2006 (스토어 값과 이 캐릭터의 기록을 꺼내고, 5개를 넘으면 가장 오래된 것을 지운다)
// 기록이 없으면 빈 배열을 쓰지만 스토어에는 감정을 더할 때까지 넣지 않는다. 돌려준 객체와 배열은 원본처럼 제자리에서 고쳐진다.
export function loadEmotionHistory(deps: SendChatDeps, currentChar: character): { charemotions: CharEmotionState, tempEmotion: [string, string, number][] } {
    let charemotions = deps.stores.CharEmotion.get()

    let tempEmotion = charemotions[currentChar.chaId]
    if(!tempEmotion){
        tempEmotion = []
    }
    if(tempEmotion.length > 4){
        tempEmotion.splice(0, 1)
    }
    return { charemotions, tempEmotion }
}

// 원본: reference/src/ts/process/index.svelte.ts:1980-1983 (같은 줄이 2040-2043, 2133-2136, 2144-2147, 2155-2158 에 있다)
export function pushEmotion(
    deps: SendChatDeps,
    currentChar: character,
    history: { charemotions: CharEmotionState, tempEmotion: [string, string, number][] },
    emo: [string, string],
): void {
    const emos:[string, string,number] = [emo[0], emo[1], deps.clock.now()]
    history.tempEmotion.push(emos)
    history.charemotions[currentChar.chaId] = history.tempEmotion
    deps.stores.CharEmotion.set(history.charemotions)
}

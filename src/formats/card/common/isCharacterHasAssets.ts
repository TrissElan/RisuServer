import type { character, groupChat } from '../../../domain/character'

// 원본: reference/src/ts/characterCards.ts:1955-1973 (isCharacterHasAssets)
export function isCharacterHasAssets(char:character|groupChat){
    if(char.type === 'group'){
        return false
    }

    if(char.additionalAssets && char.additionalAssets.length > 0){
        return true
    }

    if(char.emotionImages && char.emotionImages.length > 0){
        return true
    }

    if(char.ccAssets && char.ccAssets.length > 0){
        return true
    }

    return false
}

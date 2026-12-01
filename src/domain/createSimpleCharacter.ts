import type { character, groupChat } from './character'
import type { simpleCharacterArgument } from './simpleCharacter'

// 원본: reference/src/ts/stores.svelte.ts:84-101
// 정규식·렌더가 쓰는 간단한 캐릭터 정보를 만든다. 캐릭터가 없거나 그룹이면 null.
export function createSimpleCharacter(char: character | groupChat | null | undefined): simpleCharacterArgument | null {
    if ((!char) || char.type === 'group') {
        return null
    }

    const simpleChar: simpleCharacterArgument = {
        type: "simple",
        customscript: char.customscript,
        chaId: char.chaId,
        additionalAssets: char.additionalAssets,
        virtualscript: char.virtualscript,
        emotionImages: char.emotionImages,
        triggerscript: char.triggerscript,
    }

    return simpleChar

}

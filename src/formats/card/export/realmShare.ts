// 허브(Realm) 올리기용 카드 데이터 만들기. 허브 창 열기와 올리기는 하지 않는다.
import type { character } from '../../../domain/character'
import { safeStructuredClone } from '../../../shared/clone'
import type { CardExportDeps } from './exportCharacterCard'
import { exportCharacterCard } from './exportCharacterCard'
import { MemoryByteWriter } from './memoryWriter'

// 원본: reference/src/ts/realm.ts:17-31 (shareRealmCardData)
// 현재 캐릭터는 인자로 받는다. v3 PNG 를 메모리에 만들어 파일 이름과 함께 돌려준다.
export async function shareRealmCardData(char: character, deps: CardExportDeps): Promise<{ name: ArrayBuffer; data: ArrayBuffer }> {
    const copy = safeStructuredClone(char)
    const trimedName = copy.name.replace(/[^a-zA-Z0-9]/g, '') || 'character'
    const writer = new MemoryByteWriter()
    const namebuf = new TextEncoder().encode(trimedName + '.png')
    await exportCharacterCard(copy, 'png', { writer, spec: 'v3' }, deps)
    deps.set({
        type: 'none',
        msg: ''
    })
    return {
        name: namebuf.buffer as ArrayBuffer,
        data: writer.bytes.buffer as ArrayBuffer
    }
}

import type { Database } from './database'

// 원본: reference/src/ts/stores.svelte.ts:190-198 (selectedCharID 가 바뀔 때 도는 구독 안의 처리)
// 고른 캐릭터가 있고, HypaV3 가 켜져 있고, 고른 HypaV3 프리셋이 "항상 켜기"이면 그 캐릭터의 supaMemory 를 참으로 만든다.
// 바꿨으면 참을 돌려준다.
export function applyHypaV3AlwaysToggle(
    db: Pick<Database, 'characters' | 'hypaV3' | 'hypaV3Presets' | 'hypaV3PresetId'> | null | undefined,
    selectedCharId: number
): boolean {
    if (db?.characters?.[selectedCharId]) {
        if (db.hypaV3 && db.hypaV3Presets?.[db.hypaV3PresetId]?.settings?.alwaysToggleOn) {
            db.characters[selectedCharId].supaMemory = true
            return true
        }
    }
    return false
}

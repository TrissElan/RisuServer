// 지금 고른 HypaV3 프리셋 찾기. 프리셋을 만드는 createHypaV3Preset 은 src/domain/memory.ts 에 있다.
import type { HypaV3Preset } from '../../../domain/memory'
import type { HypaV3Database } from './types'

// 원본: reference/src/ts/process/memory/hypav3.ts:1779-1788
// 원본은 getDatabase() 를 직접 불렀다. 같은 DB 값을 인자로 받는다.
export function getCurrentHypaV3Preset(db: Pick<HypaV3Database, 'hypaV3Presets' | 'hypaV3PresetId'>): HypaV3Preset {
    const preset = db.hypaV3Presets?.[db.hypaV3PresetId];

    if (!preset) {
        throw new Error("Preset not found. Please select a valid preset.");
    }

    return preset;
}

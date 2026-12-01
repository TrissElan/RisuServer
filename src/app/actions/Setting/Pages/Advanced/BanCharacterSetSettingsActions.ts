// 문자 집합 금지(원본 reference/src/lib/Setting/Pages/Advanced/BanCharacterSetSettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   문자 집합 Button 의 onclick (있으면 빼고 없으면 더한다. 28-35행)  → toggle (인자 set)
// 브라우저가 보낸 문자 집합 이름은 믿지 않는다: 원본 characterSets 목록에 있는 것만 받는다.
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { Database } from '../../../../../domain/database'
import { isRecord, parseNone } from '../../../core/args'

export const BAN_CHARACTER_SET_SETTINGS = 'lib/Setting/Pages/Advanced/BanCharacterSetSettings.svelte'

export const BAN_CHARACTER_SET_SETTINGS_ACTION = {
    toggle: `${BAN_CHARACTER_SET_SETTINGS}#toggle`,
} as const

// 원본 BanCharacterSetSettings.svelte:8-11
export const characterSets = [
    'Latn', 'Hani', 'Arab', 'Deva', 'Cyrl', 'Beng', 'Hira', 'Kana', 'Telu', 'Hang',
    'Taml', 'Thai', 'Gujr', 'Knda', 'Ethi', 'Khmr', 'Grek', 'Hebr',
] as const

// 원본 BanCharacterSetSettings.svelte:13-18
export const characterSetsPreview: Record<string, string> = {
    'Latn': 'ABC', 'Hani': '汉漢', 'Arab': 'اعب', 'Deva': 'अआइ', 'Cyrl': 'АБВ',
    'Beng': 'অআই', 'Hira': 'あい', 'Kana': 'アイ', 'Telu': 'అఆఇ', 'Hang': '가나다',
    'Taml': 'அஆஇ', 'Thai': 'กขค', 'Gujr': 'અઆઇ', 'Knda': 'ಅಆಇ', 'Ethi': 'ሀሁሂ',
    'Khmr': 'កខគ', 'Grek': 'ΑΒΓ', 'Hebr': 'אבג',
}

export function registerBanCharacterSetSettingsActions(registry: ActionRegistry, deps: { getDatabase: () => Database }): void {
    registry.register<{ set: string }, null>({
        name: BAN_CHARACTER_SET_SETTINGS_ACTION.toggle,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.set !== 'string' || !(characterSets as readonly string[]).includes(raw.set)) {
                throw new ActionInputError('문자 집합이 목록에 없다')
            }
            return { set: raw.set }
        },
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (db.banCharacterset.includes(args.set)) {
                db.banCharacterset = db.banCharacterset.filter((item) => item !== args.set)
            } else {
                db.banCharacterset.push(args.set)
            }
            notifyDatabaseChanged('banCharacterset')
        },
    })
}

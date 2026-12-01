// 캐릭터를 카드 데이터(V2, V3)로 바꾼다. 필드 이름, 필드 순서, 값이 없을 때 들어가는 값은 원본과 똑같다.
// 현재 시각은 CardClock 으로 받는다. 원본처럼 인자로 받은 char 의 loreExt 를 직접 고친다.
import type { CharacterCardV3 } from '@risuai/ccardlib'
import type { character } from '../../../domain/character'
import { safeStructuredClone } from '../../../shared/clone'
import type { CardClock } from '../common/interfaces'
import type { CharacterCardV2Risu, RisuLorebookEntry, charBookEntry } from '../common/types'

type LoreEntryExt = {
    risu_case_sensitive?: boolean
    risu_activationPercent?: number
    risu_loreCache?: {
        key: string
        data: string[]
    }
}

// 원본: reference/src/ts/characterCards.ts:1202-1297
export function createBaseV2(char: character): CharacterCardV2Risu {

    const charBook: charBookEntry[] = []
    for (const lore of char.globalLore) {
        const ext: LoreEntryExt = safeStructuredClone(lore.extentions ?? {})

        const caseSensitive = ext.risu_case_sensitive ?? false
        ext.risu_activationPercent = lore.activationPercent
        ext.risu_loreCache = lore.loreCache

        charBook.push({
            keys: lore.key.split(',').map(r => r.trim()),
            secondary_keys: lore.selective ? lore.secondkey.split(',').map(r => r.trim()) : undefined,
            content: lore.content,
            extensions: ext,
            enabled: true,
            insertion_order: lore.insertorder,
            constant: lore.alwaysActive,
            selective: lore.selective,
            name: lore.comment,
            comment: lore.comment,
            case_sensitive: caseSensitive,
            mode: lore.mode ?? 'normal',
            folder: lore.folder,
        })
    }
    const loreExt = (char.loreExt ??= {}) as Record<string, unknown>

    loreExt.risu_fullWordMatching = char.loreSettings?.fullWordMatching ?? false

    const card: CharacterCardV2Risu = {
        spec: 'chara_card_v2',
        spec_version: '2.0',
        data: {
            name: char.name,
            description: char.desc ?? '',
            personality: char.personality ?? '',
            scenario: char.scenario ?? '',
            first_mes: char.firstMessage ?? '',
            mes_example: char.exampleMessage ?? '',
            creator_notes: char.creatorNotes ?? '',
            system_prompt: char.systemPrompt ?? '',
            post_history_instructions: char.replaceGlobalNote ?? '',
            alternate_greetings: char.alternateGreetings ?? [],
            character_book: {
                scan_depth: char.loreSettings?.scanDepth,
                token_budget: char.loreSettings?.tokenBudget,
                recursive_scanning: char.loreSettings?.recursiveScanning,
                extensions: (char.loreExt ?? {}) as Record<string, any>,
                entries: charBook
            },
            tags: char.tags ?? [],
            creator: char.additionalData?.creator ?? '',
            character_version: `${char.additionalData?.character_version}` || '',
            extensions: {
                risuai: {
                    // emotions: char.emotionImages,
                    bias: char.bias,
                    viewScreen: char.viewScreen,
                    customScripts: char.customscript,
                    utilityBot: char.utilityBot,
                    sdData: char.sdData,
                    // additionalAssets: char.additionalAssets,
                    backgroundHTML: char.backgroundHTML,
                    license: char.license,
                    triggerscript: char.triggerscript,
                    additionalText: char.additionalText,
                    virtualscript: '', //removed dude to security issue
                    largePortrait: char.largePortrait,
                    lorePlus: char.lorePlus,
                    inlayViewScreen: char.inlayViewScreen,
                    newGenData: char.newGenData,
                    vits: {}
                },
                depth_prompt: char.depth_prompt
            }
        }
    }

    if (char.extentions) {
        const extensions = card.data.extensions as Record<string, unknown>
        for (const key in char.extentions) {
            if (key === 'risuai' || key === 'depth_prompt') {
                continue
            }
            extensions[key] = char.extentions[key]
        }
    }
    return card
}

// 원본: reference/src/ts/characterCards.ts:1587-1734
export function createBaseV3(char: character, clock: CardClock): CharacterCardV3 {

    const charBook: RisuLorebookEntry[] = []
    const assets: Array<{
        type: string
        uri: string
        name: string
        ext: string
    }> = safeStructuredClone(char.ccAssets ?? [])

    if (char.additionalAssets) {
        for (const asset of char.additionalAssets) {
            assets.push({
                type: 'x-risu-asset',
                uri: asset[1],
                name: asset[0],
                ext: asset[2] || 'png'
            })
        }
    }

    if (char.emotionImages) {
        for (const asset of char.emotionImages) {
            assets.push({
                type: 'emotion',
                uri: asset[1],
                name: asset[0],
                ext: 'png'
            })
        }

        assets.push({
            type: 'icon',
            uri: 'ccdefault:',
            name: 'main',
            ext: 'png'
        })
    }

    for (const lore of char.globalLore) {
        const ext: LoreEntryExt = safeStructuredClone(lore.extentions ?? {})

        const caseSensitive = ext.risu_case_sensitive ?? false
        ext.risu_activationPercent = lore.activationPercent
        ext.risu_loreCache = lore.loreCache

        charBook.push({
            ...{
                keys: lore.key.split(',').map(r => r.trim()),
                secondary_keys: lore.selective ? lore.secondkey.split(',').map(r => r.trim()) : undefined,
                content: lore.content,
                extensions: ext,
                enabled: true,
                insertion_order: lore.insertorder,
                constant: lore.alwaysActive,
                selective: lore.selective,
                name: lore.comment,
                comment: lore.comment,
                case_sensitive: caseSensitive,
                use_regex: lore.useRegex ?? false,
            },
            mode: lore.mode ?? 'normal',
            folder: lore.folder,
        })
    }
    const loreExt = (char.loreExt ??= {}) as Record<string, unknown>

    loreExt.risu_fullWordMatching = char.loreSettings?.fullWordMatching ?? false

    const card: CharacterCardV3 = {
        spec: 'chara_card_v3',
        spec_version: '3.0',
        data: {
            name: char.name,
            description: char.desc ?? '',
            personality: char.personality ?? '',
            scenario: char.scenario ?? '',
            first_mes: char.firstMessage ?? '',
            mes_example: char.exampleMessage ?? '',
            creator_notes: char.creatorNotes ?? '',
            system_prompt: char.systemPrompt ?? '',
            post_history_instructions: char.replaceGlobalNote ?? '',
            alternate_greetings: char.alternateGreetings ?? [],
            character_book: {
                scan_depth: char.loreSettings?.scanDepth,
                token_budget: char.loreSettings?.tokenBudget,
                recursive_scanning: char.loreSettings?.recursiveScanning,
                extensions: (char.loreExt ?? {}) as Record<string, any>,
                entries: charBook
            },
            tags: char.tags ?? [],
            creator: char.additionalData?.creator ?? '',
            character_version: `${char.additionalData?.character_version}` || '',
            extensions: {
                risuai: {
                    bias: char.bias,
                    viewScreen: char.viewScreen,
                    customScripts: char.customscript,
                    utilityBot: char.utilityBot,
                    sdData: char.sdData,
                    backgroundHTML: char.backgroundHTML,
                    license: char.license,
                    triggerscript: char.triggerscript,
                    additionalText: char.additionalText,
                    virtualscript: '', //removed dude to security issue
                    largePortrait: char.largePortrait,
                    lorePlus: char.lorePlus,
                    inlayViewScreen: char.inlayViewScreen,
                    newGenData: char.newGenData,
                    vits: {},
                    lowLevelAccess: char.lowLevelAccess ?? false,
                    defaultVariables: char.defaultVariables ?? '',
                    prebuiltAssetCommand: char.prebuiltAssetCommand ?? '',
                    prebuiltAssetExclude: char.prebuiltAssetExclude ?? [],
                    prebuiltAssetStyle: char.prebuiltAssetStyle ?? '',
                    toggles: char.customModuleToggle ?? '',
                    moduleNamespace: char.moduleNamespace,
                    hideChatIcon: char.hideChatIcon ?? false,
                    onboarding: char.onboarding
                },
                depth_prompt: char.depth_prompt
            },
            group_only_greetings: char.group_only_greetings ?? [],
            nickname: char.nickname ?? '',
            source: char.source ?? [],
            creation_date: char.creation_date ?? 0,
            modification_date: Math.floor(clock.now() / 1000),
            assets: assets
        }
    }

    if (char.extentions) {
        for (const key in char.extentions) {
            if (key === 'risuai' || key === 'depth_prompt') {
                continue
            }
            card.data.extensions[key] = char.extentions[key]
        }
    }
    return card
}

// 설정 항목 데이터 전부를 한 곳에서 얻는 입구.
//
// 쓰는 방법: 화면은 그릴 때 const catalog = createSettingCatalog(ctx.language) 로 만들고, 화면의 SettingRenderer 에 catalog.<목록 이름> 을 넘긴다.
//   동작은 연결하는 쪽이 한 번 만든 createSettingCatalogs() 의 객체를 받아 catalogs.for(getLanguage()) 로 얻는다(언어 표마다 한 번만 만든다. 캐시는 그 객체 안에 있다).
// 목록 이름은 원본이 내보내던 이름 그대로이다(reference/src/ts/setting/*.ts). 접근성 항목만 언어 표로 만들기 때문에 언어 표를 받는다.
//   accessibilitySettingsItems  (원본 accessibilitySettingsData.ts)
//   advancedSettingsItems       (advancedSettingsData.ts)
//   basicParameterItems, seedSetting, samplingParameterItems, penaltyParameterItems, modelSpecificParameterItems, allBasicParameterItems, separateParametersItem
//                               (botSettingsParamsData.ts)
//   chatFormatSettingsItems     (chatFormatSettingsData.ts)
//   displayThemeSettingsItems, displaySizeSettingsItems, displayOtherSettingsItems, displaySettingsItems
//                               (displaySettingsData.svelte.ts)
//   languageSettingsItems       (languageSettingsData.svelte.ts)
//   getFullSettingsData(searchTerm)  (utils.ts)
// findItem(id) 는 원본에 없다. 브라우저가 보낸 항목 번호(id)가 데이터에 실제로 있는 항목인지 서버가 확인하는 데 쓴다(AGENTS.md 화면을 만드는 방식 > 입력).
// 항목은 목록 아래 accordion 의 options.children 까지 찾는다.
import type { LanguageTable } from '../../shared/lang'
import { createAccessibilitySettingsItems } from './accessibilitySettingsData'
import { advancedSettingsItems } from './advancedSettingsData'
import {
    allBasicParameterItems,
    basicParameterItems,
    modelSpecificParameterItems,
    penaltyParameterItems,
    samplingParameterItems,
    seedSetting,
    separateParametersItem,
} from './botSettingsParamsData'
import { chatFormatSettingsItems } from './chatFormatSettingsData'
import {
    displayOtherSettingsItems,
    displaySettingsItems,
    displaySizeSettingsItems,
    displayThemeSettingsItems,
} from './displaySettingsData'
import { languageSettingsItems } from './languageSettingsData'
import type { SettingItem } from './types'
import { getLabel } from './utils'

export interface SettingCatalog {
    accessibilitySettingsItems: SettingItem[]
    advancedSettingsItems: SettingItem[]
    basicParameterItems: SettingItem[]
    seedSetting: SettingItem
    samplingParameterItems: SettingItem[]
    penaltyParameterItems: SettingItem[]
    modelSpecificParameterItems: SettingItem[]
    allBasicParameterItems: SettingItem[]
    separateParametersItem: SettingItem
    chatFormatSettingsItems: SettingItem[]
    displayThemeSettingsItems: SettingItem[]
    displaySizeSettingsItems: SettingItem[]
    displayOtherSettingsItems: SettingItem[]
    displaySettingsItems: SettingItem[]
    languageSettingsItems: SettingItem[]
    // 원본: reference/src/ts/setting/utils.ts:69-91
    getFullSettingsData(searchTerm?: string): SettingItem[]
    // 항목 번호로 항목을 찾는다(없으면 undefined). 원본에는 없다.
    findItem(id: string): SettingItem | undefined
}

function indexItems(lists: SettingItem[][]): Map<string, SettingItem> {
    const index = new Map<string, SettingItem>()
    const visit = (items: SettingItem[]) => {
        for (const item of items) {
            if (!index.has(item.id)) {
                index.set(item.id, item)
            }
            if (item.options?.children) {
                visit(item.options.children)
            }
        }
    }
    for (const list of lists) {
        visit(list)
    }
    return index
}

export function createSettingCatalog(language: LanguageTable): SettingCatalog {
    const accessibilitySettingsItems = createAccessibilitySettingsItems(language)

    // 원본: reference/src/ts/setting/utils.ts:69-91
    const getFullSettingsData = (searchTerm = ''): SettingItem[] => {
        const full = accessibilitySettingsItems.concat(
            advancedSettingsItems,
            basicParameterItems,
            seedSetting,
            samplingParameterItems,
            penaltyParameterItems,
            modelSpecificParameterItems,
            chatFormatSettingsItems,
            displaySettingsItems,
        )

        if (!searchTerm) return full

        const lowerSearch = searchTerm.toLowerCase()
        return full.filter(item => {
            const label = getLabel(item, language).toLowerCase()
            const keywords = item.keywords?.map(k => k.toLowerCase()) || []
            return label.includes(lowerSearch) || keywords.some(k => k.includes(lowerSearch))
        })
    }

    let index: Map<string, SettingItem> | null = null
    const findItem = (id: string): SettingItem | undefined => {
        index ??= indexItems([
            getFullSettingsData(),
            languageSettingsItems,
            allBasicParameterItems,
            [separateParametersItem],
        ])
        return index.get(id)
    }

    return {
        accessibilitySettingsItems,
        advancedSettingsItems,
        basicParameterItems,
        seedSetting,
        samplingParameterItems,
        penaltyParameterItems,
        modelSpecificParameterItems,
        allBasicParameterItems,
        separateParametersItem,
        chatFormatSettingsItems,
        displayThemeSettingsItems,
        displaySizeSettingsItems,
        displayOtherSettingsItems,
        displaySettingsItems,
        languageSettingsItems,
        getFullSettingsData,
        findItem,
    }
}

// 언어 표마다 목록을 한 번만 만들어 두는 캐시. 모듈 전역에 두지 않고 이 함수가 돌려주는 객체 안에 둔다(AGENTS.md 규칙: 원본의 모듈 전역 캐시는 만드는 함수가 돌려주는 객체 안에).
export interface SettingCatalogs {
    // 같은 언어 표 객체에는 같은 목록을 돌려준다(동작마다 접근성 항목을 다시 만들지 않는다).
    for(language: LanguageTable): SettingCatalog
}

// 원본: 없음(원본은 항목 목록을 모듈 전역에서 한 번 만들었다. reference/src/ts/setting/*.ts)
export function createSettingCatalogs(): SettingCatalogs {
    const cache = new Map<LanguageTable, SettingCatalog>()
    return {
        for(language) {
            let found = cache.get(language)
            if (!found) {
                found = createSettingCatalog(language)
                cache.set(language, found)
            }
            return found
        },
    }
}

// 그 밖의 설정 항목(프롬프트 순서, 사이드바 항목, 프롬프트 비교 설정, 차단한 Realm 제작자, 로드아웃)의 저장 형식.

// 원본: reference/src/ts/storage/database.svelte.ts:804-807
export type BlockedRealmCreator = {
    id: string
    name: string
}

// 원본: reference/src/ts/storage/database.svelte.ts:1293-1298
export interface CustomSideBarItem{
    id: string
    type: 'model'|'databaseKey'|'loadout'|'persona'|'preset'|'setting'
    subType: string
    label: string
}

// 원본: reference/src/ts/storage/database.svelte.ts:1829-1829
export type FormatingOrderItem = 'main'|'jailbreak'|'chats'|'lorebook'|'globalNote'|'authorNote'|'lastChat'|'description'|'postEverything'|'personaPrompt'

// 원본: reference/src/ts/storage/database.svelte.ts:1927-1934
export interface PromptDiffPrefs {
    diffStyle: 'line' | 'intraline'
    formatStyle: 'raw' | 'card'
    viewStyle: 'unified' | 'split'
    isGrouped: boolean
    showOnlyChanges: boolean
    contextRadius: number
}

// 원본: reference/src/ts/loadout.ts:5-16
export type Loadout = {
    name: string
    id: string
    lastUsed: number
    favorite: boolean
    characterIds: string[]
    modules: string[]
    globalVariables: {[key:string]:string}
    presetName: string
    personaId: string
    icons?:string[]
}


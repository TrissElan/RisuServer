// 로어북 불러오기를 채팅 보내기가 인자로 받을 때 쓰는 함수 타입.

// 원본: reference/src/ts/process/lorebook.svelte.ts:247-252
export interface LoreBookPromptInject {
    operation: 'append' | 'prepend' | 'replace'
    location: string
    param: string
    lore: boolean
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:238-253
export interface LoreBookPromptActive {
    depth: number
    pos: string
    prompt: string
    role: 'system' | 'user' | 'assistant'
    order: number
    tokens: number
    priority: number
    source: string
    inject: LoreBookPromptInject | null
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:666-669
export interface LoreBookPromptResult {
    actives: LoreBookPromptActive[]
    matchLog: { prompt: string, source: string, activated: string }[]
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:75 (loadLoreBookV3Prompt. 인자 없음: 지금 선택된 캐릭터·채팅을 읽는다)
// 실제 구현: src/engine/lorebook/activation.ts 의 loadLoreBookV3Prompt(ctx). 연결하는 쪽이 부를 때마다 선택된 캐릭터·채팅을 읽어 ctx 를 만들어 묶는다.
export type LoadLoreBookV3Prompt = () => Promise<LoreBookPromptResult>

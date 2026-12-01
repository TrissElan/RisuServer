// 캐릭터 온보딩(채팅 시작 전 선택지)의 저장 형식.

// 원본: reference/src/ts/storage/database.svelte.ts:1858-1861
export interface OnboardingOption{
    label:string
    value:string
}

// 원본: reference/src/ts/storage/database.svelte.ts:1863-1874
export interface OnboardingQuestion{
    id:string
    title:string
    description?:string
    type:'single'|'multiple'|'text'
    varName:string
    required?:boolean
    options:OnboardingOption[]
    placeholder?:string
}

/** A creator-defined set of choices shown before a chat starts. Each answer is written to a chat variable. */
// 원본: reference/src/ts/storage/database.svelte.ts:1875-1884
export interface CharacterOnboarding{
    enabled:boolean
    mode:'form'|'html'
    title?:string
    description?:string
    questions:OnboardingQuestion[]
    html?:string
    /** Also shows a floating button on the chat screen that opens the onboarding. */
    floatingButton?:boolean
}

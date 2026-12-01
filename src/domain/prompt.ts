// 프롬프트 템플릿 항목의 저장 형식과 정규화.
import { safeStructuredClone } from '../shared/clone'

// 원본: reference/src/ts/process/prompt.ts:7-7
export type PromptItem = PromptItemPlain|PromptItemTyped|PromptItemChat|PromptItemAuthorNote|PromptItemChatML|PromptItemCache
// 원본: reference/src/ts/process/prompt.ts:8-8
export type PromptType = PromptItem['type'];
// 원본: reference/src/ts/process/prompt.ts:9-18
export type PromptSettings = {
    assistantPrefill: string
    postEndInnerFormat: string
    sendChatAsSystem: boolean
    sendName: boolean
    utilOverride: boolean
    customChainOfThought?: boolean
    maxThoughtTagDepth?: number
    trimStartNewChat?: boolean
}

// 원본: reference/src/ts/process/prompt.ts:20-20
export type PromptRole = 'user'|'bot'|'system'

// 원본: reference/src/ts/process/prompt.ts:22-28
export interface PromptItemPlain {
    type: 'plain'|'jailbreak'|'cot';
    type2: 'normal'|'globalNote'|'main'
    text: string;
    role: PromptRole;
    name?: string
}

// 원본: reference/src/ts/process/prompt.ts:30-34
export interface PromptItemChatML {
    type: 'chatML'
    text: string
    name?: string
}

// 원본: reference/src/ts/process/prompt.ts:36-41
export interface PromptItemTyped {
    type: 'persona'|'description'|'lorebook'|'postEverything'|'memory'
    innerFormat?: string,
    role2?: PromptRole
    name?: string
}

// 원본: reference/src/ts/process/prompt.ts:43-49
export interface PromptItemAuthorNote {
    type : 'authornote'
    innerFormat?: string
    defaultText?: string
    role2?: PromptRole
    name?: string
}


// 원본: reference/src/ts/process/prompt.ts:52-58
export interface PromptItemChat {
    type: 'chat';
    rangeStart: number;
    rangeEnd: number|'end';
    chatAsOriginalOnSystem?: boolean;
    name?: string
}

// 원본: reference/src/ts/process/prompt.ts:60-66
export interface PromptItemCache {
    type: 'cache';
    name: string
    depth: number
    role: 'user'|'assistant'|'system'|'all'

}

// 원본: reference/src/ts/storage/database.svelte.ts:2551-2559
function normalizePromptRole(role: unknown): 'user'|'bot'|'system'|null {
    if(role === 'user' || role === 'bot' || role === 'system'){
        return role
    }
    if(role === 'assistant' || role === 'char'){
        return 'bot'
    }
    return null
}

// 원본: reference/src/ts/storage/database.svelte.ts:2561-2569
function normalizeCacheRole(role: unknown): 'user'|'assistant'|'system'|'all' {
    if(role === 'user' || role === 'assistant' || role === 'system' || role === 'all'){
        return role
    }
    if(role === 'bot' || role === 'char'){
        return 'assistant'
    }
    return 'all'
}

// 원본: reference/src/ts/storage/database.svelte.ts:2571-2603
export function normalizePromptTemplate(template: PromptItem[]|null|undefined): PromptItem[]|null {
    if(!Array.isArray(template)){
        return null
    }
    const normalized = safeStructuredClone(template) as any[]
    for(const item of normalized){
        if(!item || typeof item !== 'object'){
            continue
        }
        switch(item.type){
            case 'plain':
            case 'jailbreak':
            case 'cot':{
                item.role = normalizePromptRole(item.role) ?? 'system'
                break
            }
            case 'persona':
            case 'description':
            case 'authornote':
            case 'memory':{
                if(item.role2 !== undefined && item.role2 !== null){
                    item.role2 = normalizePromptRole(item.role2) ?? 'system'
                }
                break
            }
            case 'cache':{
                item.role = normalizeCacheRole(item.role)
                break
            }
        }
    }
    return normalized as PromptItem[]
}

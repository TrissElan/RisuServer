import type { customscript, triggerscript } from './script'

// 원본: reference/src/ts/parser/parser.svelte.ts:707-715
export interface simpleCharacterArgument{
    type: 'simple'
    additionalAssets?: [string, string, string][]
    customscript: customscript[]
    chaId: string,
    virtualscript?: string
    emotionImages?: [string, string][]
    triggerscript?: triggerscript[]
}

// 페르소나의 저장 형식.
import type { RisuModule } from './module'

// 원본: reference/src/ts/storage/database.svelte.ts:794-802
export interface RisuPersona {
    personaPrompt:string
    name:string
    icon:string
    largePortrait?:boolean
    id?:string
    note?:string
    embeddedModule?:RisuModule
}

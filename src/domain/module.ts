// 모듈의 저장 형식.
import type { loreBook } from './lorebook'
import type { customscript, triggerscript } from './script'

// 원본: reference/src/ts/process/modules.ts:15-17
export interface MCPModule{
    url: string
}

// 원본: reference/src/ts/process/modules.ts:19-35
export interface RisuModule{
    name: string
    description: string
    lorebook?: loreBook[]
    regex?: customscript[]
    cjs?: string
    trigger?: triggerscript[]
    id: string
    lowLevelAccess?: boolean
    hideIcon?: boolean
    backgroundEmbedding?:string
    assets?:[string,string,string][]
    namespace?:string
    customModuleToggle?:string
    mcp?:MCPModule
    icon?:string
}

import type { Database } from '../../domain/database'
import { LLMFlags } from '../../domain/llm'

export interface InlayImageSupportDeps {
    // 원본: getDatabase()
    getSettings(): Pick<Database, 'aiModel'>
    // 원본: getModelInfo (reference/src/ts/model/modellist.ts)
    getModelInfo(id: string): { flags: LLMFlags[] }
}

// 원본: reference/src/ts/process/files/inlays.ts:259-262
export function supportsInlayImage(deps: InlayImageSupportDeps): boolean {
    const db = deps.getSettings()
    return deps.getModelInfo(db.aiModel).flags.includes(LLMFlags.hasImageInput)
}

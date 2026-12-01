// 메시지에 저장할 프롬프트 정보(어떤 프리셋과 토글로 만들었는지)를 만든다.
import type { MessagePresetInfo } from '../../../domain/chat'
import { parseToggleSyntax } from '../../../shared/keyValue'
import type { SendChatDeps } from './deps'

// 원본: reference/src/ts/process/index.svelte.ts:261-285
export function createPromptInfo(deps: SendChatDeps): MessagePresetInfo {
    const db = deps.db
    let promptInfo: MessagePresetInfo = {}
    let initialPresetNameForPromptInfo = null
    let initialPromptTogglesForPromptInfo: {
        key: string,
        value: string,
    }[] = []
    if(db.promptInfoInsideChat){
        initialPresetNameForPromptInfo = db.botPresets[db.botPresetsId]?.name ?? ''
        initialPromptTogglesForPromptInfo = parseToggleSyntax(db.customPromptTemplateToggle + deps.getModuleToggles())
            .flatMap(toggle => {
                const raw = db.globalChatVariables[`toggle_${toggle.key}`]
                if (toggle.type === 'select' || toggle.type === 'text') {
                    // 원본: toggle.options[raw]. raw 는 문자열이어도 원본처럼 그대로 첨자로 쓴다.
                    return [{ key: toggle.value as string, value: (toggle.options as unknown as Record<string, string>)[raw] }];
                }
                if (raw === '1') {
                    return [{ key: toggle.value as string, value: 'ON' }];
                }
                return [];
            })

        promptInfo = {
            promptName: initialPresetNameForPromptInfo,
            promptToggles: initialPromptTogglesForPromptInfo,
        }
    }
    return promptInfo
}

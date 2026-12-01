// 원본: reference/src/lib/Playground/ToolConversion.svelte
//
// 원본 핸들러 → 동작: Add 단추의 addFile → addFile, Run 단추 → run.
// Delete Button 에는 원본에도 핸들러가 없으므로 동작을 만들지 않는다.
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import type { PickedFile } from '../../shared/fileTransfer'
import { parseNone } from '../core/args'

export const TOOL_CONVERSION = 'lib/Playground/ToolConversion.svelte'
export const TOOL_CONVERSION_ACTION = {
    addFile: `${TOOL_CONVERSION}#addFile`,
    run: `${TOOL_CONVERSION}#run`,
} as const

export interface PromptConversionFile {
    name: string
    content: string
    type: string
}

export function toolConversionLocalState(local: LocalStateAccess) {
    return {
        files: local.store<PromptConversionFile[]>(TOOL_CONVERSION, 'files', () => []),
    }
}

export interface ToolConversionActionDeps {
    pickFiles(session: Session, accept: string[]): Promise<PickedFile[]>
    detectPromptJSONType(text: string): string
    // 원본 promptConvertion(files). DB 와 프리셋 틀, 알림이 묶인 함수를 넘긴다.
    promptConvertion(files: PromptConversionFile[]): void
}

export function registerToolConversionActions(registry: ActionRegistry, deps: ToolConversionActionDeps): void {
    registry.register<null, null>({
        name: TOOL_CONVERSION_ACTION.addFile,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const selected = await deps.pickFiles(session, ['json'])
            const state = toolConversionLocalState(session.local)
            const added: PromptConversionFile[] = []
            for (const file of selected) {
                const content = new TextDecoder().decode(file.data)
                added.push({ name: file.name, content, type: deps.detectPromptJSONType(content) })
            }
            state.files.set([...state.files.get(), ...added])
        },
    })

    registry.register<null, null>({
        name: TOOL_CONVERSION_ACTION.run,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            deps.promptConvertion(toolConversionLocalState(session.local).files.get())
        },
    })
}

// 원본: reference/src/lib/Playground/PlaygroundMCP.svelte
//
// 원본 핸들러 → 동작
//   Refresh → refresh, toolInputs[tool.name] 의 bind:value → setToolInput
//   각 Execute 단추의 inline 핸들러 → execute (도구 이름은 동작 인자)
import type { MCPToolWithURL } from '../../../engine/contracts/tools'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { isRecord, parseNone, parseText } from '../core/args'
import { ActionInputError } from '../../session/actions'

export const PLAYGROUND_MCP = 'lib/Playground/PlaygroundMCP.svelte'
export const PLAYGROUND_MCP_ACTION = {
    refresh: `${PLAYGROUND_MCP}#refresh`,
    setToolInput: `${PLAYGROUND_MCP}#setToolInput`,
    execute: `${PLAYGROUND_MCP}#execute`,
} as const

export function playgroundMCPLocalState(local: LocalStateAccess) {
    return {
        metadatas: local.store(PLAYGROUND_MCP, 'metadatas', () => ''),
        tools: local.store<MCPToolWithURL[]>(PLAYGROUND_MCP, 'tools', () => []),
        toolInputs: local.reactive<Record<string, string | undefined>>(PLAYGROUND_MCP, 'toolInputs', () => ({})),
    }
}

export interface PlaygroundMCPActionDeps {
    initializeMCPs(): Promise<void>
    getMCPMeta(): Promise<unknown>
    getMCPTools(): Promise<MCPToolWithURL[]>
    callMCPTool(methodName: string, args: unknown): Promise<unknown>
}

interface ToolArgs { name: string }

function parseToolArgs(raw: unknown): ToolArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { name: parseText(raw.name) }
}

export function registerPlaygroundMCPActions(registry: ActionRegistry, deps: PlaygroundMCPActionDeps): void {
    registry.register<null, null>({
        name: PLAYGROUND_MCP_ACTION.refresh,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundMCPLocalState(session.local)
            await deps.initializeMCPs()
            state.metadatas.set(JSON.stringify(await deps.getMCPMeta(), null, 4))
            state.tools.set(await deps.getMCPTools())
        },
    })

    registry.register<ToolArgs, string>({
        name: PLAYGROUND_MCP_ACTION.setToolInput,
        touchesDatabase: false,
        parseArgs: parseToolArgs,
        parseInput: parseText,
        run({ session, args, input }) {
            const state = playgroundMCPLocalState(session.local)
            if (!state.tools.get().some((tool) => tool.name === args.name)) {
                return
            }
            state.toolInputs[args.name] = input
        },
    })

    registry.register<ToolArgs, null>({
        name: PLAYGROUND_MCP_ACTION.execute,
        parseArgs: parseToolArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            const state = playgroundMCPLocalState(session.local)
            if (!state.tools.get().some((tool) => tool.name === args.name)) {
                return
            }
            const result = await deps.callMCPTool(args.name, JSON.parse(state.toolInputs[args.name] as string))
            session.dialog.alertMd(`Tool ${args.name} executed\n\nResponse:\n\`\`\`json\n${JSON.stringify(result, null, 2)}\n\`\`\``)
        },
    })
}

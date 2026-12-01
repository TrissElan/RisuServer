import { Template } from '@huggingface/jinja'
import type { Database } from '../../../domain/database'
import { detectPromptJSONType } from '../../../engine/prompt/promptJson'
import { languageFor } from '../../../shared/lang'
import { createFakeDb, createIds, createTestSession } from '../../session/session.testkit'
import { createCheckedActionRegistry } from '../../session/session.testkit'
import { registerPlaygroundActions } from './index'
import type { PlaygroundActionDeps } from './index'

export function setupPlaygroundActions(overrides: Partial<PlaygroundActionDeps> = {}, dbExtra: Partial<Database> = {}) {
    const t = createTestSession({
        db: createFakeDb({
            characters: [],
            botPresets: [],
            hypaCustomSettings: { url: '', key: '', model: '' },
            ...dbExtra,
        }),
    })
    const defaultMcp: PlaygroundActionDeps['mcp'] = {
        initializeMCPs: async () => {},
        getMCPMeta: async () => ({}),
        getMCPTools: async () => [],
        callMCPTool: async () => [],
    }
    const deps: PlaygroundActionDeps = {
        logger: t.logger,
        getDatabase: () => t.db,
        clock: t.clock,
        ids: createIds(),
        encodeWithTokenizer: async (data) => Array.from(new TextEncoder().encode(data)),
        risuChatParser: (data) => data,
        createJinjaTemplate: (template) => new Template(template),
        renderJinja: (template, values) => template.render(values),
        parseMarkdown: async (data) => `<p>${data}</p>\n`,
        parseMarkdownSafe: (data) => data,
        createEmbeddingProcessor: () => ({
            addText: async () => {},
            similaritySearchScored: async () => [],
        }),
        pickFiles: async () => [],
        detectPromptJSONType,
        promptConvertion: () => {},
        generateAIImage: async () => false,
        runTranslator: async (text) => text,
        clearLLMCache: async () => {},
        tokenize: async (data) => data.length,
        getLanguage: () => languageFor('en'),
        listInlayAssets: async () => [],
        removeInlayAsset: async () => {},
        getInlayPreviewUrl: (id) => `/_/inlay/${encodeURIComponent(id)}`,
        requestChatData: async () => ({ type: 'success', result: '[]' }),
        image: {
            getSize: async () => ({ width: 1, height: 1 }),
            reencodeImage: async (data) => data,
        },
        getHttp: () => ({ fetchNative: async () => new Response('') }),
        download: () => {},
        playSendSound: async () => {},
        ...overrides,
        mcp: { ...defaultMcp, ...overrides.mcp },
    }
    const registry = createCheckedActionRegistry(t)
    registerPlaygroundActions(registry, deps)
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, deps, run }
}

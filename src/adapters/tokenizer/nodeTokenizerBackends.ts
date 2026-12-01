import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Tiktoken } from '@dqbd/tiktoken'
import type {
    LoadedTiktoken,
    LoadedTokenEncoder,
    TiktokenEncodingName,
    TokenizerBackends,
    WebTokenizerName,
} from '../../ports/tokenizer'
import { loadWebTokenizersModule } from './loadWebTokenizersModule'

export interface NodeTokenizerFiles {
    resourcesDir: string
    cl100kJsonFile: string
    webTokenizersBundleFile: string
}

export function tokenizerFilesFromRoot(projectRoot: string): NodeTokenizerFiles {
    return {
        resourcesDir: path.join(projectRoot, 'resources'),
        cl100kJsonFile: path.join(projectRoot, 'node_modules', '@dqbd', 'tiktoken', 'encoders', 'cl100k_base.json'),
        webTokenizersBundleFile: path.join(projectRoot, 'node_modules', '@mlc-ai', 'web-tokenizers', 'lib', 'index.js'),
    }
}

// 원본: reference/src/ts/tokenizer.ts:317-387 의 표. 원본 fetch 주소(/token/...)와 같은 상대 경로.
const WEB_TOKENIZER_FILES: Record<WebTokenizerName, { fn: 'fromJSON' | 'fromSentencePiece'; file: string }> = {
    novellist: { fn: 'fromSentencePiece', file: 'token/trin/spiece.model' }, // 321-325
    claude: { fn: 'fromJSON', file: 'token/claude/claude.json' }, // 326-330
    llama3: { fn: 'fromJSON', file: 'token/llama/llama3.json' }, // 331-335
    cohere: { fn: 'fromJSON', file: 'token/cohere/tokenizer.json' }, // 336-340
    novelai: { fn: 'fromSentencePiece', file: 'token/nai/nerdstash_v2.model' }, // 341-346
    llama: { fn: 'fromSentencePiece', file: 'token/llama/llama.model' }, // 347-351
    mistral: { fn: 'fromSentencePiece', file: 'token/mistral/tokenizer.model' }, // 352-356
    gemma: { fn: 'fromSentencePiece', file: 'token/gemma/tokenizer.model' }, // 357-361
    DeepSeek: { fn: 'fromJSON', file: 'token/deepseek/tokenizer.json' }, // 362-366
    DeepSeekV4: { fn: 'fromJSON', file: 'token/deepseek/v4/tokenizer.json' }, // 367-371
    GLM4: { fn: 'fromJSON', file: 'token/glm4/tokenizer.json' }, // 372-376
    GLM5: { fn: 'fromJSON', file: 'token/glm5/tokenizer.json' }, // 377-381
}

// 원본: reference/src/ts/tokenizer.ts:253-262, 264-290, 317-387 (불러오는 부분)
export function createNodeTokenizerBackends(files: NodeTokenizerFiles): TokenizerBackends {
    let webModule: ReturnType<typeof loadWebTokenizersModule> | null = null

    return {
        // 원본: reference/src/ts/tokenizer.ts:267-287
        async loadTiktoken(name: TiktokenEncodingName): Promise<LoadedTiktoken> {
            const file = name === 'cl100k_base'
                ? files.cl100kJsonFile
                : path.join(files.resourcesDir, 'tiktoken', 'o200k_base.json')
            const data = JSON.parse(await readFile(file, 'utf8'))
            return new Tiktoken(data.bpe_ranks, data.special_tokens, data.pat_str)
        },
        // 원본: reference/src/ts/tokenizer.ts:317-387
        async loadWebTokenizer(name: WebTokenizerName): Promise<LoadedTokenEncoder> {
            webModule ??= loadWebTokenizersModule(files.webTokenizersBundleFile)
            const mod = await webModule
            const spec = WEB_TOKENIZER_FILES[name]
            const buf = await readFile(path.join(files.resourcesDir, spec.file))
            const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
            return await mod.Tokenizer[spec.fn](ab)
        },
        // 원본: reference/src/ts/tokenizer.ts:253-262 (GemmaTokenizer + /token/llama/llama3.json)
        async loadGemmaTokenizer(): Promise<LoadedTokenEncoder> {
            const { GemmaTokenizer, env } = await import('@huggingface/transformers')
            // 토크나이저 생성에는 영향이 없지만, 원격 모델 내려받기와 파일 캐시 쓰기를 막는다.
            env.allowRemoteModels = false
            env.allowLocalModels = false
            env.useFSCache = false
            env.useBrowserCache = false
            const json = JSON.parse(await readFile(path.join(files.resourcesDir, WEB_TOKENIZER_FILES.llama3.file), 'utf8'))
            const tok = new GemmaTokenizer(json, {})
            return { encode: (text: string) => tok.encode(text) }
        },
    }
}

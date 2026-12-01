// 원본 reference/src/lib/Playground 의 작은 화면 10개 동작 등록을 한 곳에 모은다(빈 PlaygroundRegex 는 원본에서 쓰이지 않아 뺀다).
// 최상위 연결(src/app/compose)이 이 함수 하나를 부른다. 필요한 함수는 세션의 현재 선택 상태와 DB, 브라우저 포트로 묶어 넘긴다.
import type { Database } from '../../../domain/database'
import type { RisuChatParser } from '../../../engine/contracts/cbs'
import type { ImageGenerator } from '../../../engine/contracts/imagegen'
import type { MCPToolWithURL } from '../../../engine/contracts/tools'
import type { Clock } from '../../../ports/clock'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { ActionRegistry } from '../../session/actions'
import type { Session } from '../../session/session'
import type { PickedFile } from '../../shared/fileTransfer'
import { registerPlaygroundDocsActions } from './PlaygroundDocsActions'
import { registerPlaygroundEmbeddingActions } from './PlaygroundEmbeddingActions'
import type { PlaygroundEmbeddingProcessor } from './PlaygroundEmbeddingActions'
import { registerPlaygroundImageGenActions } from './PlaygroundImageGenActions'
import { registerPlaygroundImageTransActions } from './PlaygroundImageTransActions'
import type { PlaygroundImageTransActionDeps } from './PlaygroundImageTransActions'
import { registerPlaygroundInlayExplorerActions } from './PlaygroundInlayExplorerActions'
import type { PlaygroundInlayExplorerActionDeps } from './PlaygroundInlayExplorerActions'
import { registerPlaygroundJinjaActions } from './PlaygroundJinjaActions'
import type { PlaygroundJinjaActionDeps } from './PlaygroundJinjaActions'
import { registerPlaygroundMCPActions } from './PlaygroundMCPActions'
import { registerPlaygroundMenuActions } from './PlaygroundMenuActions'
import { registerPlaygroundParserActions } from './PlaygroundParserActions'
import { registerPlaygroundSubtitleActions } from './PlaygroundSubtitleActions'
import type { PlaygroundSubtitleActionDeps } from './PlaygroundSubtitleActions'
import { registerPlaygroundSyntaxActions } from './PlaygroundSyntaxActions'
import { registerPlaygroundTokenizerActions } from './PlaygroundTokenizerActions'
import { registerPlaygroundTranslationActions } from './PlaygroundTranslationActions'
import type { PlaygroundTranslationActionDeps } from './PlaygroundTranslationActions'
import { registerToolConversionActions } from './ToolConversionActions'
import type { PromptConversionFile } from './ToolConversionActions'

export interface PlaygroundActionDeps extends PlaygroundTranslationActionDeps, PlaygroundInlayExplorerActionDeps, PlaygroundImageTransActionDeps, PlaygroundSubtitleActionDeps, PlaygroundJinjaActionDeps {
    logger: Logger
    getDatabase: () => Database
    clock: Clock
    ids: IdGenerator
    encodeWithTokenizer(data: string, tokenizerType: string): Promise<Iterable<number>>
    risuChatParser: RisuChatParser
    parseMarkdown(data: string): Promise<string>
    parseMarkdownSafe(data: string, arg?: { forbidTags?: readonly string[] }): string
    createEmbeddingProcessor(model: string, customEmbeddingUrl: string): PlaygroundEmbeddingProcessor
    pickFiles(session: Session, accept: string[]): Promise<PickedFile[]>
    detectPromptJSONType(text: string): string
    promptConvertion(files: PromptConversionFile[]): void
    mcp: {
        initializeMCPs(): Promise<void>
        getMCPMeta(): Promise<unknown>
        getMCPTools(): Promise<MCPToolWithURL[]>
        callMCPTool(methodName: string, args: unknown): Promise<unknown>
    }
    generateAIImage: ImageGenerator
}

export function registerPlaygroundActions(registry: ActionRegistry, deps: PlaygroundActionDeps): void {
    registerPlaygroundDocsActions(registry, deps)
    registerPlaygroundMenuActions(registry, deps)
    registerPlaygroundTokenizerActions(registry, deps)
    registerPlaygroundSyntaxActions(registry, deps)
    registerPlaygroundJinjaActions(registry, deps)
    registerPlaygroundParserActions(registry, deps)
    registerPlaygroundEmbeddingActions(registry, { getDatabase: deps.getDatabase, createProcessor: deps.createEmbeddingProcessor })
    registerToolConversionActions(registry, deps)
    registerPlaygroundMCPActions(registry, { ...deps.mcp })
    registerPlaygroundImageGenActions(registry, deps)
    registerPlaygroundTranslationActions(registry, deps)
    registerPlaygroundInlayExplorerActions(registry, deps)
    registerPlaygroundImageTransActions(registry, deps)
    registerPlaygroundSubtitleActions(registry, deps)
}

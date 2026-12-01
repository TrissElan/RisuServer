// 토크나이저 교차 확인의 이 프로젝트 쪽 조립. 진짜 Node 어댑터와 진짜 모델 목록을 쓴다.
import { createNodeTokenizerBackends, tokenizerFilesFromRoot } from '../../src/adapters/tokenizer/nodeTokenizerBackends'
import { createMemoryStrongBanCache } from '../../src/adapters/tokenizer/memoryStrongBanCache'
import { createModelCatalog } from '../../src/engine/llm/catalog/modelCatalog'
import { createTokenizerEngine } from '../../src/engine/tokenizer/tokenizerEngine'
import type { TokenizerEngine } from '../../src/engine/tokenizer/tokenizerEngine'
import type { PluginTokenizerOptions, TokenizerSettings } from '../../src/engine/tokenizer/types'
import type { RisuChatParser } from '../../src/engine/contracts/cbs'
import { projectRoot, tokenizerFetch } from './tokenizerLibs'

export interface ProjectTokenizerOptions {
  // 원본에 넣은 것과 같은 플러그인 옵션(이름 → 옵션)
  pluginOptions: Map<string, PluginTokenizerOptions>
  // tokenizeAccurate 사례에서만 쓴다. 없으면 글을 그대로 돌려준다.
  parse?: RisuChatParser
}

// settings 는 사례마다 고쳐 쓰는 객체다. 엔진은 부를 때마다 settings 를 다시 읽는다(원본의 getDatabase() 와 같다).
export function createProjectTokenizer(settings: TokenizerSettings & Record<string, any>, opts: ProjectTokenizerOptions): TokenizerEngine {
  const catalog = createModelCatalog({
    getSettings: () => settings as any,
    getPluginModels: () => [],
    fetchModelList: () => {
      throw new Error('no network')
    },
  })
  return createTokenizerEngine({
    getSettings: () => settings,
    getModelInfo: (id) => catalog.getModelInfo(id) as any,
    getPluginProviderOptions: (name) => opts.pluginOptions.get(name),
    backends: createNodeTokenizerBackends(tokenizerFilesFromRoot(projectRoot)),
    fetchGoogleCountTokens: (url, init) => tokenizerFetch(url, init),
    parse: opts.parse ?? ((text) => text),
    strongBanCache: createMemoryStrongBanCache(),
    getLanguage: () => 'en-US',
  })
}

export function projectModelCatalog(settings: Record<string, any>) {
  return createModelCatalog({
    getSettings: () => settings as any,
    getPluginModels: () => [],
    fetchModelList: () => {
      throw new Error('no network')
    },
  })
}

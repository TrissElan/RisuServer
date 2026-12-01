// 모델 정의의 타입과 공급자 목록, 파라미터 묶음.
// LLMFlags, LLMFormat, LLMTokenizer 는 src/domain/llm.ts 의 것을 쓴다.
import { LLMFlags } from '../../../domain/llm'
import type { LLMFormat, LLMTokenizer } from '../../../domain/llm'
import type { LLMParameter } from '../params/shared'

// 원본: reference/src/ts/model/types.ts:35-53
export const LLMProvider = {
    OpenAI: 0,
    Anthropic: 1,
    GoogleCloud: 2,
    VertexAI: 3,
    AsIs: 4,
    Mistral: 5,
    NovelList: 6,
    Cohere: 7,
    NovelAI: 8,
    WebLLM: 9,
    Horde: 10,
    AWS: 11,
    DeepSeek: 12,
    DeepInfra: 13,
    Echo: 14,
    NanoGPT: 15,
    Ollama: 16
} as const;
// 원본: reference/src/ts/model/types.ts:54-54
export type LLMProvider = (typeof LLMProvider)[keyof typeof LLMProvider];

// 원본: reference/src/ts/model/types.ts:105-105
export type ClaudeThinkingType = 'off' | 'budget' | 'adaptive'

// 원본: reference/src/ts/model/types.ts:107-116
export function resolveClaudeThinkingType(flags: LLMFlags[], thinkingType: ClaudeThinkingType): ClaudeThinkingType {
    if (
        thinkingType === 'budget' &&
        !flags.includes(LLMFlags.claudeThinking) &&
        flags.includes(LLMFlags.claudeAdaptiveThinking)
    ) {
        return 'adaptive'
    }
    return thinkingType
}

// 원본: reference/src/ts/model/types.ts:118-132
export interface LLMModel{
    id: string
    name: string
    shortName?: string
    fullName?: string
    internalID?: string
    provider: LLMProvider
    flags: LLMFlags[]
    format: LLMFormat
    parameters: LLMParameter[],
    tokenizer: LLMTokenizer
    recommended?: boolean
    keyIdentifier?: string
    endpoint?: string
}

// 원본: reference/src/ts/model/types.ts:134-152
export const ProviderNames = new Map<LLMProvider, string>([
    [LLMProvider.OpenAI, 'OpenAI'],
    [LLMProvider.Anthropic, 'Anthropic'],
    [LLMProvider.GoogleCloud, 'Google Cloud'],
    [LLMProvider.VertexAI, 'Vertex AI'],
    [LLMProvider.AsIs, 'As Is'],
    [LLMProvider.Mistral, 'MistralAI'],
    [LLMProvider.NovelList, 'NovelList'],
    [LLMProvider.Cohere, 'Cohere'],
    [LLMProvider.NovelAI, 'NovelAI'],
    [LLMProvider.WebLLM, 'WebLLM'],
    [LLMProvider.Horde, 'Horde'],
    [LLMProvider.AWS, 'AWS'],
    [LLMProvider.DeepSeek, 'DeepSeek'],
    [LLMProvider.DeepInfra, 'DeepInfra'],
    [LLMProvider.Echo, 'For Developer'],
    [LLMProvider.NanoGPT, 'NanoGPT'],
    [LLMProvider.Ollama, 'Ollama']
])

// 원본: reference/src/ts/model/types.ts:154-154
export const OpenAIParameters:LLMParameter[] = ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty']
const GPT5BaseParameters:LLMParameter[] = ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'reasoning_effort', 'verbosity']
// 원본: reference/src/ts/model/types.ts:156-156
export const GPT5Parameters:LLMParameter[] = [...GPT5BaseParameters]
// 원본: reference/src/ts/model/types.ts:157-157
export const GPT5NoneParameters:LLMParameter[] = [...GPT5BaseParameters, 'reasoning_effort_none']
// 원본: reference/src/ts/model/types.ts:158-158
export const GPT5XHighParameters:LLMParameter[] = [...GPT5NoneParameters, 'reasoning_effort_xhigh']
// 원본: reference/src/ts/model/types.ts:159-159
export const GPT5ProParameters:LLMParameter[] = [...GPT5BaseParameters, 'reasoning_effort_min_medium', 'reasoning_effort_xhigh']
// 원본: reference/src/ts/model/types.ts:160-160
export const ClaudeParameters:LLMParameter[] = ['temperature', 'top_k', 'top_p']

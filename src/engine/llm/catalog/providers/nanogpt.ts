// NanoGPT endpoint constants.
// Models are fetched dynamically via getNanoGPTModels() in model/nanogpt.ts,
// not registered statically in LLMModels (same pattern as OpenRouter).

// 원본: reference/src/ts/model/providers/nanogpt.ts:5-5
export const NANOGPT_CHAT_ENDPOINT = 'https://nano-gpt.com/api/v1/chat/completions'
// 원본: reference/src/ts/model/providers/nanogpt.ts:6-6
export const NANOGPT_RESPONSES_ENDPOINT = 'https://nano-gpt.com/api/v1/responses'
// 원본: reference/src/ts/model/providers/nanogpt.ts:7-7
export const NANOGPT_MESSAGES_ENDPOINT = 'https://nano-gpt.com/api/v1/messages'
// 원본: reference/src/ts/model/providers/nanogpt.ts:8-8
export const NANOGPT_LEGACY_ENDPOINT = 'https://nano-gpt.com/api/v1/completions'
// 원본: reference/src/ts/model/providers/nanogpt.ts:9-9
export const NANOGPT_MODELS_ENDPOINT = 'https://nano-gpt.com/api/v1/models'
// 원본: reference/src/ts/model/providers/nanogpt.ts:10-10
export const NANOGPT_PERSONALIZED_MODELS_ENDPOINT = 'https://nano-gpt.com/api/personalized/v1/models'
// 원본: reference/src/ts/model/providers/nanogpt.ts:11-11
export const NANOGPT_BALANCE_ENDPOINT = 'https://nano-gpt.com/api/check-balance'
// 원본: reference/src/ts/model/providers/nanogpt.ts:12-12
export const NANOGPT_SUBSCRIPTION_ENDPOINT = 'https://nano-gpt.com/api/subscription/v1/usage'
// 원본: reference/src/ts/model/providers/nanogpt.ts:13-13
export const NANOGPT_SUBSCRIPTION_CHAT_ENDPOINT = 'https://nano-gpt.com/api/subscription/v1/chat/completions'
// 원본: reference/src/ts/model/providers/nanogpt.ts:14-14
export const NANOGPT_SUBSCRIPTION_RESPONSES_ENDPOINT = 'https://nano-gpt.com/api/subscription/v1/responses'
// 원본: reference/src/ts/model/providers/nanogpt.ts:15-15
export const NANOGPT_SUBSCRIPTION_MODELS_ENDPOINT = 'https://nano-gpt.com/api/subscription/v1/models'
// 원본: reference/src/ts/model/providers/nanogpt.ts:16-16
export const NANOGPT_MODEL_PROVIDERS_ENDPOINT = 'https://nano-gpt.com/api/models'

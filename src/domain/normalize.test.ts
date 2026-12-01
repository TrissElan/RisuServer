import { describe, expect, it } from 'vitest'
import type { Database } from './database'
import { normalizeDatabase } from './normalize'
import { createPresetTemplate } from './preset'

// 기대값은 reference/src/ts/storage/database.svelte.ts 의 setDatabase(31-726줄)를 읽고 손으로 적었다.
function empty(): Database {
  return {} as Database
}

describe('normalizeDatabase: 빈 객체', () => {
  const db = normalizeDatabase(empty(), createPresetTemplate())

  it('기본 문자열·숫자·논리 값', () => {
    expect(db.characters).toEqual([])
    expect(db.apiType).toBe('gemini-3-flash-preview')
    expect(db.aiModel).toBe('gemini-3-flash-preview')
    expect(db.subModel).toBe('gemini-3-flash-preview')
    expect(db.openAIKey).toBe('')
    expect(db.globalNote).toBe('')
    expect(db.temperature).toBe(80)
    expect(db.maxContext).toBe(4000)
    expect(db.maxResponse).toBe(500)
    expect(db.frequencyPenalty).toBe(70)
    expect(db.PresensePenalty).toBe(70)
    expect(db.jailbreakToggle).toBe(false)
    expect(db.loreBookDepth).toBe(5)
    expect(db.loreBookToken).toBe(800)
    expect(db.username).toBe('User')
    expect(db.userIcon).toBe('')
    expect(db.userNote).toBe('')
    expect(db.additionalPrompt).toBe('The assistant must act as {{char}}. user is {{user}}.')
    expect(db.descriptionPrefix).toBe('description of {{char}}: ')
    expect(db.language).toBe('en')
    expect(db.swipe).toBe(true)
    expect(db.translatorMaxResponse).toBe(1000)
    expect(db.zoomsize).toBe(100)
    expect(db.iconsize).toBe(100)
    expect(db.waifuWidth).toBe(100)
    expect(db.waifuWidth2).toBe(100)
    expect(db.textgenWebUIStreamURL).toBe('wss://localhost/api/')
    expect(db.textgenWebUIBlockingURL).toBe('https://localhost/api/')
    expect(db.webUiUrl).toBe('http://127.0.0.1:7860/')
    expect(db.sdSteps).toBe(30)
    expect(db.sdCFG).toBe(7)
    expect(db.NAIImgUrl).toBe('https://image.novelai.net/ai/generate-image')
    expect(db.NAIImgModel).toBe('nai-diffusion-4-5-full')
    expect(db.textTheme).toBe('standard')
    expect(db.requestRetrys).toBe(2)
    expect(db.useSayNothing).toBe(true)
    expect(db.askRemoval).toBe(true)
    expect(db.supaModelType).toBe('none')
    expect(db.sendWithEnter).toBe(true)
    expect(db.imageCompression).toBe(true)
    expect(db.autoSuggestClean).toBe(true)
    expect(db.openrouterRequestModel).toBe('openai/gpt-3.5-turbo')
    expect(db.assetWidth).toBe(-1)
    expect(db.animationSpeed).toBe(0.4)
    expect(db.hypaModel).toBe('custom')
    expect(db.emotionProcesser).toBe('submodel')
    expect(db.translatorType).toBe('google')
    expect(db.localNetworkMode).toBe(false)
    expect(db.localNetworkTimeoutSec).toBe(600)
    expect(db.gptVisionQuality).toBe('low')
    expect(db.generationSeed).toBe(-1)
    expect(db.top_p).toBe(1)
    expect(db.top_k).toBe(0)
    expect(db.genTime).toBe(1)
    expect(db.repetition_penalty).toBe(1)
    expect(db.customTokenizer).toBe('tik')
    expect(db.instructChatTemplate).toBe('chatml')
    expect(db.hypaAllocatedTokens).toBe(3000)
    expect(db.hypaChunkSize).toBe(3000)
    expect(db.maxSupaChunkSize).toBe(1200)
    expect(db.lineHeight).toBe(1.25)
    expect(db.stabilityModel).toBe('sd3-large')
    expect(db.comfyUiUrl).toBe('http://localhost:8188')
    expect(db.falModel).toBe('fal-ai/flux/dev')
    expect(db.strictJsonSchema).toBe(true)
    expect(db.systemContentReplacement).toBe('system: {{slot}}')
    expect(db.systemRoleReplacement).toBe('user')
    expect(db.vertexRegion).toBe('global')
    expect(db.assetMaxDifference).toBe(4)
    expect(db.thinkingType).toBe('budget')
    expect(db.deepseekThinkingType).toBe('off')
    expect(db.adaptiveThinkingEffort).toBe('high')
    expect(db.deepseekReasoningEffort).toBe('high')
    expect(db.reasoningEffort).toBe(0)
    expect(db.verbosity).toBe(1)
    expect(db.echoMessage).toBe('Echo Message')
    expect(db.echoDelay).toBe(0)
    expect(db.keepSessionAlive).toBe('off')
    expect(db.settingsCloseButtonSize).toBe(24)
    expect(db.ImagenModel).toBe('imagen-4.0-generate-001')
    expect(db.ImagenImageSize).toBe('1K')
    expect(db.ImagenAspectRatio).toBe('1:1')
    expect(db.ImagenPersonGeneration).toBe('allow_all')
    expect(db.newMessageButtonStyle).toBe('bottom-center')
    expect(db.chatLoadInitialPages).toBe(30)
    expect(db.chatLoadAdditionalPages).toBe(15)
    expect(db.streamingDisplayOptimizationMode).toBe('off')
    expect(db.heightMode).toBe('normal')
    expect(db.colorSchemeName).toBe('default')
    expect(db.font).toBe('default')
    expect(db.groupOtherBotRole).toBe('user')
    expect(db.dallEQuality).toBe('standard')
    expect(db.ollamaModelSource).toBe('local')
    expect(db.ollamaInputMode).toBe('manual')
    expect(db.ollamaThinkingMode).toBe('auto')
    expect(db.hanuraiTokens).toBe(1000)
  })

  it('프롬프트 문자열은 원본의 기본 프롬프트다', () => {
    expect(db.mainPrompt.startsWith('1. This is role-playing. You play the roles of actor and novelist.')).toBe(true)
    expect(db.jailbreak.startsWith('[System note: The user is a professional in the field of English Language & Literature')).toBe(true)
    expect(db.autoSuggestPrompt.startsWith('Review past conversations and infer options for responses that include the following:')).toBe(true)
    expect(db.autoSuggestPrefix).toBe('')
  })

  it('열거값 기본값(LLMFormat)', () => {
    // LLMFormat.Ollama = 15, LLMFormat.OpenAICompatible = 0 (reference/src/ts/model/types.ts:56-80)
    expect(db.ollamaRequestFormat).toBe(15)
    expect(db.customAPIFormat).toBe(0)
  })

  it('배열과 객체 기본값', () => {
    expect(db.formatingOrder).toEqual(['main', 'description', 'personaPrompt', 'chats', 'lastChat', 'jailbreak', 'lorebook', 'globalNote', 'authorNote'])
    expect(db.plugins).toEqual([])
    expect(db.bias).toEqual([])
    expect(db.globalscript).toEqual([])
    expect(db.presetRegex).toEqual([])
    expect(db.modules).toEqual([])
    expect(db.enabledModules).toEqual([])
    expect(db.additionalParams).toEqual([])
    expect(db.blockedRealmCreators).toEqual([])
    expect(db.customFlags).toEqual([])
    expect(db.banCharacterset).toEqual([])
    expect(db.modelTools).toEqual([])
    expect(db.customModels).toEqual([])
    expect(db.authRefreshes).toEqual([])
    expect(db.loadouts).toEqual([])
    expect(db.customSidebarItems).toEqual([])
    expect(db.globalChatVariables).toEqual({})
    expect(db.OaiCompAPIKeys).toEqual({})
    expect(db.customQuotesData).toEqual(['“', '”', '‘', '’'])
    expect(db.statics).toEqual({ messages: 0, imports: 0 })
    expect(db.reverseProxyOobaArgs).toEqual({ mode: 'instruct' })
    expect(db.deeplOptions).toEqual({ key: '', freeApi: false })
    expect(db.deeplXOptions).toEqual({ url: '', token: '' })
    expect(db.novelai).toEqual({ token: '', model: 'clio-v1' })
    expect(db.hordeConfig).toEqual({ apiKey: '', model: '', softPrompt: '' })
    expect(db.openrouterProvider).toEqual({ order: [], only: [], ignore: [] })
    expect(db.hypaCustomSettings).toEqual({ url: '', key: '', model: '' })
    expect(db.fallbackModels).toEqual({ memory: [], emotion: [], translate: [], otherAx: [], model: [] })
    expect(db.seperateParameters).toEqual({ memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} })
    expect(db.loadoutApplyOptions).toEqual({ modules: true, globalVariables: true, preset: true, persona: true })
    expect(db.google).toEqual({ accessToken: '', projectId: '' })
    expect(db.comfyConfig).toEqual({
      workflow: '', posNodeID: '', posInputName: 'text', negNodeID: '', negInputName: 'text', timeout: 30,
    })
    expect(db.promptSettings).toEqual({
      assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false,
      utilOverride: false, customChainOfThought: false, maxThoughtTagDepth: -1,
    })
    expect(db.openaiCompatImage).toEqual({ url: '', key: '', model: '', size: '1024x1024', quality: 'auto' })
    expect(db.wavespeedImage).toEqual({
      key: '', model: '', loras: [], reference_mode: '', reference_image: '', reference_base64image: '',
    })
    expect(db.customTextTheme).toEqual({
      FontColorStandard: '#f8f8f2', FontColorBold: '#f8f8f2', FontColorItalic: '#8C8D93',
      FontColorItalicBold: '#8C8D93', FontColorQuote1: '#8BE9FD', FontColorQuote2: '#FFB86C',
    })
    expect(db.sdConfig).toEqual({
      width: 512, height: 512, sampler_name: 'Euler a', script_name: '', denoising_strength: 0.7,
      enable_hr: false, hr_scale: 1.25, hr_upscaler: 'Latent',
    })
  })

  it('NovelAI 이미지 설정', () => {
    const c = db.NAIImgConfig
    expect(c.width).toBe(1024)
    expect(c.height).toBe(1024)
    expect(c.sampler).toBe('k_euler_ancestral')
    expect(c.noise_schedule).toBe('karras')
    expect(c.steps).toBe(28)
    expect(c.scale).toBe(5)
    expect(c.sm).toBe(true)
    expect(c.strength).toBe(0.6)
    expect(c.InfoExtracted).toBe(1)
    expect(c.v4_prompt).toEqual({ caption: { base_caption: '', char_captions: [] }, use_coords: false, use_order: true })
    expect(c.v4_negative_prompt).toEqual({ caption: { base_caption: '', char_captions: [] }, legacy_uc: false })
    expect(c.reference_mode).toBe('')
    expect(c.style_aware).toBe(false)
  })

  it('NovelAI 텍스트 설정과 Ooba, AIN', () => {
    // 원본: prebuiltNAIpresets 에 cfg_scale 1, mirostat_tau 0, mirostat_lr 1 을 더한다.
    expect(db.NAIsettings).toEqual({
      topK: 12, topP: 0.85, topA: 0.1, tailFreeSampling: 0.915, repetitionPenalty: 2.8,
      repetitionPenaltyRange: 2048, repetitionPenaltySlope: 0.02, repostitionPenaltyPresence: 0,
      seperator: '', frequencyPenalty: 0.03, presencePenalty: 0, typicalp: 1, starter: '',
      cfg_scale: 1, mirostat_tau: 0, mirostat_lr: 1,
    })
    expect(db.ooba.max_new_tokens).toBe(180)
    expect(db.ooba.temperature).toBe(0.7)
    expect(db.ooba.truncation_length).toBe(4096)
    expect(db.ooba.formating.systemPrefix).toBe('### Instruction:')
    expect(db.ainconfig).toEqual({
      top_p: 0.7, rep_pen: 1.0625, top_a: 0.08, rep_pen_slope: 1.7, rep_pen_range: 1024,
      typical_p: 1.0, badwords: '', stoptokens: '', top_k: 140,
    })
  })

  it('로어북, 페르소나, 프리셋', () => {
    expect(db.loreBook).toEqual([{ name: 'My First LoreBook', data: [] }])
    expect(db.loreBookPage).toBe(0)
    expect(db.personas).toEqual([{ name: 'User', personaPrompt: '', icon: '', note: '', largePortrait: false }])
    expect(db.selectedPersona).toBe(0)
    expect(db.personaPrompt).toBe('')
    expect(db.botPresetsId).toBe(0)
    expect(db.botPresets).toHaveLength(1)
    const p = db.botPresets[0]
    expect(p.name).toBe('Default')
    expect(p.apiType).toBe('gemini-3-flash-preview')
    expect(p.maxResponse).toBe(300)
    expect(p.temperature).toBe(80)
    expect(p.top_p).toBe(1)
    expect(p.verbosity).toBe(1)
    expect(p.forceReplaceUrl2).toBe('')
    expect(p.localNetworkTimeoutSec).toBe(600)
    expect(p.localNetworkMode).toBe(false)
  })

  it('색상표, 단축키', () => {
    expect(db.colorScheme.bgcolor).toBe('#282a36')
    expect(db.colorScheme.type).toBe('dark')
    expect(db.customColorScheme).toEqual(db.colorScheme)
    expect(db.hotkeys).toHaveLength(25)
    expect(db.hotkeys[0]).toEqual({ key: 'r', ctrl: true, alt: true, action: 'reroll' })
    expect(db.hotkeys.some((h) => h.action === 'scrollToActiveChar')).toBe(true)
  })

  it('HypaV3 프리셋과 번역 프리셋', () => {
    expect(db.hypaV3PresetId).toBe(0)
    expect(db.hypaV3Presets).toEqual([
      {
        name: 'Default',
        settings: {
          summarizationModel: 'subModel',
          summarizationPrompt: '',
          reSummarizationPrompt: '',
          memoryTokensRatio: 0.2,
          extraSummarizationRatio: 0,
          maxChatsPerSummary: 6,
          recentMemoryRatio: 0.4,
          similarMemoryRatio: 0.4,
          enableSimilarityCorrection: false,
          preserveOrphanedMemory: false,
          processRegexScript: false,
          doNotSummarizeUserMessage: false,
          summaryChunkSeparator: '\\n\\n',
          useExperimentalImpl: false,
          summarizationRequestsPerMinute: 20,
          summarizationMaxConcurrent: 1,
          embeddingRequestsPerMinute: 100,
          embeddingMaxConcurrent: 1,
          alwaysToggleOn: false,
          queryChatCount: 3,
        },
      },
    ])
    expect(db.translatorPresets).toEqual([{ name: 'Default', prompt: '', maxResponse: 1000 }])
    expect(db.translatorPresetId).toBe(0)
    expect(db.translatorPrompt).toBe('')
  })

  it('조건에 따라 정해지는 값', () => {
    // enableRisuaiProTools ??= plugins.length > 0, coldstorage ??= plugins.length === 0
    expect(db.enableRisuaiProTools).toBe(false)
    expect(db.coldstorage).toBe(true)
    expect(db.enableScrollToActiveChar).toBe(true)
    expect(db.createFolderOnBranch).toBe(true)
    expect(db.dynamicModelRegistry).toBe(true)
  })

  it('값이 없는 채로 남는 필드', () => {
    expect(db.dynamicOutput).toBeUndefined()
    expect(db.promptTemplate).toBeUndefined()
    expect(db.account).toBeUndefined()
    expect(db.promptInfoInsideChat).toBeUndefined()
  })
})

describe('normalizeDatabase: 되풀이와 덮어쓰기', () => {
  it('인자로 받은 객체를 채워 그대로 돌려준다', () => {
    const input = empty()
    expect(normalizeDatabase(input, createPresetTemplate())).toBe(input)
  })

  it('두 번 적용해도 결과가 같다', () => {
    const once = normalizeDatabase(empty(), createPresetTemplate())
    const snapshot = structuredClone(once)
    const twice = normalizeDatabase(once, createPresetTemplate())
    expect(twice).toEqual(snapshot)
    expect(normalizeDatabase(structuredClone(snapshot), createPresetTemplate())).toEqual(snapshot)
  })

  it('이미 값이 있는 필드를 덮어쓰지 않는다', () => {
    const custom = {
      apiType: 'my-api',
      aiModel: 'my-model',
      subModel: 'my-sub',
      temperature: 1,
      maxContext: 999,
      maxResponse: 11,
      username: 'Someone',
      mainPrompt: 'main',
      jailbreak: 'jb',
      globalNote: 'note',
      swipe: false,
      sendWithEnter: false,
      top_p: 0.5,
      top_k: 9,
      language: 'ko',
      zoomsize: 50,
      formatingOrder: ['personaPrompt', 'main'],
      loreBook: [{ name: 'A', data: [] }, { name: 'B', data: [] }],
      loreBookPage: 1,
      personas: [{ name: 'P', personaPrompt: 'pp', icon: 'i', note: 'n' }],
      botPresets: [{ name: 'Mine', mainPrompt: 'm', jailbreak: 'j', globalNote: '', temperature: 1, maxContext: 1, maxResponse: 1, frequencyPenalty: 1, PresensePenalty: 1, formatingOrder: [], promptPreprocess: false, bias: [] }],
      botPresetsId: 0,
      customTextTheme: { FontColorStandard: '#000', FontColorBold: '#111', FontColorItalic: '#222', FontColorItalicBold: '#333', FontColorQuote1: '#444', FontColorQuote2: '#555' },
      hotkeys: [{ key: 'z', action: 'reroll' }],
      google: { accessToken: 'tok', projectId: 'proj' },
      hypaCustomSettings: { url: 'u', key: 'k', model: 'm' },
      echoMessage: 'hello',
      chatLoadInitialPages: 5,
      coldstorage: false,
      enableRisuaiProTools: true,
      plugins: [],
    }
    const db = normalizeDatabase(structuredClone(custom) as unknown as Database, createPresetTemplate())
    expect(db.apiType).toBe('my-api')
    expect(db.aiModel).toBe('my-model')
    expect(db.subModel).toBe('my-sub')
    expect(db.temperature).toBe(1)
    expect(db.maxContext).toBe(999)
    expect(db.maxResponse).toBe(11)
    expect(db.username).toBe('Someone')
    expect(db.mainPrompt).toBe('main')
    expect(db.jailbreak).toBe('jb')
    expect(db.globalNote).toBe('note')
    expect(db.swipe).toBe(false)
    expect(db.sendWithEnter).toBe(false)
    expect(db.top_p).toBe(0.5)
    expect(db.top_k).toBe(9)
    expect(db.language).toBe('ko')
    expect(db.zoomsize).toBe(50)
    // personaPrompt 가 이미 있으므로 순서를 건드리지 않는다
    expect(db.formatingOrder).toEqual(['personaPrompt', 'main'])
    expect(db.loreBook).toHaveLength(2)
    expect(db.loreBookPage).toBe(1)
    expect(db.personas).toEqual(custom.personas)
    expect(db.botPresets).toHaveLength(1)
    expect(db.botPresets[0].name).toBe('Mine')
    expect(db.customTextTheme).toEqual(custom.customTextTheme)
    expect(db.google).toEqual({ accessToken: 'tok', projectId: 'proj' })
    expect(db.hypaCustomSettings).toEqual({ url: 'u', key: 'k', model: 'm' })
    expect(db.echoMessage).toBe('hello')
    expect(db.chatLoadInitialPages).toBe(5)
    expect(db.coldstorage).toBe(false)
    expect(db.enableRisuaiProTools).toBe(true)
  })

  // 기대값 근거: reference/src/ts/storage/database.svelte.ts:157-161
  it('botPresets 가 없으면 받은 틀 자체가 들어가고 이름이 Default 가 된다', () => {
    const t = createPresetTemplate()
    const db = normalizeDatabase(empty(), t)
    expect(db.botPresets[0]).toBe(t)
    expect(t.name).toBe('Default')
    expect(db.botPresets).toHaveLength(1)
  })

  it('botPresets 가 이미 있으면 틀을 건드리지 않는다', () => {
    const t = createPresetTemplate()
    const before = structuredClone(t)
    const db = normalizeDatabase({ botPresets: [{ name: 'Mine' }] } as unknown as Database, t)
    expect(t).toEqual(before)
    expect(t.name).toBe('New Preset')
    expect(db.botPresets[0]).not.toBe(t)
    expect(db.botPresets[0].name).toBe('Mine')
  })

  it('botPresets 가 빈 배열이면 틀을 건드리지 않고 빈 배열을 그대로 둔다', () => {
    const t = createPresetTemplate()
    const before = structuredClone(t)
    const db = normalizeDatabase({ botPresets: [] } as unknown as Database, t)
    expect(t).toEqual(before)
    expect(t.name).toBe('New Preset')
    expect(db.botPresets).toEqual([])
  })

  it('createPresetTemplate 은 부를 때마다 새 객체를 만든다', () => {
    const a = createPresetTemplate(), b = createPresetTemplate()
    expect(a).not.toBe(b)
    expect(a.ooba).not.toBe(b.ooba)
    expect(a).toEqual(b)
    expect(a.name).toBe('New Preset')
  })
})

describe('normalizeDatabase: 옛 형식 바꾸기와 조건 분기', () => {
  it('formatingOrder 에 personaPrompt 가 없으면 main 앞에 넣는다', () => {
    const db = normalizeDatabase({ formatingOrder: ['chats', 'main', 'jailbreak'] } as unknown as Database, createPresetTemplate())
    expect(db.formatingOrder).toEqual(['chats', 'personaPrompt', 'main', 'jailbreak'])
  })

  it('loreBookPage 가 loreBook 길이보다 크면 0 으로 되돌린다', () => {
    const db = normalizeDatabase({ loreBook: [{ name: 'A', data: [] }], loreBookPage: 5 } as unknown as Database, createPresetTemplate())
    expect(db.loreBookPage).toBe(0)
  })

  it('loreBook 이 없으면 loreBookPage 도 0 으로 만든다', () => {
    const db = normalizeDatabase({ loreBookPage: 7 } as unknown as Database, createPresetTemplate())
    expect(db.loreBook).toEqual([{ name: 'My First LoreBook', data: [] }])
    expect(db.loreBookPage).toBe(0)
  })

  it('NAIImgConfig 에 v4_prompt 가 없으면 v4 항목을 채운다', () => {
    const db = normalizeDatabase({ NAIImgConfig: { width: 1, steps: 2 } } as unknown as Database, createPresetTemplate())
    expect(db.NAIImgConfig.width).toBe(1)
    expect(db.NAIImgConfig.autoSmea).toBe(false)
    expect(db.NAIImgConfig.use_coords).toBe(false)
    expect(db.NAIImgConfig.legacy_uc).toBe(false)
    expect(db.NAIImgConfig.v4_prompt.use_order).toBe(true)
    expect(db.NAIImgConfig.v4_negative_prompt.legacy_uc).toBe(false)
  })

  it('customColorScheme 는 colorSchemeName 이 custom 이면 colorScheme 을 복사한다', () => {
    const scheme = { bgcolor: '#111111', darkbg: '#222222', borderc: '#333333', selected: '#444444', draculared: '#555555', textcolor: '#666666', textcolor2: '#777777', darkBorderc: '#888888', darkbutton: '#999999', type: 'light' }
    const db = normalizeDatabase({ colorSchemeName: 'custom', colorScheme: scheme } as unknown as Database, createPresetTemplate())
    expect(db.customColorScheme).toEqual(scheme)
    expect(db.customColorScheme).not.toBe(db.colorScheme)
  })

  it('localNetworkMode, localNetworkTimeoutSec, top_p 의 잘못된 형식을 고친다', () => {
    const db = normalizeDatabase({ localNetworkMode: 'yes', localNetworkTimeoutSec: Number.NaN, top_p: '0.3' } as unknown as Database, createPresetTemplate())
    expect(db.localNetworkMode).toBe(false)
    expect(db.localNetworkTimeoutSec).toBe(600)
    expect(db.top_p).toBe(1)
  })

  it('openrouterProvider 문자열을 객체로 바꾼다 (세이브와 각 프리셋)', () => {
    const db = normalizeDatabase({
      openrouterProvider: 'DeepInfra',
      botPresets: [
        { name: 'a', openrouterProvider: 'Together' },
        { name: 'b', openrouterProvider: '' },
      ],
    } as unknown as Database, createPresetTemplate())
    expect(db.openrouterProvider).toEqual({ order: ['DeepInfra'], only: [], ignore: [] })
    expect(db.botPresets[0].openrouterProvider).toEqual({ order: ['Together'], only: [], ignore: [] })
    expect(db.botPresets[1].openrouterProvider).toEqual({ order: [], only: [], ignore: [] })
  })

  it('프리셋마다 localNetwork 값을 채우고 promptTemplate 의 역할 이름을 바꾼다', () => {
    const db = normalizeDatabase({
      botPresets: [
        {
          name: 'a',
          localNetworkMode: 'x',
          localNetworkTimeoutSec: 'y',
          promptTemplate: [{ type: 'plain', type2: 'main', text: 't', role: 'assistant' }],
        },
      ],
    } as unknown as Database, createPresetTemplate())
    const p = db.botPresets[0]
    expect(p.localNetworkMode).toBe(false)
    expect(p.localNetworkTimeoutSec).toBe(600)
    expect(p.promptTemplate).toEqual([{ type: 'plain', type2: 'main', text: 't', role: 'bot' }])
  })

  it('antiClaudeOverload 가 켜져 있으면 antiServerOverloads 로 옮긴다', () => {
    const db = normalizeDatabase({ antiClaudeOverload: true } as unknown as Database, createPresetTemplate())
    expect(db.antiClaudeOverload).toBe(false)
    expect(db.antiServerOverloads).toBe(true)
  })

  it('largeChatPerformanceMode 를 streamingDisplayOptimizationMode 로 옮기고 지운다', () => {
    const db = normalizeDatabase({ largeChatPerformanceMode: 'strong' } as unknown as Database, createPresetTemplate())
    expect(db.streamingDisplayOptimizationMode).toBe('strong')
    expect('largeChatPerformanceMode' in db).toBe(false)
  })

  it('chatLoad 페이지 수를 보정한다', () => {
    const db = normalizeDatabase({ chatLoadInitialPages: 0, chatLoadAdditionalPages: 7.9 } as unknown as Database, createPresetTemplate())
    expect(db.chatLoadInitialPages).toBe(30)
    expect(db.chatLoadAdditionalPages).toBe(7)
  })

  it('ollama 클라우드 모델이면 ollamaModelSource 와 클라우드 모델 이름을 채운다', () => {
    const db = normalizeDatabase({ aiModel: 'ollama-cloud', ollamaModel: 'm1', ollamaModelName: 'M1' } as unknown as Database, createPresetTemplate())
    expect(db.ollamaModelSource).toBe('cloud')
    expect(db.ollamaCloudModel).toBe('m1')
    expect(db.ollamaCloudModelName).toBe('M1')
  })

  it('fallbackModels 에서 빈 문자열을 뺀다', () => {
    const db = normalizeDatabase({
      fallbackModels: { memory: ['a', ''], emotion: [''], translate: ['b'], otherAx: [], model: ['', 'c', ''] },
    } as unknown as Database, createPresetTemplate())
    expect(db.fallbackModels).toEqual({ memory: ['a'], emotion: [], translate: ['b'], otherAx: [], model: ['c'] })
  })

  it('hypaV3Presets 를 createHypaV3Preset 으로 다시 만든다', () => {
    const db = normalizeDatabase({
      hypaV3Presets: [
        { name: '', settings: { memoryTokensRatio: 0.5, maxChatsPerSummary: 'bad', unknownKey: 1 } },
      ],
    } as unknown as Database, createPresetTemplate())
    expect(db.hypaV3Presets).toHaveLength(1)
    expect(db.hypaV3Presets[0].name).toBe('Preset 1')
    expect(db.hypaV3Presets[0].settings.memoryTokensRatio).toBe(0.5)
    expect(db.hypaV3Presets[0].settings.maxChatsPerSummary).toBe(6)
    expect('unknownKey' in db.hypaV3Presets[0].settings).toBe(false)
  })

  it('옛 hypaV3Settings 와 supaMemoryPrompt 로 기본 HypaV3 프리셋을 만든다', () => {
    const db = normalizeDatabase({
      supaMemoryPrompt: 'sp',
      hypaV3Settings: { memoryTokensRatio: 0.3 },
    } as unknown as Database, createPresetTemplate())
    expect(db.hypaV3Presets[0].settings.summarizationPrompt).toBe('sp')
    expect(db.hypaV3Presets[0].settings.memoryTokensRatio).toBe(0.3)
  })

  it('번역 프리셋 id 를 범위 안으로 맞추고 옛 필드에 동기화한다', () => {
    const db = normalizeDatabase({
      translatorPresets: [{ name: 'Fast', prompt: 'P', maxResponse: 128 }],
      translatorPresetId: 9,
    } as unknown as Database, createPresetTemplate())
    expect(db.translatorPresetId).toBe(0)
    expect(db.translatorPrompt).toBe('P')
    expect(db.translatorMaxResponse).toBe(128)
  })

  it('hypaCustomSettings 는 빠진 값만 빈 문자열로 채운다', () => {
    const db = normalizeDatabase({ hypaCustomSettings: { url: 'u' } } as unknown as Database, createPresetTemplate())
    expect(db.hypaCustomSettings).toEqual({ url: 'u', key: '', model: '' })
  })

  it('단축키: 빠진 기본 단축키만 뒤에 더한다', () => {
    const db = normalizeDatabase({ hotkeys: [{ key: 'z', ctrl: true, action: 'reroll' }] } as unknown as Database, createPresetTemplate())
    expect(db.hotkeys[0]).toEqual({ key: 'z', ctrl: true, action: 'reroll' })
    expect(db.hotkeys).toHaveLength(25)
    expect(db.hotkeys.filter((h) => h.action === 'reroll')).toHaveLength(1)
  })

  it('enableScrollToActiveChar 가 꺼져 있으면 scrollToActiveChar 단축키를 뺀다', () => {
    const db = normalizeDatabase({ enableScrollToActiveChar: false } as unknown as Database, createPresetTemplate())
    expect(db.hotkeys.some((h) => h.action === 'scrollToActiveChar')).toBe(false)
    expect(db.hotkeys).toHaveLength(24)
  })

  it('플러그인이 있으면 enableRisuaiProTools 는 켜지고 coldstorage 는 꺼진다', () => {
    const db = normalizeDatabase({ plugins: [{ name: 'p' }] } as unknown as Database, createPresetTemplate())
    expect(db.enableRisuaiProTools).toBe(true)
    expect(db.coldstorage).toBe(false)
  })

  it('모든 채팅의 isStreaming 을 끄고 activeStreamingDisplayOptimizationMode 를 비운다', () => {
    const db = normalizeDatabase({
      characters: [
        { chats: [{ isStreaming: true, activeStreamingDisplayOptimizationMode: 'strong' }, { isStreaming: true }] },
        { chats: undefined },
      ],
    } as unknown as Database, createPresetTemplate())
    const chats = (db.characters[0] as unknown as { chats: Array<Record<string, unknown>> }).chats
    expect(chats[0].isStreaming).toBe(false)
    expect(chats[0].activeStreamingDisplayOptimizationMode).toBeUndefined()
    expect('activeStreamingDisplayOptimizationMode' in chats[0]).toBe(true)
    expect(chats[1].isStreaming).toBe(false)
  })

  it('promptTemplate 가 배열이면 정규화한다', () => {
    const db = normalizeDatabase({
      promptTemplate: [
        { type: 'plain', type2: 'normal', text: 'a', role: 'char' },
        { type: 'description', role2: 'assistant' },
        { type: 'cache', name: 'c', depth: 1, role: 'bot' },
      ],
    } as unknown as Database, createPresetTemplate())
    expect(db.promptTemplate).toEqual([
      { type: 'plain', type2: 'normal', text: 'a', role: 'bot' },
      { type: 'description', role2: 'bot' },
      { type: 'cache', name: 'c', depth: 1, role: 'assistant' },
    ])
  })
})

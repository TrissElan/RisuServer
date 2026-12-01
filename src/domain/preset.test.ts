import { describe, expect, it } from 'vitest'
import type { Database } from './database'
import type { botPreset } from './botpreset'
import { normalizeDatabase } from './normalize'
import { changeToPreset, copyPreset, createPresetTemplate, saveCurrentPreset, setPreset } from './preset'

// 기대값은 reference/src/ts/storage/database.svelte.ts:2081-2320 를 읽고 손으로 적었다.
function fresh(): Database {
  return normalizeDatabase({} as Database, createPresetTemplate())
}

// 필수 필드만 가진 최소 프리셋
function minimal(db: Database, extra: Partial<botPreset> = {}): botPreset {
  return {
    mainPrompt: 'm',
    jailbreak: 'j',
    globalNote: 'g',
    temperature: 1,
    maxContext: 2,
    maxResponse: 3,
    frequencyPenalty: 4,
    PresensePenalty: 5,
    formatingOrder: ['main'],
    promptPreprocess: false,
    bias: [],
    ooba: db.ooba,
    ainconfig: db.ainconfig,
    ...extra,
  }
}

describe('saveCurrentPreset', () => {
  it('현재 설정을 현재 프리셋 자리에 담는다 (이름은 유지)', () => {
    const db = fresh()
    db.temperature = 123
    db.mainPrompt = 'hello'
    db.aiModel = 'my-model'
    db.top_k = 7
    db.ooba.max_new_tokens = 999
    saveCurrentPreset(db)
    const p = db.botPresets[0]
    expect(db.botPresets).toHaveLength(1)
    expect(p.name).toBe('Default')
    expect(p.temperature).toBe(123)
    expect(p.mainPrompt).toBe('hello')
    expect(p.aiModel).toBe('my-model')
    expect(p.top_k).toBe(7)
    expect(p.ooba.max_new_tokens).toBe(999)
    // 깊은 복사: 세이브 쪽을 바꿔도 프리셋은 그대로
    db.ooba.max_new_tokens = 1
    expect(p.ooba.max_new_tokens).toBe(999)
  })

  it('원본이 정한 빈 값 처리: promptTemplate 은 null, 없는 값은 기본값', () => {
    const db = fresh()
    saveCurrentPreset(db)
    const p = db.botPresets[0]
    expect(p.promptTemplate).toBeNull()
    expect(p.NAIadventure).toBe(false)
    // 세이브 쪽 NAIappendName 기본값이 true 이므로 그대로 담긴다
    expect(p.NAIappendName).toBe(true)
    expect(p.customPromptTemplateToggle).toBe('')
    expect(p.templateDefaultVariables).toBe('')
    expect(p.moduleIntergration).toBe('')
    expect(p.JinjaTemplate).toBe('')
    expect(p.jsonSchemaEnabled).toBe(false)
    expect(p.strictJsonSchema).toBe(true)
    expect(p.groupOtherBotRole).toBe('user')
    expect(p.groupTemplate).toBe('')
    expect(p.image).toBe('')
    expect(p.reasonEffort).toBe(0)
    expect(p.thinkingTokens).toBeNull()
    expect(p.thinkingType).toBe('budget')
    expect(p.outputImageModal).toBe(false)
    expect(p.fallbackWhenBlankResponse).toBe(false)
    expect(p.verbosity).toBe(1)
    expect(p.dynamicOutput).toBeNull()
    expect(p.regex).toBe(db.presetRegex)
  })

  it('doNotChangeSeperateModels 가 켜져 있으면 seperateModels 는 null, seperateModelsForAxModels 는 false', () => {
    const db = fresh()
    db.doNotChangeSeperateModels = true
    db.seperateModelsForAxModels = true
    db.seperateModels = { memory: 'a', emotion: 'b', translate: 'c', otherAx: 'd' }
    saveCurrentPreset(db)
    expect(db.botPresets[0].seperateModels).toBeNull()
    expect(db.botPresets[0].seperateModelsForAxModels).toBe(false)
  })

  it('botPresetsId 가 -1 이면 아무것도 바꾸지 않는다', () => {
    const db = fresh()
    db.botPresetsId = -1
    db.temperature = 5
    const before = structuredClone(db.botPresets)
    saveCurrentPreset(db)
    expect(db.botPresets).toEqual(before)
  })

  it('botPresetsId 가 가리키는 프리셋이 있으면 그 자리를 덮어쓴다', () => {
    const db = fresh()
    db.botPresets.push({ ...structuredClone(db.botPresets[0]), name: 'Second' })
    db.botPresetsId = 1
    db.temperature = 42
    saveCurrentPreset(db)
    expect(db.botPresets).toHaveLength(2)
    expect(db.botPresets[1].name).toBe('Second')
    expect(db.botPresets[1].temperature).toBe(42)
    expect(db.botPresets[0].name).toBe('Default')
  })
})

describe('프리셋 담기 후 적용하면 원래 값이 돌아온다', () => {
  it('saveCurrentPreset -> 값 바꾸기 -> setPreset', () => {
    const db = fresh()
    db.apiType = 'a1'
    db.temperature = 123
    db.maxContext = 8000
    db.mainPrompt = 'main!'
    db.jailbreak = 'jb!'
    db.globalNote = 'gn!'
    db.formatingOrder = ['main', 'chats']
    db.aiModel = 'm1'
    db.subModel = 's1'
    db.top_p = 0.5
    db.top_k = 11
    db.min_p = 0.1
    db.top_a = 0.2
    db.repetition_penalty = 1.3
    db.useInstructPrompt = true
    db.ooba.top_k = 77
    db.ainconfig.top_k = 88
    db.NAIsettings.topK = 3
    db.promptSettings.assistantPrefill = 'pre'
    db.seperateParametersEnabled = true
    db.seperateParameters.memory = { temperature: 0.3 }
    db.fallbackModels.model = ['x', 'y']
    db.modelTools = ['t1']
    db.reasoningEffort = 2
    db.thinkingType = 'adaptive'
    db.verbosity = 3
    db.customFlags = [1, 2]
    db.enableCustomFlags = true
    db.systemRoleReplacement = 'assistant'
    db.openrouterProvider = { order: ['o'], only: [], ignore: ['i'] }
    saveCurrentPreset(db)
    const expected = structuredClone(db)

    db.apiType = 'zz'
    db.temperature = 1
    db.maxContext = 1
    db.mainPrompt = ''
    db.jailbreak = ''
    db.globalNote = ''
    db.formatingOrder = []
    db.aiModel = 'zz'
    db.subModel = 'zz'
    db.top_p = 0
    db.top_k = 0
    db.min_p = 0.9
    db.top_a = 0.9
    db.repetition_penalty = 9
    db.useInstructPrompt = false
    db.ooba.top_k = 1
    db.ainconfig.top_k = 1
    db.NAIsettings.topK = 1
    db.promptSettings.assistantPrefill = ''
    db.seperateParametersEnabled = false
    db.seperateParameters.memory = {}
    db.fallbackModels.model = []
    db.modelTools = []
    db.reasoningEffort = 0
    db.thinkingType = 'off'
    db.verbosity = 1
    db.customFlags = []
    db.enableCustomFlags = false
    db.systemRoleReplacement = 'user'
    db.openrouterProvider = { order: [], only: [], ignore: [] }

    const ret = setPreset(db, db.botPresets[0])
    expect(ret).toBe(db)
    const keys: (keyof Database)[] = [
      'apiType', 'temperature', 'maxContext', 'mainPrompt', 'jailbreak', 'globalNote', 'formatingOrder',
      'aiModel', 'subModel', 'top_p', 'top_k', 'min_p', 'top_a', 'repetition_penalty', 'useInstructPrompt',
      'ooba', 'ainconfig', 'NAIsettings', 'promptSettings', 'seperateParametersEnabled', 'seperateParameters',
      'fallbackModels', 'modelTools', 'reasoningEffort', 'thinkingType', 'verbosity', 'customFlags',
      'enableCustomFlags', 'systemRoleReplacement', 'openrouterProvider',
    ]
    for (const key of keys) {
      expect(db[key], key).toEqual(expected[key])
    }
  })

  it('changeToPreset 로 프리셋을 오가면 각 프리셋의 값이 돌아온다', () => {
    const db = fresh()
    db.temperature = 123
    saveCurrentPreset(db)
    copyPreset(db, 0)
    expect(db.botPresets).toHaveLength(2)
    expect(db.botPresets[1].name).toBe('Default Copy')
    expect(db.botPresets[1].temperature).toBe(123)
    expect(db.botPresets[1]).not.toBe(db.botPresets[0])

    db.temperature = 5
    changeToPreset(db, 1) // 현재(5)를 0번에 담고 1번(123)을 적용
    expect(db.botPresetsId).toBe(1)
    expect(db.temperature).toBe(123)
    expect(db.botPresets[0].temperature).toBe(5)

    db.temperature = 77
    changeToPreset(db, 0) // 현재(77)를 1번에 담고 0번(5)을 적용
    expect(db.botPresetsId).toBe(0)
    expect(db.temperature).toBe(5)
    expect(db.botPresets[1].temperature).toBe(77)
  })

  it('savecurrent 가 false 면 현재 값을 담지 않는다', () => {
    const db = fresh()
    db.temperature = 123
    saveCurrentPreset(db)
    db.temperature = 5
    changeToPreset(db, 0, false)
    expect(db.temperature).toBe(123)
    expect(db.botPresets[0].temperature).toBe(123)
  })

  it('copyPreset 은 먼저 현재 설정을 담는다', () => {
    const db = fresh()
    db.temperature = 31
    copyPreset(db, 0)
    expect(db.botPresets[0].temperature).toBe(31)
    expect(db.botPresets[1].temperature).toBe(31)
  })
})

describe('setPreset: 빠진 값의 처리', () => {
  it('프리셋에 없는 값은 원본이 정한 기본값으로 돌아간다', () => {
    const db = fresh()
    db.top_p = 0.3
    db.useInstructPrompt = true
    db.customAPIFormat = 5
    db.systemContentReplacement = 'keep'
    db.jsonSchemaEnabled = true
    db.seperateModelsForAxModels = true
    setPreset(db, minimal(db))
    expect(db.top_p).toBe(1)
    expect(db.useInstructPrompt).toBe(false)
    expect(db.customAPIFormat).toBe(0)
    expect(db.systemContentReplacement).toBe('')
    expect(db.systemRoleReplacement).toBe('user')
    expect(db.jsonSchemaEnabled).toBe(false)
    expect(db.seperateModelsForAxModels).toBe(false)
    expect(db.seperateModels).toEqual({ memory: '', emotion: '', translate: '', otherAx: '' })
    expect(db.fallbackModels).toEqual({ memory: [], emotion: [], translate: [], otherAx: [], model: [] })
    expect(db.seperateParameters).toEqual({ memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} })
    expect(db.promptSettings).toEqual({
      assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false,
      utilOverride: false, maxThoughtTagDepth: -1,
    })
    expect(db.reverseProxyOobaArgs).toEqual({ mode: 'instruct' })
    expect(db.modelTools).toEqual([])
    expect(db.verbosity).toBe(1)
    expect(db.presetRegex).toEqual([])
    expect(db.customFlags).toEqual([])
    expect(db.thinkingTokens).toBeNull()
    expect(db.thinkingType).toBe('budget')
    expect(db.reasoningEffort).toBe(0)
    // ?? 로 현재 값을 지키는 항목
    expect(db.apiType).toBe('gemini-3-flash-preview')
    expect(db.top_k).toBe(0)
  })

  it('doNotChangeSeperateModels, doNotChangeFallbackModels, disableSeperateParameterChangeOnPresetChange 가 켜져 있으면 해당 값을 건드리지 않는다', () => {
    const db = fresh()
    db.doNotChangeSeperateModels = true
    db.doNotChangeFallbackModels = true
    db.disableSeperateParameterChangeOnPresetChange = true
    db.seperateModelsForAxModels = true
    db.seperateModels = { memory: 'a', emotion: 'b', translate: 'c', otherAx: 'd' }
    db.fallbackModels = { memory: ['m'], emotion: [], translate: [], otherAx: [], model: ['x'] }
    db.fallbackWhenBlankResponse = true
    db.seperateParameters = { memory: { temperature: 1 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} }
    setPreset(db, minimal(db))
    expect(db.seperateModelsForAxModels).toBe(true)
    expect(db.seperateModels).toEqual({ memory: 'a', emotion: 'b', translate: 'c', otherAx: 'd' })
    expect(db.fallbackModels.model).toEqual(['x'])
    expect(db.fallbackWhenBlankResponse).toBe(true)
    expect(db.seperateParameters.memory).toEqual({ temperature: 1 })
  })

  it('프리셋의 promptTemplate 은 정규화되어 적용된다', () => {
    const db = fresh()
    setPreset(db, minimal(db, {
      promptTemplate: [{ type: 'plain', type2: 'main', text: 't', role: 'assistant' as unknown as 'bot' }],
    }))
    expect(db.promptTemplate).toEqual([{ type: 'plain', type2: 'main', text: 't', role: 'bot' }])
  })

  it('NAISettings 가 있으면 cfg_scale, mirostat_tau, mirostat_lr 의 빈 값을 채운다', () => {
    const db = fresh()
    setPreset(db, minimal(db, {
      NAISettings: {
        topK: 1, topP: 1, topA: 1, tailFreeSampling: 1, repetitionPenalty: 1, repetitionPenaltyRange: 1,
        repetitionPenaltySlope: 1, repostitionPenaltyPresence: 1, seperator: '', frequencyPenalty: 1,
        presencePenalty: 1, typicalp: 1, starter: '',
      },
    }))
    expect(db.NAIsettings.topK).toBe(1)
    expect(db.NAIsettings.cfg_scale).toBe(1)
    expect(db.NAIsettings.mirostat_tau).toBe(0)
    expect(db.NAIsettings.mirostat_lr).toBe(1)
  })
})

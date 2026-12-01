import { describe, expect, it } from 'vitest'
import { EASY_PANEL_ACTION as A, easyPanelLocalState } from '../../../app/actions/Others/ProTools/EasyPanelActions'
import { languageFor } from '../../../shared/lang'
import { createTestView } from '../../core/view.testkit'
import { EasyPanel } from './EasyPanel'

// 기대값은 원본 reference/src/lib/Others/ProTools/EasyPanel.svelte 의 마크업과 조건(21-27행)을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersEasyPanel.test.ts 가 원본을 mount 해 견준다.
// 주의: 모델 고르기 칸(ModelList)은 닫혀 있으면 열기 단추만 그린다. 동작 이름은 열린 창의 단추 인자에만 나온다.

const LANG = languageFor('en')
const MODEL_OPEN = 'lib/UI/ModelList.svelte#open'

// 조건이 맞는 DB: 다섯 값이 모두 맞다.
function metDb(extra: Record<string, unknown> = {}) {
    return {
        seperateParametersEnabled: true,
        doNotChangeSeperateModels: true,
        seperateModels: { memory: 'mem', translate: '', emotion: '', otherAx: '' },
        epEnabled: true,
        disableSeperateParameterChangeOnPresetChange: true,
        aiModel: 'gpt4o',
        subModel: 'gpt4o_mini',
        seperateModelsForAxModels: false,
        seperateParametersByModel: false,
        customModels: [],
        seperateParameters: {
            memory: { temperature: 50 },
            emotion: {},
            translate: {},
            otherAx: {},
            overrides: { gpt4o: { top_k: 7 } },
        },
        ...extra,
    }
}

// 조건이 안 맞는 DB: 한 값만 빠진다.
function unmetDb(extra: Record<string, unknown> = {}) {
    return metDb({ epEnabled: false, ...extra })
}

function setup(db: Record<string, unknown>, opts: { option?: string, parameterOption?: string, parameterModel?: string } = {}) {
    const t = createTestView({ db: db as never })
    const local = easyPanelLocalState(t.session.local)
    if (opts.option !== undefined) {
        local.selectedOption.set(opts.option)
    }
    if (opts.parameterOption !== undefined) {
        local.selectedParameterOption.set(opts.parameterOption)
    }
    if (opts.parameterModel !== undefined) {
        local.parameterModelSelection.set(opts.parameterModel)
    }
    return t
}

async function render(t: ReturnType<typeof setup>): Promise<string> {
    return (await EasyPanel({}, t.ctx)).html
}

describe('EasyPanel 화면: 바깥 틀과 머리', () => {
    it('머리: 제목, Beta, 닫기 단추(동작 close), 갈래 단추 네 개(원본 37-55행)', async () => {
        const got = await render(setup(metDb()))
        expect(got).toContain(`>${LANG.easyPanel}<`)
        expect(got).toContain('>Beta</div>')
        expect(got).toContain(`data-act="${A.close}"`)
        expect(got).toContain('lucide-x')
        expect(got).toContain(`>${LANG.model}</button>`)
        expect(got).toContain(`>${LANG.parameters}</button>`)
        expect(got).toContain(`>${LANG.customModels}</button>`)
        expect(got).toContain(`>${LANG.settings}</button>`)
        expect(got).toContain(A.selectOption)
    })

    it('갈래 단추는 고른 것을 활성으로 그린다(models 가 기본)', async () => {
        const got = await render(setup(metDb()))
        expect(got.match(/segmented-btn-active/g)?.length ?? 0).toBe(1)
        expect(got).toContain(`data-item="models" data-segment-btn="" type="button" class="segmented-btn svelte-`)
    })
})

describe('EasyPanel 화면: 조건이 안 맞을 때(갈래 넷 각각)', () => {
    it('models: 안내 글과 조건 맞추기 단추만 그린다(모델 칸은 없다)', async () => {
        const got = await render(setup(unmetDb(), { option: 'models' }))
        expect(got).toContain(`>${LANG.epRequirementsNotMet}</div>`)
        expect(got).toContain(`data-act="${A.runRequirements}"`)
        expect(got).toContain(`>${LANG.run}</button>`)
        expect(got).not.toContain(MODEL_OPEN)
    })

    it('parameters: 조건 안내는 그대로이고, 갈래 블록이 따로 그려진다', async () => {
        const got = await render(setup(unmetDb(), { option: 'parameters' }))
        expect(got).toContain(`>${LANG.epRequirementsNotMet}</div>`)
        expect(got).toContain(A.selectParameterOption)
        expect(got).toContain('Top K')
    })

    it('customModels: 안내 글 아래에 사용자 지정 모델 본문이 그려진다', async () => {
        const got = await render(setup(unmetDb(), { option: 'customModels' }))
        expect(got).toContain(`>${LANG.epRequirementsNotMet}</div>`)
        expect(got).not.toContain(MODEL_OPEN)
        expect(got).toContain(`>${LANG.customModels}</`)
    })

    it('settings: 안내 글 아래에 묶음 체크 칸이 그려진다', async () => {
        const got = await render(setup(unmetDb(), { option: 'settings' }))
        expect(got).toContain(`>${LANG.epRequirementsNotMet}</div>`)
        expect(got).toContain(A.setParametersByModel)
        expect(got).toContain(LANG.seperateParametersByModel)
    })
})

describe('EasyPanel 화면: 조건이 맞을 때(갈래 넷 각각)', () => {
    it('models: 모델 여섯 칸을 원본 순서로 그린다(원본 78-105행)', async () => {
        const got = await render(setup(metDb(), { option: 'models' }))
        expect(got).not.toContain(`>${LANG.epRequirementsNotMet}</div>`)
        expect(got).toContain(`>${LANG.mainModel}</span>`)
        expect(got).toContain(`>${LANG.submodel}</span>`)
        expect(got).toContain(`>${LANG.longTermMemory}</span>`)
        expect(got).toContain(`>${LANG.translator}</span>`)
        expect(got).toContain(`>${LANG.emotionImage}</span>`)
        expect(got).toContain(`>${LANG.others}</span>`)
        expect(got.match(new RegExp(MODEL_OPEN.replace(/[.#]/g, (c) => `\\${c}`), 'g'))?.length ?? 0).toBe(6)
        expect(got).not.toContain(`data-act="${A.runRequirements}"`)
    })

    it('parameters(묶음 꺼짐): 보조 모델 네 칸 갈래와 기본 memory 칸(원본 121-140행)', async () => {
        const got = await render(setup(metDb(), { option: 'parameters' }))
        expect(got).toContain(A.selectParameterOption)
        expect(got).toContain('Top K')
        expect(got).toContain('w-full mt-4 flex flex-col')
    })

    it('parameters(묶음 켜짐, 모델 안 고름): 모델 고르기 칸만 있고 매개변수 칸은 없다(원본 111-119행)', async () => {
        const got = await render(setup(metDb({ seperateParametersByModel: true }), { option: 'parameters' }))
        expect(got).toContain(MODEL_OPEN)
        expect(got).not.toContain(A.selectParameterOption)
        expect(got).not.toContain('Top K')
    })

    it('parameters(묶음 켜짐, 모델을 고름): 고른 모델의 칸을 그린다', async () => {
        const got = await render(setup(metDb({ seperateParametersByModel: true }), { option: 'parameters', parameterModel: 'gpt4o' }))
        expect(got).toContain(MODEL_OPEN)
        expect(got).toContain('Top K')
    })

    it('parameters(묶음 켜짐, 고른 모델의 값이 없으면): 칸을 그리지 않는다(prototype 이름도 값으로 보지 않는다)', async () => {
        const got = await render(setup(metDb({ seperateParametersByModel: true }), { option: 'parameters', parameterModel: 'constructor' }))
        expect(got).not.toContain('Top K')
    })

    it('customModels: 사용자 지정 모델 본문(원본 144행)', async () => {
        const got = await render(setup(metDb(), { option: 'customModels' }))
        expect(got).toContain(`>${LANG.customModels}</`)
        expect(got).not.toContain(MODEL_OPEN)
        expect(got).not.toContain(`>${LANG.epRequirementsNotMet}</div>`)
    })

    it('settings: 묶음 체크 칸(원본 146-147행)', async () => {
        const got = await render(setup(metDb({ seperateParametersByModel: true }), { option: 'settings' }))
        expect(got).toContain(A.setParametersByModel)
        expect(got).toContain(LANG.seperateParametersByModel)
        expect(got).toContain('checked')
    })
})

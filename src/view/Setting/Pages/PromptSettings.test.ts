import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../adapters/render/jsdomWindow'
import { PROMPT_SETTINGS_ACTION as A, promptSettingsLocalState } from '../../../app/actions/Setting/Pages/Prompt/PromptSettingsActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import { accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { promptFieldAction } from '../../../app/actions/Setting/Pages/Prompt/promptSettingsModel'
import { createTestView } from '../../core/view.testkit'
import { PromptSettings } from './PromptSettings'
import type { PromptSettingsProps } from './PromptSettings'

// 기대 HTML 은 원본 reference/src/lib/Setting/Pages/PromptSettings.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingPresetPrompt.test.ts.
const win = createJsdomWindow()

const template = [
    { type: 'plain', type2: 'main', text: 'main text', role: 'system' },
    { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
]

async function render(props: PromptSettingsProps = {}, db: Record<string, unknown> = {}, tune?: (t: ReturnType<typeof createTestView>) => void) {
    const t = createTestView({
        db: {
            language: 'en', hotkeys: [], promptTemplate: template, auxModelUnderModelSettings: true,
            promptSettings: { postEndInnerFormat: 'END', maxThoughtTagDepth: 3, sendChatAsSystem: true },
            fallbackModels: { model: ['a', 'b'], memory: [], translate: [], emotion: [], otherAx: [] },
            ...db,
        } as never,
        services: { tokenize: async (text) => text.length },
    })
    tune?.(t)
    const got = (await PromptSettings(props, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

const acts = (host: Element) => Array.from(host.querySelectorAll('[data-act]')).map((e) => e.getAttribute('data-act'))

// 입력 칸 위젯의 동작 인자 안에 실린 동작 참조의 이름까지 모두 모은다(원본의 bind:value 자리는 위젯의 동작 인자에 실린 부모의 동작 참조이다).
function allActionNames(host: Element): string[] {
    const out: string[] = []
    const walk = (value: unknown) => {
        if (Array.isArray(value)) {
            value.forEach(walk)
        } else if (value && typeof value === 'object') {
            for (const [k, v] of Object.entries(value)) {
                if (k === 'name' && typeof v === 'string') {
                    out.push(v)
                }
                walk(v)
            }
        }
    }
    for (const el of Array.from(host.querySelectorAll('*'))) {
        for (const attr of Array.from(el.attributes)) {
            if (attr.name.startsWith('data-act')) {
                out.push(attr.value)
            } else if (attr.name.startsWith('data-args')) {
                try {
                    walk(JSON.parse(attr.value))
                } catch {
                    // 동작 인자가 아닌 값은 무시한다
                }
            }
        }
    }
    return out
}

describe('PromptSettings: 템플릿 쪽', () => {
    it('독립 모드는 제목과 쪽 단추를 그리고 템플릿 쪽이 처음이다', async () => {
        const { host } = await render({ onGoBack: { name: 'test/Parent.svelte#back' } })
        expect(host.querySelector('h2')?.textContent?.trim()).toBe('Prompt Template')
        const tabs = Array.from(host.querySelectorAll('.border-selected > button'))
        expect(tabs.map((b) => [b.textContent, b.className.includes('bg-selected'), b.getAttribute('data-args')])).toEqual([
            ['Template', true, JSON.stringify({ instance: 'default', value: 0 })],
            ['Settings', false, JSON.stringify({ instance: 'default', value: 1 })],
        ])
        expect(host.querySelector('h2 button')?.getAttribute('data-act')).toBe('test/Parent.svelte#back')
        expect(host.textContent).toContain('프리셋 파일 가져오기')
        expect(host.textContent).toContain('프리셋 관리')
    })
    it('안쪽 모드는 쪽 머리가 없다', async () => {
        const { host } = await render({ mode: 'inline' })
        expect(host.querySelector('h2.text-2xl')).toBeNull()
    })
    it('항목마다 PromptDataItem 이 나오고 현재 순번과 동작 참조를 받는다', async () => {
        const { host } = await render({ mode: 'inline', instance: 'p1' })
        const headers = Array.from(host.querySelectorAll('div[draggable="true"][style]'))
        expect(headers.length).toBe(2)
        const buttons = Array.from(headers[1].querySelectorAll('button')).map((b) => b.getAttribute('data-act'))
        expect(buttons).toEqual([A.removeItem, A.moveDown, A.moveUp])
        expect(JSON.parse(headers[1].querySelector('button')!.getAttribute('data-args') ?? 'null')).toEqual({ instance: 'p1', index: 1 })
    })
    it('경고와 토큰 수를 그린다', async () => {
        const { host } = await render({ mode: 'inline' })
        expect(host.textContent).toContain('Warning')
        expect(host.textContent).toContain('No global notes entry found')
        // tokenize 가 글 길이이므로 main text(9) 만 센다
        expect(host.textContent).toContain('9 Approximate Tokens')
        expect(host.textContent).toContain('9 Exact Tokens')
    })
    it('항목이 없으면 No Format', async () => {
        const { host } = await render({ mode: 'inline' }, { promptTemplate: [] })
        expect(host.textContent).toContain('No Format')
        expect(host.querySelector('div[draggable="true"][style]')).toBeNull()
    })
    it('문서의 Ctrl+Alt+O 는 맨 앞 요소의 dockeydown 이 대신한다(원본 111-126행)', async () => {
        const independent = await render({ instance: 'x' })
        const first = independent.host.firstElementChild!
        expect(first.tagName).toBe('H2')
        expect(first.getAttribute('data-act-dockeydown')).toBe(A.toggleAllOpened)
        expect(JSON.parse(first.getAttribute('data-args-dockeydown') ?? 'null')).toEqual({ instance: 'x' })
        expect(first.getAttribute('data-key-dockeydown')).toBe('ctrl+alt+o')
        expect(first.getAttribute('data-fields-dockeydown')).toBe('key')
        expect(independent.host.querySelectorAll('[data-act-dockeydown]').length).toBe(1)
        const inline = await render({ mode: 'inline', instance: 'y' })
        expect(inline.host.querySelectorAll('[data-act-dockeydown]').length).toBe(1)
        expect(inline.host.querySelector('[data-act-dockeydown]')).toBe(inline.host.firstElementChild)
        const settings = await render({ mode: 'inline', subMenu: 1, instance: 'z' })
        expect(settings.host.querySelector('[data-act-dockeydown]')?.tagName).toBe('SPAN')
    })
    it('+ 단추는 addItem', async () => {
        const { host } = await render({ mode: 'inline' })
        expect(acts(host)).toContain(A.addItem)
    })
    it('열린 항목은 지역 상태에서 온다', async () => {
        const { host } = await render({ mode: 'inline' }, {}, (t) => {
            promptSettingsLocalState(t.session.local, 'default').openedItemIndices.set([0])
        })
        expect(host.querySelectorAll('textarea').length).toBe(1)
    })
    it('끌기 중이면 보여 주는 순서가 바뀐다(getReorderedTemplate)', async () => {
        const { host } = await render({ mode: 'inline' }, {}, (t) => {
            const s = promptSettingsLocalState(t.session.local, 'default')
            s.draggedIndex.set(0)
            s.dragOverIndex.set(2)
        })
        const names = Array.from(host.querySelectorAll('div[draggable="true"][style] > span')).map((s) => s.textContent)
        expect(names).toEqual(['Chat', 'Plain Prompt'])
    })
})

describe('PromptSettings: 설정 쪽', () => {
    it('설정 칸마다 동작이 달려 있다', async () => {
        const { host } = await render({ mode: 'inline', subMenu: 1 })
        const found = allActionNames(host)
        for (const key of ['postEndInnerFormat', 'sendChatAsSystem', 'sendName', 'trimStartNewChat', 'utilOverride', 'jsonSchemaEnabled', 'outputImageModal', 'strictJsonSchema', 'maxThoughtTagDepth', 'groupOtherBotRole', 'customPromptTemplateToggle', 'templateDefaultVariables', 'OAIPrediction', 'autoSuggestPrompt', 'groupTemplate', 'systemContentReplacement', 'systemRoleReplacement'] as const) {
            expect(found, key).toContain(promptFieldAction(key))
        }
        expect(found).not.toContain(promptFieldAction('jsonSchema'))
        expect(found).not.toContain(promptFieldAction('customChainOfThought'))
    })
    it('현재 값이 칸에 들어간다', async () => {
        const { host } = await render({ mode: 'inline', subMenu: 1 })
        expect(host.querySelector('input[type="text"]')?.getAttribute('value')).toBe('END')
        expect(host.querySelector('input[type="number"]')?.getAttribute('value')).toBe('3')
        const checks = Array.from(host.querySelectorAll('input[type="checkbox"]'))
        expect(checks[0].hasAttribute('checked')).toBe(true)
        expect(checks[1].hasAttribute('checked')).toBe(false)
    })
    it('대체 모델 칸을 펼치면 체크 칸 둘과 모델 칸이 나오고 동작이 달린다', async () => {
        const { host } = await render({ mode: 'inline', subMenu: 1 }, {}, (t) => {
            accordionLocalState(t.session.local, instanceKey('default/fallback')).open.set(true)
            accordionLocalState(t.session.local, instanceKey('default/fallback/model')).open.set(true)
        })
        const found = allActionNames(host)
        expect(found).toContain(promptFieldAction('fallbackWhenBlankResponse'))
        expect(found).toContain(promptFieldAction('doNotChangeFallbackModels'))
        expect(found).toContain(A.addFallbackModel)
        expect(found).toContain(A.removeFallbackModel)
        expect(host.textContent).toContain('Model 1')
        expect(host.textContent).toContain('Model 2')
    })
    it('JSON 스키마가 켜지면 칸이 더 나오고, 안 권장 설정이 켜지면 한 칸이 더 나온다', async () => {
        const { host } = await render({ mode: 'inline', subMenu: 1 }, { jsonSchemaEnabled: true, showUnrecommended: true })
        const found = allActionNames(host)
        expect(found).toContain(promptFieldAction('jsonSchema'))
        expect(found).toContain(promptFieldAction('extractJson'))
        expect(found).toContain(promptFieldAction('customChainOfThought'))
    })
    it('대체 모델 칸: 접힌 칸의 머리와 안쪽(다섯 종류)을 그린다', async () => {
        const closed = await render({ mode: 'inline', subMenu: 1 })
        const closedHeads = Array.from(closed.host.querySelectorAll('button')).map((b) => b.textContent?.trim())
        expect(closedHeads).toContain('Fallback Model')
        expect(closedHeads).not.toContain('Memory')
        const { host } = await render({ mode: 'inline', subMenu: 1 }, {}, (t) => {
            accordionLocalState(t.session.local, instanceKey('default/fallback')).open.set(true)
        })
        const heads = Array.from(host.querySelectorAll('button')).map((b) => b.textContent?.trim())
        expect(heads).toContain('Fallback Model')
        for (const name of ['Model', 'Memory', 'Translations', 'Emotion', 'OtherAx']) {
            expect(heads).toContain(name)
        }
    })
    it('독립 모드에서 설정 쪽 단추를 지역 상태가 바꾼다', async () => {
        const { host } = await render({}, {}, (t) => {
            promptSettingsLocalState(t.session.local, 'default').subMenu.set(1)
        })
        expect(host.querySelector('.border-selected > button.bg-selected')?.textContent).toBe('Settings')
        expect(host.querySelector('input[type="text"]')).not.toBeNull()
    })
    it('보조 모델 고르기(AuxModelSelectors)는 auxModelUnderModelSettings 가 꺼져 있을 때만 그린다', async () => {
        const on = await render({ mode: 'inline', subMenu: 1 })
        expect(on.got).not.toContain('AuxModelSelectors')
        const off = await render({ mode: 'inline', subMenu: 1 }, { auxModelUnderModelSettings: false, seperateModels: { memory: '', translate: '', emotion: '', otherAx: '' } })
        expect(off.got).toContain('<!--r:lib/Setting/Pages/Model/AuxModelSelectors.svelte-->')
    })
    it('instance 마다 지역 상태와 영역이 다르다', async () => {
        const a = await render({ mode: 'inline', subMenu: 1, instance: 'a' })
        expect(a.got).toContain('<!--r:lib/Setting/Pages/PromptSettings.svelte/a-->')
    })
})

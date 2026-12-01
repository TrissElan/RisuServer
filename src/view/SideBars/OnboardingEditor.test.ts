import { describe, expect, it } from 'vitest'
import { ONBOARDING_EDITOR, ONBOARDING_EDITOR_ACTION, registerOnboardingEditorActions } from '../../app/actions/SideBars/OnboardingEditorActions'
import { createActionRegistry } from '../../app/session/actions'
import { createTestView } from '../core/view.testkit'
import { OnboardingEditor } from './OnboardingEditor'

// 기대 HTML 은 원본 reference/src/lib/SideBars/OnboardingEditor.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarOnboardingEditor.test.ts.

interface Question {
    id: string
    title: string
    description?: string
    type: 'single' | 'multiple' | 'text'
    varName: string
    required?: boolean
    options: { label: string, value: string }[]
    placeholder?: string
}

interface Onboarding {
    enabled: boolean
    mode: 'form' | 'html'
    title?: string
    description?: string
    questions: Question[]
    html?: string
    floatingButton?: boolean
}

function character(onboarding?: Onboarding) {
    return { name: 'Test Char', onboarding }
}

function question(overrides: Partial<Question> = {}): Question {
    return { id: 'q1', title: '', description: '', type: 'single', varName: '', required: false, options: [{ label: '', value: '' }], ...overrides }
}

function onboarding(overrides: Partial<Onboarding> = {}): Onboarding {
    return { enabled: true, mode: 'form', title: '', description: '', questions: [], html: '', ...overrides }
}

function setup(onboardingValue?: Onboarding) {
    const t = createTestView({ db: { characters: [character(onboardingValue)] } as never })
    t.session.stores.selectedCharID.set(0)
    const registry = createActionRegistry({ logger: t.logger })
    registerOnboardingEditorActions(registry, { getDatabase: () => t.db, ids: { uuid: () => 'new-id' } })
    const render = async () => (await OnboardingEditor({}, t.ctx)).html
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { t, registry, render, run }
}

// DB 의 캐릭터는 character|groupChat 이다. 이 시험은 character 쪽만 쓴다.
function charAt(t: ReturnType<typeof createTestView>): { onboarding?: Onboarding } {
    return t.db.characters[0] as unknown as { onboarding?: Onboarding }
}

describe('OnboardingEditor', () => {
    it('온보딩이 없으면 제목과 켜기 체크 칸만 그리고 안쪽 상자는 그리지 않는다', async () => {
        const { render } = setup(undefined)
        const got = await render()
        expect(got).toContain('<span class="text-textcolor mt-4">Onboarding ')
        expect(got).toContain('Enable Onboarding')
        expect(got).not.toContain('flex flex-col gap-2 mt-2 p-3 rounded-md border border-darkborderc')
        expect(got).not.toContain('data-act="' + ONBOARDING_EDITOR_ACTION.setField + '"')
    })

    it('켜져 있으면 모드·미리보기·띄우기 단추·제목·설명·질문 더하기를 그린다', async () => {
        const { render } = setup(onboarding())
        const got = await render()
        expect(got).toContain('segmented-control-container')
        expect(got).toContain('>Form<')
        expect(got).toContain('>HTML<')
        expect(got).toContain('data-act="' + ONBOARDING_EDITOR_ACTION.openPreview + '"')
        expect(got).toContain('Show Floating Button')
        expect(got).toContain('>Title<')
        expect(got).toContain('>Description<')
        expect(got).toContain('data-act="' + ONBOARDING_EDITOR_ACTION.addQuestion + '"')
        expect(got).toContain('Add Question')
    })

    it('HTML 모드면 HTML 입력 칸과 안내 글을 그리고 질문 목록은 그리지 않는다', async () => {
        const { render } = setup(onboarding({ mode: 'html', html: '<b>x</b>' }))
        const got = await render()
        expect(got).toContain('<span class="text-textcolor2 text-sm">HTML</span>')
        expect(got).toContain('risu-change-var-name')
        expect(got).toContain('Use risu-change-var-name')
        expect(got).not.toContain('data-act="' + ONBOARDING_EDITOR_ACTION.addQuestion + '"')
    })

    it('질문마다 번호·위·아래·지우기 단추와 입력 칸을 그리고 첫 질문의 위 단추를 끈다', async () => {
        const { render } = setup(onboarding({ questions: [question({ id: 'a' }), question({ id: 'b' })] }))
        const got = await render()
        expect(got).toContain('Question 1')
        expect(got).toContain('Question 2')
        const count = (name: string) => got.split('data-act="' + name + '"').length - 1
        expect(count(ONBOARDING_EDITOR_ACTION.moveQuestionUp)).toBe(2)
        expect(count(ONBOARDING_EDITOR_ACTION.moveQuestionDown)).toBe(2)
        expect(count(ONBOARDING_EDITOR_ACTION.removeQuestion)).toBe(2)
        // 첫 질문의 위 단추는 disabled, 마지막 질문의 아래 단추는 disabled
        expect(got).toContain('disabled="" data-act="' + ONBOARDING_EDITOR_ACTION.moveQuestionUp + '"')
        expect(got).toContain('disabled="" data-act="' + ONBOARDING_EDITOR_ACTION.moveQuestionDown + '"')
    })

    it('변수 이름이 비면 경고 글을 그린다', async () => {
        const { render } = setup(onboarding({ questions: [question({ varName: '' })] }))
        const got = await render()
        expect(got).toContain('Set a variable name, or this question will not be shown.')
    })

    it('변수 이름이 있으면 경고 글을 그리지 않는다', async () => {
        const { render } = setup(onboarding({ questions: [question({ varName: 'route' })] }))
        const got = await render()
        expect(got).not.toContain('Set a variable name, or this question will not be shown.')
    })

    it('text 질문은 placeholder 입력 칸을, 그 밖의 질문은 선택지 목록을 그린다', async () => {
        const text = await setup(onboarding({ questions: [question({ type: 'text' })] })).render()
        expect(text).toContain('placeholder="Placeholder"')
        expect(text).not.toContain('data-act="' + ONBOARDING_EDITOR_ACTION.addOption + '"')
        const single = await setup(onboarding({ questions: [question({ type: 'single' })] })).render()
        expect(single).toContain('data-act="' + ONBOARDING_EDITOR_ACTION.addOption + '"')
        expect(single).toContain('Add Option')
        expect(single).toContain('data-act="' + ONBOARDING_EDITOR_ACTION.removeOption + '"')
    })

    it('선택지 값이 비면 라벨을 placeholder 로 쓴다', async () => {
        const { render } = setup(onboarding({ questions: [question({ options: [{ label: 'Red', value: '' }] })] }))
        const got = await render()
        expect(got).toContain('placeholder="Red"')
    })

    it('선택지 값 칸의 placeholder 는 라벨을 쓴다(원본 118행)', async () => {
        const { render } = setup(onboarding({ questions: [question({ options: [{ label: 'Red', value: 'r' }] })] }))
        const got = await render()
        // 라벨 칸은 'Label', 값 칸은 라벨('Red')을 placeholder 로 쓴다.
        expect(got).toContain('placeholder="Label"')
        expect(got).toContain('placeholder="Red"')
        expect(got).toContain('value="r"')
    })

    it('켜기 체크를 누르면 온보딩을 만들고 켠다(원본 37-49행)', async () => {
        const { t, render, run } = setup(undefined)
        await run(ONBOARDING_EDITOR_ACTION.setEnabled, null, true)
        expect(charAt(t).onboarding).toMatchObject({ enabled: true, mode: 'form', questions: [] })
        expect(await render()).toContain('segmented-control-container')
    })

    it('켜기 체크를 끄면 enabled 만 끈다(원본 37-49행)', async () => {
        const { t, render, run } = setup(onboarding({ enabled: true }))
        await run(ONBOARDING_EDITOR_ACTION.setEnabled, null, false)
        expect(charAt(t).onboarding?.enabled).toBe(false)
        expect(await render()).not.toContain('segmented-control-container')
    })

    it('입력 칸의 bind 는 경로의 칸에 값을 쓴다', async () => {
        const { t, run } = setup(onboarding({ questions: [question({ options: [{ label: '', value: '' }] })] }))
        await run(ONBOARDING_EDITOR_ACTION.setField, { path: ['title'] }, 'Hello')
        await run(ONBOARDING_EDITOR_ACTION.setField, { path: ['mode'] }, 'html')
        await run(ONBOARDING_EDITOR_ACTION.setField, { path: ['questions', 0, 'varName'] }, 'route')
        await run(ONBOARDING_EDITOR_ACTION.setField, { path: ['questions', 0, 'options', 0, 'label'] }, 'Red')
        const ob = charAt(t).onboarding!
        expect(ob.title).toBe('Hello')
        expect(ob.mode).toBe('html')
        expect(ob.questions[0].varName).toBe('route')
        expect(ob.questions[0].options[0].label).toBe('Red')
    })

    it('허용 목록에 없는 칸은 거절하고, 모양이 틀린 값은 쓰지 않는다', async () => {
        const { registry, t, run } = setup(onboarding({ mode: 'form', questions: [question({ type: 'single' })] }))
        expect(registry.start(t.session, ONBOARDING_EDITOR_ACTION.setField, { path: ['enabled'] }, true)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(t.session, ONBOARDING_EDITOR_ACTION.setField, { path: ['__proto__'] }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(t.session, ONBOARDING_EDITOR_ACTION.setField, { path: ['questions', 0, 'nope'] }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_args' })
        // 값이 칸의 종류에 맞지 않으면 동작이 던지고 DB 는 그대로다.
        await run(ONBOARDING_EDITOR_ACTION.setField, { path: ['mode'] }, 'bad')
        await run(ONBOARDING_EDITOR_ACTION.setField, { path: ['questions', 0, 'type'] }, 'bad')
        expect(charAt(t).onboarding!.mode).toBe('form')
        expect(charAt(t).onboarding!.questions[0].type).toBe('single')
    })

    it('질문을 위·아래로 옮기고 지운다(원본 25-33, 85행)', async () => {
        const { t, run } = setup(onboarding({ questions: [question({ id: 'a', title: 'A' }), question({ id: 'b', title: 'B' }), question({ id: 'c', title: 'C' })] }))
        await run(ONBOARDING_EDITOR_ACTION.moveQuestionUp, { index: 1 })
        expect(charAt(t).onboarding!.questions.map((q) => q.title)).toEqual(['B', 'A', 'C'])
        await run(ONBOARDING_EDITOR_ACTION.moveQuestionDown, { index: 0 })
        expect(charAt(t).onboarding!.questions.map((q) => q.title)).toEqual(['A', 'B', 'C'])
        await run(ONBOARDING_EDITOR_ACTION.removeQuestion, { index: 1 })
        expect(charAt(t).onboarding!.questions.map((q) => q.title)).toEqual(['A', 'C'])
    })

    it('질문을 더하면 원본 기본값으로 하나 늘어난다(원본 134행)', async () => {
        const { t, run } = setup(onboarding())
        await run(ONBOARDING_EDITOR_ACTION.addQuestion)
        expect(charAt(t).onboarding!.questions).toEqual([{ id: 'new-id', title: '', description: '', type: 'single', varName: '', required: false, options: [{ label: '', value: '' }] }])
    })

    it('선택지를 더하고 지운다(원본 119, 124행)', async () => {
        const { t, run } = setup(onboarding({ questions: [question({ options: [{ label: 'A', value: 'a' }] })] }))
        await run(ONBOARDING_EDITOR_ACTION.addOption, { questionIndex: 0 })
        expect(charAt(t).onboarding!.questions[0].options).toEqual([{ label: 'A', value: 'a' }, { label: '', value: '' }])
        await run(ONBOARDING_EDITOR_ACTION.removeOption, { questionIndex: 0, optionIndex: 0 })
        expect(charAt(t).onboarding!.questions[0].options).toEqual([{ label: '', value: '' }])
    })

    it('미리보기를 열고 닫으면 showPreview 지역 상태가 바뀐다(원본 56, 142행)', async () => {
        const { t, run } = setup(onboarding())
        const state = t.session.local.store(ONBOARDING_EDITOR, 'showPreview', () => false)
        expect(state.get()).toBe(false)
        await run(ONBOARDING_EDITOR_ACTION.openPreview)
        expect(state.get()).toBe(true)
        await run(ONBOARDING_EDITOR_ACTION.closePreview)
        expect(state.get()).toBe(false)
    })

    it('미리보기 모달(OnboardingModal)은 제외 대상이라 열려도 오류 없이 그린다', async () => {
        const { t, run } = setup(onboarding())
        await run(ONBOARDING_EDITOR_ACTION.openPreview)
        const got = (await OnboardingEditor({}, t.ctx)).html
        expect(got).not.toContain('아직 옮겨지지 않은 컴포넌트')
    })

    it('DB 를 고치는 동작과 고치지 않는 동작의 깃발이 맞다', async () => {
        const { registry, t } = setup(onboarding())
        const flag = (name: string, args: unknown = null, input: unknown = null) => {
            const result = registry.start(t.session, name, args, input)
            return result.status === 'started' ? result.touchesDatabase : null
        }
        expect(flag(ONBOARDING_EDITOR_ACTION.setEnabled, null, true)).toBe(true)
        expect(flag(ONBOARDING_EDITOR_ACTION.setField, { path: ['title'] }, 'x')).toBe(true)
        expect(flag(ONBOARDING_EDITOR_ACTION.moveQuestionUp, { index: 0 })).toBe(true)
        expect(flag(ONBOARDING_EDITOR_ACTION.addQuestion)).toBe(true)
        expect(flag(ONBOARDING_EDITOR_ACTION.openPreview)).toBe(false)
        expect(flag(ONBOARDING_EDITOR_ACTION.closePreview)).toBe(false)
    })
})

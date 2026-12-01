import { describe, expect, it } from 'vitest'
import { createActionRegistry } from './actions'
import { createTestSession, flushMicrotasks } from './session.testkit'
import { registerTextAreaInputActions } from './textAreaInputActions'

const C = 'lib/UI/GUI/TextAreaInput.svelte'

function setup() {
    const t = createTestSession()
    const registry = createActionRegistry({ logger: t.logger })
    registerTextAreaInputActions(registry, { logger: t.logger })
    const events: string[] = []
    registry.register({ name: 'test/Parent.svelte#bind', run: ({ input }) => { events.push(`bind:${String(input)}`) } })
    registry.register({ name: 'test/Parent.svelte#onInput', run: () => { events.push('onInput') } })
    registry.register({ name: 'test/Parent.svelte#onchange', run: ({ input }) => { events.push(`onchange:${String(input)}`) } })
    const common = (extra: Record<string, unknown> = {}) => ({
        instance: 'i1', bind: { name: 'test/Parent.svelte#bind' }, onInput: { name: 'test/Parent.svelte#onInput' }, onchange: { name: 'test/Parent.svelte#onchange' },
        optimized: true, popupLanguage: 'markdown', ...extra,
    })
    const start = (name: string, args: unknown, input: unknown) => registry.start(t.session, `${C}#${name}`, args, input)
    const run = async (name: string, args: unknown, input: unknown) => {
        const r = start(name, args, input)
        if (r.status === 'started') {
            await r.done
        }
        return r
    }
    return { ...t, registry, events, common, run, start }
}

describe('input: 12번째 입력마다 값을 넘긴다(원본 optimaizedInput)', () => {
    it('11번은 아무것도 하지 않고 12번째에 bind 와 onInput 을 부른다', async () => {
        const t = setup()
        for (let i = 0; i < 11; i++) {
            await t.run('input', t.common(), 'v' + i)
        }
        expect(t.events).toEqual([])
        await t.run('input', t.common(), 'v11')
        expect(t.events).toEqual(['bind:v11', 'onInput'])
        // 세기는 처음으로 돌아간다
        for (let i = 0; i < 11; i++) {
            await t.run('input', t.common(), 'w' + i)
        }
        expect(t.events.length).toBe(2)
        await t.run('input', t.common(), 'w11')
        expect(t.events.slice(2)).toEqual(['bind:w11', 'onInput'])
    })

    it('입력 칸마다 세기가 따로이다', async () => {
        const t = setup()
        for (let i = 0; i < 11; i++) {
            await t.run('input', t.common({ instance: 'a' }), 'x')
        }
        await t.run('input', t.common({ instance: 'b' }), 'y')
        expect(t.events).toEqual([])
    })

    it('optimaizedInput 이 꺼져 있으면 매번 값을 넘긴다', async () => {
        const t = setup()
        await t.run('input', t.common({ optimized: false }), 'abc')
        expect(t.events).toEqual(['bind:abc', 'onInput'])
    })
})

describe('change', () => {
    it('optimized 이면 값을 넘기고 onInput, 이어서 onchange', async () => {
        const t = setup()
        await t.run('change', t.common(), 'final')
        expect(t.events).toEqual(['bind:final', 'onInput', 'onchange:final'])
    })

    it('optimized 가 아니면 onchange 만', async () => {
        const t = setup()
        await t.run('change', t.common({ optimized: false }), 'final')
        expect(t.events).toEqual(['onchange:final'])
    })

    it('부모 동작이 없으면 건너뛴다', async () => {
        const t = setup()
        await t.run('change', t.common({ bind: null, onInput: null, onchange: null }), 'x')
        expect(t.events).toEqual([])
    })
})

describe('팝업 편집창(원본 onkeydown·oncontextmenu)', () => {
    it('편집창을 열고, 닫힐 때까지 기다린 뒤 값을 되돌려받아 bind 와 onInput 을 부른다', async () => {
        const t = setup()
        const started = t.start('popupKey', t.common({ popupLanguage: 'json' }), 'current')
        expect(started.status).toBe('started')
        const stores = t.session.stores
        expect(stores.popUpEditorStore).toMatchObject({ open: true, value: 'current', mode: 'default', language: 'json' })
        await flushMicrotasks()
        expect(t.events).toEqual([])
        expect(t.session.isBusy()).toBe(true)
        stores.popUpEditorStore.value = 'edited'
        stores.popUpEditorStore.open = false
        await (started as { done: Promise<void> }).done
        expect(t.events).toEqual(['bind:edited', 'onInput'])
        expect(t.session.isBusy()).toBe(false)
    })

    it('길게 누르기(contextmenu)도 같다', async () => {
        const t = setup()
        const started = t.start('popupContext', t.common(), 'c')
        t.session.stores.popUpEditorStore.value = 'z'
        t.session.stores.popUpEditorStore.open = false
        await (started as { done: Promise<void> }).done
        expect(t.events).toEqual(['bind:z', 'onInput'])
    })
})

describe('contenteditable(highlight) 쪽', () => {
    it('richInput 은 값을 넘기고, richKeydown 은 onInput, richChange 는 onchange', async () => {
        const t = setup()
        await t.run('richInput', t.common(), 'text')
        await t.run('richKeydown', t.common(), null)
        await t.run('richChange', t.common(), 'text2')
        expect(t.events).toEqual(['bind:text', 'onInput', 'onchange:text2'])
    })
})

describe('입력 검사', () => {
    it('인자나 입력이 틀리면 거절한다', async () => {
        const t = setup()
        expect((await t.run('input', null, 'x')).status).toBe('rejected')
        expect((await t.run('input', t.common(), 5)).status).toBe('rejected')
        expect((await t.run('input', t.common({ bind: { name: 3 } }), 'x')).status).toBe('rejected')
        expect((await t.run('input', { instance: 1 }, 'x')).status).toBe('rejected')
    })

    it('부모 동작이 거절되면 기록하고 계속한다', async () => {
        const t = setup()
        await t.run('change', t.common({ bind: { name: 'no/Such.svelte#x' } }), 'v')
        expect(t.logger.errors.length).toBe(1)
        expect(t.events).toEqual(['onInput', 'onchange:v'])
    })
})

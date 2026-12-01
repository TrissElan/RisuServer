import { describe, expect, it } from 'vitest'
import { createChangeTracker } from './changeTracker'
import { makeFakeTime } from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/globalApi.svelte.ts:317-407 (추적 값과 500ms 디바운스), 434-438 (복사 뒤 되돌리기)
describe('changeTracker', () => {
    it('바뀐 뒤 500ms 가 지나야 저장할 변경이 된다', async () => {
        const t = makeFakeTime()
        const tr = createChangeTracker(t.timers)
        expect(tr.isChanged()).toBe(false)
        tr.markRoot()
        await t.advance(499)
        expect(tr.isChanged()).toBe(false)
        await t.advance(1)
        expect(tr.isChanged()).toBe(true)
    })

    it('또 바뀌면 500ms 를 다시 센다', async () => {
        const t = makeFakeTime()
        const tr = createChangeTracker(t.timers)
        tr.markRoot()
        await t.advance(300)
        tr.markRoot()
        await t.advance(300)
        expect(tr.isChanged()).toBe(false)
        await t.advance(200)
        expect(tr.isChanged()).toBe(true)
    })

    it('clearChanged 뒤에는 다시 바뀌어야 저장할 변경이 된다', async () => {
        const t = makeFakeTime()
        const tr = createChangeTracker(t.timers)
        tr.markRoot()
        await t.advance(500)
        tr.clearChanged()
        await t.advance(5000)
        expect(tr.isChanged()).toBe(false)
    })

    it('캐릭터와 채팅은 새 것이 앞에 쌓이고, 같은 것은 겹쳐 쌓이지 않는다', () => {
        const t = makeFakeTime()
        const tr = createChangeTracker(t.timers)
        tr.markCharacter('A', 'a1')
        tr.markCharacter('A', 'a1')
        tr.markCharacter('A', 'a2')
        tr.markCharacter('B', 'b1')
        const snap = tr.takeChanges()
        expect(snap.character).toEqual(['B', 'A'])
        expect(snap.chat).toEqual([['B', 'b1'], ['A', 'a2'], ['A', 'a1']])
    })

    it('복사한 뒤에는 캐릭터·채팅의 맨 앞 하나만 남고 botPreset·modules 는 꺼진다', () => {
        const t = makeFakeTime()
        const tr = createChangeTracker(t.timers)
        tr.markCharacter('A', 'a1')
        tr.markCharacter('B', 'b1')
        tr.markBotPresets()
        tr.markModules()
        const first = tr.takeChanges()
        expect(first.botPreset).toBe(true)
        expect(first.modules).toBe(true)
        const second = tr.takeChanges()
        expect(second.character).toEqual(['B'])
        expect(second.chat).toEqual([['B', 'b1']])
        expect(second.botPreset).toBe(false)
        expect(second.modules).toBe(false)
    })

    it('loadouts·plugins·pluginCustomStorage 는 한 번 켜지면 복사해도 꺼지지 않는다(원본 그대로)', () => {
        const t = makeFakeTime()
        const tr = createChangeTracker(t.timers)
        tr.markLoadouts()
        tr.markPlugins()
        tr.markPluginCustomStorage()
        tr.takeChanges()
        const again = tr.takeChanges()
        expect(again.loadouts).toBe(true)
        expect(again.plugins).toBe(true)
        expect(again.pluginCustomStorage).toBe(true)
    })

    it('복사본을 고쳐도 추적 값은 변하지 않는다', () => {
        const t = makeFakeTime()
        const tr = createChangeTracker(t.timers)
        tr.markCharacter('A', 'a1')
        const snap = tr.takeChanges()
        snap.character.splice(0)
        expect(tr.takeChanges().character).toEqual(['A'])
    })

    it('시작할 때는 모든 항목이 켜지고 저장 시점이 정해진다', async () => {
        const t = makeFakeTime()
        const tr = createChangeTracker(t.timers)
        tr.markAllAtStart()
        await t.advance(500)
        expect(tr.isChanged()).toBe(true)
        const snap = tr.takeChanges()
        expect(snap).toMatchObject({ botPreset: true, modules: true, loadouts: true, plugins: true, pluginCustomStorage: true, character: [], chat: [] })
    })
})

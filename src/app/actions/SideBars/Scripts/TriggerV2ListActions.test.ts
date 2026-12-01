// TriggerV2ListActions 의 Wave 2 동작 시험. 기대값은 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 같은 핸들러에서 구했다.
import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../domain/database'
import type { triggerscript, triggerEffectV2 } from '../../../../domain/script'
import { languageFor } from '../../../../shared/lang'
import { createCheckedActionRegistry, createTestSession, flushMicrotasks } from '../../../session/session.testkit'
import { TRIGGER_V2_LIST_ACTION, registerTriggerV2ListActions } from './TriggerV2ListActions'
import { RISU_EFFECT_DRAG_TYPE, RISU_TRIGGER_DRAG_TYPE, triggerV2ListLocalState } from './TriggerV2List/state'
import type { TriggerV2ListLocator } from './TriggerV2List/state'
import { effectMeasureTarget } from './TriggerV2List/dragScroll'

const LOCATOR: TriggerV2ListLocator = { kind: 'character', charIndex: 0 }

function trigger(comment: string, effect: triggerEffectV2[] = [], type: triggerscript['type'] = 'manual'): triggerscript {
    return { comment, type, conditions: [], effect }
}

function makeDb(triggers: triggerscript[], showDeprecatedTriggerV2 = false): Database {
    return {
        characters: [{ type: 'character', triggerscript: triggers }],
        modules: [],
        showDeprecatedTriggerV2,
    } as unknown as Database
}

function triggersOf(db: Database): triggerscript[] {
    return (db.characters[0] as { triggerscript: triggerscript[] }).triggerscript
}

function setup(triggers: triggerscript[], opts: { showDeprecatedTriggerV2?: boolean } = {}) {
    const db = makeDb(triggers, opts.showDeprecatedTriggerV2 ?? false)
    const t = createTestSession({ db })
    const registry = createCheckedActionRegistry(t)
    const downloads: { name: string, data: Uint8Array }[] = []
    const picked: { name: string, data: Uint8Array }[] = []
    registerTriggerV2ListActions(registry, {
        logger: t.logger,
        getDatabase: () => db,
        getLanguage: () => languageFor('en'),
        getEnv: () => ({
            pickFiles: async () => picked.splice(0, picked.length),
            downloadFile: async (file) => { downloads.push(file) },
        }),
    })
    const seen: string[] = []
    t.session.subscribe((change) => seen.push(...change.names))
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        await flushMicrotasks()
        return result
    }
    const state = () => triggerV2ListLocalState(t.session.local, LOCATOR)
    return { t, db, registry, run, state, seen, downloads, picked }
}

describe('open (원본 2310-2317 + $effect 341-478)', () => {
    it('목록을 열고 첫 트리거를 고른다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        await run(TRIGGER_V2_LIST_ACTION.open, { locator: LOCATOR })
        const s = state()
        expect(s.menuMode).toBe(0)
        expect(s.selectedIndex).toBe(1)
        expect(s.selectedTriggerIndices).toEqual([1])
        expect(s.lastSelectedTriggerIndex).toBe(1)
        expect(s.selectedTriggerIndex).toBe(1)
    })

    it('value 가 비면 기본 start 트리거를 넣고 알린다', async () => {
        const { run, db, seen } = setup([])
        await run(TRIGGER_V2_LIST_ACTION.open, { locator: LOCATOR })
        expect(triggersOf(db)).toEqual([{ comment: '', type: 'start', conditions: [], effect: [] }])
        expect(seen).toContain('DBState.characters')
    })

    it('value 가 있으면 알리지 않는다', async () => {
        const { run, seen } = setup([trigger('header'), trigger('a')])
        await run(TRIGGER_V2_LIST_ACTION.open, { locator: LOCATOR })
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })

    it('고른 카테고리가 쓸 수 없으면 첫 카테고리로 바꾼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        state().selectedCategory = 'Deprecated'
        await run(TRIGGER_V2_LIST_ACTION.open, { locator: LOCATOR })
        expect(state().selectedCategory).toBe('Control')
    })

    it('lowLevelAble 이 참이면 Low Level 카테고리를 남긴다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        state().selectedCategory = 'Low Level'
        await run(TRIGGER_V2_LIST_ACTION.open, { locator: LOCATOR, lowLevelAble: true })
        expect(state().selectedCategory).toBe('Low Level')
    })

    it('locator 가 틀리면 거절한다', async () => {
        const { registry, t } = setup([trigger('header')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.open, { locator: { kind: 'x' } }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

describe('overlay·global dismissal (원본 2278-2282, 2330-2343, 2454-2458)', () => {
    it('overlay 자신을 누르면 메뉴를 닫고 목록 모드면 선택을 푼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.selectedIndex = 1
        s.contextMenu = true
        s.selectedTriggerIndices = [1]
        s.lastSelectedTriggerIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.handleOverlayClick, { locator: LOCATOR }, { fields: { isSelf: true } })
        expect(s.contextMenu).toBe(false)
        expect(s.selectedTriggerIndices).toEqual([])
        expect(s.lastSelectedTriggerIndex).toBe(-1)
    })

    it('overlay 자신이 아니면 아무것도 바꾸지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.selectedIndex = 1
        s.contextMenu = true
        s.selectedTriggerIndices = [1]
        await run(TRIGGER_V2_LIST_ACTION.handleOverlayClick, { locator: LOCATOR }, { fields: { isSelf: false } })
        expect(s.contextMenu).toBe(true)
        expect(s.selectedTriggerIndices).toEqual([1])
    })

    it('overlay 오른쪽 클릭은 메뉴만 닫는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.selectedIndex = 1
        s.contextMenu = true
        s.selectedTriggerIndices = [1]
        await run(TRIGGER_V2_LIST_ACTION.handleOverlayContextMenu, { locator: LOCATOR }, { fields: { isSelf: true } })
        expect(s.contextMenu).toBe(false)
        expect(s.selectedTriggerIndices).toEqual([1])
    })

    it('global click·dismiss 는 열린 메뉴를 닫는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.contextMenu = true
        await run(TRIGGER_V2_LIST_ACTION.handleGlobalClick, { locator: LOCATOR })
        expect(s.contextMenu).toBe(false)
        s.contextMenu = true
        await run(TRIGGER_V2_LIST_ACTION.dismissContextMenu, { locator: LOCATOR })
        expect(s.contextMenu).toBe(false)
    })

    it('overlay 입력이 틀리면 거절한다', async () => {
        const { registry, t } = setup([trigger('header')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.handleOverlayClick, { locator: LOCATOR }, { fields: { isSelf: 'yes' } })).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})

describe('close (원본 480-484)', () => {
    it('고른 순번을 처음으로 되돌린다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.selectedIndex = 1
        s.selectedTriggerIndex = 1
        s.selectedEffectIndexSaved = 2
        await run(TRIGGER_V2_LIST_ACTION.close, { locator: LOCATOR })
        expect(s.selectedIndex).toBe(0)
        expect(s.selectedTriggerIndex).toBe(0)
        expect(s.selectedEffectIndexSaved).toBe(-1)
    })

    it('목록 모드가 아니면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.close, { locator: LOCATOR })
        expect(s.selectedIndex).toBe(1)
    })
})

describe('selectEffectArea (원본 2649-2652)', () => {
    it('이펙트 선택을 풀고 이펙트 모드로 바꾼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        await run(TRIGGER_V2_LIST_ACTION.selectEffectArea, { locator: LOCATOR })
        expect(s.selectMode).toBe(1)
        expect(s.selectedEffectIndex).toBe(-1)
    })
})

describe('addTrigger (원본 2607-2615)', () => {
    it('manual 트리거를 더하고 그 순번을 고른다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a')])
        await run(TRIGGER_V2_LIST_ACTION.addTrigger, { locator: LOCATOR })
        expect(triggersOf(db)).toHaveLength(3)
        expect(triggersOf(db)[2]).toEqual({ comment: '', type: 'manual', conditions: [], effect: [] })
        expect(state().selectedIndex).toBe(2)
        expect(state().selectedTriggerIndex).toBe(2)
        expect(seen).toContain('DBState.characters')
    })
})

describe('setComment (원본 2656-2670)', () => {
    it('이름을 바꾸고 그 이름을 target 으로 쓰던 v2RunTrigger 를 모두 바꾼다', async () => {
        const { run, db, state, seen } = setup([
            trigger('header'),
            trigger('a', [{ type: 'v2RunTrigger', target: 'a', indent: 0 }]),
            trigger('b', [{ type: 'v2RunTrigger', target: 'a', indent: 0 }]),
        ])
        state().selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.setComment, { locator: LOCATOR }, 'renamed')
        const triggers = triggersOf(db)
        expect(triggers[1].comment).toBe('renamed')
        expect((triggers[1].effect[0] as { target: string }).target).toBe('renamed')
        expect((triggers[2].effect[0] as { target: string }).target).toBe('renamed')
        expect(seen).toContain('DBState.characters')
    })

    it('고른 트리거가 없으면 아무것도 바꾸지 않는다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a')])
        state().selectedIndex = 5
        await run(TRIGGER_V2_LIST_ACTION.setComment, { locator: LOCATOR }, 'x')
        expect(triggersOf(db)[1].comment).toBe('a')
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })
})

describe('setTriggerType (원본 2677-2684)', () => {
    it('고른 트리거의 시점을 바꾼다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a')])
        state().selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.setTriggerType, { locator: LOCATOR }, 'output')
        expect(triggersOf(db)[1].type).toBe('output')
        expect(seen).toContain('DBState.characters')
    })

    it('허용 목록에 없는 시점은 무시한다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a')])
        state().selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.setTriggerType, { locator: LOCATOR }, 'bogus')
        expect(triggersOf(db)[1].type).toBe('manual')
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })
})

describe('handleEffectClick (원본 2800-2811)', () => {
    it('한 번 누르면 이펙트를 고른다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.handleEffectClick, { locator: LOCATOR, index: 0 })
        expect(s.selectMode).toBe(1)
        expect(s.selectedEffectIndex).toBe(0)
        expect(s.menuMode).toBe(0)
    })

    it('500ms 안에 같은 이펙트를 다시 누르면 편집기를 연다', async () => {
        const { run, state, t } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        s.selectedTriggerIndices = [1]
        await run(TRIGGER_V2_LIST_ACTION.handleEffectClick, { locator: LOCATOR, index: 0 })
        t.clock.value += 100
        await run(TRIGGER_V2_LIST_ACTION.handleEffectClick, { locator: LOCATOR, index: 0 })
        expect(s.menuMode).toBe(1)
        expect(s.selectedTriggerIndex).toBe(1)
        expect(s.selectedEffectIndexSaved).toBe(0)
        expect(s.selectedTriggerIndices).toEqual([])
    })

    it('500ms 가 지나면 편집기를 열지 않는다', async () => {
        const { run, state, t } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.handleEffectClick, { locator: LOCATOR, index: 0 })
        t.clock.value += 600
        await run(TRIGGER_V2_LIST_ACTION.handleEffectClick, { locator: LOCATOR, index: 0 })
        expect(s.menuMode).toBe(0)
    })
})

describe('handleAddEffectClick (원본 2881-2891)', () => {
    it('500ms 안에 다시 누르면 편집기를 열고 이펙트 선택을 푼다', async () => {
        const { run, state, t } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.selectedTriggerIndices = [1]
        await run(TRIGGER_V2_LIST_ACTION.handleAddEffectClick, { locator: LOCATOR })
        t.clock.value += 100
        await run(TRIGGER_V2_LIST_ACTION.handleAddEffectClick, { locator: LOCATOR })
        expect(s.menuMode).toBe(1)
        expect(s.selectedEffectIndex).toBe(-1)
        expect(s.selectedEffectIndexSaved).toBe(-1)
        expect(s.selectedTriggerIndices).toEqual([])
    })

    it('500ms 가 지나면 편집기를 열지 않는다', async () => {
        const { run, state, t } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.handleAddEffectClick, { locator: LOCATOR })
        t.clock.value += 600
        await run(TRIGGER_V2_LIST_ACTION.handleAddEffectClick, { locator: LOCATOR })
        expect(s.menuMode).toBe(0)
    })
})

describe('backFromCategories (원본 2901-2909)', () => {
    it('목록으로 돌아가 고른 트리거·이펙트를 복원한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.menuMode = 1
        s.previousMenuMode = 1
        s.selectedIndex = 1
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        s.selectedEffectIndexSaved = 0
        await run(TRIGGER_V2_LIST_ACTION.backFromCategories, { locator: LOCATOR })
        expect(s.menuMode).toBe(0)
        expect(s.selectedIndex).toBe(1)
        expect(s.selectedEffectIndex).toBe(0)
    })
})

describe('selectCategory·setSelectedCategory (원본 2919-2935)', () => {
    it('쓸 수 있는 카테고리를 고른다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        await run(TRIGGER_V2_LIST_ACTION.selectCategory, { locator: LOCATOR, category: 'Chat' })
        expect(s.selectedCategory).toBe('Chat')
        await run(TRIGGER_V2_LIST_ACTION.setSelectedCategory, { locator: LOCATOR }, 'String')
        expect(s.selectedCategory).toBe('String')
    })

    // 원본 2931-2935행: 모바일 select 는 bind:value 로 고른 값을 selectedCategory 에 넣는다.
    // 서버판은 그 값을 입력으로 받아, 지금 쓸 수 있는 카테고리일 때만 바꾼다.
    it('모바일 분류 입력: 지금 쓸 수 있는 카테고리면 그 값으로 바꾼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        await run(TRIGGER_V2_LIST_ACTION.setSelectedCategory, { locator: LOCATOR }, 'String')
        expect(s.selectedCategory).toBe('String')
    })

    it('모바일 분류 입력: 쓸 수 없는 카테고리면 바꾸지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedCategory = 'Control'
        await run(TRIGGER_V2_LIST_ACTION.setSelectedCategory, { locator: LOCATOR }, 'Deprecated')
        expect(s.selectedCategory).toBe('Control')
    })

    it('모바일 분류 입력: lowLevelAble 이 거짓이면 Low Level 로 바꾸지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedCategory = 'Control'
        await run(TRIGGER_V2_LIST_ACTION.setSelectedCategory, { locator: LOCATOR, lowLevelAble: false }, 'Low Level')
        expect(s.selectedCategory).toBe('Control')
    })

    it('모바일 분류 입력: lowLevelAble 이 참이면 Low Level 로 바꾼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        await run(TRIGGER_V2_LIST_ACTION.setSelectedCategory, { locator: LOCATOR, lowLevelAble: true }, 'Low Level')
        expect(s.selectedCategory).toBe('Low Level')
    })

    it('모바일 분류 입력: 목록 모드가 아니면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 0
        s.selectedCategory = 'Control'
        await run(TRIGGER_V2_LIST_ACTION.setSelectedCategory, { locator: LOCATOR }, 'Chat')
        expect(s.selectedCategory).toBe('Control')
    })

    it('모바일 분류 입력: 글이 아니면 거절한다', async () => {
        const { registry, t } = setup([trigger('header')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.setSelectedCategory, { locator: LOCATOR }, 3)).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })

    it('쓸 수 없는 카테고리는 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedCategory = 'Control'
        await run(TRIGGER_V2_LIST_ACTION.selectCategory, { locator: LOCATOR, category: 'Deprecated' })
        expect(s.selectedCategory).toBe('Control')
    })

    it('목록 모드가 아니면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 0
        s.selectedCategory = 'Control'
        await run(TRIGGER_V2_LIST_ACTION.selectCategory, { locator: LOCATOR, category: 'Chat' })
        expect(s.selectedCategory).toBe('Control')
    })

    it('category 가 글이 아니면 거절한다', async () => {
        const { registry, t } = setup([trigger('header')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.selectCategory, { locator: LOCATOR, category: 3 }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

describe('setShowDeprecatedTriggerV2 (원본 2939, 2974)', () => {
    it('DB 의 값을 바꾸고 알린다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a')])
        state().menuMode = 1
        await run(TRIGGER_V2_LIST_ACTION.setShowDeprecatedTriggerV2, { locator: LOCATOR }, true)
        expect(db.showDeprecatedTriggerV2).toBe(true)
        expect(seen).toContain('DBState.showDeprecatedTriggerV2')
    })

    it('deprecated 를 끄면 고른 Deprecated 카테고리를 첫 카테고리로 바꾼다(원본 $effect 473-478)', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a')], { showDeprecatedTriggerV2: true })
        const s = state()
        s.menuMode = 1
        s.selectedCategory = 'Deprecated'
        await run(TRIGGER_V2_LIST_ACTION.setShowDeprecatedTriggerV2, { locator: LOCATOR }, false)
        expect(db.showDeprecatedTriggerV2).toBe(false)
        expect(s.selectedCategory).toBe('Control')
    })

    it('목록 모드가 아니면 무시한다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a')])
        state().menuMode = 0
        await run(TRIGGER_V2_LIST_ACTION.setShowDeprecatedTriggerV2, { locator: LOCATOR }, true)
        expect(db.showDeprecatedTriggerV2).toBe(false)
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })
})

// 원본 473-478행의 $effect 는 고른 트리거·분류가 바뀔 때마다 고른 분류를 쓸 수 있는 첫 분류로 바꾼다. 목록 동작마다 같은 보정을 돈다.
describe('고른 분류의 보정이 목록 동작 뒤에도 돈다 (원본 $effect 473-478)', () => {
    it('display 트리거에서 Special 을 고른 뒤 start 트리거를 누르면 첫 분류가 골라진다', async () => {
        const { run, state } = setup([trigger('header'), trigger('disp', [], 'display'), trigger('st', [], 'start')])
        await run(TRIGGER_V2_LIST_ACTION.open, { locator: LOCATOR })
        state().menuMode = 1
        await run(TRIGGER_V2_LIST_ACTION.selectCategory, { locator: LOCATOR, category: 'Special' })
        expect(state().selectedCategory).toBe('Special')
        state().menuMode = 0
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerClick, { locator: LOCATOR, index: 2 })
        expect(state().selectedIndex).toBe(2)
        expect(state().selectedCategory).toBe('Control')
    })

    it('start 트리거에서 고른 분류가 쓸 수 없는 채로 분류 화면에 들어가면 첫 분류가 골라진다', async () => {
        const { run, state } = setup([trigger('header'), trigger('st', [], 'start')])
        await run(TRIGGER_V2_LIST_ACTION.open, { locator: LOCATOR })
        state().selectedCategory = 'Special'
        await run(TRIGGER_V2_LIST_ACTION.handleAddEffectClick, { locator: LOCATOR })
        await run(TRIGGER_V2_LIST_ACTION.handleAddEffectClick, { locator: LOCATOR })
        expect(state().menuMode).toBe(1)
        expect(state().selectedCategory).toBe('Control')
    })
})

describe('context menu 를 닫는 기존 동작 (원본 2398-2446)', () => {
    it('copyEffect·pasteEffect·deleteEffect 가 메뉴를 닫는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.contextMenu = true
        await run(TRIGGER_V2_LIST_ACTION.copyEffect, { locator: LOCATOR })
        expect(s.contextMenu).toBe(false)
        s.contextMenu = true
        await run(TRIGGER_V2_LIST_ACTION.pasteEffect, { locator: LOCATOR })
        expect(s.contextMenu).toBe(false)
        s.contextMenu = true
        await run(TRIGGER_V2_LIST_ACTION.deleteEffect, { locator: LOCATOR })
        expect(s.contextMenu).toBe(false)
    })

    it('copyTrigger·pasteTrigger·deleteTrigger 가 메뉴를 닫는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a'), trigger('b')])
        const s = state()
        s.selectedIndex = 1
        s.contextMenu = true
        await run(TRIGGER_V2_LIST_ACTION.copyTrigger, { locator: LOCATOR })
        expect(s.contextMenu).toBe(false)
        s.contextMenu = true
        await run(TRIGGER_V2_LIST_ACTION.pasteTrigger, { locator: LOCATOR })
        expect(s.contextMenu).toBe(false)
        s.contextMenu = true
        await run(TRIGGER_V2_LIST_ACTION.deleteTrigger, { locator: LOCATOR })
        expect(s.contextMenu).toBe(false)
    })
})

describe('editEffect (원본 2363-2394)', () => {
    it('고른 이펙트를 편집기(mode 3)로 열고 DB 객체를 가리킨다', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        await run(TRIGGER_V2_LIST_ACTION.editEffect, { locator: LOCATOR })
        expect(s.menuMode).toBe(3)
        expect(s.contextMenu).toBe(false)
        expect(s.selectedTriggerIndex).toBe(1)
        expect(s.selectedEffectIndexSaved).toBe(0)
        // 참조 의미: editTrigger 를 고치면 DB 객체가 바뀐다.
        ;(s.editTrigger as unknown as Record<string, unknown>).value = 'changed'
        expect((triggersOf(db)[1].effect[0] as unknown as Record<string, unknown>).value).toBe('changed')
    })

    it('v2If 에 기존 else 가 있으면 addElse 를 참으로 맞춘다', async () => {
        const effects: triggerEffectV2[] = [
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Else', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ]
        const { run, state } = setup([trigger('header'), trigger('a', effects)])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        await run(TRIGGER_V2_LIST_ACTION.editEffect, { locator: LOCATOR })
        expect(s.addElse).toBe(true)
    })

    it('v2If 에 else 가 없으면 addElse 를 거짓으로 맞춘다', async () => {
        const effects: triggerEffectV2[] = [
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ]
        const { run, state } = setup([trigger('header'), trigger('a', effects)])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.addElse = true
        await run(TRIGGER_V2_LIST_ACTION.editEffect, { locator: LOCATOR })
        expect(s.addElse).toBe(false)
    })

    it('목록 모드가 아니면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        await run(TRIGGER_V2_LIST_ACTION.editEffect, { locator: LOCATOR })
        expect(s.menuMode).toBe(1)
    })
})

describe('selectEffectType (원본 2953-2961)', () => {
    it('분류 목록에서 종류를 고르면 초안을 만들고 mode 2 로 간다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2SetVar' })
        expect(s.menuMode).toBe(2)
        expect(s.editTrigger).toEqual({ type: 'v2SetVar', operator: '=', var: '', value: '', valueType: 'value', indent: 0 })
        expect(s.selectedTriggerIndex).toBe(1)
    })

    // 원본 2949-2961행: 단추 목록은 getFilteredTriggers() 다. Deprecated 가 숨겨져 있으면 v2If 단추가 없다.
    // 그래서 지금 분류에서 쓸 수 없는 종류를 보내면 초안을 만들지 않는다.
    it('숨긴 Deprecated 의 v2If 는 초안을 만들지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedCategory = 'Deprecated'
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2If' })
        expect(s.menuMode).toBe(1)
        expect(s.editTrigger).toBeNull()
    })

    it('Deprecated 가 보이면 v2If 초안을 만든다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')], { showDeprecatedTriggerV2: true })
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedCategory = 'Deprecated'
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2If' })
        expect(s.menuMode).toBe(2)
        expect(s.editTrigger).toEqual({ type: 'v2If', indent: 0, condition: '=', targetType: 'value', target: '', source: '' })
    })

    // 원본 565-583행 checkSupported: lowLevelAble 이 거짓이면 Low Level 종류는 쓸 수 없다.
    it('Low Level: lowLevelAble 이 거짓이면 초안을 만들지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedCategory = 'Low Level'
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2SendAIprompt' })
        expect(s.menuMode).toBe(1)
        expect(s.editTrigger).toBeNull()
    })

    it('Low Level: lowLevelAble 이 참이면 초안을 만든다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedCategory = 'Low Level'
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2SendAIprompt', lowLevelAble: true })
        expect(s.menuMode).toBe(2)
        expect(s.editTrigger).toEqual({ type: 'v2SendAIprompt', indent: 0 })
    })

    // 원본 565-583행 checkSupported: display·request 트리거는 허용 목록에 든 종류만 쓸 수 있다.
    it('display 트리거: 허용 목록에 없는 종류는 초안을 만들지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [], 'display')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedCategory = 'Chat'
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2CutChat' })
        expect(s.menuMode).toBe(1)
        expect(s.editTrigger).toBeNull()
    })

    it('display 트리거: 허용 목록에 있는 종류는 초안을 만든다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [], 'display')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedCategory = 'Control'
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2SetVar' })
        expect(s.menuMode).toBe(2)
        expect(s.editTrigger).toEqual({ type: 'v2SetVar', operator: '=', var: '', value: '', valueType: 'value', indent: 0 })
    })

    it('request 트리거: 허용 목록에 없는 종류는 초안을 만들지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [], 'request')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedCategory = 'Chat'
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2CutChat' })
        expect(s.menuMode).toBe(1)
        expect(s.editTrigger).toBeNull()
    })

    it('거절된 종류는 상태를 바꾸지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.selectedIndex = 1
        s.selectedTriggerIndex = 0
        s.selectedEffectIndexSaved = -1
        s.selectedCategory = 'Control'
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2If' })
        expect(s.menuMode).toBe(1)
        expect(s.editTrigger).toBeNull()
        expect(s.selectedTriggerIndex).toBe(0)
        expect(s.selectedEffectIndexSaved).toBe(-1)
    })

    it('고를 수 없는 종류는 거절한다', async () => {
        const { registry, t } = setup([trigger('header'), trigger('a')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2Header' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })

    it('분류 목록 모드가 아니면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 0
        s.selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2SetVar' })
        expect(s.menuMode).toBe(0)
        expect(s.editTrigger).toBeNull()
    })
})

describe('backFromEditor (원본 2982-2989)', () => {
    it('mode 2 에서 뒤로 가면 분류 목록(1)으로 간다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        await run(TRIGGER_V2_LIST_ACTION.backFromEditor, { locator: LOCATOR })
        expect(s.menuMode).toBe(1)
    })

    it('mode 3 에서 뒤로 가면 목록(0)으로 가고 선택을 복원한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.menuMode = 3
        s.previousMenuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        await run(TRIGGER_V2_LIST_ACTION.backFromEditor, { locator: LOCATOR })
        expect(s.menuMode).toBe(0)
        expect(s.selectedIndex).toBe(1)
        expect(s.selectedEffectIndex).toBe(0)
        expect(s.selectedTriggerIndex).toBe(1)
        expect(s.selectedEffectIndexSaved).toBe(0)
        expect(s.previousMenuMode).toBe(0)
    })
})

describe('setEditField (원본 2995-4025)', () => {
    it('mode 2 에서는 초안만 바꾸고 DB 를 알리지 않는다', async () => {
        const { run, state, seen } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.editTrigger = { type: 'v2SetVar', operator: '=', var: '', value: '', valueType: 'value', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2SetVar', field: 'var' }, 'x')
        expect((s.editTrigger as unknown as Record<string, unknown>).var).toBe('x')
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })

    it('mode 3 에서는 DB 객체를 바꾸고 알린다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a', [{ type: 'v2SetVar', operator: '=', var: '', value: '', valueType: 'value', indent: 0 }])])
        const s = state()
        s.menuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.editTrigger = triggersOf(db)[1].effect[0] as triggerEffectV2
        await run(TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2SetVar', field: 'var' }, 'x')
        expect((triggersOf(db)[1].effect[0] as unknown as Record<string, unknown>).var).toBe('x')
        expect(seen).toContain('DBState.characters')
    })

    it('허용 목록에 없는 칸은 거절한다', async () => {
        const { registry, t } = setup([trigger('header'), trigger('a')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2SetVar', field: 'indent' }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })

    it('모르는 종류는 거절한다', async () => {
        const { registry, t } = setup([trigger('header'), trigger('a')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2Nope', field: 'var' }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })

    it('글 칸에 참/거짓을 보내면 바꾸지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.editTrigger = { type: 'v2SetVar', operator: '=', var: 'orig', value: '', valueType: 'value', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2SetVar', field: 'var' }, true)
        expect((s.editTrigger as unknown as Record<string, unknown>).var).toBe('orig')
    })

    it('선택지 밖의 값은 바꾸지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.editTrigger = { type: 'v2SetVar', operator: '=', var: '', value: '', valueType: 'value', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2SetVar', field: 'operator' }, '**=')
        expect((s.editTrigger as unknown as Record<string, unknown>).operator).toBe('=')
    })

    it('편집기 모드가 아니면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 0
        s.selectedIndex = 1
        s.editTrigger = { type: 'v2SetVar', operator: '=', var: 'orig', value: '', valueType: 'value', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2SetVar', field: 'var' }, 'x')
        expect((s.editTrigger as unknown as Record<string, unknown>).var).toBe('orig')
    })

    it('args.type 이 지금 편집 중인 종류와 다르면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.editTrigger = { type: 'v2SetVar', operator: '=', var: 'orig', value: '', valueType: 'value', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2DeclareLocalVar', field: 'var' }, 'x')
        expect((s.editTrigger as unknown as Record<string, unknown>).var).toBe('orig')
    })
})

describe('setIfCondition (원본 3025-3032)', () => {
    it('≡ 를 고르면 target=true, targetType=value 로 맞춘다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.editTrigger = { type: 'v2IfAdvanced', condition: '=', targetType: 'value', target: '', sourceType: 'value', source: '', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.setIfCondition, { locator: LOCATOR, type: 'v2IfAdvanced' }, '≡')
        const edit = s.editTrigger as unknown as Record<string, unknown>
        expect(edit.condition).toBe('≡')
        expect(edit.target).toBe('true')
        expect(edit.targetType).toBe('value')
    })

    it('다른 조건은 그 값만 바꾼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.editTrigger = { type: 'v2If', condition: '=', targetType: 'value', target: 'keep', source: '', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.setIfCondition, { locator: LOCATOR, type: 'v2If' }, '!=')
        const edit = s.editTrigger as unknown as Record<string, unknown>
        expect(edit.condition).toBe('!=')
        expect(edit.target).toBe('keep')
    })

    it('v2If 에 ≡ 는 허용 목록에 없어 바꾸지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.editTrigger = { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.setIfCondition, { locator: LOCATOR, type: 'v2If' }, '≡')
        expect((s.editTrigger as unknown as Record<string, unknown>).condition).toBe('=')
    })

    it('조건을 가진 종류가 아니면 거절한다', async () => {
        const { registry, t } = setup([trigger('header'), trigger('a')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.setIfCondition, { locator: LOCATOR, type: 'v2SetVar' }, '=')).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

describe('setAddElse (원본 3064)', () => {
    it('세션 상태의 addElse 를 바꾼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        await run(TRIGGER_V2_LIST_ACTION.setAddElse, { locator: LOCATOR }, true)
        expect(s.addElse).toBe(true)
        await run(TRIGGER_V2_LIST_ACTION.setAddElse, { locator: LOCATOR }, false)
        expect(s.addElse).toBe(false)
    })

    it('편집기 모드가 아니면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 0
        await run(TRIGGER_V2_LIST_ACTION.setAddElse, { locator: LOCATOR }, true)
        expect(s.addElse).toBe(false)
    })
})

describe('saveEffect (원본 4027-4140)', () => {
    it('끝에 붙이기: 이펙트와 v2EndIndent(endOfLoop) 를 넣고 목록으로 돌아간다', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.selectedEffectIndex = -1
        s.editTrigger = { type: 'v2Loop', indent: 0 }
        const before = s.guideLineKey
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2Loop', indent: 0 },
            { type: 'v2EndIndent', indent: 1, endOfLoop: true },
        ])
        expect(s.menuMode).toBe(0)
        expect(s.selectedTriggerIndex).toBe(1)
        expect(s.selectedEffectIndexSaved).toBe(-1)
        expect(s.guideLineKey).toBe(before + 1)
    })

    it('끝에 붙이기: addElse 면 v2Else 와 v2EndIndent 를 더 넣는다', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.selectedEffectIndex = -1
        s.editTrigger = { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 }
        s.addElse = true
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1, endOfLoop: false },
            { type: 'v2Else', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ])
    })

    it('고른 자리 앞에 끼우기: indent 를 그 자리 이펙트에 맞춘다', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'target', indent: 2 }])])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.editTrigger = { type: 'v2Comment', value: 'new', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2Comment', value: 'new', indent: 2 },
            { type: 'v2Comment', value: 'target', indent: 2 },
        ])
        expect(s.selectedEffectIndexSaved).toBe(0)
    })

    it('고른 자리 앞에 블록을 끼우면 v2EndIndent 를 넣는다', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'target', indent: 1 }])])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.editTrigger = { type: 'v2LoopNTimes', value: '3', valueType: 'value', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2LoopNTimes', value: '3', valueType: 'value', indent: 1 },
            { type: 'v2EndIndent', indent: 2, endOfLoop: true },
            { type: 'v2Comment', value: 'target', indent: 1 },
        ])
    })

    it('기존 v2If 편집: addElse 를 켜면 else 블록을 넣는다', async () => {
        const effects: triggerEffectV2[] = [
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ]
        const { run, db, state } = setup([trigger('header'), trigger('a', effects)])
        const s = state()
        s.menuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.editTrigger = triggersOf(db)[1].effect[0] as triggerEffectV2
        s.addElse = true
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Else', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ])
        expect(s.menuMode).toBe(0)
    })

    it('기존 v2If 편집: addElse 를 끄면 else 블록을 뺀다', async () => {
        const effects: triggerEffectV2[] = [
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Else', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ]
        const { run, db, state } = setup([trigger('header'), trigger('a', effects)])
        const s = state()
        s.menuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.editTrigger = triggersOf(db)[1].effect[0] as triggerEffectV2
        s.addElse = false
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ])
    })

    // 원본 4073-4129행: v2EndIndent 가 없으면 endIndentIndex 가 -1 이라 splice 가 0·1번에 넣고,
    // 그 뒤 value[selectedIndex].effect[selectedEffectIndex] = editTrigger 가 0번을 덮어쓴다.
    // 그래서 [v2If, v2EndIndent, v2If] 라는 원본의 이상한 모양이 나온다(고치지 않는다).
    it('기존 v2If 편집: v2EndIndent 가 없고 addElse 면 원본처럼 0번을 덮어써 [v2If, v2EndIndent, v2If] 가 된다', async () => {
        const effects: triggerEffectV2[] = [
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
        ]
        const { run, db, state } = setup([trigger('header'), trigger('a', effects)])
        const s = state()
        s.menuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.editTrigger = triggersOf(db)[1].effect[0] as triggerEffectV2
        s.addElse = true
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
        ])
    })

    // 원본 4129행: 고른 자리가 0 이 아니어도 같은 대입이 그 자리를 덮어쓴다.
    // endIndentIndex 가 -1 이면 splice 가 0·1번에 넣고, 대입이 1번(v2EndIndent)을 editTrigger 로 바꾼다.
    it('기존 v2If 편집: 고른 자리가 0 이 아니고 v2EndIndent 가 없으면 원본처럼 그 자리를 덮어쓴다', async () => {
        const effects: triggerEffectV2[] = [
            { type: 'v2Comment', value: 'before', indent: 0 },
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
        ]
        const { run, db, state } = setup([trigger('header'), trigger('a', effects)])
        const s = state()
        s.menuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 1
        s.editTrigger = triggersOf(db)[1].effect[1] as triggerEffectV2
        s.addElse = true
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2Else', indent: 0 },
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2Comment', value: 'before', indent: 0 },
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
        ])
    })

    it('기존 일반 이펙트 편집: Save 는 DB 객체를 그대로 두고 목록으로 돌아간다', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'orig', indent: 0 }])])
        const s = state()
        s.menuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.editTrigger = triggersOf(db)[1].effect[0] as triggerEffectV2
        await run(TRIGGER_V2_LIST_ACTION.setEditField, { locator: LOCATOR, type: 'v2Comment', field: 'value' }, 'changed')
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([{ type: 'v2Comment', value: 'changed', indent: 0 }])
        expect(s.menuMode).toBe(0)
    })

    it('편집기 모드가 아니면 무시한다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 0
        s.selectedIndex = 1
        s.selectedEffectIndex = -1
        s.editTrigger = { type: 'v2Comment', value: 'x', indent: 0 }
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([])
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })
})

describe('deleteEditedEffect (원본 4142-4152)', () => {
    it('이펙트를 지우고 선택을 풀고 목록으로 돌아간다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a', [
            { type: 'v2Comment', value: 'x', indent: 0 },
            { type: 'v2Comment', value: 'y', indent: 0 },
        ])])
        const s = state()
        s.menuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        await run(TRIGGER_V2_LIST_ACTION.deleteEditedEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toEqual([{ type: 'v2Comment', value: 'y', indent: 0 }])
        expect(s.selectedEffectIndex).toBe(-1)
        expect(s.selectedEffectIndexSaved).toBe(-1)
        expect(s.menuMode).toBe(0)
        expect(seen).toContain('DBState.characters')
    })

    it('mode 3 이 아니면 무시한다', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.menuMode = 2
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        await run(TRIGGER_V2_LIST_ACTION.deleteEditedEffect, { locator: LOCATOR })
        expect(triggersOf(db)[1].effect).toHaveLength(1)
    })
})

// 원본 $effect 365-420: menuMode 가 바뀔 때의 공통 처리(다중 선택 풀기·선택 복원).
describe('menuMode $effect 365-420 (편집기 전환)', () => {
    it('editEffect: mode 0 을 떠나면 트리거 다중 선택을 푼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.selectedTriggerIndices = [1]
        s.lastSelectedTriggerIndex = 1
        s.menuMode = 0
        s.previousMenuMode = 0
        await run(TRIGGER_V2_LIST_ACTION.editEffect, { locator: LOCATOR })
        expect(s.menuMode).toBe(3)
        expect(s.selectedTriggerIndices).toEqual([])
        expect(s.lastSelectedTriggerIndex).toBe(-1)
        expect(s.previousMenuMode).toBe(3)
    })

    it('selectEffectType: mode 1 에서 2 로 가면 previousMenuMode 만 따라간다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        s.previousMenuMode = 1
        s.selectedIndex = 1
        s.selectedTriggerIndices = [1]
        s.lastSelectedTriggerIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.selectEffectType, { locator: LOCATOR, type: 'v2SetVar' })
        expect(s.menuMode).toBe(2)
        expect(s.previousMenuMode).toBe(2)
        // 원본은 mode 1 에서 2 로 갈 때 clearTriggerSelection 을 부르지 않는다.
        expect(s.selectedTriggerIndices).toEqual([1])
    })

    it('backFromEditor: mode 3 에서 0 으로 돌아오면 고른 트리거·이펙트를 복원한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.menuMode = 3
        s.previousMenuMode = 3
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.selectedTriggerIndex = 1
        s.selectedEffectIndexSaved = 0
        s.addElse = true
        await run(TRIGGER_V2_LIST_ACTION.backFromEditor, { locator: LOCATOR })
        expect(s.menuMode).toBe(0)
        expect(s.selectedIndex).toBe(1)
        expect(s.selectedEffectIndex).toBe(0)
        expect(s.addElse).toBe(false)
        expect(s.previousMenuMode).toBe(0)
    })

    it('backFromEditor: mode 2 에서 1 로 가면 previousMenuMode 만 따라간다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 2
        s.previousMenuMode = 2
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        await run(TRIGGER_V2_LIST_ACTION.backFromEditor, { locator: LOCATOR })
        expect(s.menuMode).toBe(1)
        expect(s.previousMenuMode).toBe(1)
    })

    it('editEffect → saveEffect: 돌아온 뒤에도 다중 선택(bg-selected)이 남지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.selectedTriggerIndices = [1]
        s.lastSelectedTriggerIndex = 1
        s.menuMode = 0
        s.previousMenuMode = 0
        await run(TRIGGER_V2_LIST_ACTION.editEffect, { locator: LOCATOR })
        expect(s.selectedTriggerIndices).toEqual([])
        await run(TRIGGER_V2_LIST_ACTION.saveEffect, { locator: LOCATOR })
        expect(s.menuMode).toBe(0)
        expect(s.selectedTriggerIndices).toEqual([])
        expect(s.selectedIndex).toBe(1)
        expect(s.selectedEffectIndex).toBe(0)
        expect(s.previousMenuMode).toBe(0)
    })

    it('editEffect → deleteEditedEffect: 돌아온 뒤에도 다중 선택(bg-selected)이 남지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [
            { type: 'v2Comment', value: 'x', indent: 0 },
            { type: 'v2Comment', value: 'y', indent: 0 },
        ])])
        const s = state()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        s.selectedTriggerIndices = [1]
        s.lastSelectedTriggerIndex = 1
        s.menuMode = 0
        s.previousMenuMode = 0
        await run(TRIGGER_V2_LIST_ACTION.editEffect, { locator: LOCATOR })
        expect(s.selectedTriggerIndices).toEqual([])
        await run(TRIGGER_V2_LIST_ACTION.deleteEditedEffect, { locator: LOCATOR })
        expect(s.menuMode).toBe(0)
        expect(s.selectedTriggerIndices).toEqual([])
        expect(s.selectedIndex).toBe(1)
        expect(s.previousMenuMode).toBe(0)
    })
})

describe('exportTriggers (원본 2618-2633)', () => {
    it('첫 트리거를 빼고 JSON.stringify(value.slice(1), null, 2) 를 UTF-8 로 내려 준다', async () => {
        const triggers = [trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])]
        const { run, downloads, t } = setup(triggers)
        await run(TRIGGER_V2_LIST_ACTION.exportTriggers, { locator: LOCATOR })
        expect(downloads).toHaveLength(1)
        expect(downloads[0].name).toBe(`triggers-${t.session.lastUsed()}.json`)
        expect(new TextDecoder().decode(downloads[0].data)).toBe(JSON.stringify(triggers.slice(1), null, 2))
    })
})

describe('importTriggers (원본 499-536)', () => {
    it('맞는 파일을 고르면 트리거를 끝에 더하고 알린다', async () => {
        const { run, db, picked, seen } = setup([trigger('header'), trigger('a')])
        picked.push({ name: 'x.json', data: new TextEncoder().encode(JSON.stringify([trigger('imported')])) })
        await run(TRIGGER_V2_LIST_ACTION.importTriggers, { locator: LOCATOR })
        expect(triggersOf(db)).toHaveLength(3)
        expect(triggersOf(db)[2].comment).toBe('imported')
        expect(seen).toContain('DBState.characters')
    })

    it('JSON 이 깨졌으면 기록만 하고 알리지 않는다', async () => {
        const { run, db, picked, seen, t } = setup([trigger('header'), trigger('a')])
        picked.push({ name: 'x.json', data: new TextEncoder().encode('{not json') })
        await run(TRIGGER_V2_LIST_ACTION.importTriggers, { locator: LOCATOR })
        expect(triggersOf(db)).toHaveLength(2)
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
        expect(t.logger.errors.length).toBeGreaterThan(0)
    })

    it('모양이 틀린 트리거가 있으면 아무것도 더하지 않는다', async () => {
        const { run, db, picked, seen } = setup([trigger('header'), trigger('a')])
        picked.push({ name: 'x.json', data: new TextEncoder().encode(JSON.stringify([{ comment: 'x' }])) })
        await run(TRIGGER_V2_LIST_ACTION.importTriggers, { locator: LOCATOR })
        expect(triggersOf(db)).toHaveLength(2)
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })

    it('파일 고르기를 취소하면 아무것도 하지 않는다', async () => {
        const { run, db, seen } = setup([trigger('header'), trigger('a')])
        await run(TRIGGER_V2_LIST_ACTION.importTriggers, { locator: LOCATOR })
        expect(triggersOf(db)).toHaveLength(2)
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })
})

// ---- Wave 5: 끌기·스크롤·안내선 ----
// 기대값은 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 같은 핸들러에서 구했다.

function elementMeasure(rect: { top: number, bottom: number, height: number, width?: number, left?: number, right?: number, scrollTop?: number }): Record<string, number> {
    const width = rect.width ?? 100
    const left = rect.left ?? 0
    const right = rect.right ?? left + width
    return {
        clientWidth: width,
        clientHeight: rect.height,
        scrollWidth: width,
        scrollHeight: rect.height,
        scrollTop: rect.scrollTop ?? 0,
        scrollLeft: 0,
        offsetWidth: width,
        offsetHeight: rect.height,
        offsetTop: rect.top,
        offsetLeft: left,
        left,
        top: rect.top,
        right,
        bottom: rect.bottom,
        width,
        height: rect.height,
    }
}

function dragOverInput(types: string[], clientY: number, rect: { top: number, height: number }) {
    return {
        value: null,
        fields: { dataTransferTypes: types, clientY },
        measures: { self: elementMeasure({ top: rect.top, bottom: rect.top + rect.height, height: rect.height }) },
    }
}

function dragLeaveInput(clientX: number, clientY: number, rect: { left: number, right: number, top: number, bottom: number }) {
    return {
        value: null,
        fields: { clientX, clientY },
        measures: { self: elementMeasure({ top: rect.top, bottom: rect.bottom, height: rect.bottom - rect.top, left: rect.left, right: rect.right }) },
    }
}

function scrollInput(scrollTop: number) {
    return { value: null, measures: { self: elementMeasure({ top: 0, bottom: 100, height: 100, scrollTop }) } }
}

function guideInput(container: { top: number, scrollTop: number }, rects: Record<number, { top: number, bottom: number, height: number, width?: number }>) {
    const measures: Record<string, unknown> = {
        self: elementMeasure({ top: container.top, bottom: container.top + 100, height: 100, scrollTop: container.scrollTop }),
    }
    for (const [index, rect] of Object.entries(rects)) {
        measures[effectMeasureTarget(Number(index))] = elementMeasure(rect)
    }
    return { value: null, measures }
}

describe('끌기 시작·끝 (원본 2513-2539, 2832-2854)', () => {
    it('트리거 끌기 시작은 isDragging 을 켜고 끝은 끄고 dragOverIndex 를 푼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.dragOverIndex = 2
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragStart, { locator: LOCATOR })
        expect(s.isDragging).toBe(true)
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragEnd, { locator: LOCATOR })
        expect(s.isDragging).toBe(false)
        expect(s.dragOverIndex).toBe(-1)
    })

    it('이펙트 끌기 시작은 isEffectDragging 을 켜고 끝은 끄고 effectDragOverIndex 를 푼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.effectDragOverIndex = 2
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDragStart, { locator: LOCATOR })
        expect(s.isEffectDragging).toBe(true)
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDragEnd, { locator: LOCATOR })
        expect(s.isEffectDragging).toBe(false)
        expect(s.effectDragOverIndex).toBe(-1)
    })
})

describe('트리거 위 끌기·벗어남 (원본 2469-2480, 2540-2565, 2592-2597)', () => {
    it('위쪽 절반이면 그 순번, 아래쪽 절반이면 다음 순번', async () => {
        const { run, state } = setup([trigger('header'), trigger('a'), trigger('b')])
        const s = state()
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragOver, { locator: LOCATOR, index: 1 }, dragOverInput([RISU_TRIGGER_DRAG_TYPE], 4, { top: 0, height: 10 }))
        expect(s.dragOverIndex).toBe(1)
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragOver, { locator: LOCATOR, index: 1 }, dragOverInput([RISU_TRIGGER_DRAG_TYPE], 6, { top: 0, height: 10 }))
        expect(s.dragOverIndex).toBe(2)
    })

    it('맨 아래 빈 줄(index === value.length)은 value.length 로 둔다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a'), trigger('b')])
        const s = state()
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragOver, { locator: LOCATOR, index: 3 }, dragOverInput([RISU_TRIGGER_DRAG_TYPE], 4, { top: 0, height: 10 }))
        expect(s.dragOverIndex).toBe(3)
    })

    it('트리거 끌기가 아니면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.dragOverIndex = 5
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragOver, { locator: LOCATOR, index: 1 }, dragOverInput(['Files'], 4, { top: 0, height: 10 }))
        expect(s.dragOverIndex).toBe(5)
    })

    it('모바일이면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.isMobileScreen = true
        s.dragOverIndex = 5
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragOver, { locator: LOCATOR, index: 1 }, dragOverInput([RISU_TRIGGER_DRAG_TYPE], 4, { top: 0, height: 10 }))
        expect(s.dragOverIndex).toBe(5)
    })

    it('범위 밖 순번은 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.dragOverIndex = 5
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragOver, { locator: LOCATOR, index: 9 }, dragOverInput([RISU_TRIGGER_DRAG_TYPE], 4, { top: 0, height: 10 }))
        expect(s.dragOverIndex).toBe(5)
    })

    it('바깥으로 나가면 dragOverIndex 를 풀고, 안이면 그대로 둔다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.dragOverIndex = 2
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragLeave, { locator: LOCATOR }, dragLeaveInput(50, 50, { left: 0, right: 100, top: 0, bottom: 100 }))
        expect(s.dragOverIndex).toBe(2)
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDragLeave, { locator: LOCATOR }, dragLeaveInput(200, 200, { left: 0, right: 100, top: 0, bottom: 100 }))
        expect(s.dragOverIndex).toBe(-1)
    })
})

describe('이펙트 위 끌기·벗어남 (원본 2701-2713, 2766-2791)', () => {
    it('끌고 있지 않으면 무시한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        s.effectDragOverIndex = 5
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDragOver, { locator: LOCATOR, index: 0 }, dragOverInput([RISU_EFFECT_DRAG_TYPE], 4, { top: 0, height: 10 }))
        expect(s.effectDragOverIndex).toBe(5)
    })

    it('위·아래 절반으로 effectDragOverIndex 를 정한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }, { type: 'v2Comment', value: 'y', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        s.isEffectDragging = true
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDragOver, { locator: LOCATOR, index: 0 }, dragOverInput([RISU_EFFECT_DRAG_TYPE], 4, { top: 0, height: 10 }))
        expect(s.effectDragOverIndex).toBe(0)
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDragOver, { locator: LOCATOR, index: 0 }, dragOverInput([RISU_EFFECT_DRAG_TYPE], 6, { top: 0, height: 10 }))
        expect(s.effectDragOverIndex).toBe(1)
    })

    it('바깥으로 나가면 effectDragOverIndex 를 푼다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        s.isEffectDragging = true
        s.effectDragOverIndex = 2
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDragLeave, { locator: LOCATOR }, dragLeaveInput(200, 200, { left: 0, right: 100, top: 0, bottom: 100 }))
        expect(s.effectDragOverIndex).toBe(-1)
    })
})

describe('놓기 (원본 2494-2499, 2566-2571, 2598-2603, 2792-2797, 2873-2878)', () => {
    const dropInput = (types: string[], dragData: string | null) => ({ value: null, fields: { dataTransferTypes: types, dragData } })

    it('트리거 하나를 옮기고 dragOverIndex 를 푼다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a'), trigger('b'), trigger('c')])
        const s = state()
        s.dragOverIndex = 2
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDrop, { locator: LOCATOR, targetIndex: 3 }, dropInput([RISU_TRIGGER_DRAG_TYPE], '1'))
        expect(triggersOf(db).map((t) => t.comment)).toEqual(['header', 'b', 'a', 'c'])
        expect(s.dragOverIndex).toBe(-1)
        expect(seen).toContain('DBState.characters')
    })

    it('여러 트리거를 옮긴다', async () => {
        const { run, db, state } = setup([trigger('header'), trigger('a'), trigger('b'), trigger('c')])
        const s = state()
        s.selectedTriggerIndices = [1, 2]
        s.selectedIndex = 2
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDrop, { locator: LOCATOR, targetIndex: 4 }, dropInput([RISU_TRIGGER_DRAG_TYPE], '1'))
        expect(triggersOf(db).map((t) => t.comment)).toEqual(['header', 'c', 'a', 'b'])
    })

    it('블록 이펙트를 옮기고 effectDragOverIndex 를 푼다', async () => {
        const effects: triggerEffectV2[] = [
            { type: 'v2Comment', value: 'after', indent: 0 },
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2Comment', value: 'in', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
        ]
        const { run, db, state, seen } = setup([trigger('header'), trigger('a', effects)])
        const s = state()
        s.selectedIndex = 1
        s.isEffectDragging = true
        s.effectDragOverIndex = 2
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDrop, { locator: LOCATOR, targetIndex: 0 }, dropInput([RISU_EFFECT_DRAG_TYPE], '1'))
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2Comment', value: 'in', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Comment', value: 'after', indent: 0 },
        ])
        expect(s.effectDragOverIndex).toBe(-1)
        expect(seen).toContain('DBState.characters')
    })

    it('보통 이펙트를 블록 안으로 옮기면 indent 를 그 자리에 맞춘다', async () => {
        const effects: triggerEffectV2[] = [
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2Comment', value: 'in', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Comment', value: 'after', indent: 0 },
        ]
        const { run, db, state } = setup([trigger('header'), trigger('a', effects)])
        const s = state()
        s.selectedIndex = 1
        s.isEffectDragging = true
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDrop, { locator: LOCATOR, targetIndex: 1 }, dropInput([RISU_EFFECT_DRAG_TYPE], '3'))
        expect(triggersOf(db)[1].effect).toEqual([
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2Comment', value: 'after', indent: 1 },
            { type: 'v2Comment', value: 'in', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
        ])
    })

    it('잘못된 끌기 종류·순번·같은 자리·범위 밖은 DB 를 바꾸지 않는다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a'), trigger('b')])
        const s = state()
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDrop, { locator: LOCATOR, targetIndex: 2 }, dropInput(['Files'], '1'))
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDrop, { locator: LOCATOR, targetIndex: 2 }, dropInput([RISU_TRIGGER_DRAG_TYPE], '0'))
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDrop, { locator: LOCATOR, targetIndex: 1 }, dropInput([RISU_TRIGGER_DRAG_TYPE], '1'))
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerDrop, { locator: LOCATOR, targetIndex: 99 }, dropInput([RISU_TRIGGER_DRAG_TYPE], '1'))
        expect(triggersOf(db).map((t) => t.comment)).toEqual(['header', 'a', 'b'])
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })

    it('이펙트 끌기가 아니거나 끌고 있지 않으면 DB 를 바꾸지 않는다', async () => {
        const { run, db, state, seen } = setup([trigger('header'), trigger('a', [{ type: 'v2Comment', value: 'x', indent: 0 }, { type: 'v2Comment', value: 'y', indent: 0 }])])
        const s = state()
        s.selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDrop, { locator: LOCATOR, targetIndex: 0 }, dropInput([RISU_EFFECT_DRAG_TYPE], '1'))
        s.isEffectDragging = true
        await run(TRIGGER_V2_LIST_ACTION.handleEffectDrop, { locator: LOCATOR, targetIndex: 0 }, dropInput(['Files'], '1'))
        expect(triggersOf(db)[1].effect).toEqual([{ type: 'v2Comment', value: 'x', indent: 0 }, { type: 'v2Comment', value: 'y', indent: 0 }])
        expect(seen.filter((name) => name.startsWith('DBState'))).toEqual([])
    })
})

describe('스크롤 위치 기억 (원본 261-291)', () => {
    it('mode 0 이면 mode0ScrollPosition 에 기억한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 0
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerScroll, { locator: LOCATOR }, scrollInput(120))
        await run(TRIGGER_V2_LIST_ACTION.handleMenu0Scroll, { locator: LOCATOR }, scrollInput(80))
        expect(s.scrollManager.mode0ScrollPosition).toEqual({ menu0: 80, trigger: 120 })
    })

    it('다른 모드면 그 모드의 자리에 기억한다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a')])
        const s = state()
        s.menuMode = 1
        await run(TRIGGER_V2_LIST_ACTION.handleTriggerScroll, { locator: LOCATOR }, scrollInput(200))
        await run(TRIGGER_V2_LIST_ACTION.handleMenu0Scroll, { locator: LOCATOR }, scrollInput(50))
        expect(s.scrollManager.otherModeScrollPositions.get(1)).toEqual({ menu0: 50, trigger: 200 })
        expect(s.scrollManager.mode0ScrollPosition).toEqual({ menu0: 0, trigger: 0 })
    })
})

describe('안내선 계산 (원본 2714-2744)', () => {
    const blockEffects: triggerEffectV2[] = [
        { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
        { type: 'v2Comment', value: 'in', indent: 1 },
        { type: 'v2EndIndent', indent: 1 },
    ]

    it('블록 머리와 끝의 잰 값으로 안내선 항목을 만든다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', blockEffects)])
        const s = state()
        s.selectedIndex = 1
        const before = s.guideLineKey
        await run(TRIGGER_V2_LIST_ACTION.updateGuideLines, { locator: LOCATOR }, guideInput({ top: 100, scrollTop: 20 }, {
            0: { top: 110, bottom: 130, height: 20 },
            2: { top: 150, bottom: 170, height: 20 },
        }))
        expect(s.guideLines).toEqual([{ indent: 0, startTop: 50, endTop: 80 }])
        expect(s.guideLineKey).toBe(before + 1)
    })

    it('크기가 0 이거나 끝이 위에 있으면 넣지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', blockEffects)])
        const s = state()
        s.selectedIndex = 1
        await run(TRIGGER_V2_LIST_ACTION.updateGuideLines, { locator: LOCATOR }, guideInput({ top: 100, scrollTop: 0 }, {
            0: { top: 110, bottom: 130, height: 20, width: 0 },
            2: { top: 150, bottom: 170, height: 20 },
        }))
        expect(s.guideLines).toEqual([])
        await run(TRIGGER_V2_LIST_ACTION.updateGuideLines, { locator: LOCATOR }, guideInput({ top: 100, scrollTop: 0 }, {
            0: { top: 110, bottom: 130, height: 20 },
            2: { top: 100, bottom: 120, height: 20 },
        }))
        expect(s.guideLines).toEqual([])
    })

    it('mode 0 이 아니면 계산하지 않는다', async () => {
        const { run, state } = setup([trigger('header'), trigger('a', blockEffects)])
        const s = state()
        s.selectedIndex = 1
        s.menuMode = 1
        s.guideLines = [{ indent: 9, startTop: 1, endTop: 2 }]
        await run(TRIGGER_V2_LIST_ACTION.updateGuideLines, { locator: LOCATOR }, guideInput({ top: 100, scrollTop: 0 }, {
            0: { top: 110, bottom: 130, height: 20 },
            2: { top: 150, bottom: 170, height: 20 },
        }))
        expect(s.guideLines).toEqual([{ indent: 9, startTop: 1, endTop: 2 }])
    })
})

describe('잘못된 측정값·입력 거절', () => {
    it('안내선: 측정값이 없거나 컨테이너가 없으면 거절한다', async () => {
        const { registry, t } = setup([trigger('header'), trigger('a')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.updateGuideLines, { locator: LOCATOR }, null)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.updateGuideLines, { locator: LOCATOR }, { value: null, measures: {} })).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })

    it('안내선: 측정값이 숫자가 아니면 거절한다', async () => {
        const { registry, t } = setup([trigger('header'), trigger('a')])
        const bad = { value: null, measures: { self: { top: 'x' } } }
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.updateGuideLines, { locator: LOCATOR }, bad)).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })

    it('끌기: clientY 나 self 측정값이 없으면 거절한다', async () => {
        const { registry, t } = setup([trigger('header'), trigger('a')])
        const args = { locator: LOCATOR, index: 1 }
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.handleTriggerDragOver, args, { value: null, fields: { dataTransferTypes: [RISU_TRIGGER_DRAG_TYPE] } })).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.handleTriggerDragOver, args, { value: null, fields: { dataTransferTypes: [RISU_TRIGGER_DRAG_TYPE], clientY: 4 }, measures: {} })).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })

    it('스크롤: self 측정값이 없으면 거절한다', async () => {
        const { registry, t } = setup([trigger('header'), trigger('a')])
        expect(registry.start(t.session, TRIGGER_V2_LIST_ACTION.handleTriggerScroll, { locator: LOCATOR }, { value: null, measures: {} })).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})

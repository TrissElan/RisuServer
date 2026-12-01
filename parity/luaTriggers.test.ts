// Lua 트리거 교차 확인: 원본 scriptings.ts 의 runLuaEditTrigger, runLuaInteractionTrigger 를 실제로 실행해 이 프로젝트와 비교한다.
// 두 함수는 chat 을 넘기지 않으므로 선택된 캐릭터의 현재 채팅과 scriptstate 의 변화를 db.characters 로 비교한다.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseOutcome, LuaCase, LuaStep } from './fixtures/luaCases'
import { CASE_STEP_MS, FIXED_NOW, luaTrigger } from './fixtures/luaCases'
import { expectSame } from './helpers/compare'
import { parityIds } from './helpers/ids'
import { prepareOriginalLua, runOriginal } from './helpers/luaOriginal'
import { createProjectLua, runProject } from './helpers/luaProject'

let runtime: Awaited<ReturnType<typeof createProjectLua>>
let counter = 0

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(FIXED_NOW)
  await prepareOriginalLua()
  runtime = await createProjectLua()
})

afterAll(() => {
  vi.useRealTimers()
})

beforeEach(() => {
  parityIds.reset()
})

function check(c: LuaCase, verify?: (o: CaseOutcome) => void) {
  it(c.name, async () => {
    counter += 1
    const t = FIXED_NOW + counter * CASE_STEP_MS
    parityIds.reset()
    const o = await runOriginal(c, t)
    parityIds.reset()
    const p = await runProject(runtime, c, t)
    expectSame(o, p, c.name)
    verify?.(o)
  })
}

const edit = (name: string, charCode: string[], step: Partial<LuaStep>, rest: Partial<LuaCase> = {}): LuaCase => ({
  name,
  steps: [{ fn: 'edit', ...step }],
  charCode,
  ...rest,
})
const button = (name: string, rest: Partial<LuaCase>, step: Partial<LuaStep> = {}): LuaCase => ({ name, steps: [{ fn: 'button', triggerKey: 'k1', ...step }], ...rest })
const form = (name: string, rest: Partial<LuaCase>, step: Partial<LuaStep> = {}): LuaCase => ({ name, steps: [{ fn: 'form', triggerKey: 'k1', ...step }], ...rest })

const append = (mode: string, text: string) => `listenEdit('${mode}', function(id, v, meta) return v .. '${text}' end)`
// 낮은 수준 권한이 있는지 알아보는 코드
const lowProbe = (fn: string) => `${fn} = async(function(id, data) local v = simpleLLM(id, 'hi'):await() return v and v.result or 'denied' end)`

describe('runLuaEditTrigger', () => {
  check(edit('edit-editinput-lowercase', [append('editInput', '+1')], { editMode: 'editinput', content: 'a' }), (o) => expect(o.steps[0].value).toBe('a+1'))
  check(edit('edit-editoutput-lowercase', [append('editOutput', '+2')], { editMode: 'editoutput', content: 'b' }), (o) => expect(o.steps[0].value).toBe('b+2'))
  check(edit('edit-editdisplay-lowercase', [append('editDisplay', '+3')], { editMode: 'editdisplay', content: 'c' }), (o) => expect(o.steps[0].value).toBe('c+3'))
  check(edit('edit-exact-names', [append('editInput', '+i')], { editMode: 'editInput', content: 'd' }), (o) => expect(o.steps[0].value).toBe('d+i'))
  check(
    edit('edit-editprocess-unchanged', [`setChatVar('x','ran','1')\nlistenEdit('editInput', function(id, v) setChatVar(id,'ran','yes') return 'changed' end)`], { editMode: 'editprocess', content: 'p' }),
    (o) => {
      expect(o.steps[0].value).toBe('p')
      expect(JSON.stringify(o.characters[0].chats[0].scriptstate)).not.toContain('ran')
    },
  )
  check(edit('edit-editRequest-array', [`listenEdit('editRequest', function(id, v, meta) v[1].content = v[1].content .. meta.tag return v end)`], { editMode: 'editRequest', content: [{ role: 'user', content: 'q' }], meta: { tag: '#' } }), (o) => expect(o.steps[0].value[0].content).toBe('q#'))
  check(edit('edit-unknown-mode-name', [`function whatever(id) return 'x' end`], { editMode: 'whatever', content: 'e' }))
  check(
    edit('edit-chain-two-triggers', [append('editInput', '1'), append('editInput', '2')], { editMode: 'editInput', content: 'a' }),
    (o) => expect(o.steps[0].value).toBe('a12'),
  )
  check(
    edit('edit-chain-three-triggers-same-engine-slot', [append('editInput', '1'), `x = 1`, append('editInput', '3')], { editMode: 'editInput', content: 'a' }),
    (o) => expect(o.steps[0].value).toBe('a13'),
  )
  check(
    edit('edit-char-lowLevel-reset-to-false', [`function onStart(id) return 1 end`], { editMode: 'editInput', content: 'a' }, { charTriggerLowLevel: true }),
    (o) => {
      expect(o.characters[0].triggerscript[0].lowLevelAccess).toBe(false)
      expect(o.steps[0].value).toBe('a')
    },
  )
  check(
    edit('edit-char-lowLevel-reset-even-for-editprocess-skip', [`x = 1`], { editMode: 'editprocess', content: 'a' }, { charTriggerLowLevel: true }),
    (o) => expect(o.characters[0].triggerscript[0].lowLevelAccess).toBe(true),
  )
  check(
    edit('edit-lowlevel-denied-in-edit', [`listenEdit('editInput', function(id, v) local r = simpleLLM(id,'x') return v .. '|' .. type(r) end)`], { editMode: 'editInput', content: 'a' }, { charTriggerLowLevel: true, charLowLevel: true }),
    (o) => expect(o.calls.some((c) => c[0] === 'requestChatData')).toBe(false),
  )
  check(
    edit('edit-group-uses-module-triggers-only', [append('editInput', '+char')], { editMode: 'editInput', content: 'g' }, {
      sel: 2,
      modules: [{ code: append('editInput', '+mod'), lowLevel: false }],
    }),
    (o) => expect(o.steps[0].value).toBe('g+mod'),
  )
  check(
    edit('edit-group-no-modules', [append('editInput', '+char')], { editMode: 'editInput', content: 'g' }, { sel: 2 }),
    (o) => expect(o.steps[0].value).toBe('g'),
  )
  check(
    edit('edit-module-trigger-after-char', [append('editInput', '+char')], { editMode: 'editInput', content: 'm' }, {
      modules: [{ code: append('editInput', '+mod'), lowLevel: true }],
    }),
    (o) => expect(o.steps[0].value).toBe('m+char+mod'),
  )
  check(
    edit('edit-module-lowlevel-true-still-denied', [], { editMode: 'editInput', content: 'm' }, {
      modules: [{ code: `listenEdit('editInput', function(id, v) local r = simpleLLM(id,'x') return v .. '|' .. type(r) end)`, lowLevel: true }],
    }),
    (o) => expect(o.calls.some((c) => c[0] === 'requestChatData')).toBe(false),
  )
  check(
    edit('edit-module-nonlua-skipped', [append('editInput', '+char')], { editMode: 'editInput', content: 'n' }, {
      modules: [{ nonLua: true, lowLevel: false }, { code: append('editInput', '+mod2'), lowLevel: false }],
    }),
    (o) => expect(o.steps[0].value).toBe('n+char+mod2'),
  )
  check(
    edit('edit-char-nonlua-and-empty-effect-skipped', [append('editInput', '+char')], { editMode: 'editInput', content: 'n' }, {
      setup: (db) => {
        db.characters[0].triggerscript.unshift({ comment: '', type: 'manual', conditions: [], effect: [{ type: 'systemprompt', location: 'start', value: 'x' }] })
        db.characters[0].triggerscript.push({ comment: '', type: 'manual', conditions: [], effect: [] })
      },
    }),
    (o) => expect(o.steps[0].value).toBe('n+char'),
  )
  check(
    edit('edit-syntax-error-returns-content', [append('editInput', '+ok'), `function (`], { editMode: 'editInput', content: 'orig' }),
    (o) => expect(o.steps[0].value).toBe('orig'),
  )
  check(
    edit('edit-top-level-error-returns-content', [`error('boom')`], { editMode: 'editInput', content: 'orig' }),
    (o) => expect(o.steps[0].value).toBe('orig'),
  )
  check(
    edit('edit-array-error-returns-content', [`error('boom')`], { editMode: 'editRequest', content: [{ role: 'user', content: 'keep' }] }),
    (o) => expect(o.steps[0].value).toEqual([{ role: 'user', content: 'keep' }]),
  )
  check(
    edit('edit-listener-error-keeps-data', [`listenEdit('editInput', function(id, v) error('bad') end)`], { editMode: 'editInput', content: 'keep' }),
    (o) => expect(o.steps[0].value).toBe('keep'),
  )
  check(
    edit('edit-listener-returns-nil-keeps-data', [`listenEdit('editInput', function(id, v) return nil end)`], { editMode: 'editInput', content: 'keep' }),
    (o) => expect(o.steps[0].value).toBe('keep'),
  )
  check(
    edit('edit-display-nonstring-ignored', [`listenEdit('editDisplay', function(id, v) return 5 end)`], { editMode: 'editDisplay', content: 'show' }),
    (o) => expect(o.steps[0].value).toBe('show'),
  )
  check(
    edit('edit-no-triggers', [], { editMode: 'editInput', content: 'plain' }),
    (o) => expect(o.steps[0].value).toBe('plain'),
  )
  check(
    edit('edit-meta-passed', [`listenEdit('editInput', function(id, v, meta) return v .. meta.a .. meta.b end)`], { editMode: 'editInput', content: 'v', meta: { a: 'A', b: 'B' } }),
    (o) => expect(o.steps[0].value).toBe('vAB'),
  )
  check(
    edit('edit-no-meta', [`listenEdit('editInput', function(id, v, meta) return v .. type(meta) end)`], { editMode: 'editInput', content: 'v' }),
    (o) => expect(o.steps[0].value).toBe('vtable'),
  )
  check(
    edit('edit-sets-chat-var-and-chat', [`listenEdit('editInput', function(id, v) setChatVar(id,'seen',v) addChat(id,'user','from edit') return v end)`], { editMode: 'editInput', content: 'v' }),
    (o) => expect(o.characters[0].chats[0].message.length).toBe(5),
  )
  check(
    edit('edit-display-key-in-edit-trigger', [`listenEdit('editDisplay', function(id, v) setChatVar(id,'ok','1') stopChat(id) addChat(id,'user','denied') return v .. '!' end)`], { editMode: 'editdisplay', content: 'v' }),
    (o) => {
      expect(o.steps[0].value).toBe('v!')
      // 원본 scriptings.ts:114-119 setChatVar 는 editDisplay 키도 받는다. stopChat(131-135), addChat(234-240)은 Safe 키만 받아 거절된다.
      expect(o.characters[0].chats[0].scriptstate.$ok).toBe('1')
      expect(o.characters[0].chats[0].message.length).toBe(4)
    },
  )
  check(
    {
      name: 'edit-two-calls-same-triggers-engine-reuse',
      charCode: [append('editInput', '+x')],
      steps: [
        { fn: 'edit', editMode: 'editInput', content: 'a' },
        { fn: 'edit', editMode: 'editInput', content: 'b' },
      ],
    },
    (o) => {
      expect(o.steps[0].value).toBe('a+x')
      expect(o.steps[1].value).toBe('b+x')
    },
  )
})

describe('runLuaInteractionTrigger', () => {
  check(button('btn-basic', { charCode: [`function onButtonClick(id, data) return 'btn:' .. data end`] }), (o) => expect(o.steps[0].result.res).toBe('btn:k1'))
  check(
    form('form-basic', { charCode: [`function onFormSubmit(id, data, meta) return 'form:' .. data .. ':' .. meta end`] }, { meta: { a: 1 } }),
    (o) => expect(o.steps[0].result.res).toBe('form:k1:{"a":1}'),
  )
  check(
    form('form-no-meta', { charCode: [`function onFormSubmit(id, data, meta) return 'form:' .. data .. ':' .. meta end`] }),
    (o) => expect(o.steps[0].result.res).toBe('form:k1:{}'),
  )
  check(button('btn-no-triggers', {}), (o) => expect(o.steps[0].hasResult).toBe(false))
  check(
    button('btn-no-handler', { charCode: [`x = 1`] }),
    (o) => {
      expect(o.steps[0].hasResult).toBe(true)
      expect(o.steps[0].result.res).toBeUndefined()
    },
  )
  check(
    button('btn-changes-chat-and-state', { charCode: [`function onButtonClick(id, data) addChat(id,'user',data) setChatVar(id,'clicked',data) return getChatLength(id) end`] }),
    (o) => {
      expect(o.steps[0].result.res).toBe(5)
      expect(o.characters[0].chats[0].scriptstate.$clicked).toBe('k1')
    },
  )
  check(
    button('btn-stopsending-false', { charCode: [`function onButtonClick(id, data) return false end`] }),
    (o) => expect(o.steps[0].result.stopSending).toBe(true),
  )
  check(button('btn-char-lowlevel-true', { charLowLevel: true, charCode: [lowProbe('onButtonClick')] }), (o) => expect(o.steps[0].result.res).toBe('ok:hi'))
  check(button('btn-char-lowlevel-false', { charLowLevel: false, charCode: [lowProbe('onButtonClick')] }), (o) => expect(o.steps[0].result.res).toBe('denied'))
  check(
    button('btn-trigger-own-lowlevel-ignored', { charLowLevel: false, charTriggerLowLevel: true, charCode: [lowProbe('onButtonClick')] }),
    (o) => expect(o.steps[0].result.res).toBe('denied'),
  )
  check(
    button('btn-trigger-own-lowlevel-false-char-true', { charLowLevel: true, charTriggerLowLevel: false, charCode: [lowProbe('onButtonClick')] }),
    (o) => expect(o.steps[0].result.res).toBe('ok:hi'),
  )
  check(
    button('btn-char-lowlevel-undefined', { setup: (db) => { delete db.characters[0].lowLevelAccess }, charCode: [lowProbe('onButtonClick')] }),
    (o) => expect(o.steps[0].result.res).toBe('denied'),
  )
  check(
    button('btn-module-lowlevel-true', { modules: [{ code: lowProbe('onButtonClick'), lowLevel: true }] }),
    (o) => expect(o.steps[0].result.res).toBe('ok:hi'),
  )
  check(
    button('btn-module-lowlevel-false', { charLowLevel: true, modules: [{ code: lowProbe('onButtonClick'), lowLevel: false }] }),
    (o) => expect(o.steps[0].result.res).toBe('denied'),
  )
  check(
    button('btn-char-lowlevel-true-module-false', { charLowLevel: true, charCode: [`function onButtonClick(id, data) return 'char' end`], modules: [{ code: lowProbe('onButtonClick'), lowLevel: false }] }),
    (o) => expect(o.steps[0].result.res).toBe('denied'),
  )
  check(
    button('btn-last-result-is-last-lua-trigger', {
      charCode: [`function onButtonClick(id, data) return 'first' end`, `function onButtonClick(id, data) return 'second' end`],
      modules: [{ code: `function onButtonClick(id, data) return 'module' end`, lowLevel: false }, { nonLua: true, lowLevel: false }],
    }),
    (o) => expect(o.steps[0].result.res).toBe('module'),
  )
  check(
    button('btn-all-triggers-run', {
      charCode: [`function onButtonClick(id, data) addChat(id,'user','A') return 'first' end`, `function onButtonClick(id, data) addChat(id,'user','B') return 'second' end`],
    }),
    (o) => expect(o.characters[0].chats[0].message.length).toBe(6),
  )
  check(
    button('btn-syntax-error-rethrown', { charCode: [`function (`] }),
    (o) => {
      expect(o.steps[0].ok).toBe(false)
      expect(o.steps[0].error).toContain('expected near')
    },
  )
  check(
    button('btn-top-level-error-rethrown', { charCode: [`error('top')`] }),
    (o) => {
      expect(o.steps[0].ok).toBe(false)
      expect(o.steps[0].error).toContain('top')
    },
  )
  check(
    button('btn-error-in-handler-caught', { charCode: [`function onButtonClick(id, data) error('inner') end`] }),
    (o) => expect(o.steps[0].result.res).toBeUndefined(),
  )
  check(
    button('btn-error-after-first-trigger-throws-and-keeps-changes', { charCode: [`function onButtonClick(id, data) addChat(id,'user','kept') return 1 end`, `function (`] }),
    (o) => {
      expect(o.steps[0].ok).toBe(false)
      expect(o.characters[0].chats[0].message.length).toBe(5)
    },
  )
  check(
    button('btn-second-character-fixture-lowlevel-true', { sel: 1, charCode: [lowProbe('onButtonClick')] }),
    (o) => expect(o.steps[0].result.res).toBe('ok:hi'),
  )
  check(
    button('btn-second-character-lowlevel-false', { sel: 1, charLowLevel: false, charCode: [lowProbe('onButtonClick')] }),
    (o) => expect(o.steps[0].result.res).toBe('denied'),
  )
  check(
    form('form-module-and-char', {
      charCode: [`function onFormSubmit(id, data, meta) return 'c' end`],
      modules: [{ code: `function onFormSubmit(id, data, meta) return 'm' .. meta end`, lowLevel: false }],
    }, { meta: { z: 1 } }),
    (o) => expect(o.steps[0].result.res).toBe('m{"z":1}'),
  )
  check(
    form('form-lowlevel', { charLowLevel: true, charCode: [lowProbe('onFormSubmit')] }),
    (o) => expect(o.steps[0].result.res).toBe('ok:hi'),
  )
  check(
    {
      name: 'btn-then-form-two-engines',
      charCode: [`function onButtonClick(id, data) return 'b' end\nfunction onFormSubmit(id, data, meta) return 'f' end`],
      steps: [
        { fn: 'button', triggerKey: 'k1' },
        { fn: 'form', triggerKey: 'k2', meta: { q: 1 } },
        { fn: 'button', triggerKey: 'k3' },
      ],
    },
    (o) => {
      expect(o.steps[0].result.res).toBe('b')
      expect(o.steps[1].result.res).toBe('f')
      expect(o.steps[2].result.res).toBe('b')
    },
  )
  check(
    {
      name: 'btn-hidden-trigger-entry-empty-effect',
      charCode: [`function onButtonClick(id, data) return 'ok' end`],
      setup: (db) => {
        db.characters[0].triggerscript.push({ comment: '', type: 'manual', conditions: [], effect: [] })
      },
      steps: [{ fn: 'button', triggerKey: 'k1' }],
    },
    (o) => expect(o.steps[0].result.res).toBe('ok'),
  )
  check(
    button('btn-uses-getVar-of-chat', { charCode: [`function onButtonClick(id, data) return getChatVar(id, 'dv1') .. getChatVar(id, 'seed') end`] }),
    (o) => expect(o.steps[0].result.res).toBe('oneseedvalue'),
  )
})

// 트리거 모양 확인용(이 파일에서 만든 lua 트리거가 원본 형식과 같은지)
describe('트리거 모양', () => {
  it('lua 트리거는 effect[0].type 이 triggerlua 인 manual 트리거다', () => {
    const t = luaTrigger('x')
    expect(t.effect[0]).toEqual({ type: 'triggerlua', code: 'x' })
    expect(t.type).toBe('manual')
  })
})

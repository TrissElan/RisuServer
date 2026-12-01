// 트리거 교차 확인: 원본 runTrigger(reference/src/ts/process/triggers.ts)를 실제로 실행해 이 프로젝트(src/engine/trigger)와 비교한다.
// 바깥 세계(알림창, AI 요청, 이미지 생성, 유사도 검색, 난수)만 가짜다. 가짜 방법은 parity/helpers/triggerOriginal.ts 에 적혀 있다.
import { describe, expect, it } from 'vitest'
import { expectParity } from './helpers/trigger'
import { MSGS, sc, trig, v2, val, vars } from './fixtures/trigger'

const ok = () => ({ type: 'success' as const, result: 'ok' })

describe('흐름', () => {
  it('트리거 없음: null 이고 트리거 id 를 되돌린다 (triggers.ts:1095-1100)', async () => {
    await expectParity(
      { mode: 'start', char: { triggerscript: [] }, triggerIdBefore: 'prev', arg: { triggerId: 'tid' } },
      (o) => {
        expect(o.returnKind).toBe('null')
        expect(o.triggerId).toBe('prev')
      },
    )
  })

  const protoEffects = (): any[] => [
    { type: '__proto__' }, { type: 'constructor' }, { type: 'toString' }, { type: 'hasOwnProperty' }, { type: 'valueOf' },
    { type: 'setvar', operator: '=', var: 'a', value: '1' },
  ]

  it('효과 이름이 Object.prototype 의 이름이어도 건너뛴다 (1346 switch)', async () => {
    await expectParity({ mode: 'manual', char: { triggerscript: [trig(protoEffects())] } }, (o) => {
      expect(o.returnKind).toBe('value')
      expect(vars(o)).toEqual({ $a: '1' })
    })
  })

  it('같은 효과 목록을 display 모드로 돌려도 원본과 같다 (허용 목록 밖이라 건너뜀)', async () => {
    await expectParity({ mode: 'display', char: { triggerscript: [trig(protoEffects(), { type: 'display' })] } }, () => {})
  })

  it('모드로 트리거를 고른다 (1235-1246)', async () => {
    await expectParity(
      {
        mode: 'output',
        char: {
          triggerscript: [
            trig([{ type: 'setvar', operator: '=', var: 'a', value: 'start' }], { type: 'start' }),
            trig([{ type: 'setvar', operator: '=', var: 'a', value: 'output' }], { type: 'output' }),
          ],
        },
        chat: { message: MSGS() },
      },
      (o) => expect(o.value.chat.scriptstate).toEqual({ $a: 'output' }),
    )
  })

  it('manualName 으로 트리거를 고른다 (1239-1243)', async () => {
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'second' },
        char: {
          triggerscript: [
            trig([{ type: 'setvar', operator: '=', var: 'a', value: '1' }], { comment: 'first' }),
            trig([{ type: 'setvar', operator: '=', var: 'a', value: '2' }], { comment: 'second' }),
          ],
        },
      },
      (o) => expect(vars(o)).toEqual({ $a: '2' }),
    )
  })

  it('첫 효과가 triggercode 면 모드와 상관없이 고른다 (1238)', async () => {
    await expectParity(
      {
        mode: 'start',
        char: {
          triggerscript: [
            trig([{ type: 'triggercode', code: 'x' }, { type: 'setvar', operator: '=', var: 'a', value: 'ran' }], { type: 'output' }),
          ],
        },
      },
      (o) => expect(vars(o)).toEqual({ $a: 'ran' }),
    )
  })

  it('캐릭터 lowLevelAccess 가 트리거 것을 덮는다 (1081-1084)', async () => {
    const eff = [{ type: 'runLLM', value: 'hi', inputVar: 'r' }]
    await expectParity(
      sc(eff, { char: { lowLevelAccess: true, triggerscript: [trig(eff, { lowLevelAccess: false })] }, llm: ok }),
      (o) => {
        expect(vars(o)).toEqual({ $r: 'ok' })
        expect(o.calls.length).toBe(1)
      },
    )
    await expectParity(
      sc(eff, { char: { lowLevelAccess: false, triggerscript: [trig(eff, { lowLevelAccess: true })] }, llm: ok }),
      (o) => expect(o.calls.length).toBe(0),
    )
  })

  it('displayMode 는 캐릭터를 복사하지 않아 triggerscript 의 lowLevelAccess 가 DB 에 남는다 (1070)', async () => {
    await expectParity(
      {
        mode: 'start',
        arg: { displayMode: true },
        char: { lowLevelAccess: true, triggerscript: [trig([v2('v2SetVar', { operator: '=', var: 'a', ...val('1') })], { type: 'start', lowLevelAccess: false })] },
      },
      (o) => expect(o.state.char0.triggerscript[0].lowLevelAccess).toBe(true),
    )
  })

  it('모듈 트리거와 모듈의 lowLevelAccess (modules.ts:464-479)', async () => {
    const eff = [{ type: 'runLLM', value: 'hi', inputVar: 'r' }]
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'm' },
        char: { lowLevelAccess: false, triggerscript: [] },
        db: { modules: [{ id: 'mod1', name: 'M1', trigger: [trig(eff, { comment: 'm' })], lowLevelAccess: true }] },
        enabledModules: ['mod1'],
        llm: ok,
      },
      (o) => {
        expect(vars(o)).toEqual({ $r: 'ok' })
        expect(o.calls.length).toBe(1)
      },
    )
    // 모듈에 lowLevelAccess 가 없으면 캐릭터 것과 상관없이 효과가 건너뛰어진다
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'm' },
        char: { lowLevelAccess: true, triggerscript: [] },
        db: { modules: [{ id: 'mod2', name: 'M2', trigger: [trig(eff, { comment: 'm', lowLevelAccess: true })] }] },
        enabledModules: ['mod2'],
        llm: ok,
      },
      (o) => expect(o.calls.length).toBe(0),
    )
  })

  it('defaultVariables 와 templateDefaultVariables (1085-1086)', async () => {
    await expectParity(
      sc(
        [
          { type: 'setvar', operator: '+=', var: 'a', value: '1' },
          { type: 'setvar', operator: '+=', var: 'b', value: '1' },
          { type: 'setvar', operator: '=', var: 'c', value: '{{getvar::d}}' },
        ],
        { char: { defaultVariables: 'a=10\nb=20' }, db: { templateDefaultVariables: 'b=99\nd=dd' } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $a: '11', $b: '21', $c: 'dd' }),
    )
  })

  it('triggerId: start 는 되돌리고 manual 은 되돌리지 않는다 (1089-1093, 2828-2830)', async () => {
    const eff = [{ type: 'setvar', operator: '=', var: 'a', value: '{{trigger_id}}' }]
    await expectParity(
      { mode: 'start', char: { triggerscript: [trig(eff, { type: 'start' })] }, triggerIdBefore: 'prev', arg: { triggerId: 'tid' } },
      (o) => {
        expect(o.value.chat.scriptstate.$a).toBe('tid')
        expect(o.triggerId).toBe('prev')
      },
    )
    await expectParity(sc(eff, { triggerIdBefore: 'prev', arg: { manualName: 't', triggerId: 'tid' } }), (o) => {
      expect(vars(o).$a).toBe('tid')
      expect(o.triggerId).toBe('tid')
    })
  })

  it('중첩 runtrigger 뒤 트리거 id', async () => {
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'outer', triggerId: 'tid' },
        triggerIdBefore: 'prev',
        char: {
          triggerscript: [
            trig([{ type: 'runtrigger', value: 'inner' }, { type: 'setvar', operator: '=', var: 'a', value: '{{trigger_id}}' }], { comment: 'outer' }),
            trig([{ type: 'setvar', operator: '=', var: 'b', value: '{{trigger_id}}' }], { comment: 'inner' }),
          ],
        },
      },
      (o) => expect(o.returnKind).toBe('value'),
    )
  })

  it('display 모드 허용 목록 (1023-1027)', async () => {
    await expectParity(
      {
        mode: 'display',
        arg: { displayMode: true, displayData: 'DATA', tempVars: {} },
        char: {
          triggerscript: [
            trig(
              [
                v2('v2SetVar', { operator: '=', var: 'ok', ...val('1') }),
                { type: 'setvar', operator: '=', var: 'blocked', value: '1' },
                v2('v2GetDisplayState', { outputVar: 'disp' }),
                v2('v2SetDisplayState', val('NEW')),
                v2('v2Wait', val('0.01')),
              ],
              { type: 'display' },
            ),
          ],
        },
      },
      (o) => {
        expect(o.value.tempVars).toEqual({ ok: '1', disp: 'DATA' })
        expect(o.value.displayData).toBe('NEW')
      },
    )
  })

  it('request 모드: displayData 의 OpenAIChat JSON 을 읽고 고친다 (1029-1036, 2394-2440)', async () => {
    const data = JSON.stringify([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'hello' },
    ])
    await expectParity(
      {
        mode: 'request',
        arg: { displayMode: true, displayData: data, tempVars: {} },
        char: {
          triggerscript: [
            trig(
              [
                v2('v2GetRequestStateLength', { outputVar: 'len' }),
                v2('v2GetRequestState', { outputVar: 'c1', index: '1', indexType: 'value' }),
                v2('v2GetRequestStateRole', { outputVar: 'r1', index: '1', indexType: 'value' }),
                v2('v2SetRequestState', { ...val('changed'), index: '0', indexType: 'value' }),
                v2('v2SetRequestStateRole', { ...val('assistant'), index: '1', indexType: 'value' }),
              ],
              { type: 'request' },
            ),
          ],
        },
      },
      (o) => {
        expect(o.value.tempVars).toMatchObject({ len: '2', c1: 'hello', r1: 'user' })
        expect(JSON.parse(o.value.displayData)).toEqual([
          { role: 'system', content: 'changed' },
          { role: 'assistant', content: 'hello' },
        ])
      },
    )
  })

  it('abort: v2MakeArrayVar 에 [x] 를 주면 undefined 로 끝나고 끝 처리가 없다 (2163)', async () => {
    await expectParity(
      sc(
        [
          { type: 'setvar', operator: '=', var: 'a', value: '1' },
          v2('v2MakeArrayVar', { var: '[x]' }),
          { type: 'setvar', operator: '=', var: 'b', value: '2' },
        ],
        { triggerIdBefore: 'prev', arg: { manualName: 't', triggerId: 'tid' } },
      ),
      (o) => {
        expect(o.returnKind).toBe('undefined')
        // 끝 처리(varChanged 처리)가 없으므로 트리거 id 도 되돌려지지 않는다
        expect(o.triggerId).toBe('tid')
      },
    )
  })

  it('abort: displayMode 에서 showAlert(v1)는 undefined (1445)', async () => {
    await expectParity(
      {
        mode: 'start',
        arg: { displayMode: true },
        char: { lowLevelAccess: true, triggerscript: [trig([{ type: 'showAlert', alertType: 'normal', value: 'x', inputVar: 'i' }], { type: 'start' })] },
      },
      (o) => {
        expect(o.returnKind).toBe('undefined')
        expect(o.alerts).toEqual([])
      },
    )
  })

  it('abort: displayMode 에서 v2ShowAlert, v2GetAlertInput, v2GetAlertSelect 는 undefined (1939, 2325, 2335)', async () => {
    for (const eff of [
      v2('v2ShowAlert', val('x')),
      v2('v2GetAlertInput', { display: 'q', displayType: 'value', outputVar: 'o' }),
      v2('v2GetAlertSelect', { display: 'q', displayType: 'value', ...val('a§b'), outputVar: 'o' }),
    ]) {
      await expectParity(
        { mode: 'start', arg: { displayMode: true }, char: { lowLevelAccess: true, triggerscript: [trig([eff], { type: 'start' })] } },
        (o) => expect(o.returnKind).toBe('undefined'),
      )
    }
  })

  it('abort: displayMode 가 아닐 때 display/request 상태 효과는 undefined (2363-2439)', async () => {
    for (const eff of [
      v2('v2GetDisplayState', { outputVar: 'o' }),
      v2('v2SetDisplayState', val('x')),
      v2('v2GetRequestState', { outputVar: 'o', index: '0', indexType: 'value' }),
      v2('v2SetRequestState', { ...val('x'), index: '0', indexType: 'value' }),
      v2('v2GetRequestStateRole', { outputVar: 'o', index: '0', indexType: 'value' }),
      v2('v2SetRequestStateRole', { ...val('x'), index: '0', indexType: 'value' }),
      v2('v2GetRequestStateLength', { outputVar: 'o' }),
    ]) {
      await expectParity(sc([eff]), (o) => expect(o.returnKind).toBe('undefined'))
    }
  })

  it('abort: v2MakeDictVar, v2ClearDict 에 {x} 를 주면 undefined (2642, 2714)', async () => {
    for (const eff of [v2('v2MakeDictVar', { var: '{x}' }), v2('v2ClearDict', { var: '{x}' })]) {
      await expectParity(sc([eff]), (o) => expect(o.returnKind).toBe('undefined'))
    }
  })
})

describe('조건', () => {
  // 트리거 하나가 조건 하나씩을 갖고, 통과하면 변수 c<번호> 를 1 로 둔다. 한 번 실행으로 여러 조건을 비교한다.
  function condScenario(conds: any[], initial: Record<string, string> = {}) {
    return {
      mode: 'start',
      char: {
        triggerscript: conds.map((c, i) => trig([{ type: 'setvar', operator: '=', var: 'c' + i, value: '1' }], { type: 'start', conditions: [c] })),
      },
      chat: { message: MSGS(), scriptstate: initial },
    }
  }
  const passed = (o: { value: any }) => Object.keys(o.value.chat.scriptstate).filter((k) => /^\$c\d+$/.test(k))

  it('var 조건 × 연산자 (1250-1326)', async () => {
    const conds: any[] = []
    for (const [initial, ops] of [
      ['5', ['=', '!=', '>', '<', '>=', '<=']],
    ] as const) {
      for (const op of ops) for (const v of ['5', '4', '6', 'abc', '']) conds.push({ type: 'var', var: 'n', operator: op, value: v })
      void initial
    }
    for (const v of ['5']) conds.push({ type: 'var', var: 'n', operator: 'null', value: v }, { type: 'var', var: 'n', operator: 'true', value: '' })
    conds.push({ type: 'var', var: 'missing', operator: 'null', value: '' }, { type: 'var', var: 'missing', operator: '=', value: 'null' })
    conds.push({ type: 'var', var: 'n', operator: '=', value: '{{char}}' }, { type: 'var', var: 'who', operator: '=', value: 'Tchar' })
    await expectParity(condScenario(conds, { $n: '5', $who: '{{char}}' }) as any, (o) => {
      const p = passed(o)
      expect(p.length).toBeGreaterThan(5)
      expect(p.length).toBeLessThan(conds.length)
    })
  })

  it('var 조건: true 연산자와 숫자가 아닌 값', async () => {
    const conds = [
      { type: 'var', var: 't1', operator: 'true', value: '' },
      { type: 'var', var: 't2', operator: 'true', value: '' },
      { type: 'var', var: 't3', operator: 'true', value: '' },
      { type: 'var', var: 'x', operator: '>', value: '1' },
      { type: 'var', var: 'x', operator: '<=', value: '1' },
    ]
    await expectParity(condScenario(conds, { $t1: 'true', $t2: '1', $t3: '0', $x: 'zz' }) as any, (o) => expect(passed(o).length).toBeGreaterThan(1))
  })

  it('value 조건 × 연산자', async () => {
    const conds: any[] = []
    for (const op of ['=', '!=', '>', '<', '>=', '<=', 'null', 'true']) for (const v of ['5', '10', 'x']) conds.push({ type: 'value', var: '5', operator: op, value: v })
    conds.push({ type: 'value', var: 'null', operator: 'null', value: '' }, { type: 'value', var: 'true', operator: 'true', value: '' }, { type: 'value', var: '{{char}}', operator: '=', value: 'Tchar' })
    await expectParity(condScenario(conds) as any, (o) => expect(passed(o).length).toBeGreaterThan(3))
  })

  it('chatindex 조건 × 연산자 (메시지 3개)', async () => {
    const conds: any[] = []
    for (const op of ['=', '!=', '>', '<', '>=', '<=', 'null', 'true']) for (const v of ['3', '2', '4']) conds.push({ type: 'chatindex', value: v, operator: op })
    await expectParity(condScenario(conds) as any, (o) => expect(passed(o).length).toBeGreaterThan(3))
  })

  it('exists 조건: strict, loose, regex, depth (1297-1313)', async () => {
    const conds: any[] = []
    for (const type2 of ['strict', 'loose', 'regex']) {
      for (const depth of [1, 2, 3, 5]) {
        for (const value of ['apple', 'banana', 'cherry', 'Cherry', 'tchar', 'u2', '^u2', 'app']) conds.push({ type: 'exists', value, type2, depth })
      }
    }
    conds.push({ type: 'exists', value: '{{char}}', type2: 'loose', depth: 3 })
    await expectParity(condScenario(conds) as any, (o) => {
      const p = passed(o)
      expect(p.length).toBeGreaterThan(10)
      expect(p.length).toBeLessThan(conds.length)
    })
  })

  it('조건 여러 개는 모두 통과해야 한다. exists 는 앞 결과를 덮어쓴다', async () => {
    const eff = [{ type: 'setvar', operator: '=', var: 'ok', value: '1' }]
    await expectParity(
      {
        mode: 'start',
        chat: { message: MSGS() },
        char: {
          triggerscript: [
            trig(eff, { type: 'start', conditions: [{ type: 'value', var: '1', operator: '=', value: '1' }, { type: 'value', var: '1', operator: '=', value: '2' }] }),
            trig(eff.map((e) => ({ ...e, var: 'ok2' })), { type: 'start', conditions: [{ type: 'value', var: '1', operator: '=', value: '1' }, { type: 'exists', value: 'apple', type2: 'loose', depth: 3 }] }),
            trig(eff.map((e) => ({ ...e, var: 'ok3' })), { type: 'start', conditions: [{ type: 'exists', value: 'apple', type2: 'loose', depth: 3 }, { type: 'value', var: '1', operator: '=', value: '2' }] }),
          ],
        },
      },
      (o) => expect(o.value.chat.scriptstate).toEqual({ $ok2: '1' }),
    )
  })
})

describe('V1 효과', () => {
  it('setvar 다섯 연산 (1347-1380)', async () => {
    await expectParity(
      sc([
        { type: 'setvar', operator: '=', var: 'a', value: '10' },
        { type: 'setvar', operator: '+=', var: 'a', value: '5' },
        { type: 'setvar', operator: '-=', var: 'b', value: '3' },
        { type: 'setvar', operator: '=', var: 'c', value: '3' },
        { type: 'setvar', operator: '*=', var: 'c', value: '4' },
        { type: 'setvar', operator: '=', var: 'd', value: '9' },
        { type: 'setvar', operator: '/=', var: 'd', value: '0' },
        { type: 'setvar', operator: '=', var: 'e', value: 'x' },
        { type: 'setvar', operator: '+=', var: 'e', value: 'q' },
        { type: 'setvar', operator: '=', var: 'f', value: '7' },
        { type: 'setvar', operator: '/=', var: 'f', value: '2' },
        { type: 'setvar', operator: '=', var: '{{char}}', value: '{{getvar::a}}' },
      ]),
      (o) => expect(vars(o)).toMatchObject({ $a: '15', $b: '-3', $c: '12', $d: 'Infinity', $e: 'NaN', $f: '3.5', $Tchar: '15' }),
    )
  })

  it('systemprompt 세 위치와 토큰 수 (1382-1385, 2812-2821)', async () => {
    await expectParity(
      sc([
        { type: 'systemprompt', location: 'start', value: 'Hello {{char}}' },
        { type: 'systemprompt', location: 'historyend', value: 'History end' },
        { type: 'systemprompt', location: 'promptend', value: 'The end of the prompt' },
        { type: 'systemprompt', location: 'start', value: 'again' },
      ]),
      (o) => {
        // 끝에서 원본 tokenize(tiktoken)를 부른다. 원본이 예외로 끝났으면 오류 문구가 보이게 먼저 확인한다.
        expect(o.returnKind, o.error).toBe('value')
        expect(o.value.additonalSysPrompt).toEqual({ start: 'Hello Tchar\n\nagain\n\n', historyend: 'History end\n\n', promptend: 'The end of the prompt\n\n' })
        expect(o.value.tokens).toBeGreaterThan(0)
      },
    )
  })

  it('systemprompt 가 비어 있으면 토큰 0', async () => {
    await expectParity(sc([{ type: 'setvar', operator: '=', var: 'a', value: '1' }]), (o) => expect(o.value.tokens).toBe(0))
  })

  it('impersonate user, char (1386-1395)', async () => {
    await expectParity(
      sc([
        { type: 'impersonate', role: 'user', value: 'hi {{char}}' },
        { type: 'impersonate', role: 'char', value: 'yo' },
      ]),
      (o) => expect(o.value.chat.message.slice(3)).toEqual([{ role: 'user', data: 'hi Tchar' }, { role: 'char', data: 'yo' }]),
    )
  })

  it('command: send 한 개 (1396-1400)', async () => {
    await expectParity(sc([{ type: 'command', value: 'send hello {{char}}' }]), (o) => expect(o.state.char0.chats[0].message.at(-1)).toMatchObject({ role: 'user', data: 'hello Tchar' }))
  })

  it('stop (1402-1405)', async () => {
    await expectParity(sc([{ type: 'stop' }]), (o) => expect(o.value.stopSending).toBe(true))
    await expectParity(sc([v2('v2StopPromptSending')]), (o) => expect(o.value.stopSending).toBe(true))
  })

  it('runtrigger: 재귀 10 제한 (1406-1424)', async () => {
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'A' },
        char: {
          lowLevelAccess: false,
          triggerscript: [
            trig([{ type: 'runtrigger', value: 'B' }], { comment: 'A' }),
            trig([{ type: 'setvar', operator: '+=', var: 'n', value: '1' }, { type: 'runtrigger', value: 'B' }], { comment: 'B' }),
          ],
        },
      },
      (o) => {
        const n = Number(o.value.chat.scriptstate.$n)
        expect(n).toBeGreaterThan(5)
        expect(n).toBeLessThanOrEqual(11)
      },
    )
  })

  it('runtrigger: lowLevelAccess 는 제한이 없다(조건으로 끝낸다)', async () => {
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'A' },
        char: {
          lowLevelAccess: true,
          triggerscript: [
            trig([{ type: 'runtrigger', value: 'B' }], { comment: 'A' }),
            trig([{ type: 'setvar', operator: '+=', var: 'n', value: '1' }, { type: 'runtrigger', value: 'B' }], { comment: 'B', conditions: [{ type: 'var', var: 'n', operator: '<', value: '14' }] }),
          ],
        },
      },
      (o) => expect(o.value.chat.scriptstate.$n).toBe('14'),
    )
  })

  it('runtrigger: 안쪽 효과가 바깥에 돌려준 값(systemprompt, stop, 채팅)', async () => {
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'A' },
        char: {
          triggerscript: [
            trig([{ type: 'systemprompt', location: 'start', value: 'outer' }, { type: 'runtrigger', value: 'B' }, { type: 'systemprompt', location: 'start', value: 'after' }], { comment: 'A' }),
            trig([{ type: 'systemprompt', location: 'start', value: 'inner' }, { type: 'stop' }, { type: 'impersonate', role: 'user', value: 'from inner' }], { comment: 'B' }),
          ],
        },
      },
      (o) => {
        expect(o.returnKind, o.error).toBe('value')
        expect(o.value.stopSending).toBe(true)
        expect(o.value.chat.message.at(-1).data).toBe('from inner')
      },
    )
  })

  it('cutchat, modifychat (1426-1442)', async () => {
    await expectParity(sc([{ type: 'cutchat', start: '1', end: '{{getvar::e}}' }, { type: 'modifychat', index: '0', value: 'M {{char}}' }, { type: 'modifychat', index: '9', value: 'no' }], { chat: { scriptstate: { $e: '3' } } }), (o) => {
      expect(o.value.chat.message.length).toBe(2)
      expect(o.value.chat.message[0].data).toBe('M Tchar')
    })
    await expectParity(sc([{ type: 'cutchat', start: 'a', end: '' }]), (o) => expect(o.value.chat.message.length).toBe(0))
  })

  it('showAlert normal, error, input, select 와 lowLevelAccess 없음 (1444-1478)', async () => {
    await expectParity(
      sc(
        [
          { type: 'showAlert', alertType: 'normal', value: 'N {{char}}', inputVar: '' },
          { type: 'showAlert', alertType: 'error', value: 'E', inputVar: '' },
          { type: 'showAlert', alertType: 'input', value: 'Q?', inputVar: 'got' },
          { type: 'showAlert', alertType: 'select', value: 'a§b§c', inputVar: 'sel' },
          { type: 'showAlert', alertType: 'other', value: 'zzz', inputVar: 'x' },
        ],
        { inputs: ['typed'], selects: ['2'] },
      ),
      (o) => {
        expect(o.alerts.map((a) => a.type)).toEqual(['normal', 'error', 'input', 'select'])
        expect(vars(o)).toMatchObject({ $got: 'typed', $sel: '2' })
      },
    )
    await expectParity(sc([{ type: 'showAlert', alertType: 'normal', value: 'N', inputVar: '' }], { char: { lowLevelAccess: false } }), (o) => expect(o.alerts).toEqual([]))
  })

  it('sendAIprompt: lowLevelAccess 가 있을 때만 (1480-1486)', async () => {
    await expectParity(sc([{ type: 'sendAIprompt' }]), (o) => expect(o.value.sendAIprompt).toBe(true))
    await expectParity(sc([{ type: 'sendAIprompt' }], { char: { lowLevelAccess: false } }), (o) => expect(o.value.sendAIprompt).toBe(false))
  })

  it('runLLM: 성공, 실패, 스트리밍, ChatML (1487-1520)', async () => {
    await expectParity(sc([{ type: 'runLLM', value: 'hi {{char}}', inputVar: 'r' }], { llm: ok }), (o) => {
      expect(vars(o)).toEqual({ $r: 'ok' })
      expect(o.calls[0][1]).toMatchObject({ useStreaming: false, model: 'model', formated: [{ role: 'user', content: 'hi Tchar' }] })
    })
    await expectParity(sc([{ type: 'runLLM', value: 'hi', inputVar: 'r' }], { llm: () => ({ type: 'fail', result: 'boom' }) }), (o) => expect(vars(o)).toEqual({ $r: 'Error: boom' }))
    await expectParity(sc([{ type: 'runLLM', value: 'hi', inputVar: 'r' }], { llm: () => ({ type: 'streaming', chunks: [{ '0': 'a' }] }) }), (o) => expect(vars(o).$r).toMatch(/^Error: /))
    await expectParity(sc([{ type: 'runLLM', value: 'hi', inputVar: 'r' }], { llm: () => ({ type: 'multiline', result: [['user', 'x']] }) }), (o) => expect(vars(o).$r).toMatch(/^Error: /))
    await expectParity(
      sc([{ type: 'runLLM', value: '<|im_start|>system\nBe {{char}}<|im_end|>\n<|im_start|>user\nhey<|im_end|>', inputVar: 'r' }], { llm: ok }),
      (o) => expect(o.calls[0][1].formated.length).toBe(2),
    )
  })

  it('runLLM 은 lowLevelAccess 가 없으면 건너뛴다', async () => {
    await expectParity(sc([{ type: 'runLLM', value: 'hi', inputVar: 'r' }], { llm: ok, char: { lowLevelAccess: false } }), (o) => expect(o.calls).toEqual([]))
  })

  it('checkSimilarity (1522-1531)', async () => {
    await expectParity(sc([{ type: 'checkSimilarity', source: 'q {{char}}', value: 'a§b§c', inputVar: 's' }], { similar: (c) => [c[2], c[0]] }), (o) => {
      expect(vars(o)).toEqual({ $s: 'c§a' })
      expect(o.calls[0]).toEqual(['similaritySearch', ['a', 'b', 'c'], 'q Tchar'])
    })
  })

  it('extractRegex: 일치, 일치 없음 (1533-1545)', async () => {
    await expectParity(sc([{ type: 'extractRegex', value: 'abc123', regex: '([a-z]+)(\\d+)', flags: '', result: '$2-$1-$&-$$-$5', inputVar: 'x' }]), (o) => expect(vars(o).$x).toBeDefined())
    await expectParity(sc([{ type: 'extractRegex', value: 'zzz', regex: '\\d+', flags: 'g', result: '$1', inputVar: 'x' }]), (o) => expect(o.returnKind).toBe('throw'))
  })

  it('runImgGen: 실패(원본 generateAIImage 그대로)와 성공 (1547-1561)', async () => {
    await expectParity(sc([{ type: 'runImgGen', value: 'cat {{char}}', negValue: 'ugly', inputVar: 'img' }]), (o) => expect(vars(o)).toEqual({ $img: 'Error: Image generation failed' }))
    await expectParity(sc([{ type: 'runImgGen', value: 'cat {{char}}', negValue: 'ugly', inputVar: 'img' }], { imageSrc: 'data:image/png;base64,AAAA' }), (o) => {
      expect(vars(o)).toEqual({ $img: '{{inlay::inlay-id}}' })
      expect(o.calls.map((c) => c[0])).toEqual(['generateAIImage', 'writeInlayImage'])
    })
  })

  it('runImgGen 은 lowLevelAccess 가 없으면 건너뛴다', async () => {
    await expectParity(sc([{ type: 'runImgGen', value: 'cat', negValue: '', inputVar: 'img' }], { char: { lowLevelAccess: false }, imageSrc: 'data:image/png;base64,AAAA' }), (o) => expect(o.calls).toEqual([]))
  })
})

// V2 효과 입력을 짧게. t('value','x') -> {value:'x', valueType:'value'}, r('value','x') -> 변수 x 를 읽는다.
const t = (field: string, x: string) => ({ [field]: x, [field + 'Type']: 'value' })
const r = (field: string, x: string) => ({ [field]: x, [field + 'Type']: 'var' })
const setv = (name: string, x: string, indent = 0, op = '=') => v2('v2SetVar', { operator: op, var: name, ...t('value', x) }, indent)
const end = (indent: number, endOfLoop = false) => v2('v2EndIndent', endOfLoop ? { endOfLoop: true } : {}, indent)

describe('V2 흐름', () => {
  it('v2If 조건 여섯 가지 × 값 종류 (1620-1665)', async () => {
    const eff: any[] = []
    const rows: [string, string, string][] = []
    for (const cond of ['=', '!=', '>', '<', '>=', '<=']) {
      for (const [s, g] of [['5', '5'], ['5', '5.0'], ['5', '6'], ['a', 'a'], ['a', 'b'], ['10', '9'], ['', '']]) rows.push([cond, s, g])
    }
    rows.forEach(([cond, s, g], i) => {
      eff.push(v2('v2If', { condition: cond, source: 'src' + i, targetType: 'value', target: g }), setv('p' + i, '1', 1), end(1))
    })
    const init: Record<string, string> = {}
    rows.forEach(([, s], i) => { init['$src' + i] = s })
    await expectParity(sc(eff, { chat: { scriptstate: init } }), (o) => {
      const n = Object.keys(vars(o)).filter((k) => k.startsWith('$p')).length
      expect(n).toBeGreaterThan(10)
      expect(n).toBeLessThan(rows.length)
    })
  })

  it('v2If: target 이 var 인 경우와 CBS 값', async () => {
    await expectParity(
      sc(
        [
          v2('v2If', { condition: '=', source: 'a', targetType: 'var', target: 'b' }), setv('p1', '1', 1), end(1),
          v2('v2If', { condition: '=', source: 'a', targetType: 'value', target: '{{getvar::b}}' }), setv('p2', '1', 1), end(1),
          v2('v2If', { condition: '=', source: 'nothing', targetType: 'value', target: 'null' }), setv('p3', '1', 1), end(1),
        ],
        { chat: { scriptstate: { $a: 'x', $b: 'x' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $p1: '1', $p2: '1', $p3: '1' }),
    )
  })

  it('v2IfAdvanced 열두 조건 × 값 종류 (1620-1730)', async () => {
    const rows: [string, string, string][] = [
      ['=', '1', '1.0'], ['=', 'a', 'a'], ['!=', 'a', 'b'], ['!=', '2', '2.0'], ['>', '3', '2'], ['<', '3', '2'], ['>=', '2', '2'], ['<=', '3', '2'],
      ['≒', '1.00001', '1'], ['≒', 'A B', 'ab'], ['≒', 'x', 'X'], ['≒', '1', '2'],
      ['∋', '["a","b"]', 'a'], ['∋', '["a","b"]', 'z'], ['∋', 'notjson', 'a'],
      ['∈', 'a', '["a","b"]'], ['∈', 'z', '["a","b"]'], ['∈', 'a', 'notjson'],
      ['∌', '["a","b"]', 'z'], ['∌', '["a","b"]', 'a'], ['∌', 'notjson', 'a'],
      ['∉', 'z', '["a","b"]'], ['∉', 'a', '["a","b"]'], ['∉', 'a', 'notjson'],
      ['≡', 'true', 'true'], ['≡', '1', 'true'], ['≡', '0', 'true'], ['≡', '0', 'false'], ['≡', 'true', 'false'], ['≡', 'abc', 'abc'], ['≡', 'abc', 'abd'],
    ]
    const eff: any[] = []
    rows.forEach(([cond, s, g], i) => {
      eff.push(v2('v2IfAdvanced', { condition: cond, ...t('source', s), ...t('target', g) }), setv('p' + i, '1', 1), end(1))
    })
    // source 와 target 이 변수인 경우
    const init: Record<string, string> = { $sv: '["q"]', $tv: 'q', $nv: '5' }
    eff.push(v2('v2IfAdvanced', { condition: '∋', ...r('source', 'sv'), ...r('target', 'tv') }), setv('pv1', '1', 1), end(1))
    eff.push(v2('v2IfAdvanced', { condition: '=', ...r('source', 'nv'), ...t('target', '5') }), setv('pv2', '1', 1), end(1))
    await expectParity(sc(eff, { chat: { scriptstate: init } }), (o) => {
      const n = Object.keys(vars(o)).filter((k) => k.startsWith('$p')).length
      expect(n).toBeGreaterThan(12)
      expect(n).toBeLessThan(rows.length + 2)
    })
  })

  it('v2Else, 중첩 if (1666-1700)', async () => {
    await expectParity(
      sc([
        v2('v2If', { condition: '=', source: 'a', targetType: 'value', target: '1' }),
        setv('r1', 'then', 1),
        v2('v2If', { condition: '=', source: 'b', targetType: 'value', target: '2' }, 1),
        setv('r2', 'inner-then', 2),
        end(2),
        v2('v2Else', {}, 1),
        setv('r2', 'inner-else', 2),
        end(2),
        end(1),
        v2('v2Else', {}, 0),
        setv('r1', 'else', 1),
        end(1),
        setv('after', 'x'),
        v2('v2If', { condition: '=', source: 'a', targetType: 'value', target: '9' }),
        setv('r3', 'then', 1),
        end(1),
        v2('v2Else', {}, 0),
        setv('r3', 'else', 1),
        end(1),
      ], { chat: { scriptstate: { $a: '1', $b: '3' } } }),
      (o) => expect(vars(o)).toMatchObject({ $r1: 'then', $r2: 'inner-else', $after: 'x', $r3: 'else' }),
    )
  })

  it('v2Loop 와 v2BreakLoop (1735-1790)', async () => {
    await expectParity(
      sc([
        setv('i', '0'),
        v2('v2Loop', {}, 0),
        setv('i', '1', 1, '+='),
        v2('v2If', { condition: '>=', source: 'i', targetType: 'value', target: '5' }, 1),
        v2('v2BreakLoop', {}, 2),
        end(2),
        setv('body', 'x', 1, '='),
        end(1, true),
        setv('done', '1'),
      ]),
      (o) => expect(vars(o)).toMatchObject({ $i: '5', $body: 'x', $done: '1' }),
    )
  })

  it('v2LoopNTimes: 횟수가 값, 변수, 숫자가 아닌 값, 큰 값(100 번마다 sleep) (1740-1775)', async () => {
    await expectParity(
      sc(
        [
          v2('v2LoopNTimes', { ...t('value', '3') }, 0), setv('a', '1', 1, '+='), end(1, true),
          v2('v2LoopNTimes', { ...r('value', 'cnt') }, 0), setv('b', '1', 1, '+='), end(1, true),
          v2('v2LoopNTimes', { ...t('value', 'abc') }, 0), setv('c', '1', 1, '+='), end(1, true),
          v2('v2LoopNTimes', { ...t('value', '250') }, 0), setv('d', '1', 1, '+='), end(1, true),
        ],
        { chat: { scriptstate: { $cnt: '4' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $a: '3', $b: '4', $c: '1', $d: '250' }),
    )
  })

  it('중첩 loop 와 loopNTimes 안의 loop', async () => {
    await expectParity(
      sc([
        v2('v2LoopNTimes', { ...t('value', '3') }, 0),
        v2('v2LoopNTimes', { ...t('value', '2') }, 1),
        setv('n', '1', 2, '+='),
        end(2, true),
        end(1, true),
      ]),
      // 안쪽 loopNTimes 의 횟수는 tempVars 에 남아 둘째 바깥 반복부터 한 번만 돈다(원본 동작): 2 + 1 + 1 = 4
      (o) => expect(vars(o).$n).toBe('4'),
    )
  })

  it('지역 변수 범위: 선언, 덮어쓰기, 빠져나오면 사라진다 (1102-1180, 1790-1795)', async () => {
    await expectParity(
      sc(
        [
          setv('g', 'global'),
          v2('v2If', { condition: '=', source: 'g', targetType: 'value', target: 'global' }, 0),
          v2('v2DeclareLocalVar', { var: 'x', ...t('value', 'loc') }, 1),
          setv('x', 'changed', 1),
          setv('cap1', 'x', 1, '='),
          v2('v2SetVar', { operator: '=', var: 'cap2', ...r('value', 'x') }, 1),
          v2('v2If', { condition: '=', source: 'g', targetType: 'value', target: 'global' }, 1),
          v2('v2SetVar', { operator: '=', var: 'inner', ...r('value', 'x') }, 2),
          v2('v2DeclareLocalVar', { var: 'y', ...r('value', 'x') }, 2),
          end(2),
          v2('v2SetVar', { operator: '=', var: 'yAfterInner', ...r('value', 'y') }, 1),
          end(1),
          v2('v2SetVar', { operator: '=', var: 'xAfter', ...r('value', 'x') }, 0),
          v2('v2DeclareLocalVar', { var: 'top', ...t('value', 't') }, 0),
          v2('v2SetVar', { operator: '=', var: 'topRead', ...r('value', 'top') }, 0),
        ],
        { chat: { scriptstate: {} } },
      ),
      (o) => {
        expect(vars(o)).toMatchObject({ $cap2: 'changed', $inner: 'changed', $xAfter: 'null' })
        expect(vars(o).$x).toBeUndefined()
      },
    )
  })

  it('v2SetVar 여섯 연산과 변수 값, 숫자가 아닌 값 (1580-1620)', async () => {
    await expectParity(
      sc(
        [
          setv('a', '10'), setv('a', '5', 0, '+='), setv('b', '7', 0, '-='), setv('c', '3'), setv('c', '4', 0, '*='), setv('d', '9'), setv('d', '2', 0, '/='),
          setv('e', '10'), setv('e', '4', 0, '%='), setv('f', 'x'), setv('f', 'q', 0, '+='), setv('g', '1'), setv('g', '0', 0, '/='), setv('h', '5'), setv('h', '0', 0, '%='),
          v2('v2SetVar', { operator: '+=', var: 'a', ...r('value', 'a') }),
          v2('v2SetVar', { operator: '=', var: 'fromMissing', ...r('value', 'zzz') }),
        ],
        { chat: { scriptstate: {} } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $a: '30', $b: '-7', $c: '12', $d: '4.5', $e: '2', $f: 'NaN', $g: 'Infinity', $h: 'NaN', $fromMissing: 'null' }),
    )
  })

  it('v2RunTrigger, v2StopTrigger, v2ConsoleLog, v2Comment, v2Header (1796-1830)', async () => {
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'A' },
        char: {
          lowLevelAccess: false,
          triggerscript: [
            trig([v2('v2Header', { code: 'h' }), v2('v2Comment', { value: 'c' }), v2('v2ConsoleLog', { ...t('source', 'log {{char}}') }), v2('v2ConsoleLog', { ...r('source', 'a') }), v2('v2RunTrigger', { target: 'B' }), setv('after', '1'), v2('v2StopTrigger', {}), setv('notrun', '1')], { comment: 'A' }),
            trig([setv('inB', '1'), v2('v2StopTrigger', {}), setv('inBnot', '1')], { comment: 'B' }),
          ],
        },
        chat: { scriptstate: { $a: 'va' } },
      },
      (o) => {
        expect(o.console).toEqual([['log Tchar'], ['va']])
        expect(o.value.chat.scriptstate).toMatchObject({ $inB: '1', $after: '1' })
        expect(o.value.chat.scriptstate.$notrun).toBeUndefined()
      },
    )
  })

  it('v2RunTrigger: 재귀 제한 10 과 lowLevelAccess', async () => {
    const mk = (low: boolean) => ({
      mode: 'manual',
      arg: { manualName: 'A' },
      char: {
        lowLevelAccess: low,
        triggerscript: [
          trig([v2('v2RunTrigger', { target: 'B' })], { comment: 'A' }),
          trig([setv('n', '1', 0, '+='), v2('v2RunTrigger', { target: 'B' })], { comment: 'B', conditions: [{ type: 'var', var: 'n', operator: '<', value: '13' }] }),
        ],
      },
    })
    await expectParity(mk(false), (o) => expect(Number(o.value.chat.scriptstate.$n)).toBeLessThanOrEqual(11))
    await expectParity(mk(true), (o) => expect(o.value.chat.scriptstate.$n).toBe('13'))
  })
})

describe('V2 문자열, 정규식, 계산, 난수, 채팅', () => {
  it('문자열 효과 (1960-2110, 2036-2118)', async () => {
    await expectParity(
      sc(
        [
          v2('v2GetCharAt', { ...t('source', 'hello'), ...t('index', '1'), outputVar: 'gc1' }),
          v2('v2GetCharAt', { ...t('source', 'hello'), ...t('index', '9'), outputVar: 'gc2' }),
          v2('v2GetCharAt', { ...r('source', 'word'), ...r('index', 'two'), outputVar: 'gc3' }),
          v2('v2GetCharCount', { ...t('source', '한글ab'), outputVar: 'cc' }),
          v2('v2ToLowerCase', { ...t('source', 'AbC İ'), outputVar: 'lo' }),
          v2('v2ToUpperCase', { ...t('source', 'AbC ß'), outputVar: 'up' }),
          v2('v2SetCharAt', { ...t('source', 'hello'), ...t('index', '1'), ...t('value', 'EE'), outputVar: 'sc1' }),
          v2('v2SetCharAt', { ...t('source', 'hi'), ...t('index', '4'), ...t('value', 'X'), outputVar: 'sc2' }),
          v2('v2SplitString', { ...t('source', 'a,b,c'), ...t('delimiter', ','), outputVar: 'sp1' }),
          v2('v2SplitString', { ...t('source', 'a1b22c'), delimiter: '\\d+', delimiterType: 'regex', outputVar: 'sp2' }),
          v2('v2SplitString', { ...t('source', 'a1b22c'), delimiter: '/\\d/g', delimiterType: 'regex', outputVar: 'sp3' }),
          v2('v2SplitString', { ...t('source', 'abc'), delimiter: '(', delimiterType: 'regex', outputVar: 'sp4' }),
          v2('v2SplitString', { ...r('source', 'csv'), ...r('delimiter', 'sep'), outputVar: 'sp5' }),
          v2('v2JoinArrayVar', { ...t('var', '["x","y"]'), ...t('delimiter', '-'), outputVar: 'j1' }),
          v2('v2JoinArrayVar', { ...r('var', 'arr'), ...t('delimiter', '+'), outputVar: 'j2' }),
          v2('v2JoinArrayVar', { ...t('var', 'notjson'), ...t('delimiter', '-'), outputVar: 'j3' }),
          v2('v2ConcatString', { ...t('source1', 'a{{char}}'), ...r('source2', 'word'), outputVar: 'cat' }),
        ],
        { chat: { scriptstate: { $word: 'hello', $two: '2', $csv: 'a;b', $sep: ';', $arr: '["p","q"]' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $gc1: 'e', $gc2: 'null', $gc3: 'l', $cc: '4', $sp1: '["a","b","c"]', $j1: 'x-y', $j2: 'p+q', $j3: '', $cat: 'aTchar' + 'hello' }),
    )
  })

  it('정규식 효과: v2ExtractRegex, v2RegexTest, v2ReplaceString (1878-1960, 2630-2800)', async () => {
    await expectParity(
      sc(
        [
          v2('v2ExtractRegex', { ...t('value', 'abc123'), ...t('regex', '([a-z]+)(\\d+)'), ...t('flags', ''), ...t('result', '$2-$1-$&-$$-$5'), outputVar: 'x1' }),
          v2('v2ExtractRegex', { ...t('value', 'zzz'), ...t('regex', '\\d+'), ...t('flags', 'g'), ...t('result', '[$1]-$&-$$'), outputVar: 'x2' }),
          v2('v2ExtractRegex', { ...r('value', 'src'), ...r('regex', 'rx'), ...r('flags', 'fl'), ...r('result', 'res'), outputVar: 'x3' }),
          v2('v2RegexTest', { ...t('value', 'Hello'), ...t('regex', '^h'), ...t('flags', 'i'), outputVar: 'rt1' }),
          v2('v2RegexTest', { ...t('value', 'Hello'), ...t('regex', '^h'), ...t('flags', ''), outputVar: 'rt2' }),
          v2('v2RegexTest', { ...t('value', 'Hello'), ...t('regex', '('), ...t('flags', ''), outputVar: 'rt3' }),
          v2('v2ReplaceString', { ...t('source', 'a1b2'), ...t('regex', '\\d'), ...t('result', '<$&>'), ...t('replacement', 'R'), ...t('flags', 'g'), outputVar: 'rp1' }),
          v2('v2ReplaceString', { ...t('source', 'foo bar'), ...t('regex', '(foo) (bar)'), ...t('result', '$2'), ...t('replacement', 'ZZ'), ...t('flags', ''), outputVar: 'rp2' }),
          v2('v2ReplaceString', { ...t('source', 'foo bar'), ...t('regex', '(foo) (bar)'), ...t('result', '$0'), ...t('replacement', 'ZZ'), ...t('flags', ''), outputVar: 'rp3' }),
          v2('v2ReplaceString', { ...t('source', 'foo bar'), ...t('regex', '(foo) (bar)'), ...t('result', '$2 $1 $9 $$'), ...t('replacement', 'ZZ'), ...t('flags', ''), outputVar: 'rp4' }),
          v2('v2ReplaceString', { ...t('source', 'keep'), ...t('regex', '('), ...t('result', 'x'), ...t('replacement', 'y'), ...t('flags', ''), outputVar: 'rp5' }),
          v2('v2ReplaceString', { ...t('source', 'ab'), ...t('regex', '(?<n>a)'), ...t('result', '$1!'), ...t('replacement', 'y'), ...t('flags', ''), outputVar: 'rp6' }),
        ],
        { chat: { scriptstate: { $src: 'k9', $rx: '(k)(\\d)', $fl: '', $res: '$2$1' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $rt1: '1', $rt2: '0', $rt3: '0', $rp5: 'keep', $x2: '[]-' + '-$' }),
    )
  })

  it('계산, 난수, v2Wait, v2Tokenize (2380-2395, 2470, 2750-2780)', async () => {
    await expectParity(
      sc(
        [
          v2('v2Calculate', { ...t('expression', '(1+2)*3'), outputVar: 'c1' }),
          v2('v2Calculate', { ...t('expression', '$n * 2 + 1'), outputVar: 'c2' }),
          v2('v2Calculate', { ...r('expression', 'expr'), outputVar: 'c3' }),
          v2('v2Calculate', { ...t('expression', '$word + 1'), outputVar: 'c4' }),
          v2('v2Calculate', { ...t('expression', '10 / 4 + 7 % 4'), outputVar: 'c5' }),
          v2('v2Calculate', { ...t('expression', '2 ^ 3 > 5 && 1'), outputVar: 'c6' }),
          v2('v2Random', { ...t('min', '1'), ...t('max', '6'), outputVar: 'rd1' }),
          v2('v2Random', { ...r('min', 'lo'), ...r('max', 'hi'), outputVar: 'rd2' }),
          v2('v2Random', { ...t('min', 'x'), ...t('max', '3'), outputVar: 'rd3' }),
          v2('v2Wait', { ...t('value', '0.01') }),
          v2('v2Wait', { ...r('value', 'w') }),
          v2('v2Tokenize', { ...t('value', 'Hello world, this is a test.'), outputVar: 'tk1' }),
          v2('v2Tokenize', { ...r('value', 'word'), outputVar: 'tk2' }),
        ],
        { random: [0.1, 0.9, 0.5], chat: { scriptstate: { $n: '4', $expr: '7*7', $word: 'hello', $lo: '10', $hi: '20', $w: '0.01' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $c1: '9', $c2: '9', $c3: '49', $rd1: '1' }),
    )
  })

  it('채팅 효과: 읽기 (1796-1830, 1966-1978, 2310-2325)', async () => {
    await expectParity(
      sc(
        [
          v2('v2GetLastMessage', { outputVar: 'last' }),
          v2('v2GetMessageAtIndex', { ...t('index', '1'), outputVar: 'at1' }),
          v2('v2GetMessageAtIndex', { ...t('index', '9'), outputVar: 'at9' }),
          v2('v2GetMessageAtIndex', { ...r('index', 'idx'), outputVar: 'atv' }),
          v2('v2GetMessageCount', { outputVar: 'count' }),
          v2('v2GetLastUserMessage', { outputVar: 'lu' }),
          v2('v2GetLastCharMessage', { outputVar: 'lc' }),
          v2('v2GetFirstMessage', { outputVar: 'fm' }),
          v2('v2QuickSearchChat', { ...t('value', 'apple'), condition: 'loose', ...t('depth', '3'), outputVar: 'q1' }),
          v2('v2QuickSearchChat', { ...t('value', 'banana'), condition: 'strict', ...t('depth', '1'), outputVar: 'q2' }),
          v2('v2QuickSearchChat', { ...t('value', '^u2'), condition: 'regex', ...r('depth', 'd1'), outputVar: 'q3' }),
          v2('v2QuickSearchChat', { ...t('value', 'x'), condition: 'loose', ...t('depth', 'abc'), outputVar: 'q4' }),
        ],
        { char: { firstMessage: 'First {{char}}', alternateGreetings: ['Alt0'] }, chat: { fmIndex: -1, scriptstate: { $idx: '2', $d1: '1' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $last: 'u2 Cherry', $at1: 'c1 {{char}} banana', $at9: 'null', $atv: 'u2 Cherry', $count: '3', $lu: 'u2 Cherry', $lc: 'c1 {{char}} banana', $fm: 'First {{char}}', $q1: '1', $q4: '0' }),
    )
    await expectParity(sc([v2('v2GetFirstMessage', { outputVar: 'fm' })], { char: { firstMessage: 'F', alternateGreetings: ['Alt0'] }, chat: { fmIndex: 0 } }), (o) => expect(vars(o).$fm).toBe('Alt0'))
  })

  it('채팅 효과: 쓰기 (1830-1877)', async () => {
    await expectParity(
      sc([
        v2('v2ModifyChat', { ...t('index', '0'), ...t('value', 'M {{char}}') }),
        v2('v2ModifyChat', { ...t('index', '9'), ...t('value', 'no') }),
        v2('v2Impersonate', { role: 'user', ...t('value', 'iu') }),
        v2('v2Impersonate', { role: 'char', ...t('value', 'ic') }),
        v2('v2SystemPrompt', { location: 'start', ...t('value', 'S1') }),
        v2('v2SystemPrompt', { location: 'historyend', ...r('value', 'ssv') }),
        v2('v2SystemPrompt', { location: 'promptend', ...t('value', 'S3') }),
        v2('v2Command', { ...t('value', 'send cmd') }),
        v2('v2SendAIprompt', {}),
        v2('v2CutChat', { ...t('start', '1'), ...t('end', '4') }),
      ], { chat: { scriptstate: { $ssv: 'from var' } } }),
      (o) => {
        expect(o.value.chat.message.map((m: any) => m.data)).toEqual(['c1 {{char}} banana', 'u2 Cherry', 'iu'])
        expect(o.value.sendAIprompt).toBe(true)
        expect(o.value.tokens).toBeGreaterThan(0)
      },
    )
    await expectParity(sc([v2('v2CutChat', { ...t('start', 'x'), ...t('end', 'y') })]), (o) => expect(o.value.chat.message.length).toBe(3))
    await expectParity(sc([v2('v2CutChat', { ...r('start', 's'), ...r('end', 'e') })], { chat: { scriptstate: { $s: '1', $e: '2' } } }), (o) => expect(o.value.chat.message.length).toBe(1))
    await expectParity(sc([v2('v2SendAIprompt', {})], { char: { lowLevelAccess: false } }), (o) => expect(o.value.sendAIprompt).toBe(false))
  })
})

describe('V2 배열', () => {
  it('배열 효과 전부와 실패 경로 (2165-2310, 2440-2470)', async () => {
    await expectParity(
      sc(
        [
          v2('v2MakeArrayVar', { var: 'arr' }),
          v2('v2PushArrayVar', { var: 'arr', ...t('value', 'a') }),
          v2('v2PushArrayVar', { var: 'arr', ...t('value', 'b') }),
          v2('v2PushArrayVar', { var: 'arr', ...r('value', 'pv') }),
          v2('v2UnshiftArrayVar', { var: 'arr', ...t('value', 'z') }),
          v2('v2GetArrayVar', { var: 'arr', ...t('index', '0'), outputVar: 'g0' }),
          v2('v2GetArrayVar', { var: 'arr', ...r('index', 'one'), outputVar: 'g1' }),
          v2('v2GetArrayVar', { var: 'arr', ...t('index', '99'), outputVar: 'g99' }),
          v2('v2GetArrayVarLength', { var: 'arr', outputVar: 'len' }),
          v2('v2SpliceArrayVar', { var: 'arr', ...t('start', '1'), ...t('item', 'm') }),
          v2('v2SliceArrayVar', { var: 'arr', ...t('start', '1'), ...t('end', '3'), outputVar: 'sl' }),
          v2('v2GetIndexOfValueInArrayVar', { var: 'arr', ...t('value', 'm'), outputVar: 'io' }),
          v2('v2GetIndexOfValueInArrayVar', { var: 'arr', ...t('value', 'nope'), outputVar: 'io2' }),
          v2('v2SetArrayVar', { var: 'arr', ...t('index', '1'), ...t('value', 'S') }),
          v2('v2SetArrayVar', { var: 'arr', ...t('index', 'x'), ...t('value', 'ignored') }),
          v2('v2SetArrayVar', { var: 'arr', ...t('index', '6'), ...t('value', 'far') }),
          v2('v2RemoveIndexFromArrayVar', { var: 'arr', ...t('index', '0') }),
          v2('v2ShiftArrayVar', { var: 'arr', outputVar: 'sh' }),
          v2('v2PopArrayVar', { var: 'arr', outputVar: 'po' }),
          v2('v2GetArrayVarLength', { var: 'arr', outputVar: 'len2' }),
        ],
        { chat: { scriptstate: { $pv: 'fromvar', $one: '1' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $g0: 'z', $g1: 'a', $g99: 'null', $len: '4', $io: '1' }),
    )
  })

  it('배열이 아닌 변수와 비어 있는 배열은 실패 경로로 간다', async () => {
    await expectParity(
      sc(
        [
          v2('v2PushArrayVar', { var: 'bad', ...t('value', 'a') }),
          v2('v2PopArrayVar', { var: 'bad2', outputVar: 'p2' }),
          v2('v2ShiftArrayVar', { var: 'bad3', outputVar: 's3' }),
          v2('v2UnshiftArrayVar', { var: 'bad4', ...t('value', 'a') }),
          v2('v2SpliceArrayVar', { var: 'bad5', ...t('start', '0'), ...t('item', 'a') }),
          v2('v2SliceArrayVar', { var: 'bad6', ...t('start', '0'), ...t('end', '1'), outputVar: 'sl6' }),
          v2('v2GetIndexOfValueInArrayVar', { var: 'bad7', ...t('value', 'a'), outputVar: 'io7' }),
          v2('v2RemoveIndexFromArrayVar', { var: 'bad8', ...t('index', '0') }),
          v2('v2GetArrayVarLength', { var: 'bad9', outputVar: 'len9' }),
          v2('v2GetArrayVar', { var: 'bad10', ...t('index', '0'), outputVar: 'g10' }),
          v2('v2SetArrayVar', { var: 'bad11', ...t('index', '0'), ...t('value', 'x') }),
          v2('v2PopArrayVar', { var: 'empty', outputVar: 'pe' }),
          v2('v2ShiftArrayVar', { var: 'empty', outputVar: 'she' }),
        ],
        { chat: { scriptstate: { $bad: 'oops', $bad2: 'oops', $bad3: 'oops', $bad4: 'oops', $bad5: 'oops', $bad6: 'oops', $bad7: 'oops', $bad8: 'oops', $bad9: 'oops', $bad10: 'oops', $bad11: 'oops', $empty: '[]' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $bad: '[]', $p2: 'null', $len9: '0', $g10: 'null', $io7: '-1', $pe: 'null' }),
    )
  })
})

describe('V2 사전', () => {
  it('사전 효과 전부와 실패 경로 (2640-2750)', async () => {
    await expectParity(
      sc(
        [
          v2('v2MakeDictVar', { var: 'd' }),
          v2('v2SetDictVar', { var: 'd', varType: 'var', ...t('key', 'k1'), ...t('value', 'v1') }),
          v2('v2SetDictVar', { var: 'd', varType: 'var', ...r('key', 'kn'), ...r('value', 'vv') }),
          v2('v2SetDictVar', { var: 'd', varType: 'value', ...t('key', 'k3'), ...t('value', 'v3') }),
          v2('v2GetDictVar', { var: 'd', varType: 'var', ...t('key', 'k1'), outputVar: 'g1' }),
          v2('v2GetDictVar', { var: 'd', varType: 'var', ...t('key', 'zz'), outputVar: 'g2' }),
          v2('v2GetDictVar', { var: '{"a":"1"}', varType: 'value', ...t('key', 'a'), outputVar: 'g3' }),
          v2('v2HasDictKey', { var: 'd', varType: 'var', ...t('key', 'k1'), outputVar: 'h1' }),
          v2('v2HasDictKey', { var: 'd', varType: 'var', ...t('key', 'nope'), outputVar: 'h2' }),
          v2('v2HasDictKey', { var: 'notjson', varType: 'value', ...t('key', 'x'), outputVar: 'h3' }),
          v2('v2GetDictSize', { var: 'd', varType: 'var', outputVar: 'sz' }),
          v2('v2GetDictKeys', { var: 'd', varType: 'var', outputVar: 'ks' }),
          v2('v2GetDictValues', { var: 'd', varType: 'var', outputVar: 'vs' }),
          v2('v2DeleteDictKey', { var: 'd', varType: 'var', ...t('key', 'k1') }),
          v2('v2DeleteDictKey', { var: 'd', varType: 'value', ...t('key', 'k_other') }),
          v2('v2GetDictSize', { var: 'd', varType: 'var', outputVar: 'sz2' }),
          v2('v2ClearDict', { var: 'd' }),
          v2('v2GetDictSize', { var: 'd', varType: 'var', outputVar: 'sz3' }),
          // 사전이 아닌 변수
          v2('v2SetDictVar', { var: 'bad', varType: 'var', ...t('key', 'k'), ...t('value', 'v') }),
          v2('v2DeleteDictKey', { var: 'bad2', varType: 'var', ...t('key', 'k') }),
          v2('v2GetDictSize', { var: 'bad3', varType: 'var', outputVar: 'sz4' }),
          v2('v2GetDictKeys', { var: 'bad3', varType: 'var', outputVar: 'ks4' }),
          v2('v2GetDictValues', { var: 'bad3', varType: 'var', outputVar: 'vs4' }),
        ],
        { chat: { scriptstate: { $kn: 'dyn', $vv: 'dynv', $bad: 'oops', $bad2: 'oops', $bad3: 'oops' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $g1: 'v1', $g2: 'null', $g3: '1', $h1: '1', $h2: '0', $h3: '0', $sz: '2', $sz2: '1', $sz3: '0', $sz4: '0', $ks4: '[]' }),
    )
  })
})

describe('V2 로어북', () => {
  const lore = () => [
    { key: 'k1', comment: 'Alpha', content: 'c1', mode: 'normal', insertorder: 10, alwaysActive: false, secondkey: '', selective: false },
    { key: 'k2', comment: 'Beta', content: 'c2', mode: 'normal', insertorder: 20, alwaysActive: false, secondkey: '', selective: false },
    { key: 'k3', comment: 'alphabet', content: 'c3 {{char}}', mode: 'normal', insertorder: 30, alwaysActive: true, secondkey: '', selective: false },
  ]

  it('읽기 효과 (2473-2608)', async () => {
    await expectParity(
      sc(
        [
          v2('v2GetLorebookCountNew', { outputVar: 'n' }),
          v2('v2GetAllLorebooks', { outputVar: 'all' }),
          v2('v2GetLorebookByName', { ...t('name', 'alpha'), outputVar: 'byname' }),
          v2('v2GetLorebookByName', { ...r('name', 'nm'), outputVar: 'byname2' }),
          v2('v2GetLorebookByIndex', { ...t('index', '1'), outputVar: 'byidx' }),
          v2('v2GetLorebookByIndex', { ...t('index', '9'), outputVar: 'byidx2' }),
          v2('v2GetLorebookByIndex', { ...t('index', 'x'), outputVar: 'byidx3' }),
          v2('v2GetLorebookCount', { outputVar: 'n2' }),
          v2('v2GetLorebookEntry', { ...t('index', '0'), outputVar: 'entry' }),
          v2('v2GetLorebook', { ...t('target', 'k1'), outputVar: 'tgt' }),
          v2('v2GetLorebookIndexViaName', { ...t('name', 'Alpha'), outputVar: 'ivn' }),
        ],
        { char: { globalLore: lore() }, chat: { scriptstate: { $nm: 'beta' } } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $n: '3', $byname: '[0,2]', $byname2: '[1]', $byidx: 'c2', $byidx2: 'null', $byidx3: 'null', $n2: '3' }),
    )
  })

  it('쓰기 효과: 만들기, 고치기, 지우기, 항상 켜기 (2536-2608)', async () => {
    await expectParity(
      sc(
        [
          v2('v2CreateLorebook', { ...t('name', 'New'), ...t('key', 'nk'), ...t('content', 'nc {{char}}'), ...t('insertOrder', '55') }),
          v2('v2CreateLorebook', { ...t('name', 'New2'), ...t('key', 'nk2'), ...t('content', 'nc2'), ...t('insertOrder', 'x') }),
          v2('v2ModifyLorebookByIndex', { ...t('index', '0'), ...t('name', 'N:{{slot}}'), ...t('key', 'K:{{slot}}'), ...t('content', 'C:{{slot}}'), ...t('insertOrder', '{{slot}}') }),
          v2('v2ModifyLorebookByIndex', { ...t('index', '1'), ...t('name', 'only'), ...t('key', 'k'), ...t('content', 'c'), ...t('insertOrder', '7') }),
          v2('v2ModifyLorebookByIndex', { ...t('index', '99'), ...t('name', 'no'), ...t('key', 'k'), ...t('content', 'c'), ...t('insertOrder', '7') }),
          v2('v2SetLorebookAlwaysActive', { ...t('index', '1'), value: true }),
          v2('v2SetLorebookAlwaysActive', { ...t('index', '77'), value: true }),
          v2('v2DeleteLorebookByIndex', { ...t('index', '2') }),
          v2('v2DeleteLorebookByIndex', { ...t('index', '55') }),
          v2('v2GetLorebookCountNew', { outputVar: 'n' }),
        ],
        { char: { globalLore: lore() } },
      ),
      (o) => {
        expect(vars(o).$n).toBe('4')
        expect(o.state.char0.globalLore.length).toBe(4)
        expect(o.state.char0.globalLore[0].comment).toBe('N:Alpha')
      },
    )
  })

  it('배열 모양 항목을 쓰는 v2ModifyLorebook, v2GetLorebook, v2SetLorebookActivation, v2GetLorebookEntry (1979-2035)', async () => {
    await expectParity(
      sc(
        [
          v2('v2GetLorebook', { ...t('target', 'T1'), outputVar: 'g1' }),
          v2('v2GetLorebook', { ...t('target', 'zz'), outputVar: 'g2' }),
          v2('v2GetLorebookEntry', { ...t('index', '1'), outputVar: 'e1' }),
          v2('v2GetLorebookEntry', { ...t('index', 'x'), outputVar: 'e2' }),
          v2('v2GetLorebookIndexViaName', { ...t('name', 'T2'), outputVar: 'iv' }),
          v2('v2ModifyLorebook', { ...t('target', 'T1'), ...t('value', 'new') }),
          v2('v2SetLorebookActivation', { ...t('index', '1'), value: true }),
          v2('v2GetLorebook', { ...t('target', 'T1'), outputVar: 'g3' }),
        ],
        { char: { globalLore: [['T1', 'old', false], ['T2', 'two', false]] } },
      ),
      (o) => expect(vars(o)).toMatchObject({ $g1: 'old', $g2: 'null', $e1: 'two', $iv: '1', $g3: 'new' }),
    )
  })

  it('lore 가 없을 때(globalLore 빈 값)', async () => {
    await expectParity(sc([v2('v2GetLorebookCountNew', { outputVar: 'n' }), v2('v2GetAllLorebooks', { outputVar: 'all' })], { char: { globalLore: [] } }), (o) => expect(vars(o)).toMatchObject({ $n: '0', $all: '[]' }))
  })
})

describe('V2 캐릭터, 페르소나, 작가 노트', () => {
  it('읽기와 쓰기 (2119-2160, 2440-2470, 2590-2630)', async () => {
    await expectParity(
      sc(
        [
          v2('v2GetCharacterDesc', { outputVar: 'd0' }),
          v2('v2SetCharacterDesc', { ...t('value', 'NewDesc {{char}}') }),
          v2('v2GetCharacterDesc', { outputVar: 'd1' }),
          v2('v2GetReplaceGlobalNote', { outputVar: 'r0' }),
          v2('v2SetReplaceGlobalNote', { ...t('value', 'RGN') }),
          v2('v2GetReplaceGlobalNote', { outputVar: 'r1' }),
          v2('v2GetAuthorNote', { outputVar: 'a0' }),
          v2('v2SetAuthorNote', { ...t('value', 'AN {{char}}') }),
          v2('v2GetAuthorNote', { outputVar: 'a1' }),
          v2('v2GetPersonaDesc', { outputVar: 'p0' }),
          v2('v2SetPersonaDesc', { ...t('value', 'PD') }),
          v2('v2GetPersonaDesc', { outputVar: 'p1' }),
        ],
        { char: { desc: 'OldDesc', replaceGlobalNote: 'OldRGN' }, db: { personas: [{ name: 'P', personaPrompt: 'saved', icon: '', note: '' }], selectedPersona: 0, personaPrompt: '' } },
      ),
      (o) => {
        expect(vars(o)).toMatchObject({ $d0: 'OldDesc', $d1: 'NewDesc Tchar', $r0: 'OldRGN', $r1: 'RGN', $a0: 'NOTE', $a1: 'AN Tchar', $p0: 'saved', $p1: 'PD' })
        expect(o.state.personaPrompt).toBe('PD')
      },
    )
  })

  it('페르소나가 없으면 v2SetPersonaDesc 는 아무것도 하지 않는다', async () => {
    await expectParity(sc([v2('v2SetPersonaDesc', { ...t('value', 'PD') }), v2('v2GetPersonaDesc', { outputVar: 'p1' })], { db: { personas: [], selectedPersona: 0, personaPrompt: 'cur' } }), (o) => expect(vars(o).$p1).toBe('cur'))
  })

  it('displayMode 에서는 작가 노트를 DB 에 쓰지 않는다 (2606-2618)', async () => {
    await expectParity(
      {
        mode: 'start',
        arg: { displayMode: true, tempVars: {} },
        char: { lowLevelAccess: true, triggerscript: [trig([v2('v2SetAuthorNote', { ...t('value', 'X') }), v2('v2GetAuthorNote', { outputVar: 'a' })], { type: 'start' })] },
        chat: { note: 'N0' },
      },
      (o) => {
        expect(o.value.tempVars.a).toBe('X')
        expect(o.state.char0.chats[0].note).toBe('X')
      },
    )
  })
})

describe('V2 화면, 알림, AI, 이미지, 유사도', () => {
  it('v2UpdateGUI, v2UpdateChatAt 의 화면 갱신 사건 (2376-2386)', async () => {
    await expectParity(
      sc([v2('v2UpdateChatAt', { index: '1' }), v2('v2UpdateChatAt', { index: '1' }), v2('v2UpdateGUI', {}), v2('v2UpdateChatAt', { index: '2' }), setv('x', '1')]),
      (o) => expect(o.screen).toEqual(['chat:1', 'chat:1', 'gui', 'chat:2', 'gui']),
    )
  })

  it('변수가 바뀌었으면 끝에서 화면을 한 번 갱신한다 (2822-2826)', async () => {
    await expectParity(sc([setv('x', '1'), setv('y', '2')]), (o) => expect(o.screen).toEqual(['gui']))
    await expectParity(sc([setv('x', '1')], { chat: { scriptstate: { $x: '1' } } }), (o) => expect(o.screen).toEqual([]))
  })

  it('v2ShowAlert, v2GetAlertInput, v2GetAlertSelect (1936-1945, 2320-2350)', async () => {
    await expectParity(
      sc(
        [
          v2('v2ShowAlert', { ...t('value', 'Hi {{char}}') }),
          v2('v2ShowAlert', { ...r('value', 'msg') }),
          v2('v2GetAlertInput', { ...t('display', 'Name?'), outputVar: 'in1' }),
          v2('v2GetAlertInput', { ...r('display', 'msg'), outputVar: 'in2' }),
          v2('v2GetAlertSelect', { ...t('display', 'Pick'), ...t('value', 'a|b|c'), outputVar: 'sel' }),
          v2('v2GetAlertSelect', { ...r('display', 'msg'), ...r('value', 'opts'), outputVar: 'sel2' }),
        ],
        { inputs: ['typed1', 'typed2'], selects: ['1', '0'], chat: { scriptstate: { $msg: 'from var', $opts: 'x|y' } } },
      ),
      (o) => {
        expect(o.alerts.map((a) => a.type)).toEqual(['normal', 'normal', 'input', 'input', 'select', 'select'])
        expect(vars(o)).toMatchObject({ $in1: 'typed1', $in2: 'typed2', $sel: '1', $sel2: '0' })
      },
    )
  })

  it('v2GetAlertSelect: display 가 있고 답이 없으면 접두어가 붙은 문자열이 알림에 남고 ""가 돌아온다 (2340, alert.ts:130-140)', async () => {
    const unanswered = ['__DISPLAY__Pick Tchar||a||b']
    await expectParity(
      sc([v2('v2GetAlertSelect', { ...t('display', 'Pick {{char}}'), ...t('value', 'a|b'), outputVar: 'sel' }), setv('after', '1')]),
      (o) => {
        expect(o.alerts).toEqual([{ type: 'select', msg: '__DISPLAY__Pick Tchar||a||b' }])
        expect(o.selectUnanswered).toEqual(unanswered)
        expect(vars(o)).toMatchObject({ $sel: '', $after: '1' })
      },
      { unanswered },
    )
  })

  it('v2GetAlertSelect: display 가 빈 글자여도 접두어가 붙는다', async () => {
    const unanswered = ['__DISPLAY__||a||b']
    await expectParity(
      sc([v2('v2GetAlertSelect', { ...t('display', ''), ...t('value', 'a|b'), outputVar: 'sel' })]),
      (o) => expect(o.alerts).toEqual([{ type: 'select', msg: '__DISPLAY__||a||b' }]),
      { unanswered },
    )
  })

  it('showAlert select: 항목 안의 || 는 그대로 이어 붙고, 답이 없으면 "" (1444-1478, alert.ts:130-140)', async () => {
    const unanswered = ['x||y||z']
    await expectParity(
      sc([{ type: 'showAlert', alertType: 'select', value: 'x||y§z', inputVar: 'sel' }, setv('after', '1')]),
      (o) => {
        expect(o.alerts).toEqual([{ type: 'select', msg: 'x||y||z' }])
        expect(vars(o)).toMatchObject({ $sel: '', $after: '1' })
      },
      { unanswered },
    )
    await expectParity(
      sc([{ type: 'showAlert', alertType: 'select', value: 'x||y§z', inputVar: 'sel' }], { selects: ['1'] }),
      (o) => expect(vars(o)).toMatchObject({ $sel: '1' }),
    )
  })

  it('v2GetAlertSelect: 항목 안의 | 는 항목을 나눈다 (빈 항목은 || 를 만든다)', async () => {
    const unanswered = ['__DISPLAY__D||a||||b']
    await expectParity(
      sc([v2('v2GetAlertSelect', { ...t('display', 'D'), ...t('value', 'a||b'), outputVar: 'sel' })]),
      (o) => expect(o.alerts).toEqual([{ type: 'select', msg: '__DISPLAY__D||a||||b' }]),
      { unanswered },
    )
  })

  it('v2RunLLM: 스트리밍 아님, 스트리밍, 실패, 여러 줄, submodel, ChatML (1908-1935)', async () => {
    const run = (llm: any, extra: any = {}) =>
      sc([v2('v2RunLLM', { ...t('value', 'hi {{char}}'), model: 'model', outputVar: 'o', ...extra })], { llm })
    await expectParity(run(ok), (o) => {
      expect(vars(o)).toEqual({ $o: 'ok' })
      expect(o.calls[0][1]).toMatchObject({ useStreaming: false, model: 'model', noMultiGen: true })
    })
    await expectParity(run(() => ({ type: 'streaming', chunks: [{ '0': 'he' }, { '0': 'llo' }] }), { streaming: true }), (o) => {
      // 스트림 조각은 이어붙이지 않고 마지막 조각이 값이 된다(원본 collectStreamingText)
      expect(vars(o).$o).toBe('llo')
      expect(o.calls[0][1].useStreaming).toBe(true)
    })
    await expectParity(run(() => ({ type: 'streaming', chunks: [{ '0': 'abc', '1': 'x' }, { '0': 'abcde' }] }), { streaming: true }), (o) => expect(vars(o).$o).toBeDefined())
    await expectParity(run(() => ({ type: 'fail', result: 'boom' })), (o) => expect(vars(o)).toEqual({ $o: 'null' }))
    await expectParity(run(() => ({ type: 'multiline', result: [['user', 'x']] })), (o) => expect(vars(o)).toEqual({ $o: 'null' }))
    await expectParity(run(ok, { model: 'submodel' }), (o) => expect(o.calls[0][1].model).toBe('submodel'))
    await expectParity(
      sc([v2('v2RunLLM', { ...r('value', 'prompt'), model: 'model', outputVar: 'o' })], { llm: ok, chat: { scriptstate: { $prompt: '<|im_start|>system\nBe {{char}}<|im_end|>\n<|im_start|>user\nhey<|im_end|>' } } }),
      (o) => expect(o.calls[0][1].formated.length).toBe(2),
    )
    await expectParity(sc([v2('v2RunLLM', { ...t('value', 'hi'), model: 'model', outputVar: 'o' })], { llm: ok, char: { lowLevelAccess: false } }), (o) => expect(o.calls).toEqual([]))
  })

  it('v2ImgGen: 실패(원본 generateAIImage 그대로)와 성공 (1884-1900)', async () => {
    const eff = v2('v2ImgGen', { ...t('value', 'cat {{char}}'), ...t('negValue', 'ugly'), outputVar: 'img' })
    await expectParity(sc([eff]), (o) => expect(vars(o)).toEqual({ $img: 'null' }))
    await expectParity(sc([eff], { imageSrc: 'data:image/png;base64,AAAA' }), (o) => {
      expect(vars(o)).toEqual({ $img: '{{inlay::inlay-id}}' })
      expect(o.calls.map((c) => c[0])).toEqual(['generateAIImage', 'writeInlayImage'])
    })
    await expectParity(sc([eff], { imageSrc: '' }), (o) => expect(vars(o)).toEqual({ $img: 'null' }))
    await expectParity(sc([eff], { imageSrc: 'x', char: { lowLevelAccess: false } }), (o) => expect(o.calls).toEqual([]))
  })

  it('v2CheckSimilarity (1901-1907)', async () => {
    await expectParity(
      sc([v2('v2CheckSimilarity', { ...t('source', 'q'), ...t('value', 'a§b§c'), outputVar: 's' }), v2('v2CheckSimilarity', { ...r('source', 'sv'), ...r('value', 'vv'), outputVar: 's2' })], { similar: (c) => [c[1]], chat: { scriptstate: { $sv: 'qq', $vv: 'x§y' } } }),
      (o) => expect(vars(o)).toEqual({ $s: 'b', $sv: 'qq', $vv: 'x§y', $s2: 'y' }),
    )
    await expectParity(sc([v2('v2CheckSimilarity', { ...t('source', 'q'), ...t('value', 'a'), outputVar: 's' })], { similar: () => [], char: { lowLevelAccess: false } }), (o) => expect(o.calls).toEqual([]))
  })

  it('v2ConsoleLog 와 v2Tokenize 가 서로 영향을 주지 않는다', async () => {
    await expectParity(sc([v2('v2ConsoleLog', { ...t('source', 'x') }), v2('v2Tokenize', { ...t('value', 'abc'), outputVar: 'tk' })]), (o) => {
      expect(o.console).toEqual([['x']])
    })
  })
})

describe('DB 대입 규칙 (dbWrite.ts 의 추정 검증)', () => {
  it('v2SetCharacterDesc → v2SetVar → v2SetCharacterDesc 순서에서 DB 의 scriptstate', async () => {
    await expectParity(
      sc([v2('v2SetCharacterDesc', { ...t('value', 'D1') }), setv('k', 'v1'), v2('v2SetCharacterDesc', { ...t('value', 'D2') }), setv('k2', 'v2')], { char: { desc: 'D0' } }),
      (o) => expect(o.state.char0.chats[0].scriptstate).toMatchObject({ $k: 'v1', $k2: 'v2' }),
    )
  })

  it('CBS {{setvar::k::v}} 를 효과 값에 넣은 뒤 v2SetVar', async () => {
    await expectParity(
      sc([v2('v2SetVar', { operator: '=', var: 'a', ...t('value', '{{setvar::k::cbs}}x') }), setv('b', '1'), v2('v2SetVar', { operator: '=', var: 'c', ...t('value', '{{getvar::k}}') })]),
      (o) => expect(o.state.char0.chats[0].scriptstate).toMatchObject({ $b: '1' }),
    )
    await expectParity(
      sc([setv('a', '1'), v2('v2SetVar', { operator: '=', var: 'cbs', ...t('value', '{{setvar::k::cbs}}') }), setv('b', '2')]),
      (o) => expect(o.state.char0.chats[0].scriptstate).toMatchObject({ $a: '1', $b: '2' }),
    )
  })

  it('command 의 setvar, addvar 가 DB 에 직접 쓴 뒤 트리거가 변수를 쓴다', async () => {
    await expectParity(
      sc(
        [setv('a', '1'), v2('v2Command', { ...t('value', 'setvar key=k val') }), setv('b', '2'), v2('v2Command', { ...t('value', 'addvar key=n 5') }), setv('c', '3'), v2('v2Command', { ...t('value', 'send hi') }), setv('d', '4')],
        { chat: { scriptstate: { $n: '3' } } },
      ),
      (o) => expect(o.state.char0.chats[0].scriptstate).toMatchObject({ $a: '1', $b: '2', $c: '3', $d: '4' }),
    )
  })

  it('채팅·캐릭터 쓰기와 변수 쓰기를 섞은 순서', async () => {
    await expectParity(
      sc([
        setv('v1', 'a'),
        v2('v2SetAuthorNote', { ...t('value', 'AN') }),
        setv('v2', 'b'),
        v2('v2CreateLorebook', { ...t('name', 'N'), ...t('key', 'k'), ...t('content', 'c'), ...t('insertOrder', '1') }),
        setv('v3', 'c'),
        v2('v2SetReplaceGlobalNote', { ...t('value', 'R') }),
        setv('v4', 'd'),
        v2('v2ModifyLorebookByIndex', { ...t('index', '0'), ...t('name', 'N2'), ...t('key', 'k2'), ...t('content', 'c2'), ...t('insertOrder', '2') }),
        setv('v5', 'e'),
        v2('v2SetCharacterDesc', { ...t('value', 'DD') }),
        setv('v6', 'f'),
      ], { char: { globalLore: [] } }),
      (o) => expect(Object.keys(o.state.char0.chats[0].scriptstate).length).toBe(6),
    )
  })

  it('runtrigger 가 DB 에 쓴 뒤 바깥 효과가 변수를 쓴다', async () => {
    await expectParity(
      {
        mode: 'manual',
        arg: { manualName: 'A' },
        char: {
          triggerscript: [
            trig([setv('o1', '1'), v2('v2RunTrigger', { target: 'B' }), setv('o2', '2'), v2('v2SetCharacterDesc', { ...t('value', 'AfterB') }), setv('o3', '3')], { comment: 'A' }),
            trig([setv('i1', '1'), v2('v2SetCharacterDesc', { ...t('value', 'InB') }), setv('i2', '2')], { comment: 'B' }),
          ],
        },
      },
      (o) => expect(Object.keys(o.state.char0.chats[0].scriptstate).length).toBe(5),
    )
  })
})

describe('DB 대입 뒤 복사본 변경', () => {
  // 원본은 트리거의 복사본 char 를 DB 에 그대로 대입한다(database.svelte.ts:750-755). 대입 뒤 복사본에 한 변경이 DB 에서 보이는지 비교한다.
  // 시작 DB 의 캐릭터에 globalLore 가 없는(undefined) 상태가 핵심이다.
  const noLore = { globalLore: undefined }
  const loreEntry = () => ({ key: 'k1', comment: 'Alpha', content: 'c1', mode: 'normal', insertorder: 10, alwaysActive: false, secondkey: '', selective: false })

  it('시작 DB 의 캐릭터에 globalLore 가 없는 상태가 원본 DB 에 실제로 들어간다', async () => {
    const o = await import('./helpers/triggerOriginal')
    const s = sc([setv('a', '1')], { char: noLore })
    const prep = await o.prepareOriginal(s)
    expect(prep.startDb.characters[0].globalLore).toBeUndefined()
    expect(prep.startDb.characters[0].name).toBe('Tchar')
  })

  it('A: v2SetCharacterDesc 뒤 v2GetLorebookCountNew (globalLore 없음)', async () => {
    await expectParity(sc([v2('v2SetCharacterDesc', { ...t('value', 'd1') }), v2('v2GetLorebookCountNew', { outputVar: 'n' })], { char: noLore }), (o) => {
      expect(o.returnKind, o.error).toBe('value')
      expect(o.state.char0.desc).toBe('d1')
      expect(vars(o).$n).toBe('0')
    })
  })

  it('B: v2SetReplaceGlobalNote 뒤 v2GetLorebookIndexViaName, v2GetLorebook (globalLore 없음)', async () => {
    await expectParity(
      sc([v2('v2SetReplaceGlobalNote', { ...t('value', 'g1') }), v2('v2GetLorebookIndexViaName', { ...t('name', 'x'), outputVar: 'iv' }), v2('v2GetLorebook', { ...t('target', 'x'), outputVar: 'g' })], { char: noLore }),
      (o) => {
        expect(o.returnKind, o.error).toBe('value')
        expect(o.state.char0.replaceGlobalNote).toBe('g1')
        expect(vars(o)).toMatchObject({ $iv: '-1', $g: 'null' })
      },
    )
  })

  it('C: v2SetCharacterDesc 뒤 v2ModifyLorebookByIndex 의 잘못된 index (globalLore 없음)', async () => {
    await expectParity(
      sc([v2('v2SetCharacterDesc', { ...t('value', 'd1') }), v2('v2ModifyLorebookByIndex', { ...t('index', '5'), ...t('name', 'n'), ...t('key', 'k'), ...t('content', 'c'), ...t('insertOrder', '1') })], { char: noLore }),
      (o) => {
        expect(o.returnKind, o.error).toBe('value')
        expect(o.state.char0.desc).toBe('d1')
      },
    )
  })

  it('C2: v2DeleteLorebookByIndex, v2SetLorebookAlwaysActive 의 잘못된 index (globalLore 없음)', async () => {
    await expectParity(
      sc([v2('v2SetCharacterDesc', { ...t('value', 'd1') }), v2('v2DeleteLorebookByIndex', { ...t('index', '5') })], { char: noLore }),
      (o) => expect(o.returnKind, o.error).toBe('value'),
    )
    await expectParity(
      sc([v2('v2SetCharacterDesc', { ...t('value', 'd1') }), v2('v2SetLorebookAlwaysActive', { ...t('index', '5'), value: true })], { char: noLore }),
      (o) => expect(o.returnKind, o.error).toBe('value'),
    )
  })

  it('D: v2SetCharacterDesc 뒤 v2SetLorebookActivation 이 TypeError (globalLore 없음)', async () => {
    await expectParity(
      sc([v2('v2SetCharacterDesc', { ...t('value', 'd1') }), v2('v2SetLorebookActivation', { ...t('index', '0'), value: true })], { char: noLore }),
      (o) => expect(o.returnKind).toBe('throw'),
    )
  })

  it('D2: v2GetLorebookCount, v2GetLorebookEntry, v2GetLorebookByIndex 같은 읽기 효과 (globalLore 없음)', async () => {
    await expectParity(
      sc([v2('v2SetCharacterDesc', { ...t('value', 'd1') }), v2('v2GetLorebookCount', { outputVar: 'n' }), v2('v2GetLorebookEntry', { ...t('index', '0'), outputVar: 'e' }), v2('v2GetLorebookByIndex', { ...t('index', '0'), outputVar: 'bi' })], { char: noLore }),
      (o) => expect(o.returnKind, o.error).toBe('value'),
    )
  })

  it('E: 대조군 - globalLore 가 있을 때 만들기, 항상 켜기, 설명 바꾸기', async () => {
    await expectParity(
      sc(
        [
          v2('v2CreateLorebook', { ...t('name', 'New'), ...t('key', 'nk'), ...t('content', 'nc'), ...t('insertOrder', '5') }),
          v2('v2SetLorebookAlwaysActive', { ...t('index', '0'), value: true }),
          v2('v2SetCharacterDesc', { ...t('value', 'd2') }),
        ],
        { char: { globalLore: [loreEntry()] } },
      ),
      (o) => {
        expect(o.returnKind, o.error).toBe('value')
        expect(o.state.char0.desc).toBe('d2')
        expect(o.state.char0.globalLore.length).toBe(2)
        expect(o.state.char0.globalLore[0].alwaysActive).toBe(true)
      },
    )
  })

  it('E2: 대조군 - 변수, 설명, 변수 뒤 abort 하면 scriptstate 가 DB 에 남는 모양', async () => {
    await expectParity(
      sc([setv('a', '1'), v2('v2SetCharacterDesc', { ...t('value', 'd1') }), setv('b', '2'), v2('v2MakeArrayVar', { var: '[x]' })]),
      (o) => {
        expect(o.returnKind).toBe('undefined')
        expect(o.state.char0.desc).toBe('d1')
      },
    )
  })

  // 중첩 실행: 안쪽 runTrigger 는 받은 char 를 복사한다(원본 triggers.ts:1070). 바깥·안쪽이 DB 에 넣은 보기 객체의 관계를 비교한다.
  const innerDesc = () => trig([v2('v2SetCharacterDesc', { ...t('value', 'InB') })], { comment: 'B' })

  it('F1: v2RunTrigger 안쪽이 설명을 바꾼 뒤 v2GetLorebookCountNew (globalLore 없음)', async () => {
    await expectParity(
      sc([], { char: { ...noLore, triggerscript: [trig([v2('v2RunTrigger', { target: 'B' }), v2('v2GetLorebookCountNew', { outputVar: 'n' })]), innerDesc()] } }),
      (o) => {
        expect(o.returnKind, o.error).toBe('value')
        expect(o.state.char0.desc).toBe('InB')
        expect(vars(o).$n).toBe('0')
        expect(o.state.char0.globalLore).toBeUndefined()
      },
    )
  })

  it('F2: runtrigger(v1) 안쪽이 설명을 바꾼 뒤 v2GetLorebookCountNew (globalLore 없음)', async () => {
    await expectParity(
      sc([], { char: { ...noLore, triggerscript: [trig([{ type: 'runtrigger', value: 'B' }, v2('v2GetLorebookCountNew', { outputVar: 'n' })]), innerDesc()] } }),
      (o) => {
        expect(o.returnKind, o.error).toBe('value')
        expect(o.state.char0.desc).toBe('InB')
        expect(vars(o).$n).toBe('0')
        expect(o.state.char0.globalLore).toBeUndefined()
      },
    )
  })

  it('F3: 바깥이 먼저 DB 에 넣은 뒤 안쪽이 덮는다', async () => {
    await expectParity(
      sc([], { char: { ...noLore, triggerscript: [trig([v2('v2SetCharacterDesc', { ...t('value', 'OutA') }), v2('v2RunTrigger', { target: 'B' }), v2('v2GetLorebookCountNew', { outputVar: 'n' })]), innerDesc()] } }),
      (o) => {
        expect(o.returnKind, o.error).toBe('value')
        expect(o.state.char0.desc).toBe('InB')
        expect(vars(o).$n).toBe('0')
      },
    )
  })

  it('F4: 바깥이 넣은 보기 객체를 안쪽이 건드리지 않는다', async () => {
    await expectParity(
      sc([], { char: { ...noLore, triggerscript: [trig([v2('v2SetCharacterDesc', { ...t('value', 'OutA') }), v2('v2RunTrigger', { target: 'B' }), v2('v2GetLorebookCountNew', { outputVar: 'n' })]), trig([setv('i', '1')], { comment: 'B' })] } }),
      (o) => {
        expect(o.returnKind, o.error).toBe('value')
        expect(o.state.char0.desc).toBe('OutA')
        expect(vars(o)).toMatchObject({ $i: '1', $n: '0' })
      },
    )
  })
})

describe('Lua (triggerlua)', () => {
  // 원본 runScripted 는 모드와 코드가 같으면 엔진을 다시 쓰므로 사례마다 코드가 다르다.
  let n = 0
  const luaScenario = (body: string, extra: any = {}) => {
    n += 1
    const code = `-- case ${n}\nfunction onStart(id)\n${body}\nend`
    return {
      mode: 'start',
      lua: true,
      char: { lowLevelAccess: true, triggerscript: [trig([{ type: 'triggerlua', code }, { type: 'setvar', operator: '=', var: 'after', value: '1' }], { type: 'start' })] },
      chat: { message: MSGS(), scriptstate: { $a: 'va' } },
      ...extra,
    }
  }

  it('변수 읽고 쓰기 (scriptings.ts:1560-1575)', async () => {
    await expectParity(luaScenario(`setChatVar(id, 'fromlua', 'yes')\nsetChatVar(id, 'copy', getChatVar(id, 'a'))`), (o) => expect(o.value.chat.scriptstate).toMatchObject({ $fromlua: 'yes', $copy: 'va', $after: '1' }))
  })

  it('stopSending: false 를 돌려주면 멈춘다', async () => {
    await expectParity(luaScenario(`return false`), (o) => expect(o.value.stopSending).toBe(true))
  })

  // 원본 Lua 는 트리거와 같은 알림 저장소, 화면 갱신 저장소를 쓴다. Lua 안의 알림과 화면 갱신이 트리거 결과에 같은 순서로 나와야 한다.
  it('Lua 안의 알림, 입력창, 선택창, 화면 갱신이 트리거의 것과 같은 순서로 나온다 (scriptings.ts:137-166, 313-332)', async () => {
    const code = [
      '-- case lua-alerts-order',
      'onStart = async(function(id)',
      "alertNormal(id, 'L1')",
      "alertError(id, 'L2')",
      "local a = alertInput(id, 'LQ'):await()",
      "local b = alertSelect(id, {'p','q'}):await()",
      "reloadDisplay(id)",
      "reloadChat(id, 0)",
      "setChatVar(id, 'got', a .. '/' .. b)",
      'end)',
    ].join('\n')
    await expectParity(
      {
        mode: 'start',
        lua: true,
        inputs: ['typed'],
        selects: ['1'],
        char: {
          lowLevelAccess: true,
          triggerscript: [
            trig(
              [
                { type: 'showAlert', alertType: 'normal', value: 'T1', inputVar: '' },
                { type: 'triggerlua', code },
                { type: 'showAlert', alertType: 'error', value: 'T2', inputVar: '' },
              ],
              { type: 'start' },
            ),
          ],
        },
        chat: { message: MSGS(), scriptstate: {} },
      },
      (o) => {
        expect(o.alerts).toEqual([
          { type: 'normal', msg: 'T1' },
          { type: 'normal', msg: 'L1' },
          { type: 'error', msg: 'L2' },
          { type: 'input', msg: 'LQ' },
          { type: 'select', msg: 'p||q' },
          { type: 'error', msg: 'T2' },
        ])
        expect(o.screen).toContain('gui')
        expect(o.value.chat.scriptstate.$got).toBe('typed/1')
      },
    )
  })

  it('Lua 의 alertSelect 에 답이 없으면 알림 문자열이 답 없음에 남고 "" 가 돌아온다', async () => {
    const unanswered = ['p||q']
    const code = [
      '-- case lua-select-unanswered',
      'onStart = async(function(id)',
      "local b = alertSelect(id, {'p','q'}):await()",
      "setChatVar(id, 'got', '[' .. b .. ']')",
      'end)',
    ].join('\n')
    await expectParity(
      {
        mode: 'start',
        lua: true,
        char: { lowLevelAccess: true, triggerscript: [trig([{ type: 'triggerlua', code }], { type: 'start' })] },
        chat: { message: MSGS(), scriptstate: {} },
      },
      (o) => expect(o.value.chat.scriptstate.$got).toBe('[]'),
      { unanswered },
    )
  })

  it('채팅 메시지 바꾸기', async () => {
    await expectParity(luaScenario(`addChat(id, 'user', 'from lua')\nsetChat(id, 0, 'changed')`), (o) => {
      expect(o.value.chat.message.at(-1).data).toBe('from lua')
      expect(o.value.chat.message[0].data).toBe('changed')
    })
  })
})

// ==== 다음 구역 ====

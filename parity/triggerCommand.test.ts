// 명령 교차 확인: 원본 processMultiCommand(reference/src/ts/process/command.ts)를 실제로 실행해 이 프로젝트(src/engine/trigger/command.ts)와 비교한다.
// 바깥 세계(알림창 답, 읽어 주기, 보내기)만 가짜다. 비교: 반환값(false, undefined, 오류 포함), DB 의 채팅, 알림 목록, 바깥 호출 인자.
import { describe, expect, it } from 'vitest'
import { expectParity } from './helpers/trigger'
import { cmd, MSGS, trig, vars } from './fixtures/trigger'

const msgs = (o: { state: any }): any[] => o.state.char0.chats[0].message

describe('입력과 알림 명령 (command.ts:48-90)', () => {
  it('input: 입력창 답을 돌려준다', async () => {
    await expectParity(cmd('input Name? {{char}}', { inputs: ['bob'] }), (o) => {
      expect(o.value).toBe('bob')
      expect(o.alerts).toEqual([{ type: 'input', msg: 'Name? Tchar' }])
    })
  })

  it('echo, popup: 알림을 띄우고 앞 값을 그대로 둔다', async () => {
    await expectParity(cmd('pass start | echo hi {{char}} | popup second'), (o) => {
      expect(o.value).toBe('start')
      expect(o.alerts).toEqual([{ type: 'normal', msg: 'hi Tchar' }, { type: 'normal', msg: 'second' }])
    })
  })

  it('pass', async () => {
    await expectParity(cmd('pass hello   world'), (o) => expect(o.value).toBe('hello world'))
    await expectParity(cmd('/pass slash'), (o) => expect(o.value).toBe('slash'))
  })

  it('buttons: 선택창 답, 라벨이 배열이 아님, 라벨 없음, 깨진 JSON', async () => {
    await expectParity(cmd('buttons labels=["a","b"]', { selects: ['1'] }), (o) => {
      expect(o.value).toBe('1')
      expect(o.alerts.map((a) => a.type)).toEqual(['select'])
    })
    await expectParity(cmd('pass keep | buttons labels={"a":1}'), (o) => expect(o.value).toBe('keep'))
    await expectParity(cmd('pass keep | buttons'), (o) => expect(o.value).toBe('keep'))
    await expectParity(cmd('pass keep | buttons labels=[bad'), (o) => expect(o.value).toBe('keep'))
  })

  it('setinput 은 false', async () => {
    await expectParity(cmd('pass x | setinput hello | pass y'), (o) => expect(o.value).toBe(false))
  })

  it('speak', async () => {
    await expectParity(cmd('speak hello {{char}}'), (o) => expect(o.calls).toEqual([['speak', 'Tchar', 'hello Tchar']]))
  })

  it('? 도움말', async () => {
    await expectParity(cmd('?'), (o) => {
      expect(o.value).toBe('help')
      expect(o.alerts.map((a) => a.type)).toEqual(['markdown'])
    })
  })

  it('모르는 명령은 false', async () => {
    await expectParity(cmd('nosuchcommand a b'), (o) => expect(o.value).toBe(false))
    await expectParity(cmd('pass a | nosuchcommand | pass b'), (o) => expect(o.value).toBe(false))
  })
})

describe('채팅 명령 (command.ts:101-176)', () => {
  it('send, sendas, comment', async () => {
    await expectParity(cmd('send hi {{char}} | sendas yo | comment note here'), (o) => {
      expect(msgs(o).map((m) => [m.role, m.data])).toEqual([
        ['user', 'u0 apple'],
        ['char', 'c1 {{char}} banana'],
        ['user', 'u2 Cherry'],
        ['user', 'hi Tchar'],
        ['char', 'yo<Comment>\nnote here\n</Comment>'],
      ])
    })
  })

  it('cut: 범위, 번호, 채팅 id', async () => {
    await expectParity(cmd('cut 0-2'), (o) => expect(msgs(o).length).toBe(2))
    await expectParity(cmd('cut 1'), (o) => expect(msgs(o).length).toBe(1))
    const withIds = [
      { role: 'user', data: 'a', chatId: 'x1' },
      { role: 'char', data: 'b', chatId: 'x2' },
      { role: 'user', data: 'c', chatId: 'x1' },
    ]
    await expectParity(cmd('cut x1', { chat: { message: withIds } }), (o) => expect(msgs(o).map((m) => m.data)).toEqual(['b']))
  })

  it('del', async () => {
    await expectParity(cmd('del 2'), (o) => expect(msgs(o).length).toBe(2))
    await expectParity(cmd('del abc'), (o) => expect(msgs(o).length).toBe(3))
  })

  it('len', async () => {
    await expectParity(cmd('len ["a","b","c"]'), (o) => expect(o.value).toBe('3'))
    await expectParity(cmd('pass keep | len {"a":1}'), (o) => expect(o.value).toBe('keep'))
  })

  it('multisend: 나눠 보내고 sendChat(-1) 을 부른다, clear 는 매번 비운다', async () => {
    await expectParity(cmd('multisend "a|||b"'), (o) => {
      expect(o.value).toBe('')
      expect(o.calls.map((c) => c[0])).toEqual(['sendChat', 'sendChat'])
      expect(o.calls[0]).toEqual(['sendChat', -1])
    })
    await expectParity(cmd('multisend clear{{unicodedecode::124}}{{unicodedecode::124}}{{unicodedecode::124}}x{{unicodedecode::124}}{{unicodedecode::124}}{{unicodedecode::124}}y'), (o) => {
      expect(msgs(o).map((m) => m.data)).toEqual(['y'])
      expect(o.calls.length).toBe(2)
    })
  })
})

describe('변수 명령 (command.ts:177-206)', () => {
  it('setvar, addvar, getvar', async () => {
    await expectParity(cmd('setvar key=a hello {{char}} | addvar key=n 5 | getvar key=a', { chat: { scriptstate: { $n: '3' } } }), (o) => {
      expect(o.value).toBe('hello Tchar')
      expect(vars(o)).toEqual({ $n: '8', $a: 'hello Tchar' })
    })
  })

  it('getvar: 값이 없으면 두 쪽 모두 같은 TypeError 로 reject 한다', async () => {
    await expectParity(cmd('getvar key=missing'), (o) => {
      expect(o.returnKind).toBe('throw')
      expect(o.error).toMatch(/^TypeError/)
    })
  })

  it('addvar: 없는 변수는 NaN', async () => {
    await expectParity(cmd('addvar key=none 5'), (o) => expect(vars(o).$none).toBe('NaN'))
  })
})

describe('test_lorebook, trigger (command.ts:207-243)', () => {
  const lore = [
    { key: 'apple', comment: 'A', content: 'about apple', mode: 'normal', insertorder: 10, alwaysActive: false, secondkey: '', selective: false },
    { key: 'zzz', comment: 'Z', content: 'never', mode: 'normal', insertorder: 20, alwaysActive: false, secondkey: '', selective: false },
    { key: 'x', comment: 'Always', content: 'always {{char}}', mode: 'normal', insertorder: 30, alwaysActive: true, secondkey: '', selective: false },
  ]

  it('test_lorebook: 켜진 항목과 JSON 결과', async () => {
    await expectParity(cmd('test_lorebook', { char: { globalLore: lore } }), (o) => {
      expect(o.alerts.length).toBe(1)
      expect(JSON.parse(o.value).actives.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('test_lorebook: 로어북이 비어 있을 때', async () => {
    await expectParity(cmd('test_lorebook', { char: { globalLore: [] } }), (o) => expect(JSON.parse(o.value).actives).toEqual([]))
  })

  const named = {
    triggerscript: [
      trig(
        [
          { type: 'setvar', operator: '=', var: 'ran', value: '1' },
          { type: 'impersonate', role: 'user', value: 'from trigger' },
        ],
        { comment: 'Name' },
      ),
    ],
  }

  it('trigger: 이름으로 수동 트리거를 돌리고 채팅을 바꾼다', async () => {
    await expectParity(cmd('trigger Name', { char: named }), (o) => {
      expect(o.value).toBeUndefined()
      expect(msgs(o).at(-1).data).toBe('from trigger')
      expect(vars(o)).toEqual({ $ran: '1' })
    })
  })

  it('trigger 뒤 | 로 이은 명령의 인자는 undefined 가 된다', async () => {
    await expectParity(cmd('trigger Name | echo after', { char: named }), (o) => expect(o.alerts).toEqual([{ type: 'normal', msg: 'after' }]))
    await expectParity(cmd('trigger Name | echo', { char: named }))
    await expectParity(cmd('trigger Name | pass', { char: named }))
  })

  it('trigger: 이름이 없으면 아무 일도 없다(트리거 id 만 비운다)', async () => {
    await expectParity(cmd('trigger Nope', { char: named, triggerIdBefore: 'prev' }), (o) => expect(o.triggerId).toBeNull())
  })
})

describe('분리와 치환 (command.ts:13-31, 246-262)', () => {
  it('따옴표 안의 | 는 나누지 않는다', async () => {
    await expectParity(cmd('pass "a|b"'), (o) => expect(o.value).toBe('"a|b"'))
    await expectParity(cmd('pass "a|b" | pass c'), (o) => expect(o.value).toBe('c'))
  })

  it('{{pipe}}, {{slot}} 치환과 CBS', async () => {
    await expectParity(cmd('pass first | pass got:{{pipe}} | pass slot:{{slot}} | pass {{char}}'), (o) => expect(o.value).toBe('Tchar'))
    await expectParity(cmd('pass first | pass got:{{pipe}} | pass slot:{{slot}}'), (o) => expect(o.value).toBe('slot:got:first'))
    await expectParity(cmd('pass a | pass'), (o) => expect(o.value).toBe('a'))
  })

  it('명령 앞뒤 공백과 이름 있는 인자', async () => {
    await expectParity(cmd('   pass   spaced   '), (o) => expect(o.value).toBe('spaced'))
    await expectParity(cmd('setvar key=a=b val'), (o) => expect(vars(o)).toBeDefined())
  })

  it('빈 명령', async () => {
    await expectParity(cmd(''), (o) => expect(o.value).toBe(false))
  })
})

void MSGS

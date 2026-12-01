// 채팅 보내기 교차 확인 2: 프롬프트 틀(항목 종류 전부), 로어북 위치, 정규식 스크립트, 트리거, 그룹 채팅.
// 방법과 가짜 바깥 세계는 parity/chat.test.ts 와 같다.
import { describe, expect, it, vi } from 'vitest'
import { chatChar, basicHistory, chatGroup, fullTemplate, lore, msg, oaiBody, trig } from './fixtures/chatCases'
import { debugOutcome } from './helpers/chatDebug'
import { runOriginalChat } from './helpers/chatOriginal'
import { runProjectChat } from './helpers/chatProject'
import { describeChatOutcome } from './helpers/chatWorld'
import type { ChatOutcome, ChatScenario } from './helpers/chatWorld'
import { jsonRes } from './helpers/llmCoreNet'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

async function same(sc: ChatScenario, guard?: (o: ChatOutcome) => void): Promise<ChatOutcome> {
  const original = await runOriginalChat(sc)
  debugOutcome(sc.name, original)
  const project = await runProjectChat(sc)
  expect(describeChatOutcome(project)).toEqual(describeChatOutcome(original))
  guard?.(original)
  return original
}

const oaiJson = (text: string) => jsonRes(oaiBody(text))

interface Over {
  name?: string
  char?: Record<string, any>
  messages?: any[]
  db?: Record<string, any>
  responses?: ChatScenario['responses']
  arg?: ChatScenario['arg']
  extra?: Partial<ChatScenario>
}

function one(o: Over = {}): ChatScenario {
  const char = chatChar('Alice', o.char)
  char.chats[0].message = o.messages ?? basicHistory()
  return {
    name: o.name ?? 'one',
    model: 'gpt4o',
    db: { characters: [char], openAIKey: 'KEY', requestRetrys: 0, ...o.db },
    responses: o.responses ?? [oaiJson('Fine, thanks')],
    arg: o.arg,
    ...o.extra,
  }
}

const body = (o: ChatOutcome) => JSON.parse(o.requests[0].body as string)
const lastMsg = (o: ChatOutcome) => {
  const m = o.db.characters[0].chats[0].message
  return m[m.length - 1]
}
const longHistory = (): any[] => [msg('char', 'Hello there'), msg('user', 'first question'), msg('char', 'first answer'), msg('user', 'second question'), msg('char', 'second answer'), msg('user', 'third question')]

describe('프롬프트 틀', () => {
  it('항목 종류를 모두 담은 틀', async () => {
    await same(
      one({
        messages: longHistory(),
        char: { desc: 'DESC {{char}}' },
        db: { promptTemplate: fullTemplate(), jailbreakToggle: true, personaPrompt: 'PERS', globalNote: 'GN', promptSettings: { assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false, utilOverride: false } },
      }),
      (o) => {
        expect(o.result).toBe(true)
        const text = JSON.stringify(body(o))
        for (const word of ['MAIN for Alice', 'JAILBREAK', '<persona>', '<desc>', 'default author note', 'MIDDLE', 'CHATML']) expect(text).toContain(word)
      },
    )
  })

  it('틀 + sendName, sendChatAsSystem, assistantPrefill, postEndInnerFormat', async () => {
    await same(
      one({
        messages: longHistory(),
        db: {
          promptTemplate: fullTemplate(),
          promptSettings: { assistantPrefill: 'PREFILL', postEndInnerFormat: '[[{{slot}}]]', sendChatAsSystem: true, sendName: true, utilOverride: false },
        },
      }),
      (o) => {
        expect(o.result).toBe(true)
      },
    )
  })

  it('틀 + 작가 노트가 채팅에 있고 chainOfThought 가 켜짐', async () => {
    const sc = one({
      messages: longHistory(),
      db: {
        chainOfThought: true,
        promptTemplate: fullTemplate(),
        promptSettings: { assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false, utilOverride: false, customChainOfThought: true },
      },
    })
    sc.db.characters[0].chats[0].note = 'CHAT NOTE'
    await same(sc, (o) => {
      expect(JSON.stringify(body(o))).toContain('CHAT NOTE')
    })
  })

  it('틀이 비어 있는 항목만 있는 경우', async () => {
    await same(one({ db: { promptTemplate: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }] } }), (o) => {
      expect(o.requests.length).toBe(1)
    })
  })
})

describe('로어북', () => {
  const entries = (): any[] => [
    lore({ key: 'apple', content: 'APPLE LORE', comment: 'plain' }),
    lore({ key: 'banana', content: '@@depth 1\nDEPTH LORE', comment: 'depth' }),
    lore({ key: 'cherry', content: '@@position before_desc\nBEFORE DESC LORE', comment: 'before' }),
    lore({ key: 'date', content: '@@position after_desc\nAFTER DESC LORE', comment: 'after' }),
    lore({ key: 'elder', content: '@@position personality\nPERSONALITY LORE', comment: 'personality' }),
    lore({ key: 'fig', content: '@@position scenario\nSCENARIO LORE', comment: 'scenario' }),
    lore({ key: 'grape', content: '@@role user\n@@depth 2\nROLE DEPTH LORE', comment: 'role' }),
    lore({ key: 'x', alwaysActive: true, content: 'ALWAYS LORE', comment: 'always', insertorder: 5 }),
    lore({ key: 'honey', content: 'plain {{position::pt_one}}', comment: 'tagged' }),
  ]
  const history = (): any[] => [msg('char', 'Hello there'), msg('user', 'apple banana cherry date elder fig grape honey')]

  it('위치별 로어북(일반, 깊이, 설명 앞뒤, 성격, 시나리오, 역할)', async () => {
    await same(one({ messages: history(), char: { globalLore: entries(), desc: 'DESC', personality: 'PERS', scenario: 'SCEN' } }), (o) => {
      const text = JSON.stringify(body(o))
      for (const w of ['APPLE LORE', 'DEPTH LORE', 'BEFORE DESC LORE', 'AFTER DESC LORE', 'PERSONALITY LORE', 'SCENARIO LORE', 'ROLE DEPTH LORE', 'ALWAYS LORE']) expect(text).toContain(w)
    })
  })

  it('프롬프트 틀 안에서의 로어북', async () => {
    await same(one({ messages: history(), char: { globalLore: entries() }, db: { promptTemplate: fullTemplate() } }), (o) => {
      expect(JSON.stringify(body(o))).toContain('ALWAYS LORE')
    })
  })

  it('채팅 안의 로컬 로어북과 정규식 키', async () => {
    const sc = one({ messages: history(), char: { globalLore: [lore({ key: 'zzz', content: 'NEVER' })] } })
    sc.db.characters[0].chats[0].localLore = [lore({ key: '/app.e/', useRegex: true, content: 'LOCAL REGEX LORE' })]
    await same(sc)
  })
})

describe('정규식 스크립트', () => {
  const scripts = (): any[] => [
    { comment: 'in', in: 'Hi', out: 'Greetings', type: 'editinput', flag: 'g', ableFlag: true },
    { comment: 'proc', in: 'question', out: 'query {{char}}', type: 'editprocess', flag: 'gi', ableFlag: true },
    { comment: 'out', in: 'thanks', out: 'THANKS', type: 'editoutput', flag: 'g', ableFlag: true },
    { comment: 'disp', in: 'Hello', out: 'Howdy', type: 'editdisplay', flag: 'g', ableFlag: true },
  ]

  it('입력·처리·출력·표시 스크립트가 걸린다', async () => {
    const sc = one({ char: { customscript: scripts() }, messages: [msg('char', 'Hello there'), msg('user', 'Hi, a question for you')] })
    await same(sc, (o) => {
      expect(JSON.stringify(body(o))).toContain('query Alice')
      expect(lastMsg(o).data).toContain('THANKS')
    })
  })

  it('프리셋 정규식(presetRegex)', async () => {
    await same(one({ db: { presetRegex: [{ comment: 'p', in: 'how', out: 'HOW', type: 'editprocess', flag: 'gi', ableFlag: true }] } }), (o) => {
      expect(JSON.stringify(body(o))).toContain('HOW')
    })
  })
})

describe('트리거', () => {
  it('시작 트리거(systemprompt, setvar)와 출력 트리거(impersonate)', async () => {
    const triggers = [
      trig('start', [
        { type: 'setvar', operator: '=', var: 'a', value: '1' },
        { type: 'systemprompt', location: 'historyend', value: 'TRIGGER SYS {{getvar::a}}' },
      ]),
      trig('output', [
        { type: 'setvar', operator: '+=', var: 'a', value: '5' },
        { type: 'impersonate', role: 'user', value: 'auto user line' },
      ]),
    ]
    await same(one({ char: { triggerscript: triggers } }), (o) => {
      expect(JSON.stringify(body(o))).toContain('TRIGGER SYS 1')
    })
  })

  it('시작 트리거가 stop 으로 프롬프트 보내기를 막는다', async () => {
    await same(one({ char: { triggerscript: [trig('start', [{ type: 'stop' }])] }, responses: [] }), (o) => {
      expect(o.requests.length).toBe(0)
    })
  })

  it('트리거 알림창(showAlert)에 답을 준다', async () => {
    await same(
      one({
        char: { triggerscript: [trig('start', [{ type: 'showAlert', alertType: 'normal', value: 'hello alert', inputVar: 'i' }], { lowLevelAccess: true })], lowLevelAccess: true },
      }),
      (o) => {
        expect(o.result).toBe(true)
      },
    )
  })
})

describe('그룹 채팅', () => {
  function group(over: Record<string, any> = {}, dbOver: Record<string, any> = {}): ChatScenario {
    const bob = chatChar('Bob', { desc: 'Bob desc' })
    const cara = chatChar('Cara', { desc: 'Cara desc' })
    const g = chatGroup('Team', [bob, cara], over)
    g.chats[0].message = [msg('char', 'Hello everyone', { saying: bob.chaId }), msg('user', 'What do you both think?')]
    return {
      name: 'group',
      model: 'gpt4o',
      db: { characters: [g, bob, cara], openAIKey: 'KEY', requestRetrys: 0, ...dbOver },
      responses: [oaiJson('Bob answers'), oaiJson('Cara answers')],
    }
  }
  const groupMsgs = (o: ChatOutcome) => o.db.characters[0].chats[0].message

  it('순서대로 모두 말한다(orderByOrder)', async () => {
    await same(group(), (o) => {
      expect(o.requests.length).toBe(2)
      expect(groupMsgs(o).length).toBe(4)
    })
  })

  it('말하기 정도가 0 이거나 꺼진 멤버는 건너뛴다', async () => {
    const sc = group({ characterTalks: [1, 0], characterActive: [true, true] })
    sc.responses = [oaiJson('only Bob')]
    await same(sc, (o) => {
      expect(o.requests.length).toBe(1)
    })
  })

  // 원본의 lodash shuffle 은 사례마다 고정하는 난수에 닿지 않는다(같은 입력에도 순서가 바뀐다. parity/chatExtras.test.ts 의 'lodash 의 shuffle 은 ...' 사례가 확인한다).
  // 그래서 여기서는 마지막 말에 모든 멤버의 이름이 들어 있어 섞기에 기대지 않고 순서가 정해지는 사례만 비교한다. 섞기에 기대는 사례는 chatExtras.test.ts 가 새로 불러온 lodash 위에서 비교한다.
  it('순서 규칙(orderByOrder 꺼짐)은 마지막 말에 불린 이름 순서를 따른다', async () => {
    const sc = group({ orderByOrder: false })
    sc.db.characters[0].chats[0].message[1].data = 'Cara Bob what do you both think'
    await same(sc, (o) => {
      expect(o.requests.length).toBe(2)
      expect(groupMsgs(o)[2].saying).toBe('chat-chaid-Cara')
    })
  })

  it('그룹 템플릿과 groupOtherBotRole', async () => {
    await same(group({}, { groupOtherBotRole: 'user', groupTemplate: '<{{char}}>{{slot}}</{{char}}>' }), (o) => {
      expect(o.requests.length).toBe(2)
    })
  })

  it('멤버를 한 명만 지정해 부른다(chatProcessIndex)', async () => {
    const sc = group()
    sc.index = 1
    sc.responses = [oaiJson('Cara only')]
    await same(sc, (o) => {
      expect(o.requests.length).toBe(1)
    })
  })

  it('첫 멤버가 실패하면 거기서 멈춘다', async () => {
    const sc = group()
    sc.responses = [jsonRes({ error: { message: 'down' } }, 500), oaiJson('never')]
    await same(sc, (o) => {
      expect(o.result).toBe(false)
      expect(o.requests.length).toBe(1)
    })
  })
})

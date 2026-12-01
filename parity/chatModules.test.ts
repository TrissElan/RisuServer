// 채팅 보내기 교차 확인 6: 모듈 고르기와 페르소나. 선택된 캐릭터가 첫 번째가 아닐 때도 같은 모듈·페르소나가 쓰이는지 비교한다.
// 이 프로젝트 쪽은 진짜 createModuleSelector, collectModule*, checkPersonaBinded 를 쓴다(parity/helpers/chatProject.ts).
// 방법과 가짜 바깥 세계는 parity/chat.test.ts 와 같다.
import { describe, expect, it, vi } from 'vitest'
import { chatChar, basicHistory, lore, msg, oaiBody, trig } from './fixtures/chatCases'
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

// 모듈 하나
const mod = (id: string, over: Record<string, any> = {}): any => ({ name: 'Module ' + id, description: '', id, ...over })
// 키와 상관없이 늘 켜지는 로어북 하나(내용으로 어느 모듈에서 왔는지 알아본다)
const always = (content: string): any => lore({ key: '', alwaysActive: true, content, comment: content })

// 두 캐릭터: 0번 Alice, 1번 Bob. 선택된 캐릭터는 Bob(1번)이다. 원본 DB 의 selectedCharID 로 정한다.
function two(o: { alice?: Record<string, any>; bob?: Record<string, any>; aliceChat?: Record<string, any>; bobChat?: Record<string, any>; db?: Record<string, any>; extra?: Partial<ChatScenario> } = {}): ChatScenario {
  const alice = chatChar('Alice', o.alice)
  alice.chats[0].message = basicHistory()
  Object.assign(alice.chats[0], o.aliceChat)
  const bob = chatChar('Bob', o.bob)
  bob.chats[0].message = [msg('char', 'Bob greets'), msg('user', 'hello there friend')]
  Object.assign(bob.chats[0], o.bobChat)
  return {
    name: 'two',
    model: 'gpt4o',
    db: { characters: [alice, bob], selectedCharID: 1, openAIKey: 'KEY', requestRetrys: 0, ...o.db },
    responses: [oaiJson('Fine, thanks')],
    ...o.extra,
  }
}

const bodyOf = (o: ChatOutcome) => String(o.requests[0].body)
const bobRoom = (o: ChatOutcome) => o.db.characters[1].chats[0]

describe('페르소나(선택된 캐릭터의 채팅에 묶인 것)', () => {
  const personas = [
    { id: 'p1', name: 'PersonaOne', personaPrompt: 'P1 PROMPT text', icon: 'icon-one.png', note: '' },
    { id: 'p2', name: 'PersonaTwo', personaPrompt: 'P2 PROMPT text', icon: 'icon-two.png', note: '' },
  ]

  it('두 번째 캐릭터의 채팅에 묶인 페르소나가 쓰이고 첫 캐릭터의 것은 쓰이지 않는다', async () => {
    await same(
      two({
        alice: { desc: 'Alice knows {{user}}' },
        bob: { desc: 'Bob knows {{user}}' },
        aliceChat: { bindedPersona: 'p1' },
        bobChat: { bindedPersona: 'p2' },
        db: { personas, username: 'Plain', personaPrompt: 'DB PERSONA PROMPT' },
      }),
      (o) => {
        expect(o.requests.length).toBe(1)
        const body = bodyOf(o)
        expect(body).toContain('Bob knows PersonaTwo')
        expect(body).toContain('P2 PROMPT text')
        expect(body).not.toContain('PersonaOne')
        expect(body).not.toContain('P1 PROMPT text')
        expect(body).not.toContain('DB PERSONA PROMPT')
      },
    )
  })

  it('선택된 캐릭터의 채팅에 묶인 페르소나가 없으면 설정의 사용자 이름과 페르소나 프롬프트를 쓴다', async () => {
    await same(
      two({
        bob: { desc: 'Bob knows {{user}}' },
        aliceChat: { bindedPersona: 'p1' },
        db: { personas, username: 'Plain', personaPrompt: 'DB PERSONA PROMPT' },
      }),
      (o) => {
        const body = bodyOf(o)
        expect(body).toContain('Bob knows Plain')
        expect(body).toContain('DB PERSONA PROMPT')
        expect(body).not.toContain('PersonaOne')
      },
    )
  })

  it('페르소나 프롬프트 안의 CBS 와 Lua 의 getPersonaDescription', async () => {
    const code = `
function onStart(id)
  setChatVar(id, 'pd', getPersonaDescription(id))
end
`
    await same(
      two({
        bob: { desc: 'Bob knows {{user}}', triggerscript: [trig('start', [{ type: 'triggerlua', code }])] },
        bobChat: { bindedPersona: 'p2' },
        db: { personas: [personas[0], { ...personas[1], personaPrompt: 'P2 says {{user}} and {{char}}' }], personaPrompt: 'unused fallback' },
      }),
      (o) => {
        expect(bodyOf(o)).toContain('P2 says PersonaTwo and Bob')
        expect(JSON.stringify(bobRoom(o).scriptstate)).toContain('P2 says PersonaTwo and Bob')
      },
    )
  })

  it('페르소나의 embeddedModule 이 켜진다(선택된 캐릭터의 채팅에 묶인 페르소나)', async () => {
    const embedded = mod('emb-1', { lorebook: [always('EMBEDDED MODULE LORE')] })
    const other = mod('emb-0', { lorebook: [always('OTHER PERSONA EMBEDDED LORE')] })
    await same(
      two({
        aliceChat: { bindedPersona: 'p1' },
        bobChat: { bindedPersona: 'p2' },
        db: {
          personas: [
            { ...personas[0], embeddedModule: other },
            { ...personas[1], embeddedModule: embedded },
          ],
          // 원본 getModules 는 id 로 db.modules 에서 찾는다(persona.embeddedModule?.id)
          modules: [embedded, other],
        },
      }),
      (o) => {
        const body = bodyOf(o)
        expect(body).toContain('EMBEDDED MODULE LORE')
        expect(body).not.toContain('OTHER PERSONA EMBEDDED LORE')
      },
    )
  })
})

describe('모듈을 켜는 길', () => {
  // 각 사례는 선택된 캐릭터(Bob)에서만 닿는 길이다. 첫 캐릭터(Alice)에는 아무 모듈도 켜 두지 않는다.
  const modules = [
    mod('m-db', { lorebook: [always('LORE FROM DB ENABLED')] }),
    mod('m-char', { lorebook: [always('LORE FROM CHARACTER')] }),
    mod('m-chat', { lorebook: [always('LORE FROM CHAT')] }),
    mod('m-ns-id', { namespace: 'my.namespace', lorebook: [always('LORE FROM NAMESPACE')] }),
    mod('m-int-1', { lorebook: [always('LORE FROM INTEGRATION ONE')] }),
    mod('m-int-2', { lorebook: [always('LORE FROM INTEGRATION TWO')] }),
    mod('m-off', { lorebook: [always('LORE NEVER ENABLED')] }),
  ]

  it('db.enabledModules', async () => {
    await same(two({ db: { modules, enabledModules: ['m-db'] } }), (o) => {
      expect(bodyOf(o)).toContain('LORE FROM DB ENABLED')
      expect(bodyOf(o)).not.toContain('LORE NEVER ENABLED')
    })
  })

  it('캐릭터의 modules(선택된 캐릭터의 것만)', async () => {
    await same(two({ alice: { modules: ['m-int-1'] }, bob: { modules: ['m-char'] }, db: { modules } }), (o) => {
      expect(bodyOf(o)).toContain('LORE FROM CHARACTER')
      expect(bodyOf(o)).not.toContain('LORE FROM INTEGRATION ONE')
    })
  })

  it('채팅의 modules(선택된 캐릭터의 지금 채팅 것만)', async () => {
    await same(two({ aliceChat: { modules: ['m-int-1'] }, bobChat: { modules: ['m-chat'] }, db: { modules } }), (o) => {
      expect(bodyOf(o)).toContain('LORE FROM CHAT')
      expect(bodyOf(o)).not.toContain('LORE FROM INTEGRATION ONE')
    })
  })

  it('namespace 로 찾는다(id 가 아니라 namespace 를 목록에 둔다)', async () => {
    await same(two({ bob: { modules: ['my.namespace'] }, db: { modules } }), (o) => {
      expect(bodyOf(o)).toContain('LORE FROM NAMESPACE')
    })
  })

  it('moduleIntergration 문자열(쉼표로 나뉘고 공백은 잘린다)', async () => {
    await same(two({ db: { modules, moduleIntergration: 'm-int-1 ,  m-int-2' } }), (o) => {
      expect(bodyOf(o)).toContain('LORE FROM INTEGRATION ONE')
      expect(bodyOf(o)).toContain('LORE FROM INTEGRATION TWO')
    })
  })

  it('같은 모듈이 여러 길로 켜져도 한 번만 쓰인다', async () => {
    await same(two({ bob: { modules: ['m-db', 'my.namespace'] }, bobChat: { modules: ['m-db'] }, db: { modules, enabledModules: ['m-db'], moduleIntergration: 'm-db' } }), (o) => {
      expect(bodyOf(o).split('LORE FROM DB ENABLED').length - 1).toBe(1)
    })
  })

  it('모든 길이 한꺼번에', async () => {
    await same(
      two({
        bob: { modules: ['m-char'] },
        bobChat: { modules: ['m-chat', 'my.namespace'] },
        db: { modules, enabledModules: ['m-db'], moduleIntergration: 'm-int-1,m-int-2' },
      }),
      (o) => {
        for (const t of ['DB ENABLED', 'CHARACTER', 'CHAT', 'NAMESPACE', 'INTEGRATION ONE', 'INTEGRATION TWO']) expect(bodyOf(o)).toContain('LORE FROM ' + t)
        expect(bodyOf(o)).not.toContain('LORE NEVER ENABLED')
      },
    )
  })
})

describe('모듈 하나가 가진 것', () => {
  const asset = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])
  const full = (id: string, lowLevelAccess: boolean, varName: string): any =>
    mod(id, {
      lowLevelAccess,
      lorebook: [lore({ key: 'friend', content: 'MODULE KEYED LORE ' + id, comment: id })],
      regex: [
        { comment: 'in', in: 'friend', out: 'FRIEND-' + id, type: 'editprocess', flag: 'g', ableFlag: true },
        { comment: 'out', in: 'thanks', out: 'THANKS-' + id, type: 'editoutput', flag: 'g', ableFlag: true },
      ],
      // lowLevelAccess 가 참인 모듈의 트리거만 extractRegex 가 실행된다(reference/src/ts/process/triggers.ts:1509-1523)
      trigger: [
        trig('start', [
          { type: 'extractRegex', value: 'abc123', regex: '[0-9]+', flags: '', result: 'N=$&', inputVar: varName },
          { type: 'systemprompt', location: 'historyend', value: 'SYS-' + id + ' V={{getvar::' + varName + '}}' },
        ]),
      ],
      customModuleToggle: id + 'tg=Toggle label ' + id,
      assets: [['pic-' + id, 'assets/pic-' + id + '.png', 'png']],
    })

  const scenario = (mods: any[]): ChatScenario => {
    const sc = two({
      bob: { desc: 'Bob desc A={{getvar::va}} B={{getvar::vb}}' },
      bobChat: { message: [msg('char', 'Bob greets'), msg('user', 'hello there friend {{asset_prompt::pic-mlow}}')] },
      db: {
        modules: mods,
        enabledModules: mods.map((m) => m.id),
        promptInfoInsideChat: true,
        globalChatVariables: { toggle_mlowtg: '1', toggle_mhightg: '1' },
      },
    })
    sc.assetFiles = { 'assets/pic-mlow.png': asset, 'assets/pic-mhigh.png': asset }
    return sc
  }

  it('로어북·정규식(입력·출력)·트리거(lowLevelAccess 참/거짓)·customModuleToggle·assets 를 모두 가진 모듈 둘', async () => {
    await same(scenario([full('mlow', false, 'vb'), full('mhigh', true, 'va')]), (o) => {
      const body = bodyOf(o)
      expect(body).toContain('MODULE KEYED LORE mlow')
      expect(body).toContain('MODULE KEYED LORE mhigh')
      expect(body).toContain('FRIEND-mlow')
      // lowLevelAccess 가 참인 모듈의 트리거만 변수를 만든다
      const state = JSON.stringify(bobRoom(o).scriptstate)
      expect(state).toContain('$va')
      expect(state).not.toContain('$vb')
      expect(body).toContain('SYS-mhigh V=N=123')
      expect(body).toContain('SYS-mlow V=null')
      // 출력 정규식
      expect(bobRoom(o).message.at(-1).data).toContain('THANKS-')
      // 에셋(asset_prompt)은 그림 입력으로 간다
      expect(body).toContain('image_url')
      // 켜진 토글은 프롬프트 정보에 남는다
      expect(JSON.stringify(bobRoom(o).message.at(-1).promptInfo ?? bobRoom(o).message.at(-1))).toContain('Toggle label')
    })
  })
})

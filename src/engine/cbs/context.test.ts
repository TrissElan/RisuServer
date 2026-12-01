// 컨텍스트로 받는 값(화면 크기, 언어, metadata, 트리거 id, 캐릭터·채팅 정보)과 해석 도중 데이터를 바꾸는 문법, 해석기 동작.
import { describe, expect, test } from 'vitest'
import type { Database } from '../../domain/database'
import type { Message } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { loreBook } from '../../domain/lorebook'
import { createCbsParser } from './parser'
import { createTestContext } from './testOnlyLib'
import type { RisuChatParserArg } from '../contracts/cbs'
import type { CbsContext } from './types'

const messages = (): Message[] => [
  { role: 'user', data: 'u0' },
  { role: 'char', data: 'c1 {{user}}' },
  { role: 'user', data: 'u2' },
]

// 원본 테스트가 모킹하던 DBState.db 대신 쓰는, 해석에 필요한 필드만 가진 db
const makeDb = (): Database =>
  ({
    characters: [
      {
        type: 'character',
        name: 'Alice',
        nickname: 'Al',
        chaId: 'cha1',
        chatPage: 0,
        firstMessage: 'FIRST',
        alternateGreetings: ['G0', 'G1'],
        personality: 'P {{user}}',
        desc: 'D',
        scenario: 'S',
        exampleMessage: 'E',
        globalLore: [{ key: 'k' }],
        additionalAssets: [['pic', 'path1', 'png'], ['pic2', 'path2', 'png']],
        emotionImages: [['happy', 'h.png']],
        defaultVariables: 'dv=1',
        chats: [{ id: 'chat1', message: messages(), note: 'NOTE', localLore: [{ key: 'l' }], scriptstate: {}, fmIndex: -1 }],
      },
    ],
    mainPrompt: 'MAIN',
    jailbreak: 'JB',
    globalNote: 'GN',
    aiModel: 'claude-3',
    subModel: 'sub',
    jailbreakToggle: true,
    maxContext: 4096,
    language: 'ko',
    globalChatVariables: {},
    templateDefaultVariables: '',
  }) as unknown as Database

const char0 = (db: Database) => db.characters[0] as character

const make = (overrides: Partial<CbsContext> = {}) => {
  const ctx = createTestContext({ db: makeDb(), ...overrides })
  return { ctx, parse: (text: string, arg: RisuChatParserArg = {}) => createCbsParser(ctx).risuChatParser(text, arg) }
}

describe('화면 크기, 언어, metadata', () => {
  test('screenwidth, screenheight 는 ClientInfo 의 값이다', () => {
    const { ctx, parse } = make()
    expect(parse('{{screenwidth}}x{{screenheight}}')).toBe('1280x720')
    expect(parse('{{screen_width}}x{{screen_height}}')).toBe('1280x720')
    ctx.clientInfo = { ...ctx.clientInfo, screenWidth: 390, screenHeight: 844 }
    expect(parse('{{screenwidth}}x{{screenheight}}')).toBe('390x844')
  })

  test('metadata: Node 서버판의 값', () => {
    const { parse } = make()
    expect(parse('{{metadata::mobile}}')).toBe('0')
    expect(parse('{{metadata::local}}')).toBe('0')
    expect(parse('{{metadata::node}}')).toBe('1')
    expect(parse('{{metadata::risutype}}')).toBe('node')
  })

  test('metadata: 버전, 언어, 모델, 기타', () => {
    const { parse } = make()
    expect(parse('{{metadata::version}}')).toBe('1234.5.67')
    expect(parse('{{metadata::majorversion}}')).toBe('1234')
    expect(parse('{{metadata::major}}')).toBe('1234')
    expect(parse('{{metadata::language}}')).toBe('ko')
    expect(parse('{{metadata::browserlanguage}}')).toBe('en-US')
    expect(parse('{{metadata::modelname}}')).toBe('Test Model')
    expect(parse('{{metadata::modelshortname}}')).toBe('Test')
    expect(parse('{{metadata::modelinternalid}}')).toBe('test-internal')
    expect(parse('{{metadata::modelformat}}')).toBe('0')
    expect(parse('{{metadata::modelprovider}}')).toBe('0')
    expect(parse('{{metadata::modeltokenizer}}')).toBe('0')
    expect(parse('{{metadata::imateapot}}')).toBe('🫖')
    expect(parse('{{metadata::maxcontext}}')).toBe('4096')
  })

  test('metadata: 키는 대소문자를 가리지 않고, 없는 키는 오류 문구', () => {
    const { parse } = make()
    expect(parse('{{metadata::VERSION}}')).toBe('1234.5.67')
    expect(parse('{{metadata::Foo}}')).toBe('Error: Foo is not a valid metadata key.')
    expect(parse('{{iserror::{{metadata::Foo}}}}')).toBe('1')
    expect(parse('{{iserror::fine}}')).toBe('0')
  })

  test('모델 정보가 없는 필드는 대체값을 쓴다(shortName -> name -> id)', () => {
    const { parse } = make({ getModelInfo: (model) => ({ id: model, format: 0, provider: 0, tokenizer: 0, flags: [] }) })
    expect(parse('{{metadata::modelshortname}}')).toBe('claude-3')
    expect(parse('{{metadata::modelname}}')).toBe('claude-3')
    expect(parse('{{metadata::modelinternalid}}')).toBe('claude-3')
  })

  test('prefillsupported', () => {
    const info = (format: number, flags: number[]) => ({ id: 'm', format, provider: 0, tokenizer: 0, flags })
    // 형식 값이 2 또는 3(LLMFormat.Anthropic, AnthropicLegacy)이면 hasPrefill(4) 플래그를 본다
    expect(make({ getModelInfo: () => info(2, [4]) }).parse('{{prefillsupported}}')).toBe('1')
    expect(make({ getModelInfo: () => info(2, []) }).parse('{{prefillsupported}}')).toBe('0')
    expect(make({ getModelInfo: () => info(3, [4]) }).parse('{{prefill}}')).toBe('1')
    // 그 밖의 형식이면 모델 이름이 claude 로 시작하는지 본다
    expect(make({ getModelInfo: () => info(0, []) }).parse('{{prefillsupported}}')).toBe('1')
    const gpt = make({ getModelInfo: () => info(0, []) })
    gpt.ctx.db.aiModel = 'gpt-4'
    expect(gpt.parse('{{prefillsupported}}')).toBe('0')
  })

  test('trigger_id: 실행 중인 트리거 식별자', () => {
    const { ctx, parse } = make()
    expect(parse('{{triggerid}}')).toBe('null')
    ctx.currentTriggerId = 'btn1'
    expect(parse('{{trigger_id}}')).toBe('btn1')
    expect(parse('{{triggerid}}')).toBe('btn1')
  })

  test('db 의 값을 읽는 함수', () => {
    const { parse } = make()
    expect(parse('{{model}}|{{axmodel}}|{{maxcontext}}|{{jbtoggled}}')).toBe('claude-3|sub|4096|1')
    expect(parse('{{mainprompt}}|{{jb}}|{{globalnote}}')).toBe('MAIN|JB|GN')
  })

  test('moduleenabled, moduleassetlist, lorebook', () => {
    const modLore = { key: 'm' } as unknown as loreBook
    const { parse } = make({
      getModules: () => [{ namespace: 'ns', assets: [['a1', 'p', 'png'], ['a2', 'p', 'png']] } as never],
      getModuleLorebooks: () => [modLore],
    })
    expect(parse('{{moduleenabled::ns}}')).toBe('1')
    expect(parse('{{moduleenabled::other}}')).toBe('0')
    expect(parse('{{moduleassetlist::ns}}')).toBe('["a1","a2"]')
    expect(parse('{{moduleassetlist::other}}')).toBe('')
    expect(parse('{{lorebook}}')).toBe(JSON.stringify([JSON.stringify({ key: 'k' }), JSON.stringify({ key: 'l' }), JSON.stringify({ key: 'm' })]))
  })
})

describe('캐릭터와 채팅 정보', () => {
  test('char, user', () => {
    const { ctx, parse } = make()
    expect(parse('{{char}}|{{bot}}|{{CHAR}}|<char>|<BOT>')).toBe('Al|Al|Al|Al|Al')
    expect(parse('{{user}}|<user>')).toBe('User|User')
    expect(parse('{{char}}|{{user}}', { consistantChar: true })).toBe('botname|username')
    char0(ctx.db).nickname = ''
    expect(parse('{{char}}')).toBe('Alice')
  })

  test('그룹 채팅에서 char 는 마지막 메시지를 말한 캐릭터', () => {
    const db = makeDb()
    const bob = { ...char0(db), name: 'Bob', nickname: '', chaId: 'cha2' }
    const group = { type: 'group', name: 'Group', chaId: 'g1', chatPage: 0, chats: [{ message: [{ role: 'char', data: 'x', saying: 'cha2' }] }] }
    db.characters = [group as never, bob]
    const { parse } = make({ db })
    expect(parse('{{char}}', { chara: group as never })).toBe('Bob')
    // 말한 캐릭터를 찾지 못하면 선택된 그룹의 이름
    ;(group.chats[0].message[0] as Message).saying = 'nobody'
    expect(parse('{{char}}', { chara: group as never })).toBe('Group')
    // 메시지가 없으면 'bot'
    group.chats[0].message.length = 0
    expect(parse('{{char}}', { chara: group as never })).toBe('bot')
  })

  test('tokenizeAccurate 에서 선택된 캐릭터가 없으면 char 는 bot', () => {
    const { parse } = make({ selectedCharID: 5 })
    expect(parse('{{char}}', { tokenizeAccurate: true })).toBe('bot')
  })

  test('chatindex, firstmsgindex, lastmessage, lastmessageid', () => {
    const { parse } = make()
    expect(parse('{{chatindex}}')).toBe('-1')
    expect(parse('{{chat_index}}', { chatID: 2 })).toBe('2')
    expect(parse('{{firstmsgindex}}')).toBe('-1')
    expect(parse('{{lastmessage}}|{{lastmessageid}}')).toBe('u2|2')
  })

  test('선택된 캐릭터가 없으면 lastmessage 는 빈 문자열', () => {
    const { parse } = make({ selectedCharID: 3 })
    expect(parse('{{lastmessage}}|{{lastmessageid}}|{{emotionlist}}|{{assetlist}}')).toBe('|||')
  })

  test('previouscharchat, previoususerchat', () => {
    const { ctx, parse } = make()
    // 메시지 번호가 없으면 맨 뒤부터 찾는다. 결과는 다시 해석하지 않는다
    expect(parse('{{previouscharchat}}')).toBe('c1 {{user}}')
    expect(parse('{{lastcharmessage}}', { chatID: 3 })).toBe('c1 {{user}}')
    // 앞에 캐릭터 메시지가 없으면 첫 메시지
    expect(parse('{{previouscharchat}}', { chatID: 1 })).toBe('FIRST')
    char0(ctx.db).chats[0].fmIndex = 1
    expect(parse('{{previouscharchat}}', { chatID: 1 })).toBe('G1')
    char0(ctx.db).chats[0].fmIndex = -1
    expect(parse('{{previoususerchat}}', { chatID: 2 })).toBe('u0')
    expect(parse('{{lastusermessage}}', { chatID: 0 })).toBe('FIRST')
    // 메시지 번호가 없으면 빈 문자열
    expect(parse('{{previoususerchat}}')).toBe('')
  })

  test('previouschatlog', () => {
    const { parse } = make()
    expect(parse('{{previouschatlog::1}}')).toBe('c1 {{user}}')
    expect(parse('{{previouschatlog::9}}')).toBe('Out of range')
    expect(parse('{{previouschatlog::-1}}')).toBe('Out of range')
  })

  test('history, userhistory, charhistory', () => {
    const { parse } = make()
    expect(parse('{{history::role}}')).toBe(JSON.stringify(['user: u0', 'char: c1 {{user}}', 'user: u2']))
    expect(parse('{{messages::x}}')).toBe(JSON.stringify(['u0', 'c1 {{user}}', 'u2']))
    expect(parse('{{history}}')).toBe(
      JSON.stringify([
        JSON.stringify({ role: 'char', data: 'FIRST' }),
        JSON.stringify({ role: 'user', data: 'u0' }),
        JSON.stringify({ role: 'char', data: 'c1 User' }),
        JSON.stringify({ role: 'user', data: 'u2' }),
      ]),
    )
    expect(parse('{{userhistory}}')).toBe(JSON.stringify([JSON.stringify({ role: 'user', data: 'u0' }), JSON.stringify({ role: 'user', data: 'u2' })]))
    expect(parse('{{charhistory}}')).toBe(JSON.stringify([JSON.stringify({ role: 'char', data: 'c1 User' })]))
  })

  test('role, isfirstmsg', () => {
    const { parse } = make()
    expect(parse('{{role}}', { chatID: 1 })).toBe('char')
    expect(parse('{{role}}', { chatID: 2 })).toBe('user')
    expect(parse('{{role}}')).toBe('null')
    expect(parse('{{role}}', { role: 'system' })).toBe('system')
    expect(parse('{{role}}', { chatID: 1, cbsConditions: { chatRole: 'system' } })).toBe('system')
    expect(parse('{{role}}', { chatID: 2, cbsConditions: { firstmsg: true } })).toBe('char')
    expect(parse('{{isfirstmsg}}')).toBe('0')
    expect(parse('{{isfirstmessage}}', { cbsConditions: { firstmsg: true } })).toBe('1')
  })

  test('personality, description, scenario, exampledialogue, persona 는 해석해서 낸다', () => {
    const { parse } = make({ getPersonaPrompt: () => 'I am {{user}}' })
    expect(parse('{{personality}}|{{description}}|{{scenario}}|{{exampledialogue}}')).toBe('P User|D|S|E')
    expect(parse('{{persona}}')).toBe('I am User')
  })

  test('그룹은 personality 등이 빈 문자열', () => {
    const db = makeDb()
    db.characters[0] = { type: 'group', name: 'G', chaId: 'g', chatPage: 0, chats: [{ message: [] }] } as never
    const { parse } = make({ db })
    expect(parse('[{{personality}}{{description}}{{scenario}}{{exampledialogue}}]')).toBe('[]')
  })

  test('authornote: 채팅 노트, 없으면 프롬프트 템플릿의 기본값', () => {
    const { ctx, parse } = make()
    expect(parse('{{authornote}}')).toBe('NOTE')
    char0(ctx.db).chats[0].note = ''
    expect(parse('{{authornote}}')).toBe('')
    ctx.db.promptTemplate = [{ type: 'plain' } as never, { type: 'authornote', defaultText: 'DEF {{user}}' } as never]
    expect(parse('{{author_note}}')).toBe('DEF User')
  })

  test('emotionlist, assetlist, chardisplayasset', () => {
    const { ctx, parse } = make()
    expect(parse('{{emotionlist}}')).toBe('["happy"]')
    expect(parse('{{assetlist}}')).toBe('["pic","pic2"]')
    expect(parse('{{chardisplayasset}}')).toBe('[]')
    char0(ctx.db).prebuiltAssetCommand = true
    char0(ctx.db).prebuiltAssetExclude = ['path2']
    expect(parse('{{chardisplayasset}}')).toBe('["pic"]')
  })
})

describe('해석 도중 데이터를 바꾸는 문법', () => {
  test('setvar 는 runVar 일 때만 컨텍스트의 채팅을 바꾼다', () => {
    const { ctx, parse } = make()
    expect(parse('{{setvar::a::5}}', {})).toBe('{{setvar::a::5}}')
    expect(char0(ctx.db).chats[0].scriptstate).toEqual({})
    expect(parse('{{setvar::a::5}}{{getvar::a}}', { runVar: true })).toBe('5')
    expect(char0(ctx.db).chats[0].scriptstate).toEqual({ $a: '5' })
  })

  test('rmVar 이면 setvar, addvar, setdefaultvar 는 지우기만 한다', () => {
    const { ctx, parse } = make()
    expect(parse('x{{setvar::a::5}}{{addvar::a::1}}{{setdefaultvar::b::1}}y', { rmVar: true, runVar: true })).toBe('xy')
    expect(char0(ctx.db).chats[0].scriptstate).toEqual({})
  })

  test('addvar: 숫자로 더한다. 없는 변수는 NaN', () => {
    const { parse } = make()
    expect(parse('{{setvar::n::1}}{{addvar::n::2}}{{getvar::n}}', { runVar: true })).toBe('3')
    expect(parse('{{addvar::z::1}}{{getvar::z}}', { runVar: true })).toBe('NaN')
  })

  test('setdefaultvar: 비었거나 null 일 때만 쓴다', () => {
    const { parse } = make()
    expect(parse('{{setdefaultvar::d::7}}{{getvar::d}}', { runVar: true })).toBe('7')
    expect(parse('{{setdefaultvar::d::9}}{{getvar::d}}', { runVar: true })).toBe('7')
    // 캐릭터의 기본 변수가 있으면 덮어쓰지 않는다
    expect(parse('{{setdefaultvar::dv::9}}{{getvar::dv}}', { runVar: true })).toBe('1')
  })

  test('getvar: 기본 변수와 없는 변수', () => {
    const { ctx, parse } = make()
    expect(parse('{{getvar::dv}}|{{getvar::missing}}')).toBe('1|null')
    ctx.db.templateDefaultVariables = 'tv=T'
    expect(parse('{{getvar::tv}}')).toBe('T')
  })

  test('getglobalvar: 이 채팅에서만 쓰는 값이 있으면 그것을 먼저', () => {
    const { ctx, parse } = make()
    expect(parse('{{getglobalvar::g}}')).toBe('null')
    ctx.db.globalChatVariables = { g: 'G' }
    expect(parse('{{getglobalvar::g}}')).toBe('G')
    char0(ctx.db).chats[0].GLGlobalVariables = { g: 'L' }
    expect(parse('{{getglobalvar::g}}')).toBe('L')
  })

  test('settempvar, tempvar, return', () => {
    const { parse } = make()
    expect(parse('{{settempvar::a::1}}{{tempvar::a}}{{gettempvar::a}}')).toBe('11')
    expect(parse('{{tempvar::none}}')).toBe('')
    expect(parse('before{{return::done}}after')).toBe('done')
    expect(parse('before{{return}}after')).toBe('null')
  })

  test('declare 는 arg.var 에 표시를 남긴다. var 가 없으면 그대로 둔다', () => {
    const { parse } = make()
    const vars: { [key: string]: string } = {}
    expect(parse('{{declare::x}}', { var: vars })).toBe('')
    expect(vars).toEqual({ __declared_x__: '1' })
    expect(parse('{{declare::x}}')).toBe('{{declare::x}}')
  })
})

describe('해석기 동작', () => {
  test('모르는 함수와 주석은 그대로 둔다', () => {
    const { parse } = make()
    expect(parse('{{nosuchfunc::a}}')).toBe('{{nosuchfunc::a}}')
    expect(parse('{{// comment}}')).toBe('{{// comment}}')
    expect(parse('{{asset::x}}')).toBe('{{asset::x}}')
  })

  test('이름의 대소문자, 공백, 밑줄, 하이픈은 무시한다', () => {
    const { parse } = make()
    expect(parse('{{Last_Message_Id}}')).toBe('2')
    expect(parse('{{last-message id}}')).toBe('2')
  })

  test('닫히지 않은 {{ 와 홑 중괄호', () => {
    const { parse } = make()
    expect(parse('abc {{char')).toBe('abc {{char')
    expect(parse('a {b} c')).toBe('a {b} c')
  })

  test('{{? 식}} 은 이름 규칙과 무관하게 계산식이다', () => {
    const { parse } = make()
    expect(parse('{{? 2*3}}')).toBe('6')
  })

  test('옛 {#if ...#} 블록', () => {
    const { parse } = make()
    expect(parse('{#if 1\n body #}')).toBe('body')
    expect(parse('{#if 0\nbody#}')).toBe('')
    expect(parse('{#foo\nx#}')).toBe('{#foo\nx#}')
  })

  test('#code: 줄바꿈과 탭을 지우고 이스케이프를 푼다', () => {
    const { parse } = make()
    expect(parse(String.raw`{{#code}}a\nb\x\qA{{/}}`)).toBe('a\nb\x00qA')
  })

  test('#func 와 call', () => {
    const { parse } = make()
    expect(parse('{{#func greet name}}Hello {{arg::1}}!{{/}}{{call::greet::Bob}}')).toBe('Hello Bob!')
    // 없는 함수는 그대로 둔다
    expect(parse('{{call::none::x}}')).toBe('{{call::none::x}}')
  })

  test('call 에 쓰인 함수 안에서 변수를 쓴다', () => {
    const { parse } = make()
    expect(parse('{{#func f x}}{{? {{arg::1}}+1}}{{/}}{{call::f::4}}')).toBe('5')
  })

  test('중첩 해석의 호출 깊이는 같은 해석 안에서 계속 쌓인다(원본 그대로)', () => {
    const db = makeDb()
    char0(db).personality = 'p'
    const { parse } = make({ db })
    // 같은 해석 안에서 personality 를 부를 때마다 matcherArg.callStack 이 1 씩 늘어 20번째에서 한도(20)를 넘는다
    const out = parse('{{personality}}'.repeat(20))
    expect(out).toBe('p'.repeat(19) + 'ERROR: Call stack limit reached')
    expect(parse('{{personality}}'.repeat(19))).toBe('p'.repeat(19))
  })

  test('자기 자신을 부르는 personality 는 한도에서 멈춘다', () => {
    const db = makeDb()
    char0(db).personality = 'x{{personality}}'
    const { parse } = make({ db })
    // 최상위 해석이 1, 중첩 해석이 2~20. 21번째 해석에서 오류 문구를 내며, 2~20번째 해석이 각각 x 하나씩 붙인다
    expect(parse('{{personality}}')).toBe('x'.repeat(19) + 'ERROR: Call stack limit reached')
  })

  test('arg.callStack 이 이미 한도를 넘으면 바로 오류 문구', () => {
    const { parse } = make()
    expect(parse('a', { callStack: 20 })).toBe('ERROR: Call stack limit reached')
    expect(parse('a', { callStack: 19 })).toBe('a')
  })

  test('중괄호 중첩이 512단을 넘어도 멈추지 않는다', () => {
    const { parse } = make()
    const deep = '{{'.repeat(600) + '}}'.repeat(600)
    expect(typeof parse(deep)).toBe('string')
  })
})

describe('그 밖의 함수', () => {
  const { parse } = make()

  test('배열', () => {
    expect(parse('{{arrayelement::["a","b","c"]::1}}')).toBe('b')
    expect(parse('{{arrayelement::["a"]::5}}')).toBe('null')
    expect(parse('{{arraylength::["a","b","c"]}}')).toBe('3')
    expect(parse('{{arraypush::["a","b"]::c}}')).toBe('["a","b","c"]')
    expect(parse('{{arraypop::["a","b","c"]}}')).toBe('["a","b"]')
    expect(parse('{{arrayshift::["a","b","c"]}}')).toBe('["b","c"]')
    expect(parse('{{arraysplice::["a","b","c"]::1::1::x}}')).toBe('["a","x","c"]')
    expect(parse('{{arrayassert::["a"]::2::b}}')).toBe('["a",null,"b"]')
    expect(parse('{{arrayassert::["a","b"]::1::z}}')).toBe('["a","b"]')
    expect(parse('{{makearray::a::b::c}}')).toBe('["a","b","c"]')
    expect(parse('{{a::x::y}}')).toBe('["x","y"]')
    expect(parse('{{join::["a","b"]::-}}')).toBe('a-b')
    expect(parse('{{spread::["a","b","c"]}}')).toBe('a::b::c')
    expect(parse('{{range::[5]}}')).toBe('["0","1","2","3","4"]')
    expect(parse('{{range::[2,8,2]}}')).toBe('["2","4","6"]')
    expect(parse('{{range::[1,3]}}')).toBe('["1","2"]')
    expect(parse('{{filter::["a","","a"]::unique}}')).toBe('["a",""]')
    expect(parse('{{filter::["a","","a"]::nonempty}}')).toBe('["a","a"]')
    expect(parse('{{filter::["a","","a"]}}')).toBe('["a"]')
  })

  test('배열이 아닌 입력은 § 로 나눈다', () => {
    expect(parse('{{arraylength::a§b§c}}')).toBe('3')
    expect(parse('{{arrayelement::a§b§c::-1}}')).toBe('c')
  })

  test('객체', () => {
    expect(parse('{{makedict::name=John::age=25}}')).toBe('{"name":"John","age":"25"}')
    expect(parse('{{dict::k=v=w}}')).toBe('{"k":"v=w"}')
    expect(parse('{{o::bad}}')).toBe('{}')
    expect(parse('{{dictelement::{"name":"John"}::name}}')).toBe('John')
    expect(parse('{{dictelement::{"name":"John"}::none}}')).toBe('null')
    expect(parse('{{objectassert::{"a":1}::b::2}}')).toBe('{"a":1,"b":"2"}')
    expect(parse('{{objectassert::{"a":1}::a::9}}')).toBe('{"a":1}')
    expect(parse('{{element::{"k":"v"}::k}}')).toBe('v')
    expect(parse('{{element::["a","b"]::1}}')).toBe('b')
    expect(parse('{{element::{"k":"v"}::none}}')).toBe('null')
    // 값이 0 처럼 거짓이면 null
    expect(parse('{{element::[0,1]::0}}')).toBe('null')
  })

  test('논리와 집계', () => {
    expect(parse('{{all::1::1::1}}|{{all::1::0}}|{{any::0::1}}|{{any::0::0}}')).toBe('1|0|1|0')
    // JSON 배열의 숫자 1 은 문자열 '1' 이 아니다
    expect(parse('{{all::[1,1]}}')).toBe('0')
    expect(parse('{{all::["1","1"]}}')).toBe('1')
    expect(parse('{{min::5::2::8}}|{{max::[5,2,8]}}|{{min::5}}')).toBe('2|8|5')
    expect(parse('{{sum::1::2::3}}|{{sum::abc::2}}|{{average::2::4::6}}')).toBe('6|2|4')
    expect(parse('{{average::[]}}')).toBe('NaN')
    expect(parse('{{and::1::1}}{{and::1::0}}{{or::0::1}}{{or::0::0}}{{not::1}}{{not::x}}')).toBe('101001')
  })

  test('비교와 수학', () => {
    expect(parse('{{equal::a::a}}{{equal::a::b}}{{notequal::a::b}}{{not_equal::a::a}}')).toBe('1010')
    expect(parse('{{greater::10::5}}{{less::10::5}}{{greaterequal::5::5}}{{lessequal::6::5}}')).toBe('1010')
    expect(parse('{{round::3.5}}|{{round::-3.5}}|{{floor::3.9}}|{{ceil::3.1}}|{{abs::-5}}')).toBe('4|-3|3|4|5')
    expect(parse('{{pow::2::3}}|{{remaind::10::3}}|{{fixnum::3.14159::2}}')).toBe('8|1|3.14')
    expect(parse('{{tohex::255}}|{{fromhex::FF}}|{{tonumber::abc123.45def}}')).toBe('ff|255|123.45')
  })

  test('문자열 꾸밈', () => {
    expect(parse('{{tex::E=mc^2}}')).toBe('$$E=mc^2$$')
    expect(parse('{{ruby::漢字::かんじ}}')).toBe('<ruby>漢字<rp> (</rp><rt>かんじ</rt><rp>) </rp></ruby>')
    expect(parse('{{button::Click::act}}')).toBe('<button class="button-default" risu-trigger="act">Click</button>')
    expect(parse('{{risu}}')).toBe('<img src="/logo2.png" style="height:45px;width:45px" />')
    expect(parse('{{risu::60}}')).toBe('<img src="/logo2.png" style="height:60px;width:60px" />')
    expect(parse('{{codeblock::a"b\'c}}')).toBe('<pre><code>a&quot;b&#39;c</code></pre>')
    expect(parse('{{codeblock::js::a<b}}')).toBe('<pre-hljs-placeholder lang="js">a&lt;b</pre-hljs-placeholder>')
    expect(parse('{{blank}}{{none}}{{hiddenkey::x}}')).toBe('')
    expect(parse('a{{br}}b{{newline}}c')).toBe('a\nb\nc')
    expect(parse('{{reverse::abc}}')).toBe('cba')
  })

  test('comment 와 file 은 화면용(visualize)일 때만 표시한다', () => {
    expect(parse('{{comment::hi}}')).toBe('')
    expect(parse('{{comment::hi}}', {})).toBe('')
    const { parse: p2 } = make()
    expect(p2('{{comment::hi}}', { visualize: true })).toBe('<div class="risu-comment">hi</div>')
    expect(p2('{{file::a.txt::aGVsbG8=}}')).toBe('hello')
    expect(p2('{{file::a.txt::aGVsbG8=}}', { visualize: true })).toBe('<br><div class="risu-file">a.txt</div><br>')
  })

  test('file, xordecrypt 의 base64 해석은 원본이 브라우저에서 쓰는 npm buffer 규칙을 따른다 (cbs.ts:978,1969)', () => {
    expect(parse('{{file::a.txt::QUJD\u0141REVG}}')).toBe('ABCDEF')
    expect(parse('{{file::a.txt::4KA=}}')).toBe('\uFFFD\uFFFD')
    expect(parse('{{xordecrypt::l5qTk5A\u0141=}}')).toBe('hello')
  })

  test('암호', () => {
    expect(parse('{{xor::hello}}')).toBe('l5qTk5A=')
    expect(parse('{{xordecrypt::l5qTk5A=}}')).toBe('hello')
    expect(parse('{{crypt::A}}')).toBe('聁')
    expect(parse('{{crypt::聁}}')).toBe('A')
    expect(parse('{{crypt::A::1}}')).toBe('B')
    expect(parse('{{crypt::￿::1}}')).toBe('\u0000')
    expect(parse('{{crypt::A::abc}}')).toBe('聁')
  })

  test('bkspc, erase: 앞의 글자를 지운다', () => {
    expect(parse('hello world {{bkspc}} user')).toBe('hello user')
    expect(parse('hello {{bkspc}}world')).toBe('world')
    expect(parse("hello world. what's in {{erase}} what's up")).toBe("hello world. what's up")
    expect(parse('{{bkspc}}x')).toBe('x')
  })

  test('cbr 은 인자가 있으면 문장 전체를 되풀이한다(원본의 동작)', () => {
    expect(parse('{{cbr}}')).toBe('\\n')
    expect(parse('{{cbr::3}}')).toBe('cbr::3cbr::3cbr::3')
    expect(parse('{{cbr::0}}')).toBe('cbr::0')
  })

  test('unicodeencode 는 UTF-16 코드 단위, 대리 쌍은 둘로 나뉜다', () => {
    expect(parse('{{unicodeencode::😀}}')).toBe('55357')
    expect(parse('{{unicodeencode::😀::1}}')).toBe('56832')
    expect(parse('{{length::😀}}')).toBe('2')
    expect(parse('{{reverse::a😀b}}')).toBe('b😀a')
  })
})

// 기대값 근거: reference/src/ts/parser/parser.svelte.ts:1619-1631 (그룹의 마지막 메시지 saying 으로 캐릭터를 찾고, 못 찾으면 그룹 자신), reference/src/ts/cbs.ts 의 'char' 콜백
describe('그룹 채팅에서 말한 캐릭터 찾기', () => {
  const makeGroupDb = (saying: string): { db: Database, group: character } => {
    const group = {
      type: 'group',
      name: 'G',
      chatPage: 0,
      chats: [{ message: [{ role: 'char', data: 'x', saying }] }],
    } as unknown as character
    const db = {
      characters: [group, { chaId: 'c1', name: 'Alice', type: 'character' }],
      globalChatVariables: {},
      templateDefaultVariables: '',
    } as unknown as Database
    return { db, group }
  }

  test('saying 의 캐릭터가 있으면 그 이름', () => {
    const { db, group } = makeGroupDb('c1')
    const { parse } = make({ db })
    expect(parse('{{char}}', { chara: group })).toBe('Alice')
  })

  test('saying 의 캐릭터가 없으면 그룹 이름', () => {
    const { db, group } = makeGroupDb('zz')
    const { parse } = make({ db })
    expect(parse('{{char}}', { chara: group })).toBe('G')
  })
})

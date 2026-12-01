// Lua 교차 확인: 원본 scriptings.ts 의 runScripted 를 실제로 실행해 이 프로젝트(src/engine/lua)와 비교한다.
// 사례마다 원본 -> 이 프로젝트 순서로 같은 입력을 돌리고, 결과·오류 문구·캐릭터 데이터·알림 순서·가짜 호출 기록을 비교한다.
// 원본의 엔진·접근 키·요청 횟수는 파일 전체에서 이어지므로 이 프로젝트도 파일마다 런타임 하나를 만들어 같은 순서로 돌린다.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseOutcome, LuaCase, LuaStep } from './fixtures/luaCases'
import { CASE_STEP_MS, FIXED_NOW } from './fixtures/luaCases'
import { expectSame } from './helpers/compare'
import { parityIds } from './helpers/ids'
import { prepareOriginalLua, runOriginal } from './helpers/luaOriginal'
import { createProjectLua, runProject } from './helpers/luaProject'
import { answers } from './helpers/ui'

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

// 같은 사례를 원본 -> 이 프로젝트 순서로 돌려 전부 같은지 본다. verify 는 원본 결과가 의미 있는 값인지 확인한다(양쪽이 똑같이 망가진 경우를 거른다).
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

const onStart = (body: string) => `function onStart(id)\n${body}\nend`
const onStartAsync = (body: string) => `onStart = async(function(id)\n${body}\nend)`
// editDisplay 모드 안에서 body 를 돌리고 결과를 채팅 변수 r 에 담는다(safe 함수는 거절되고 setChatVar 는 허용된다)
const inDisplay = (body: string) =>
  `listenEdit('editDisplay', function(id, v)\nlocal function f()\n${body}\nend\nlocal r = f()\nlocal ok, enc = pcall(json.encode, r)\nsetChatVar(id, 'r', ok and enc or 'enc-fail')\nreturn v\nend)`

function one(name: string, code: string, step: Partial<LuaStep> = {}, rest: Partial<LuaCase> = {}): LuaCase {
  return { name, steps: [{ mode: 'start', code, ...step }], ...rest }
}

const okRes = (o: CaseOutcome) => {
  expect(o.steps[0].ok).toBe(true)
  expect(o.steps[0].hasRes).toBe(true)
}

describe('모드', () => {
  check(one('mode-start', onStart(`return 'started'`)), (o) => expect(o.steps[0].res).toBe('started'))
  check(one('mode-input', `function onInput(id) return getChatVar(id, 'dv1') end`, { mode: 'input' }), (o) => expect(o.steps[0].res).toBe('one'))
  check(one('mode-output-false', `function onOutput(id) return false end`, { mode: 'output' }), (o) => expect(o.steps[0].stopSending).toBe(true))
  check(one('mode-output-true', `function onOutput(id) return true end`, { mode: 'output' }), (o) => expect(o.steps[0].stopSending).toBe(false))
  check(one('mode-unknown-name', `function myCustom(id) return 'custom' end`, { mode: 'myCustom' }), (o) => expect(o.steps[0].res).toBe('custom'))
  check(one('mode-unknown-missing', `function other(id) return 'x' end`, { mode: 'noSuchFunction' }), (o) => expect(o.steps[0].hasRes).toBe(false))
  check(one('mode-onButtonClick', `function onButtonClick(id, data) return 'btn:' .. data end`, { mode: 'onButtonClick', data: 'b1' }), (o) => expect(o.steps[0].res).toBe('btn:b1'))
  check(
    one('mode-onFormSubmit', `function onFormSubmit(id, data, meta) return data .. '/' .. meta end`, { mode: 'onFormSubmit', data: 'f1', meta: { a: 1, b: 'x' } }),
    (o) => expect(o.steps[0].res).toBe('f1/{"a":1,"b":"x"}'),
  )
  check(
    one(
      'mode-editRequest-array',
      `listenEdit('editRequest', function(id, v, meta) v[1].content = v[1].content .. '!' .. meta.x return v end)`,
      { mode: 'editRequest', data: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }], meta: { x: 1 } },
    ),
    (o) => expect(o.steps[0].res[0].content).toBe('hi!1'),
  )
  check(one('mode-editRequest-nolistener', `x = 1`, { mode: 'editRequest', data: [{ role: 'user', content: 'hi' }] }), (o) => expect(o.steps[0].res).toEqual([{ role: 'user', content: 'hi' }]))
  check(
    one('mode-editDisplay-listener', `listenEdit('editDisplay', function(id, v, meta) return v .. '<' .. meta.m .. '>' end)`, { mode: 'editDisplay', data: 'shown', meta: { m: 7 } }),
    (o) => expect(o.steps[0].res).toBe('shown<7>'),
  )
  check(one('mode-editDisplay-nolistener', `x = 1`, { mode: 'editDisplay', data: 'shown' }), (o) => expect(o.steps[0].res).toBe('shown'))
  check(
    one('mode-editDisplay-nonstring', `listenEdit('editDisplay', function(id, v) return 5 end)\nlistenEdit('editDisplay', function(id, v) return v .. '2' end)`, { mode: 'editDisplay', data: 'shown' }),
    (o) => expect(o.steps[0].res).toBe('shown2'),
  )
  check(one('mode-editInput-listener', `listenEdit('editInput', function(id, v) return v .. '+in' end)`, { mode: 'editInput', data: 'typed' }), (o) => expect(o.steps[0].res).toBe('typed+in'))
  check(one('mode-editInput-nolistener', `x = 1`, { mode: 'editInput', data: 'typed' }), (o) => expect(o.steps[0].res).toBe('typed'))
  check(one('mode-editOutput-listener', `listenEdit('editOutput', function(id, v) return v .. '+out' end)`, { mode: 'editOutput', data: 'said' }), (o) => expect(o.steps[0].res).toBe('said+out'))
  check(one('mode-editOutput-nolistener', `x = 1`, { mode: 'editOutput', data: 'said' }), (o) => expect(o.steps[0].res).toBe('said'))
  check(one('mode-editOutput-other-listener', `listenEdit('editInput', function(id, v) return 'no' end)`, { mode: 'editOutput', data: 'said' }), (o) => expect(o.steps[0].res).toBe('said'))
  check(one('mode-manual-default', `function manual(id) return 'm' end`, { mode: undefined }), (o) => expect(o.steps[0].res).toBe('m'))
  check(one('mode-start-missing-function', `x = 1`, { mode: 'start' }), (o) => expect(o.steps[0].hasRes).toBe(false))
  check(one('mode-start-return-nothing', onStart(`local a = 1`)))
})

interface Snip {
  n: string
  body: string
  async?: boolean
  low?: boolean
  answers?: string[]
  select?: string[]
  sel?: number
  setup?: (db: any) => void
  nores?: boolean
  step?: Partial<LuaStep>
  verify?: (o: CaseOutcome) => void
}

const longUrl = `'https://example.com/' .. string.rep('a', 130)`
const asyncJoin = (lines: string[]) => lines.join('\n')

const SNIPS: Snip[] = [
  { n: 'getChatVar', body: `return getChatVar(id,'dv1') .. '|' .. getChatVar(id,'nokey') .. '|' .. getChatVar(id,'seed') .. '|' .. getChatVar(id,'tv')` },
  { n: 'setChatVar', body: `setChatVar(id,'k1','v1') setChatVar(id,'k1','v1') return getChatVar(id,'k1')` },
  { n: 'setChatVarChanged', body: `local a = setChatVarChanged(id,'k2','v') local b = setChatVarChanged(id,'k2','v') return tostring(a) .. tostring(b)` },
  { n: 'getGlobalVar', body: `return getGlobalVar(id,'g1') .. getGlobalVar(id,'none')` },
  { n: 'stopChat', body: `stopChat(id) return 'x'` },
  { n: 'alertError', body: `alertError(id,'err msg') return 1` },
  { n: 'alertNormal', body: `alertNormal(id,'normal msg') return 1` },
  { n: 'alertInput', async: true, answers: ['typed'], body: `return alertInput(id,'Name?','def'):await()` },
  { n: 'alertInput-nodefault', async: true, answers: ['typed2'], body: `return alertInput(id,'Name2?'):await()` },
  { n: 'alertSelect', async: true, select: ['b'], body: `return alertSelect(id,{'a','b','c'}):await()` },
  { n: 'alertConfirm-yes', async: true, answers: ['yes'], body: `return alertConfirm(id,'sure?'):await()` },
  { n: 'alertConfirm-no', async: true, answers: ['no'], body: `return alertConfirm(id,'sure?'):await()` },
  { n: 'getChat', body: `local c = getChat(id,0) local d = getChat(id,-1) local e = getChat(id,99) return {c.role, c.data, c.time, c.chatId, d.data, d.time, tostring(d.chatId), tostring(e)}` },
  { n: 'getChatMain', body: `return getChatMain(id,1) .. getChatMain(id,77)` },
  { n: 'getChatData-Role', body: `return getChatData(id,1) .. '|' .. getChatData(id,50) .. '|' .. getChatRole(id,0) .. getChatRole(id,50)` },
  { n: 'getRecentChats', body: `local r = getRecentChats(id,2) return {#r, r[1].data, r[2].data}` },
  { n: 'getRecentChats-edges', body: `return {#getRecentChats(id,0), #getRecentChats(id,100), #getRecentChats(id,1.9)}` },
  { n: 'getRecentChatsMain', body: `return getRecentChatsMain(id, 1)` },
  { n: 'setChat', body: `setChat(id,0,'changed') setChat(id,99,'nope') return getChatData(id,0)` },
  { n: 'setChat-nil', body: `setChat(id,0,nil) return getChatData(id,0)` },
  { n: 'setChatRole', body: `setChatRole(id,0,'user') setChatRole(id,1,'whatever') return getChatRole(id,0) .. getChatRole(id,1)` },
  { n: 'cutChat', body: `cutChat(id,1,3) return getChatLength(id)` },
  { n: 'removeChat', body: `removeChat(id,0) return getChatLength(id)` },
  { n: 'addChat', body: `addChat(id,'user','added') addChat(id,'x','added2') addChat(id,'user',nil) return getChatLength(id)` },
  { n: 'insertChat', body: `insertChat(id,1,'user','ins') insertChat(id,0,'x',nil) return getChatData(id,1)` },
  { n: 'getChatLength', body: `return getChatLength(id)` },
  { n: 'getFullChat', body: `local f = getFullChat(id) return {#f, f[1].data, f[4].data}` },
  { n: 'getFullChatMain', body: `return getFullChatMain(id)` },
  {
    n: 'setFullChat',
    body: `local f = getFullChat(id) f[1].data = 'edited' table.remove(f,2) f[#f+1] = {role='user', data='brand new'} f[#f+1] = {role='x'} setFullChat(id,f) return getChatLength(id)`,
  },
  { n: 'setFullChatMain', body: `setFullChatMain(id, '[{"role":"user","data":"only","chatId":"cid-2"}]') return getChatLength(id)` },
  { n: 'getTokens', async: true, body: `return getTokens(id,'hello world'):await()` },
  { n: 'getTokens-noawait', body: `return type(getTokens(id,'abc'))` },
  { n: 'getTokens-return-promise', body: `return getTokens(id,'abc')`, nores: true },
  { n: 'sleep', async: true, body: `return sleep(id,5):await()` },
  { n: 'cbs', body: `return cbs('hi {{char}}')` },
  { n: 'cbs-group', sel: 2, body: `return cbs('hi {{char}}')` },
  { n: 'log', body: `log({a=1}) log('s') return 1` },
  { n: 'logMain', body: `logMain('{"a":[1,2]}') return 1` },
  { n: 'reloadDisplay', body: `reloadDisplay(id) return 1` },
  { n: 'reloadChat', body: `reloadChat(id,2) reloadChat(id,2) reloadChat(id,5) return 1` },
  { n: 'reloadBoth', body: `reloadChat(id,1) reloadDisplay(id) reloadChat(id,1) return 1` },
  { n: 'similarity', low: true, async: true, body: `return similarity(id,'q',{'a','b q','c'}):await()` },
  { n: 'request-ok', low: true, async: true, body: `local r = json.decode(request(id,'https://example.com/ok'):await()) return {r.status, r.data}` },
  { n: 'request-413', low: true, async: true, body: `local r = json.decode(request(id,${longUrl}):await()) return {r.status, r.data}` },
  { n: 'request-http', low: true, async: true, body: `local r = json.decode(request(id,'http://example.com/ok'):await()) return {r.status, r.data}` },
  { n: 'request-banned', low: true, async: true, body: `local r = json.decode(request(id,'https://risuai.net/x'):await()) local q = json.decode(request(id,'https://realm.risuai.net'):await()) return {r.status, r.data, q.data}` },
  { n: 'request-internal', low: true, async: true, body: `local r = json.decode(request(id,'https://example.com/boom'):await()) return {r.status, r.data}` },
  { n: 'request-404', low: true, async: true, body: `local r = json.decode(request(id,'https://example.com/status404'):await()) return {r.status, r.data}` },
  {
    n: 'request-limit',
    low: true,
    async: true,
    body: asyncJoin([`local out = {}`, `for i = 1, 8 do out[i] = json.decode(request(id,'https://example.com/' .. i):await()).status end`, `return out`]),
    verify: (o) => expect(o.steps[0].res).toEqual([200, 200, 200, 200, 200, 200, 429, 429]),
  },
  { n: 'generateImage', low: true, async: true, body: `return generateImage(id,'a cat'):await()` },
  { n: 'generateImage-options', low: true, async: true, body: `return generateImage(id,'a dog','ugly',{orientation='portrait', name='nm'}):await()` },
  { n: 'generateImage-landscape', low: true, async: true, body: `return generateImage(id,'a dog',nil,{orientation='landscape'}):await()` },
  { n: 'generateImage-badOrientation', low: true, async: true, body: `return generateImage(id,'a dog','',{orientation='square'}):await()` },
  { n: 'generateImage-fail', low: true, async: true, body: `return generateImage(id,'FAILIMG now'):await()` },
  { n: 'generateImage-emptyName', low: true, async: true, body: `return generateImage(id,'x','',{name=''}):await()` },
  { n: 'generateImage-numberName', low: true, async: true, body: `return generateImage(id,'x','',{name=5}):await()` },
  { n: 'getCharacterImage', async: true, body: `return getCharacterImage(id)` },
  { n: 'getCharacterImage-noinlay', sel: 1, async: true, body: `return getCharacterImage(id)` },
  { n: 'getCharacterImage-group', sel: 2, async: true, body: `return getCharacterImage(id)` },
  { n: 'getCharacterImage-noimage', async: true, setup: (db) => { db.characters[0].image = '' }, body: `return getCharacterImage(id)` },
  { n: 'getCharacterImage-readfail', async: true, setup: (db) => { db.characters[0].image = 'missing.png' }, body: `return getCharacterImage(id)` },
  { n: 'getCharacterImageMain', async: true, body: `return getCharacterImageMain(id):await()` },
  { n: 'getPersonaImage', async: true, body: `return getPersonaImage(id)` },
  { n: 'getPersonaImage-noicon', async: true, setup: (db) => { db.userIcon = '' }, body: `return getPersonaImage(id)` },
  { n: 'getPersonaImage-noinlay', async: true, setup: (db) => { db.userIcon = 'noinlay.png' }, body: `return getPersonaImage(id)` },
  { n: 'getPersonaImage-readfail', async: true, setup: (db) => { db.userIcon = 'missing-icon.png' }, body: `return getPersonaImage(id)` },
  { n: 'hash', async: true, body: `return hash(id,'abc'):await() .. '|' .. hash(id,''):await()` },
  { n: 'LLM', low: true, async: true, body: `local r = LLM(id, {{role='user', content='hi'}}) return {tostring(r.success), r.result}` },
  {
    n: 'LLM-roles',
    low: true,
    async: true,
    body: `local r = LLM(id, {{role='sys', content='s'},{role='bot',content='b'},{role='char',content='c'},{role='assistant',content='a'},{role='weird',content='w'},{role='user'}}) return {tostring(r.success), r.result}`,
  },
  { n: 'LLM-fail', low: true, async: true, body: `local r = LLM(id, {{role='user', content='FAIL it'}}) return {tostring(r.success), r.result}` },
  { n: 'LLM-streaming', low: true, async: true, body: `local r = LLM(id, {{role='user', content='STREAM it'}}, false, {streaming=true}) return {tostring(r.success), r.result}` },
  { n: 'LLM-streaming-error', low: true, async: true, body: `local r = LLM(id, {{role='user', content='STREAMERR it'}}, false, {streaming=true}) return {tostring(r.success), r.result}` },
  { n: 'LLM-streaming-flag-plain', low: true, async: true, body: `local r = LLM(id, {{role='user', content='plain'}}, false, {streaming=true}) return {tostring(r.success), r.result}` },
  { n: 'LLM-multiline', low: true, async: true, body: `local r = LLM(id, {{role='user', content='MULTI it'}}) return {tostring(r.success), r.result[1][1], r.result[2][2]}` },
  {
    n: 'LLM-multimodal',
    low: true,
    async: true,
    body: `local r = LLM(id, {{role='user', content='look {{inlay::img1}} and {{inlayed::img2}} {{inlayeddata::img3}}'},{role='char', content='x {{inlayeddata::d1}} {{inlay::d2}}'},{role='system', content='{{inlay::none1}}'}}, true) return {tostring(r.success), r.result}`,
  },
  { n: 'LLM-multimodal-off', low: true, async: true, body: `local r = LLM(id, {{role='user', content='look {{inlay::img1}}'}}, false) return {tostring(r.success), r.result}` },
  { n: 'LLMMain-badOptions', low: true, async: true, body: `return LLMMain(id, json.encode({{role='user', content='hi'}}), false, '{bad'):await()` },
  { n: 'LLMMain-nonObjectOptions', low: true, async: true, body: `return LLMMain(id, json.encode({{role='user', content='hi'}}), false, '5'):await()` },
  { n: 'LLMMain-badPrompt', low: true, async: true, body: `return LLMMain(id, '{bad', false, ''):await()`, nores: true },
  { n: 'axLLM', low: true, async: true, body: `local r = axLLM(id, {{role='user', content='hi'}}) return {tostring(r.success), r.result}` },
  { n: 'axLLM-emotion', low: true, async: true, body: `local r = axLLM(id, {{role='user', content='hi'}}, false, {mode='emotion'}) return {tostring(r.success), r.result}` },
  { n: 'axLLM-submodel-stream', low: true, async: true, body: `local r = axLLM(id, {{role='user', content='STREAM'}}, false, {mode='submodel', streaming=true}) return {tostring(r.success), r.result}` },
  { n: 'axLLM-badMode', low: true, async: true, body: `local r = axLLM(id, {{role='user', content='hi'}}, false, {mode='bogus'}) return {tostring(r.success), r.result}` },
  { n: 'axLLM-fail', low: true, async: true, body: `local r = axLLM(id, {{role='user', content='FAIL'}}, false, {mode='translate'}) return {tostring(r.success), r.result}` },
  { n: 'axLLM-multimodal', low: true, async: true, body: `local r = axLLM(id, {{role='user', content='a {{inlay::imgx}}'}}, true, {mode='memory'}) return {tostring(r.success), r.result}` },
  { n: 'simpleLLM', low: true, async: true, body: `local v = simpleLLM(id,'hello'):await() return {tostring(v.success), v.result}` },
  { n: 'simpleLLM-fail', low: true, async: true, body: `local v = simpleLLM(id,'FAIL hello'):await() return {tostring(v.success), v.result}` },
  { n: 'simpleLLM-multiline', low: true, async: true, body: `local v = simpleLLM(id,'MULTI hello'):await() return {tostring(v.success), v.result[1][1]}` },
  { n: 'getName', body: `return getName(id)` },
  { n: 'getName-group', sel: 2, body: `return getName(id)` },
  { n: 'setName', body: `setName(id,'Renamed') return getName(id)` },
  { n: 'setName-number', body: `setName(id, 5) return getName(id)`, nores: true },
  { n: 'getDescription', body: `return getDescription(id)` },
  { n: 'getDescription-group', sel: 2, body: `return getDescription(id)`, nores: true },
  { n: 'setDescription', body: `setDescription(id,'new desc') return getDescription(id)` },
  { n: 'setDescription-group', sel: 2, body: `setDescription(id,'new desc') return 1`, nores: true },
  { n: 'setDescription-array-data', body: `setDescription(id,'new desc') return 1`, nores: true, step: { mode: 'editRequest', data: [{ role: 'user', content: 'q' }] } },
  { n: 'getCharacterFirstMessage', body: `return getCharacterFirstMessage(id)` },
  { n: 'setCharacterFirstMessage', body: `local a = setCharacterFirstMessage(id,'new first') local b = setCharacterFirstMessage(id,5) return {tostring(a), tostring(b), getCharacterFirstMessage(id)}` },
  { n: 'getPersonaName', body: `return getPersonaName(id)` },
  { n: 'getPersonaDescription', body: `return getPersonaDescription(id)` },
  { n: 'getAuthorsNote', body: `return getAuthorsNote(id)` },
  { n: 'getBackgroundEmbedding', body: `return getBackgroundEmbedding(id)` },
  { n: 'setBackgroundEmbedding', body: `local a = setBackgroundEmbedding(id,'<i>x</i>') local b = setBackgroundEmbedding(id, 5) return {tostring(a), tostring(b), getBackgroundEmbedding(id)}` },
  { n: 'getLoreBooks', body: `local b = getLoreBooks(id,'lore1') return {#b, b[1].content, b[1].comment}` },
  { n: 'getLoreBooks-local', body: `local b = getLoreBooks(id,'local1') return {#b, b[1].content}` },
  { n: 'getLoreBooks-none', body: `local b = getLoreBooks(id,'zzz') return #b` },
  { n: 'getLoreBooks-group', sel: 2, body: `local b = getLoreBooks(id,'lore1') return #b`, nores: true },
  { n: 'getLoreBooksMain', body: `return getLoreBooksMain(id,'lore2')` },
  { n: 'upsertLocalLoreBook', body: `upsertLocalLoreBook(id,'newbook','newcontent',{key='k',secondKey='s',alwaysActive=true,insertOrder=5,regex=true}) upsertLocalLoreBook(id,'local1','replaced',{}) return #getLoreBooks(id,'newbook')` },
  { n: 'upsertLocalLoreBook-nooptions', body: `upsertLocalLoreBook(id,'newbook','newcontent') return 1`, nores: true },
  { n: 'upsertLocalLoreBook-group', sel: 2, body: `upsertLocalLoreBook(id,'newbook','newcontent',{}) return 1` },
  { n: 'loadLoreBooks', low: true, async: true, body: `local b = loadLoreBooks(id) return b` },
  { n: 'loadLoreBooksMain-10', low: true, async: true, body: `return loadLoreBooksMain(id, 10):await()` },
  { n: 'loadLoreBooksMain-95', low: true, async: true, body: `return loadLoreBooksMain(id, 95):await()` },
  { n: 'loadLoreBooksMain-200', low: true, async: true, body: `return loadLoreBooksMain(id, 200):await()` },
  { n: 'loadLoreBooksMain-group', low: true, async: true, sel: 2, body: `return loadLoreBooksMain(id, 10):await()`, nores: true },
  { n: 'getCharacterLastMessage', body: `return getCharacterLastMessage(id) .. '|' .. getUserLastMessage(id)` },
  {
    n: 'getCharacterLastMessage-no-char-message',
    body: `return getCharacterLastMessage(id) .. '|' .. getUserLastMessage(id)`,
    setup: (db) => {
      db.characters[0].chats[0].message = [{ role: 'user', data: 'only user' }]
    },
  },
  {
    n: 'getCharacterLastMessage-no-user-message',
    body: `return getCharacterLastMessage(id) .. '|' .. getUserLastMessage(id)`,
    setup: (db) => {
      db.characters[0].chats[0].message = [{ role: 'char', data: 'only char' }]
    },
  },
  { n: 'getState-setState', body: `setState(id,'s',{list={1,2}}) local v = getState(id,'s') return {#v.list, v.list[2]}` },
  { n: 'getState-missing', body: `return tostring(getState(id,'never'))`, nores: true },
  { n: 'setStateChanged', body: `local a = setStateChanged(id,'s2',{a=1}) local b = setStateChanged(id,'s2',{a=1}) return tostring(a) .. tostring(b)` },
  { n: 'listenEdit-invalid-inside', body: `listenEdit('bogus', function() end) return 1`, nores: true },
]

// ---- 권한 거절 사례의 기대값 ----
// 원본 scriptings.ts 는 함수마다 접근 키를 검사한다. 키가 없으면 `return` 만 하므로 undefined(Lua 에서는 nil)가 돌아가고 아무 일도 하지 않는다.
//  - editDisplay 모드의 키는 ScriptingEditDisplayIds 에만 들어간다(1103-1105). 검사가 없는 함수와 setChatVar·setChatVarChanged(115, 121)만 통한다.
//    ScriptingSafeIds 만 받는 함수(SAFE_*_DENIED)와 ScriptingLowLevelIds 만 받는 함수(LOW_ASYNC_DENIED)는 거절된다.
//  - lowLevelAccess 가 거짓이면 ScriptingLowLevelIds 에 키가 안 들어가므로(1107-1110) LOW_ASYNC_DENIED 만 거절된다.
// 거절된 함수가 async 로 선언된 것은 약속(Promise)이 undefined 로 끝나고, 아닌 것은 바로 nil 이다.
// 그래서 기대값은 같은 코드를 start 모드에서 거절될 함수를 그렇게 돌려주는 가짜로 바꿔 원본에서 돌린 결과와 같아야 한다.
const SAFE_SYNC_DENIED = [
  'stopChat', 'alertError', 'alertNormal', 'alertInput', 'alertSelect', 'alertConfirm', 'setChat', 'setChatRole', 'cutChat', 'removeChat', 'addChat', 'insertChat',
  'sleep', 'setFullChatMain', 'reloadDisplay', 'reloadChat', 'setName', 'getDescription', 'setDescription', 'setCharacterFirstMessage', 'getBackgroundEmbedding',
  'setBackgroundEmbedding', 'upsertLocalLoreBook',
]
const SAFE_ASYNC_DENIED = ['getTokens']
const LOW_ASYNC_DENIED = ['similarity', 'request', 'generateImage', 'LLMMain', 'simpleLLM', 'loadLoreBooksMain', 'axLLMMain']
const syncStub = (names: string[]) => names.map((n) => `${n} = function() end`).join('\n')
const asyncStub = (names: string[]) => names.map((n) => `${n} = function() return Promise.resolve() end`).join('\n')
// LLMMain 은 키 검사 앞에서 JSON.parse(promptStr) 를 한다(539). 그래서 프롬프트가 깨지면 거절과 상관없이 예외가 난다. 그 사례는 이 함수를 가짜로 바꾸지 않는다.
const PARSES_BEFORE_KEY_CHECK: Record<string, string[]> = { 'LLMMain-badPrompt': ['LLMMain'] }
const displayStubs = (n: string) => [syncStub(SAFE_SYNC_DENIED), asyncStub([...SAFE_ASYNC_DENIED, ...LOW_ASYNC_DENIED].filter((x) => !(PARSES_BEFORE_KEY_CHECK[n] ?? []).includes(x)))].join('\n')
const nolowStubs = (n: string) => asyncStub(LOW_ASYNC_DENIED.filter((x) => !(PARSES_BEFORE_KEY_CHECK[n] ?? []).includes(x)))
// 낮은 수준 함수만 만드는 바깥 가짜 호출 이름(luaCases.ts 의 createFakeRules 가 기록하는 것)
const LOW_CALL_NAMES = ['requestChatData', 'generateAIImage', 'writeInlayImage', 'getInlayAsset', 'fetchNative', 'hypa.addText', 'hypa.similaritySearch', 'loadLoreBookV3Prompt']

// 거절되는 함수가 일반 호출에서 만드는 바깥 가짜 호출 이름(원본 코드를 읽어 정함: request 345-411, generateImage 413-433, LLMMain 535-644, simpleLLM 646-677,
// loadLoreBooksMain 854-895, axLLMMain 897-1014, similarity 335-342, getTokens 249-254, reloadDisplay 317-322, reloadChat 324-331)
const FAKE_CALLS: Record<string, string[]> = {
  getTokens: ['tokenize'],
  reloadDisplay: ['reloadDisplay'],
  reloadChat: ['reloadChat'],
  reloadBoth: ['reloadChat', 'reloadDisplay'],
  similarity: ['hypa.addText', 'hypa.similaritySearch'],
  'request-ok': ['fetchNative'],
  'request-internal': ['fetchNative'],
  'request-404': ['fetchNative'],
  'request-limit': ['fetchNative'],
  generateImage: ['generateAIImage', 'writeInlayImage'],
  'generateImage-options': ['generateAIImage', 'writeInlayImage'],
  'generateImage-landscape': ['generateAIImage', 'writeInlayImage'],
  'generateImage-fail': ['generateAIImage'],
  'generateImage-emptyName': ['generateAIImage', 'writeInlayImage'],
  'generateImage-numberName': ['generateAIImage', 'writeInlayImage'],
  LLM: ['requestChatData'],
  'LLM-roles': ['requestChatData'],
  'LLM-fail': ['requestChatData'],
  'LLM-streaming': ['requestChatData'],
  'LLM-streaming-error': ['requestChatData'],
  'LLM-streaming-flag-plain': ['requestChatData'],
  'LLM-multiline': ['requestChatData'],
  'LLM-multimodal': ['getInlayAsset', 'requestChatData'],
  'LLM-multimodal-off': ['requestChatData'],
  'LLMMain-badOptions': ['requestChatData'],
  'LLMMain-nonObjectOptions': ['requestChatData'],
  axLLM: ['requestChatData'],
  'axLLM-emotion': ['requestChatData'],
  'axLLM-submodel-stream': ['requestChatData'],
  'axLLM-fail': ['requestChatData'],
  'axLLM-multimodal': ['getInlayAsset', 'requestChatData'],
  simpleLLM: ['requestChatData'],
  'simpleLLM-fail': ['requestChatData'],
  'simpleLLM-multiline': ['requestChatData'],
  loadLoreBooks: ['loadLoreBookV3Prompt'],
  'loadLoreBooksMain-10': ['loadLoreBookV3Prompt'],
  'loadLoreBooksMain-95': ['loadLoreBookV3Prompt'],
  'loadLoreBooksMain-200': ['loadLoreBookV3Prompt'],
}
// 낮은 수준 함수인데 바깥 호출 없이 끝나는 사례(URL 검사에서 거절, 잘못된 방향, 잘못된 입력, 그룹 캐릭터)
const LOW_WITHOUT_FAKE_CALLS = ['request-413', 'request-http', 'request-banned', 'generateImage-badOrientation', 'LLMMain-badPrompt', 'axLLM-badMode', 'loadLoreBooksMain-group']

// editDisplay 모드에서 본문이 끝까지 못 가고 오류로 끝나는 사례(거절된 함수가 nil 을 돌려줘 nil 에 :await() 하거나 json.decode(nil), nil 의 칸을 읽는 것)
const DISPLAY_ERRORS = new Set([
  'alertInput', 'alertInput-nodefault', 'alertSelect', 'alertConfirm-yes', 'alertConfirm-no', 'sleep',
  'loadLoreBooks',
  'request-ok', 'request-413', 'request-http', 'request-banned', 'request-internal', 'request-404', 'request-limit',
  'LLM', 'LLM-roles', 'LLM-fail', 'LLM-streaming', 'LLM-streaming-error', 'LLM-streaming-flag-plain', 'LLM-multiline', 'LLM-multimodal', 'LLM-multimodal-off',
  'LLMMain-badPrompt', 'getLoreBooks-group', 'listenEdit-invalid-inside',
  'axLLM', 'axLLM-emotion', 'axLLM-submodel-stream', 'axLLM-badMode', 'axLLM-fail', 'axLLM-multimodal',
  'simpleLLM', 'simpleLLM-fail', 'simpleLLM-multiline',
])

const callNames = (o: CaseOutcome): string[] => o.calls.map((c) => String(c[0]))

// 같은 사례를 원본 -> 이 프로젝트 순서로 돌려 같은지 보고, 기대 사례를 원본에서 따로 돌려 결과 전체가 같은지 본다.
function checkAgainst(c: LuaCase, expected: LuaCase, verify: (o: CaseOutcome) => void) {
  it(c.name, async () => {
    counter += 1
    const t = FIXED_NOW + counter * CASE_STEP_MS
    parityIds.reset()
    const o = await runOriginal(c, t)
    parityIds.reset()
    const p = await runProject(runtime, c, t)
    expectSame(o, p, c.name)
    parityIds.reset()
    // 앞 실행에서 쓰이지 않고 남은 답이 기대 사례 실행에 섞이지 않게 한다(원본 쪽 알림 답 대기열은 파일 전체에서 이어진다).
    answers.length = 0
    const e = await runOriginal(expected, t)
    expectSame(o, e, c.name + ' (거절을 가짜로 바꾼 원본 실행과 비교)')
    verify(o)
  })
}

describe('함수: 일반 호출, 권한 없는 호출', () => {
  for (const s of SNIPS) {
    const code = s.async ? onStartAsync(s.body) : onStart(s.body)
    const rest: Partial<LuaCase> = { sel: s.sel, answers: s.answers, selectAnswers: s.select, setup: s.setup }
    const fake = FAKE_CALLS[s.n] ?? []
    if (s.low && FAKE_CALLS[s.n] === undefined && !LOW_WITHOUT_FAKE_CALLS.includes(s.n)) {
      throw new Error('바깥 호출 목록에 없는 낮은 수준 사례: ' + s.n)
    }
    // 일반: start 모드. low 함수는 lowLevel 참. 거절되는 함수가 만드는 바깥 호출이 실제로 있었는지도 확인한다.
    const normalVerify = s.verify ?? (s.nores ? undefined : okRes)
    check(one(`fn-${s.n}`, code, { lowLevel: s.low === true, ...s.step }, rest), (o) => {
      normalVerify?.(o)
      for (const f of fake) expect(callNames(o), '일반 호출에 바깥 호출이 있어야 한다: ' + f).toContain(f)
    })

    // editDisplay 모드: 키가 ScriptingEditDisplayIds 에만 있다.
    const sel = s.sel ?? 0
    const displayError = DISPLAY_ERRORS.has(s.n)
    const displayStep: LuaStep = { mode: 'editDisplay', code: inDisplay(s.body), data: 'display text', meta: { m: 1 }, lowLevel: s.low === true }
    const baseBody = `local function f()\n${s.body}\nend\nlocal r = f()\nlocal ok, enc = pcall(json.encode, r)\nsetChatVar(id, 'r', ok and enc or 'enc-fail')\nreturn 'display text'`
    checkAgainst(
      { name: `fn-${s.n}-editDisplay`, steps: [displayStep], ...rest },
      { name: `fn-${s.n}-editDisplay-expected`, steps: [{ mode: 'start', code: displayStubs(s.n) + '\n' + onStartAsync(baseBody), lowLevel: false }], ...rest },
      (o) => {
        expect(o.steps[0].ok).toBe(true)
        // 알림은 전부 Safe 키가 필요하므로 editDisplay 에서는 하나도 안 뜬다
        expect(o.alerts).toEqual([])
        // 거절되는 함수의 바깥 호출은 없다
        for (const f of fake) expect(callNames(o), '거절돼야 하는 바깥 호출: ' + f).not.toContain(f)
        const state = o.characters[sel].chats[0].scriptstate
        if (displayError) {
          expect(o.steps[0].hasRes).toBe(false)
          expect(state.$r).toBeUndefined()
        } else {
          expect(o.steps[0].res).toBe('display text')
          expect(typeof state.$r).toBe('string')
        }
      },
    )

    if (s.low) {
      // lowLevelAccess 거짓일 때: ScriptingLowLevelIds 에 키가 없다.
      checkAgainst(
        one(`fn-${s.n}-nolow`, code, { lowLevel: false, ...s.step }, rest),
        one(`fn-${s.n}-nolow-expected`, nolowStubs(s.n) + '\n' + code, { lowLevel: false, ...s.step }, rest),
        (o) => {
          for (const name of LOW_CALL_NAMES) expect(callNames(o), '낮은 수준 바깥 호출이 없어야 한다: ' + name).not.toContain(name)
        },
      )
    }
  }
})

describe('권한과 키', () => {
  check(
    {
      name: 'perm-editDisplay-safe-denied-setChatVar-allowed',
      steps: [
        {
          mode: 'editDisplay',
          data: 'd',
          code: `listenEdit('editDisplay', function(id, v)\nsetChatVar(id,'allowed','yes')\nsetChat(id,0,'denied')\naddChat(id,'user','denied')\nstopChat(id)\nalertNormal(id,'denied')\nreloadDisplay(id)\nlocal sc = setChatVarChanged(id,'chg','1')\nsetChatVar(id,'sc', tostring(sc))\nreturn v\nend)`,
        },
      ],
    },
    (o) => {
      expect(JSON.stringify(o.characters[0].chats[0].scriptstate)).toContain('allowed')
      expect(o.alerts).toEqual([])
    },
  )
  check(
    {
      name: 'perm-editDisplay-key-leak',
      steps: [
        { mode: 'editDisplay', data: 'd', code: `listenEdit('editDisplay', function(id, v)\nsetChatVar(id,'savedKey', id)\nreturn v\nend)` },
        { mode: 'start', code: `function onStart(id)\nlocal k = getChatVar(id,'savedKey')\nsetChatVar(k,'late','yes')\nreturn getChatVar(id,'late')\nend` },
      ],
    },
    (o) => expect(o.steps[1].res).toBe('yes'),
  )
  check(
    {
      name: 'perm-safe-key-removed-after-call',
      // 앞 사례의 editDisplay 키는 지워지지 않고 남고, 사례마다 식별자를 1부터 다시 세므로 같은 문자열이 겹친다.
      // 그래서 앞 세 번은 식별자만 쓰고, 이 사례의 키는 4번째부터 쓴다.
      steps: [
        { mode: 'start', code: `x = 1` },
        { mode: 'input', code: `x = 1` },
        { mode: 'output', code: `x = 1` },
        { mode: 'start', code: `function onStart(id)\nsetChatVar(id,'savedKey', id)\nreturn 1\nend` },
        { mode: 'input', code: `function onInput(id)\nlocal k = getChatVar(id,'savedKey')\nsetChatVar(k,'late','yes')\nreturn getChatVar(id,'late')\nend` },
      ],
    },
    (o) => expect(o.steps[4].res).toBe('null'),
  )
  check(
    one(
      'perm-lowlevel-denied-all',
      onStartAsync(
        `local out = {}\nout[1] = tostring(similarity(id,'q',{'a'}):await())\nout[2] = tostring(request(id,'https://example.com/x'):await())\nout[3] = tostring(generateImage(id,'x'):await())\nout[4] = tostring(simpleLLM(id,'x'):await())\nout[5] = tostring(loadLoreBooksMain(id,1):await())\nreturn out`,
      ),
      { lowLevel: false },
    ),
    (o) => expect(o.calls.filter((c) => ['hypa.addText', 'fetchNative', 'generateAIImage', 'requestChatData'].includes(c[0]))).toEqual([]),
  )
  check(
    one(
      'perm-lowlevel-allowed-all',
      onStartAsync(
        `local out = {}\nout[1] = #similarity(id,'q',{'a'}):await()\nout[2] = #request(id,'https://example.com/x'):await() > 0\nout[3] = generateImage(id,'x'):await()\nout[4] = tostring(simpleLLM(id,'x'):await().success)\nout[5] = loadLoreBooksMain(id,1):await()\nreturn out`,
      ),
      { lowLevel: true },
    ),
    okRes,
  )
  check(one('perm-lowlevel-undefined-means-false', onStartAsync(`return tostring(simpleLLM(id,'x'):await())`), {}), (o) => expect(o.calls.some((c) => c[0] === 'requestChatData')).toBe(false))
})

describe('엔진 수명', () => {
  check(
    {
      name: 'life-reuse-same-code',
      steps: [
        { mode: 'start', customVars: true, code: `local init = getChatVar('x','initcount')\nfunction onStart(id)\nreturn getChatVar(id,'run')\nend` },
        { mode: 'start', customVars: true, code: `local init = getChatVar('x','initcount')\nfunction onStart(id)\nreturn getChatVar(id,'run')\nend` },
        { mode: 'start', customVars: true, code: `local init = getChatVar('x','initcount')\nfunction onStart(id)\nreturn getChatVar(id,'run')\nend` },
      ],
    },
    (o) => expect(o.calls.filter((c) => c[0] === 'getVar' && c[1] === 'initcount').length).toBe(1),
  )
  check(
    {
      name: 'life-code-change-recreates',
      steps: [
        { mode: 'editInput', data: 'a', code: `listenEdit('editInput', function(id, v) return v .. '1' end)` },
        { mode: 'editInput', data: 'a', code: `x = 2` },
        { mode: 'editInput', data: 'a', code: `listenEdit('editInput', function(id, v) return v .. '3' end)` },
      ],
    },
    (o) => {
      expect(o.steps[0].res).toBe('a1')
      expect(o.steps[1].res).toBe('a')
      expect(o.steps[2].res).toBe('a3')
    },
  )
  check(
    {
      name: 'life-stopChat-twice',
      steps: [
        { mode: 'start', code: `function onStart(id) stopChat(id) return true end` },
        { mode: 'start', code: `function onStart(id) stopChat(id) return true end` },
      ],
    },
    (o) => {
      expect(o.steps[0].stopSending).toBe(true)
      expect(o.steps[1].stopSending).toBe(false)
    },
  )
  check(
    {
      name: 'life-false-result-stops',
      steps: [
        { mode: 'start', code: `function onStart(id) return false end` },
        { mode: 'start', code: `function onStart(id) return false end` },
      ],
    },
    (o) => expect(o.steps[1].stopSending).toBe(true),
  )
  check(
    {
      name: 'life-creation-char-lore',
      steps: [
        { mode: 'start', argChar: 0, code: `function onStart(id) upsertLocalLoreBook(id,'fromfirst','c',{}) return 1 end` },
        { mode: 'start', argChar: 1, code: `function onStart(id) upsertLocalLoreBook(id,'fromfirst','c',{}) return 1 end` },
      ],
    },
    (o) => {
      expect(o.characters[0].chats[0].localLore.some((b: any) => b.comment === 'fromfirst')).toBe(true)
      expect(o.characters[1].chats[0].localLore.some((b: any) => b.comment === 'fromfirst')).toBe(false)
    },
  )
  check(
    {
      name: 'life-creation-char-image',
      steps: [
        { mode: 'start', argChar: 1, lowLevel: true, code: `onStart = async(function(id) return generateImage(id,'p'):await() end)` },
        { mode: 'start', argChar: 0, lowLevel: true, code: `onStart = async(function(id) return generateImage(id,'p'):await() end)` },
      ],
    },
    (o) => expect(o.calls.filter((c) => c[0] === 'generateAIImage').map((c) => c[2])).toEqual(['Bob', 'Bob']),
  )
  check(
    {
      name: 'life-selected-differs-from-arg-char',
      sel: 1,
      steps: [{ mode: 'start', argChar: 0, code: `function onStart(id) setName(id,'Renamed') return getName(id) .. '|' .. cbs('x') end` }],
    },
    (o) => expect(o.characters[1].name).toBe('Renamed'),
  )
  check(
    {
      name: 'life-chat-arg-explicit',
      steps: [{ mode: 'start', argChat: 1, code: `function onStart(id) addChat(id,'user','into B') return getChatLength(id) end` }],
    },
    (o) => expect(o.characters[1].chats[0].message.length).toBe(5),
  )
  check(
    {
      name: 'life-chat-arg-second-call-updates-chat',
      steps: [
        { mode: 'start', code: `function onStart(id) addChat(id,'user','first call') return getChatLength(id) end` },
        { mode: 'start', argChat: 1, code: `function onStart(id) addChat(id,'user','first call') return getChatLength(id) end` },
      ],
    },
  )
  check(
    {
      name: 'life-custom-vars',
      steps: [
        {
          mode: 'start',
          customVars: true,
          code: `function onStart(id)\nlocal a = getChatVar(id,'ck')\nlocal c1 = setChatVarChanged(id,'ck','changed')\nlocal c2 = setChatVarChanged(id,'ck','same')\nsetChatVar(id,'z','changed')\nreturn {a, tostring(c1), tostring(c2), getState(id,'q')}\nend`,
        },
      ],
    },
    (o) => expect(o.calls.filter((c) => c[0] === 'setVar').length).toBe(3),
  )
  check(
    {
      name: 'life-modes-separate-engines',
      steps: [
        { mode: 'start', code: `counter = 1\nfunction onStart(id) counter = counter + 1 return counter end` },
        { mode: 'input', code: `function onInput(id) return tostring(counter) end` },
        { mode: 'start', code: `counter = 1\nfunction onStart(id) counter = counter + 1 return counter end` },
      ],
    },
    (o) => {
      expect(o.steps[1].res).toBe('nil')
      expect(o.steps[2].res).toBe(3)
    },
  )
  check(
    {
      name: 'life-key-per-call',
      steps: [
        { mode: 'start', code: `local first function onStart(id) local prev = first first = id return tostring(prev) .. '|' .. tostring(prev ~= id) end` },
        { mode: 'start', code: `local first function onStart(id) local prev = first first = id return tostring(prev) .. '|' .. tostring(prev ~= id) end` },
      ],
    },
    (o) => expect(o.steps[1].res).toContain('|true'),
  )
})

describe('오류', () => {
  check(
    {
      name: 'error-syntax-twice',
      steps: [
        { mode: 'start', code: `function onStart(id\nreturn 1\nend` },
        { mode: 'start', code: `function onStart(id\nreturn 1\nend` },
      ],
    },
    (o) => {
      expect(o.steps[0].ok).toBe(false)
      expect(o.steps[0].error).toContain('expected near')
      expect(o.steps[1].ok).toBe(true)
      expect(o.steps[1].hasRes).toBe(false)
    },
  )
  check(one('error-syntax-eof', `function onStart(id)\nreturn 1`), (o) => {
    expect(o.steps[0].ok).toBe(false)
    expect(o.steps[0].error).toContain(':174:')
  })
  check(one('error-syntax-first-line', `local = 5`), (o) => {
    expect(o.steps[0].ok).toBe(false)
    expect(o.steps[0].error).toContain(':172:')
  })
  check(one('error-runtime-in-callback', onStart(`error('inside callback')`)), (o) => {
    expect(o.steps[0].ok).toBe(true)
    expect(o.steps[0].hasRes).toBe(false)
  })
  check(one('error-runtime-nil-call', onStart(`local x = nil\nx()`)), (o) => expect(o.steps[0].ok).toBe(true))
  check(one('error-throw-table', onStart(`error({code=5})`)), (o) => expect(o.steps[0].ok).toBe(true))
  check(one('error-top-level', `error('top level boom')\nfunction onStart(id) return 1 end`), (o) => {
    expect(o.steps[0].ok).toBe(false)
    expect(o.steps[0].error).toContain('top level boom')
  })
  check(one('error-top-level-listenEdit-invalid', `listenEdit('bogus', function() end)`), (o) => {
    expect(o.steps[0].ok).toBe(false)
    // 원본 래퍼는 Lua 에 없는 throw 를 불러서 'Invalid type' 은 나오지 않는다
    expect(o.steps[0].error).toContain("global 'throw'")
  })
  check(one('error-await-outside-coroutine', onStart(`return getTokens(id,'abc'):await()`)), (o) => expect(o.steps[0].hasRes).toBe(false))
  check(one('error-async-await-inside', onStartAsync(`return getTokens(id,'abcd'):await()`)), (o) => expect(o.steps[0].res).toBe(4))
  check(one('error-onOutput-error-caught', `function onOutput(id) error('x') end`, { mode: 'output' }), (o) => expect(o.steps[0].hasRes).toBe(false))
  check(one('error-editRequest-listener-error', `listenEdit('editRequest', function(id, v) error('bad') end)`, { mode: 'editRequest', data: [{ role: 'user', content: 'q' }] }), (o) => expect(o.steps[0].hasRes).toBe(false))
  check(one('error-editInput-bad-json-result', `listenEdit('editInput', function(id, v) return nil end)`, { mode: 'editInput', data: 'q' }))
  check(
    {
      name: 'error-unanswered-state-not-needed',
      steps: [{ mode: 'start', code: onStart(`return 'ok'`) }],
    },
  )
  it.todo('실행 시간 제한: 원본에 없음')
})

describe('여러 함수를 한 번에', () => {
  check(
    one(
      'combo-chat-edit-flow',
      onStart(
        `addChat(id,'user','u2')\ninsertChat(id,0,'char','head')\nsetChat(id,1,'rewritten')\nsetChatRole(id,1,'user')\nremoveChat(id,2)\nlocal f = getFullChat(id)\nf[1].data = 'full'\nsetFullChat(id,f)\ncutChat(id,0,3)\nreturn getFullChat(id)`,
      ),
    ),
    okRes,
  )
  check(
    one(
      'combo-alerts-order',
      onStartAsync(`alertNormal(id,'one')\nalertError(id,'two')\nlocal a = alertInput(id,'three','d3'):await()\nlocal b = alertSelect(id,{'x','y'}):await()\nlocal c = alertConfirm(id,'four'):await()\nalertNormal(id,a .. b .. tostring(c))\nreturn 1`),
      {},
      { answers: ['typed', 'yes'], selectAnswers: ['y'] },
    ),
    (o) => expect(o.alerts.map((a) => a.type)).toEqual(['normal', 'error', 'input', 'select', 'ask', 'normal']),
  )
  check(
    one(
      'combo-reload',
      onStart(`reloadChat(id,0)\nreloadChat(id,3)\nreloadDisplay(id)\nreloadChat(id,0)\nreturn 1`),
    ),
    (o) => expect(o.calls.map((c) => c[0])).toEqual(['reloadChat', 'reloadChat', 'reloadDisplay', 'reloadChat']),
  )
  check(
    one(
      'combo-globals-persist-in-engine',
      `count = 0\nfunction onStart(id) count = count + 1 return count end`,
    ),
    (o) => expect(o.steps[0].res).toBe(1),
  )
  check(
    {
      name: 'combo-two-calls-global-persist',
      steps: [
        { mode: 'start', code: `count = 0\nfunction onStart(id) count = count + 1 return count end` },
        { mode: 'start', code: `count = 0\nfunction onStart(id) count = count + 1 return count end` },
      ],
    },
    (o) => expect(o.steps[1].res).toBe(2),
  )
})

// 원본 runScripted 는 `await ensureLuaFactory()` 뒤 `await getOrCreateEngineState(mode, type)` 를 한다(scriptings.ts:53-73, 1271-1300).
// 그 모드의 상태가 이미 있으면 1번, 처음 만들 때는 async 함수가 Promise.resolve(state) 를 돌려주므로 3번 양보한다.
// 같은 시점에 시작한 호출들이 mutex 를 잡는 순서를 비교한다. 원본 엔진 표는 파일 전체에서 이어지므로 사례마다 모드 이름이 다르다.
describe('같은 시점의 여러 호출', () => {
  const orderCode = (mode: string, tag: string) => `function ${mode}(id) setChatVar(id,'order', getChatVar(id,'order') .. '${tag}') end`
  const order = (o: CaseOutcome) => o.characters[0].chats[0].scriptstate.$order as string
  const bothRan = (o: CaseOutcome) => {
    const results = o.steps[o.steps.length - 1].parallel as { ok: boolean }[]
    expect(results.every((r) => r.ok)).toBe(true)
    expect(order(o)).toMatch(/A/)
    expect(order(o)).toMatch(/B/)
  }

  check(
    {
      name: 'par-new-mode-two',
      steps: [{ fn: 'parallel', parallel: [{ mode: 'par_new_1', code: orderCode('par_new_1', 'A') }, { mode: 'par_new_1', code: orderCode('par_new_1', 'B') }] }],
    },
    bothRan,
  )
  check(
    {
      name: 'par-existing-mode-two',
      steps: [
        { mode: 'par_new_2', code: orderCode('par_new_2', 'S') },
        { fn: 'parallel', parallel: [{ mode: 'par_new_2', code: orderCode('par_new_2', 'A') }, { mode: 'par_new_2', code: orderCode('par_new_2', 'B') }] },
      ],
    },
    bothRan,
  )
  check(
    {
      name: 'par-new-mode-three',
      steps: [
        {
          fn: 'parallel',
          parallel: [
            { mode: 'par_new_3', code: orderCode('par_new_3', 'A') },
            { mode: 'par_new_3', code: orderCode('par_new_3', 'B') },
            { mode: 'par_new_3', code: orderCode('par_new_3', 'C') },
          ],
        },
      ],
    },
    (o) => {
      bothRan(o)
      expect(order(o)).toMatch(/C/)
    },
  )
  check(
    {
      name: 'par-two-new-modes',
      steps: [
        {
          fn: 'parallel',
          parallel: [
            { mode: 'par_new_4a', code: `par_new_4a = async(function(id)\ngetTokens(id,'a'):await()\nsetChatVar(id,'order', getChatVar(id,'order') .. 'A')\nend)` },
            { mode: 'par_new_4b', code: `par_new_4b = async(function(id)\ngetTokens(id,'b'):await()\nsetChatVar(id,'order', getChatVar(id,'order') .. 'B')\nend)` },
          ],
        },
      ],
    },
    (o) => {
      bothRan(o)
      expect(o.calls.filter((c) => c[0] === 'tokenize').length).toBe(2)
    },
  )
})

// 원본 alertSelect(alert.ts:130-140)는 msg.join('||') 로 알림 문자열을 만들고, 화면이 답을 넣을 때까지 기다린다.
// 답이 준비되지 않은 사례는 양쪽의 '답 없음' 목록(unanswered)과 알림 문자열, 돌려준 값을 비교한다.
describe('alertSelect 답 없음, 배열이 아닌 값', () => {
  check(
    one('select-unanswered', onStartAsync(`return alertSelect(id,{'a','b'}):await()`)),
    (o) => {
      expect(o.unanswered).toEqual(['select: a||b'])
      expect(o.alerts).toEqual([{ type: 'select', msg: 'a||b' }])
      expect(o.steps[0].res).toBe('')
    },
  )
  check(
    one('select-unanswered-after-answer', onStartAsync(`local x = alertSelect(id,{'a','b'}):await()\nlocal y = alertSelect(id,{'c||d','e'}):await()\nreturn x .. '/' .. y`), {}, { selectAnswers: ['1'] }),
    (o) => {
      expect(o.unanswered).toEqual(['select: c||d||e'])
      expect(o.steps[0].res).toBe('1/')
    },
  )
  check(
    // 빈 Lua 표는 배열이 아닌 객체로 넘어가 join 이 없다
    one('select-empty-table', onStartAsync(`return alertSelect(id,{}):await()`)),
    (o) => {
      expect(o.unanswered).toEqual([])
      expect(o.alerts).toEqual([])
    },
  )
  check(
    one('select-non-array-table', onStartAsync(`return alertSelect(id,{x=1}):await()`)),
    (o) => {
      expect(o.unanswered).toEqual([])
      expect(o.alerts).toEqual([])
    },
  )
  check(
    one('select-string', onStartAsync(`return alertSelect(id,'abc'):await()`)),
    (o) => {
      expect(o.unanswered).toEqual([])
      expect(o.alerts).toEqual([])
    },
  )
  check(
    one('select-number', onStartAsync(`return alertSelect(id,5):await()`)),
    (o) => {
      expect(o.unanswered).toEqual([])
      expect(o.alerts).toEqual([])
    },
  )
  check(
    one('select-nil', onStartAsync(`return alertSelect(id,nil):await()`)),
    (o) => {
      expect(o.unanswered).toEqual([])
      expect(o.alerts).toEqual([])
    },
  )
})

describe('alertInput, alertConfirm 답 없음', () => {
  check(
    one('input-unanswered', onStartAsync(`return alertInput(id,'Q'):await()`)),
    (o) => {
      expect(o.unanswered).toEqual(['input: Q'])
      expect(o.alerts).toEqual([{ type: 'input', msg: 'Q' }])
      expect(o.steps[0].res).toBe('')
    },
  )
  check(
    one('confirm-unanswered', onStartAsync(`return alertConfirm(id,'C'):await()`)),
    (o) => {
      expect(o.unanswered).toEqual(['ask: C'])
      expect(o.alerts).toEqual([{ type: 'ask', msg: 'C' }])
      expect(o.steps[0].res).toBe(false)
    },
  )
  check(
    one('input-unanswered-after-answer', onStartAsync(`local a = alertInput(id,'Q1'):await()\nlocal b = alertConfirm(id,'C2'):await()\nreturn a .. '/' .. tostring(b)`), {}, { answers: ['A'] }),
    (o) => {
      expect(o.unanswered).toEqual(['ask: C2'])
      expect(o.steps[0].res).toBe('A/false')
    },
  )
})

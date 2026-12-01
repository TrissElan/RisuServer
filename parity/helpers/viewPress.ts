// 화면 교차 확인의 단추 누르기 도우미. 원본 쪽 누르기와 이 프로젝트 쪽 누르기를 한 파일에 둔다.
//
// 쓰는 법
//   원본과 이쪽을 같이 누른다(한 줄):  await pressBoth(mounted, press, () => renderHtml(), '단추 글', { nth, event })
//   원본만 누른다:                     pressOriginal(mounted, '단추 글' | (el) => boolean, { event, nth }); await mounted.settle()
//   이쪽만 누른다:                     await pressProject(press, 지금 그린 HTML, '단추 글' | (el) => boolean, { event, nth, value, fields })
//   누를 요소가 없는 동작(예: Sidebar 가 부르던 openGrid):  await press.run(APP_ACTION.openGrid)
//   이쪽 준비:                         const press = createProjectPress(t)   // t 는 createProjectView 의 반환
//
// 원본은 요소의 이벤트 핸들러를 직접 일으킨다(el.click() 등. 거품이 이는 이벤트는 조상의 핸들러까지 돈다). 이쪽은 client/actions.js(processElement, handle)처럼 고른 요소에서 조상으로 올라가며
// 요소마다 화면이 단 동작 표시(data-act[-이벤트], data-args, data-val, data-fields)를 읽어 브라우저가 서버에 보내는 것과 같은 값 { name, args, input } 을 ActionRegistry 에 넣는다.
// 그래서 이쪽이 원본 핸들러와 다른 상태를 만들면 두 쪽의 다음 화면이 달라진다.
// 거품이 없는 이벤트(NON_BUBBLING_EVENTS)는 고른 요소 하나만 본다. data-stop 이 처리된 요소에서 멈춘다. data-key 는 client/actions.js 의 keyMatches 로 판정하고 키 값은 opts.fields 로 준다.
// data-client 가 textarea-keydown 이면 던진다(브라우저에서 stopPropagation 을 부를 수 있어 흉내 낼 수 없다. client/textarea.js:521-524).
// 서버에 보내는 값이 바뀌지 않는 표시(data-prevent, 다른 data-client, data-client-arg, 기다림인 data-delay, 응답을 기다리지 않는 data-detach)는 무시한다.
// 고른 요소와 조상에 이 이벤트의 동작이 하나도 없으면 던진다.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createActionRegistry } from '../../src/app/session/actions'
import type { ActionRegistry } from '../../src/app/session/actions'
import { registerAlertCompActions } from '../../src/app/session/alertCompActions'
import { registerAppActions } from '../../src/app/session/appActions'
import type { Session } from '../../src/app/session/session'
import { yieldTurn } from '../../src/app/session/session.testkit'
import { registerTextAreaInputActions } from '../../src/app/session/textAreaInputActions'
import { languageFor } from '../../src/shared/lang'
import { ACTION_ATTRS, EVENT_FIELDS, NON_BUBBLING_EVENTS } from '../../src/view/core/actionAttrs'
import type { createProjectView } from './viewProject'
import type { MountedOriginal } from './viewOriginal'

type ProjectViewHandle = Awaited<ReturnType<typeof createProjectView>>

export interface ProjectPress {
  registry: ActionRegistry
  session: Session
  // 동작 하나를 서버에 보내고 끝나기를(또는 8번 양보할 때까지) 기다린다. 복사됨 표시의 1.5초 기다림처럼 끝나지 않은 동작은 기다리지 않는다.
  run(name: string, args?: unknown, input?: unknown): Promise<void>
}

export interface ProjectPressDeps {
  sleep?: (ms: number) => Promise<void>
  getFetchLogCount?: () => number
}

// src/app/compose/createApp.ts 의 동작 등록(registerAlertCompActions, registerAppActions, registerTextAreaInputActions)을 그대로 따른다.
// 이쪽 시험 뷰로 만들 수 있는 것만 등록한다(createApp.ts 에 이 밖의 등록이 더 생기면 여기에 더해야 한다).
export function createProjectPress(t: ProjectViewHandle, deps: ProjectPressDeps = {}): ProjectPress {
  const registry = createActionRegistry({ logger: t.logger })
  const getLanguage = () => (t.ctx as { language?: ReturnType<typeof languageFor> }).language ?? languageFor('en')
  registerAlertCompActions(registry, {
    logger: t.logger,
    getDatabase: () => t.db,
    getLanguage,
    getCurrentCharacter: (session) => (t.db as unknown as { characters: never[] }).characters[session.stores.selectedCharID.get()],
    // 원본 AlertComp.svelte:905,915 는 원본 globalApi 의 getFetchLogs() 를 직접 읽는다. 이쪽 서비스(바꿔 넣을 수 있다)가 아니라 원본 모듈에서 센다.
    getFetchLogCount: deps.getFetchLogCount ?? (() => t.originalFetchLogs().length),
    sleep: deps.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms))),
  })
  registerAppActions(registry, { clock: t.clock })
  registerTextAreaInputActions(registry, { logger: t.logger })
  return {
    registry,
    session: t.session,
    async run(name, args, input) {
      const result = registry.start(t.session, name, args ?? null, input ?? null)
      if (result.status === 'rejected') {
        throw new Error(`동작 ${name} 을 서버가 거절했다: ${result.reason}`)
      }
      const settled = (async () => {
        for (let i = 0; i < 8; i++) {
          await yieldTurn()
        }
      })()
      await Promise.race([result.done, settled])
      for (let i = 0; i < 4; i++) {
        await yieldTurn()
      }
    },
  }
}

export type PressTarget = string | ((el: Element) => boolean)

export interface PressOptions {
  event?: string
  nth?: number
  // 입력 요소에 넣을 값(select 를 바꿀 때 등). 없으면 data-val 로 읽는다.
  value?: unknown
  // data-fields 가 요구하는 이벤트 필드의 값
  fields?: Record<string, unknown>
}

function describeText(el: Element): string {
  return JSON.stringify((el.textContent ?? '').trim().slice(0, 40))
}

function pick(found: Element[], opts: Pick<PressOptions, 'nth'>, who: string, candidates: Element[]): Element {
  if (found.length === 0) {
    throw new Error(`${who}에서 누를 요소를 찾지 못했다. 후보 ${candidates.length}개의 글(앞 30개): ${candidates.slice(0, 30).map(describeText).join(', ')}`)
  }
  if (opts.nth !== undefined) {
    const el = found[opts.nth]
    if (!el) {
      throw new Error(`${who}에서 ${opts.nth}번째 요소가 없다(찾은 것 ${found.length}개)`)
    }
    return el
  }
  if (found.length > 1) {
    throw new Error(`${who}에서 누를 요소가 ${found.length}개라 하나로 정할 수 없다(nth 로 고른다). 글: ${found.map(describeText).join(', ')}`)
  }
  return found[0]
}

function matchTarget(el: Element, target: PressTarget): boolean {
  return typeof target === 'string' ? (el.textContent ?? '').trim() === target : target(el)
}

// 입력값을 읽는 자리(data-val). 원본의 bind:value 나 e.currentTarget.value 에 해당한다.
function readValue(el: Element, source: string, host: Element): unknown {
  if (source === 'text') {
    return el.textContent ?? ''
  }
  if (source === 'checked') {
    return el.hasAttribute('checked')
  }
  const from = source.startsWith('#') ? host.querySelector(`[id="${source.slice(1)}"]`) : el
  if (!from) {
    throw new Error(`data-val="${source}" 의 요소를 같은 HTML 안에서 찾지 못했다`)
  }
  if (source !== 'self' && !source.startsWith('#')) {
    throw new Error(`알 수 없는 data-val: ${source}`)
  }
  if (from.tagName.toLowerCase() === 'select') {
    // viewCompare.ts 규칙 6 과 같은 이유: 풀어 만든 select 의 선택은 selected 속성으로 읽고, 없으면 첫 option
    const options = Array.from(from.querySelectorAll('option'))
    const chosen = options.find((o) => o.hasAttribute('selected')) ?? options[0]
    return chosen ? (chosen as HTMLOptionElement).value : ''
  }
  if (from.tagName.toLowerCase() === 'textarea') {
    return from.textContent ?? ''
  }
  return (from as HTMLInputElement).value ?? ''
}

// 누를 요소를 고른다(양쪽 공통). 글이면 root 아래 button 가운데 글이 같은 것, 함수이면 root 아래 모든 요소 가운데 참인 것.
function findTarget(root: Element, target: PressTarget, opts: Pick<PressOptions, 'nth'>, who: string): Element {
  const all = Array.from(root.querySelectorAll(typeof target === 'string' ? 'button' : '*'))
  return pick(all.filter((e) => matchTarget(e, target)), opts, who, all)
}

// client/actions.js 의 keyMatches 를 그대로 쓴다(처음 한 번만 읽는다).
type KeyEvent = { key: string, ctrlKey: boolean, shiftKey: boolean, altKey: boolean, metaKey: boolean }
let clientKeyMatches: ((spec: string, event: KeyEvent) => boolean) | null = null
function keyMatches(spec: string, event: KeyEvent): boolean {
  if (!clientKeyMatches) {
    const code = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../client/actions.js'), 'utf8')
    const fakeWindow: { document: object, RisuClient?: { actions: { keyMatches: (spec: string, event: KeyEvent) => boolean } } } = { document: {} }
    new Function('window', code)(fakeWindow)
    clientKeyMatches = fakeWindow.RisuClient!.actions.keyMatches
  }
  return clientKeyMatches(spec, event)
}

// 그려 둔 HTML 에서 요소를 골라 client/actions.js 처럼 조상으로 올라가며 요소마다 단 동작을 서버에 보낸다.
export async function pressProject(p: ProjectPress, renderedHtml: string, target: PressTarget, opts: PressOptions = {}): Promise<void> {
  const event = opts.event ?? 'click'
  const s = event === 'click' ? '' : '-' + event
  const host = document.createElement('div')
  host.innerHTML = renderedHtml
  const el = findTarget(host, target, opts, '이쪽')
  // 거품이 이는 이벤트는 고른 요소에서 host 바로 아래까지, 거품이 없는 이벤트는 고른 요소 하나
  const chain: Element[] = []
  for (let cur: Element | null = el; cur && cur !== host; cur = (NON_BUBBLING_EVENTS as readonly string[]).includes(event) ? null : cur.parentElement) {
    chain.push(cur)
  }
  const keyEvent: KeyEvent = {
    key: String(opts.fields?.key ?? ''),
    ctrlKey: !!opts.fields?.ctrlKey,
    shiftKey: !!opts.fields?.shiftKey,
    altKey: !!opts.fields?.altKey,
    metaKey: !!opts.fields?.metaKey,
  }
  let handled = false
  for (const cur of chain) {
    const name = cur.getAttribute(ACTION_ATTRS.act + s)
    const verb = cur.getAttribute(ACTION_ATTRS.client + s)
    const prevent = cur.hasAttribute(ACTION_ATTRS.prevent + s)
    const stop = cur.hasAttribute(ACTION_ATTRS.stop + s)
    if (name === null && verb === null && !prevent && !stop) {
      continue
    }
    const keys = cur.getAttribute(ACTION_ATTRS.key + s)
    if (keys !== null && !keyMatches(keys, keyEvent)) {
      continue
    }
    handled = true
    if (verb === 'textarea-keydown') {
      throw new Error(`data-client${s}="textarea-keydown" 는 브라우저에서 stopPropagation 을 부를 수 있어 흉내 낼 수 없다. 글: ${describeText(cur)}`)
    }
    if (name !== null) {
      if (name === '') {
        throw new Error(`이쪽 요소의 동작 이름이 비어 있다(data-act${s}). 글: ${describeText(cur)}`)
      }
      const argsText = cur.getAttribute(ACTION_ATTRS.args + s)
      const args = argsText === null ? null : JSON.parse(argsText)
      const source = cur.getAttribute(ACTION_ATTRS.val + s)
      let value: unknown = null
      if (cur === el && opts.value !== undefined) {
        value = opts.value
      } else if (source !== null) {
        // 조상의 data-val 이 고른 요소(#id)를 가리키면 그 요소의 값은 opts.value 이다
        const from = source.startsWith('#') ? host.querySelector(`[id="${source.slice(1)}"]`) : null
        value = from === el && opts.value !== undefined ? opts.value : readValue(cur, source, host)
      }
      let input: unknown = value
      const fieldNames = cur.getAttribute(ACTION_ATTRS.fields + s)
      if (fieldNames !== null) {
        const fields: Record<string, unknown> = {}
        for (const name2 of fieldNames.split(',').map((n) => n.trim()).filter((n) => n !== '')) {
          // client 처럼 정해진 이름(EVENT_FIELDS)만 읽는다
          if (!(EVENT_FIELDS as readonly string[]).includes(name2)) {
            continue
          }
          if (!opts.fields || !(name2 in opts.fields)) {
            throw new Error(`data-fields${s} 가 요구하는 필드 '${name2}' 의 값이 opts.fields 에 없다`)
          }
          fields[name2] = opts.fields[name2]
        }
        input = { value, fields }
      }
      await p.run(name, args, input)
    }
    if (stop) {
      break
    }
  }
  if (!handled) {
    throw new Error(`이쪽에서 고른 요소와 조상에 이 이벤트(${event})의 동작이 없다. 글: ${describeText(el)}`)
  }
}

// 원본 mount 자리에서 요소를 찾아 이벤트를 일으킨다(거품이 이는 이벤트는 조상의 핸들러까지 돈다). 요소 고르기는 pressProject 와 같다.
// opts.value 가 있으면(change·input 이벤트) 이벤트를 보내기 전에 요소에 그 값을 넣는다(select 는 그 값의 option 을 고른다).
// keydown·keyup·keypress 는 KeyboardEvent 로 보낸다(opts.fields 의 key, ctrlKey, shiftKey, altKey, metaKey).
export function pressOriginal(m: MountedOriginal, target: PressTarget, opts: Pick<PressOptions, 'event' | 'nth' | 'value' | 'fields'> = {}): void {
  const el = findTarget(m.host, target, opts, '원본')
  const event = opts.event ?? 'click'
  const bubbles = !(NON_BUBBLING_EVENTS as readonly string[]).includes(event)
  if (opts.value !== undefined) {
    const tag = el.tagName.toLowerCase()
    if (tag === 'select') {
      const option = Array.from(el.querySelectorAll('option')).find((o) => (o as HTMLOptionElement).value === String(opts.value))
      if (!option) {
        throw new Error(`원본 select 에 값 '${String(opts.value)}' 인 option 이 없다`)
      }
      ;(option as HTMLOptionElement).selected = true
    } else {
      ;(el as HTMLInputElement).value = String(opts.value)
    }
  }
  if (event === 'click') {
    ;(el as HTMLElement).click()
  } else if (event === 'change' || event === 'input') {
    el.dispatchEvent(new window.Event(event, { bubbles: true }))
  } else if (event === 'keydown' || event === 'keyup' || event === 'keypress') {
    const f = opts.fields ?? {}
    el.dispatchEvent(new window.KeyboardEvent(event, {
      bubbles: true,
      cancelable: true,
      key: String(f.key ?? ''),
      ctrlKey: !!f.ctrlKey,
      shiftKey: !!f.shiftKey,
      altKey: !!f.altKey,
      metaKey: !!f.metaKey,
    }))
  } else {
    el.dispatchEvent(new window.MouseEvent(event, { bubbles }))
  }
}

// 원본을 누르고 기다린 뒤, 이쪽은 지금 화면을 그려(render) 같은 요소를 누른다.
export async function pressBoth(m: MountedOriginal, p: ProjectPress, render: () => Promise<string>, target: PressTarget, opts: PressOptions = {}): Promise<void> {
  pressOriginal(m, target, opts)
  await m.settle()
  await pressProject(p, await render(), target, opts)
}

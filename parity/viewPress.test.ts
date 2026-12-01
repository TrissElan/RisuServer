// 화면 누르기 도우미(helpers/viewPress.ts)의 시험. 원본 mount 없이, client/actions.js(processElement, handle)의 규칙대로 조상까지 올라가는지 확인한다.
import { describe, expect, it } from 'vitest'
import { pressOriginal, pressProject } from './helpers/viewPress'
import type { ProjectPress } from './helpers/viewPress'
import type { MountedOriginal } from './helpers/viewOriginal'

function makePress() {
  const calls: { name: string, args: unknown, input: unknown }[] = []
  const press: ProjectPress = {
    registry: null as never,
    session: null as never,
    run: async (name, args, input) => {
      calls.push({ name, args, input })
    },
  }
  return { calls, press }
}

const names = (calls: { name: string }[]) => calls.map((c) => c.name)

describe('pressProject: 조상까지 올린다', () => {
  it('안쪽에서 바깥쪽 순서로 보낸다', async () => {
    const { calls, press } = makePress()
    await pressProject(press, '<div data-act="a#outer" data-args="1"><button data-act="a#inner">x</button></div>', 'x')
    expect(calls).toEqual([
      { name: 'a#inner', args: null, input: null },
      { name: 'a#outer', args: 1, input: null },
    ])
  })
  it('data-stop 이 처리되면 거기서 멈춘다', async () => {
    const { calls, press } = makePress()
    await pressProject(press, '<div data-act="a#outer"><button data-act="a#inner" data-stop>x</button></div>', 'x')
    expect(names(calls)).toEqual(['a#inner'])
  })
  it('고른 요소에 동작이 없어도 조상의 동작이 간다', async () => {
    const { calls, press } = makePress()
    await pressProject(press, '<div data-act="a#outer"><button>x</button></div>', 'x')
    expect(names(calls)).toEqual(['a#outer'])
  })
  it('가운데 요소에 data-stop 만 있으면 그 위로는 가지 않는다', async () => {
    const { calls, press } = makePress()
    await pressProject(press, '<div data-act="a#top"><span data-stop><button data-act="a#in">x</button></span></div>', 'x')
    expect(names(calls)).toEqual(['a#in'])
  })
  it('거품이 없는 이벤트는 고른 요소 하나만 본다', async () => {
    const { calls, press } = makePress()
    const html = '<div data-act-mouseenter="a#o"><span data-act-mouseenter="a#i">s</span></div>'
    await pressProject(press, html, (el) => el.tagName === 'SPAN', { event: 'mouseenter' })
    expect(names(calls)).toEqual(['a#i'])
    await expect(pressProject(press, '<div data-act-mouseenter="a#o"><span>s</span></div>', (el) => el.tagName === 'SPAN', { event: 'mouseenter' })).rejects.toThrow('동작이 없다')
  })
  it('data-key 는 client 의 keyMatches 로 판정한다', async () => {
    const html = '<div data-act-keydown="a#o"><input data-act-keydown="a#i" data-key-keydown="Enter" data-stop-keydown></div>'
    const enter = makePress()
    await pressProject(enter.press, html, (el) => el.tagName === 'INPUT', { event: 'keydown', fields: { key: 'Enter' } })
    expect(names(enter.calls)).toEqual(['a#i'])
    const other = makePress()
    await pressProject(other.press, html, (el) => el.tagName === 'INPUT', { event: 'keydown', fields: { key: 'a' } })
    expect(names(other.calls)).toEqual(['a#o'])
  })
  it('조상의 data-val="#id" 가 고른 요소를 가리키면 opts.value 를 쓴다', async () => {
    const { calls, press } = makePress()
    const html = '<div data-act-change="a#o" data-val-change="#s"><select id="s"><option value="1">1</option><option value="2">2</option></select></div>'
    await pressProject(press, html, (el) => el.tagName === 'SELECT', { event: 'change', value: '2' })
    expect(calls).toEqual([{ name: 'a#o', args: null, input: '2' }])
  })
  it('textarea-keydown 이 사슬에 있으면 던진다', async () => {
    const { press } = makePress()
    await expect(pressProject(press, '<div data-client-keydown="textarea-keydown"><input data-act-keydown="a#i"></div>', (el) => el.tagName === 'INPUT', { event: 'keydown' })).rejects.toThrow('textarea-keydown')
  })
  it('동작이 하나도 없으면 던진다', async () => {
    const { press } = makePress()
    await expect(pressProject(press, '<div><button>x</button></div>', 'x')).rejects.toThrow('동작이 없다')
  })
})

describe('pressOriginal: KeyboardEvent 를 보낸다', () => {
  it('keydown 의 key, ctrlKey 를 읽고 부모의 듣는 함수도 불린다', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    host.innerHTML = '<div id="parent"><input id="child"></div>'
    const seen: { who: string, key: string, ctrl: boolean }[] = []
    host.querySelector('#child')!.addEventListener('keydown', (e) => {
      const k = e as KeyboardEvent
      seen.push({ who: 'child', key: k.key, ctrl: k.ctrlKey })
    })
    host.querySelector('#parent')!.addEventListener('keydown', () => {
      seen.push({ who: 'parent', key: '', ctrl: false })
    })
    const m: MountedOriginal = { host, html: () => host.innerHTML, settle: async () => {}, destroy: () => host.remove() } as never
    pressOriginal(m, (el) => el.tagName === 'INPUT', { event: 'keydown', fields: { key: 'Enter', ctrlKey: true } })
    expect(seen).toEqual([{ who: 'child', key: 'Enter', ctrl: true }, { who: 'parent', key: '', ctrl: false }])
    m.destroy()
  })
})

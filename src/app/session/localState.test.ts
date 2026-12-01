import { describe, expect, it } from 'vitest'
import { createLocalState } from './localState'

function make() {
    const seen: string[] = []
    const local = createLocalState((name) => seen.push(name))
    return { local, seen }
}

describe('createLocalState', () => {
    it('처음 부를 때만 init 이 돌고 같은 값을 돌려준다', () => {
        const { local } = make()
        let calls = 0
        const a = local.store('App.svelte', 'gridOpen', () => { calls++; return false })
        const b = local.store('App.svelte', 'gridOpen', () => { calls++; return true })
        expect(a).toBe(b)
        expect(a.get()).toBe(false)
        expect(calls).toBe(1)
    })

    it('항목 식별자가 다르면 다른 상태이다', () => {
        const { local } = make()
        const a = local.store('lib/Others/ChatList.svelte', 'edit', () => 0, 'chat-1')
        const b = local.store('lib/Others/ChatList.svelte', 'edit', () => 0, 'chat-2')
        a.set(5)
        expect(b.get()).toBe(0)
    })

    it('값이 바뀌면 local:<키> 이름으로 알린다. 만들기만 해서는 알리지 않는다', () => {
        const { local, seen } = make()
        const s = local.store('App.svelte', 'gridOpen', () => false)
        expect(seen).toEqual([])
        s.set(true)
        expect(seen).toEqual([`local:${JSON.stringify(['App.svelte', 'gridOpen', null])}`])
    })

    it('객체는 reactive 로 받아 필드를 바로 고친다', () => {
        const { local, seen } = make()
        const o = local.reactive('X.svelte', 'form', () => ({ name: '' }))
        o.name = 'a'
        expect(local.reactive('X.svelte', 'form', () => ({ name: 'zzz' })).name).toBe('a')
        expect(seen.length).toBe(1)
    })

    it('같은 키를 다른 방식으로 부르면 오류이다', () => {
        const { local } = make()
        local.store('X.svelte', 'v', () => 1)
        expect(() => local.reactive('X.svelte', 'v', () => ({}))).toThrow()
    })

    it('release 는 컴포넌트의 상태를 지운다', () => {
        const { local } = make()
        local.store('X.svelte', 'a', () => 1, 'i1')
        local.store('X.svelte', 'a', () => 1, 'i2')
        local.store('Y.svelte', 'a', () => 1)
        local.release('X.svelte', 'i1')
        expect(local.keys().length).toBe(2)
        local.release('X.svelte')
        expect(local.keys()).toEqual([JSON.stringify(['Y.svelte', 'a', null])])
    })

    it('그리기 구간이 끝나면 그 영역이 이번에 쓰지 않은 상태를 지운다', () => {
        const { local } = make()
        const first = local.beginPass('main')
        const v1 = first.view('main', null)
        v1.store('A.svelte', 'v', () => 1).set(9)
        v1.store('B.svelte', 'v', () => 1)
        first.end()
        expect(local.keys().length).toBe(2)

        const second = local.beginPass('main')
        second.view('main', null).store('A.svelte', 'v', () => 1)
        second.end()
        expect(local.keys()).toEqual([JSON.stringify(['A.svelte', 'v', null])])

        // 다시 나타나면 init 으로 다시 만든다
        const third = local.beginPass('main')
        expect(third.view('main', null).store('B.svelte', 'v', () => 7).get()).toBe(7)
        third.end()
    })

    it('다른 영역의 상태는 지우지 않는다', () => {
        const { local } = make()
        const p1 = local.beginPass('side')
        p1.view('side', null).store('S.svelte', 'v', () => 1)
        p1.end()
        const p2 = local.beginPass('main')
        p2.view('main', null).store('M.svelte', 'v', () => 1)
        p2.end()
        const p3 = local.beginPass('main')
        p3.view('main', null)
        p3.end()
        expect(local.keys()).toEqual([JSON.stringify(['S.svelte', 'v', null])])
    })

    it('그리기 구간 밖(동작)에서 부른 상태는 지워지지 않는다', () => {
        const { local } = make()
        local.store('A.svelte', 'v', () => 1)
        const p = local.beginPass('main')
        p.view('main', null)
        p.end()
        expect(local.keys().length).toBe(1)
    })

    it('구간을 겹쳐 열면 오류이다', () => {
        const { local } = make()
        const p = local.beginPass('main')
        expect(() => local.beginPass('side')).toThrow()
        p.end()
    })

    it('(a) 구간이 열린 동안 동작 입구로 부른 키는 owner 가 바뀌지 않고 end 에 지워지지 않는다', () => {
        const { local } = make()
        // 동작이 만든 키(owner 없음)
        local.store('Act.svelte', 'v', () => 1)
        // 화면이 만든 키(owner = A)
        const first = local.beginPass('A')
        first.view('A', null).store('View.svelte', 'v', () => 1)
        first.end()

        // 구간이 열린 동안 동작이 두 키를 부른다. 화면은 View 키만 쓴다.
        const second = local.beginPass('A')
        second.view('A', null).store('View.svelte', 'v', () => 1)
        local.store('Act.svelte', 'v', () => 2)
        local.store('View.svelte', 'v', () => 2)
        second.end()
        expect(local.keys().sort()).toEqual([JSON.stringify(['Act.svelte', 'v', null]), JSON.stringify(['View.svelte', 'v', null])].sort())

        // 동작이 부른 것은 쓰였다고 적히지 않는다: 화면이 안 쓴 구간이 끝나면 owner 였던 영역의 키는 지워진다. owner 없는 키는 남는다.
        const third = local.beginPass('A')
        third.view('A', null)
        local.store('View.svelte', 'v', () => 3)
        local.store('Act.svelte', 'v', () => 3)
        third.end()
        expect(local.keys()).toEqual([JSON.stringify(['Act.svelte', 'v', null])])
    })

    it('(b) 안쪽 영역 B 만 다시 그린 뒤 바깥 A 를 B 없이 그리면 B 의 키가 지워진다', () => {
        const { local } = make()
        const full = local.beginPass('A')
        full.view('A', null)
        full.view('B', 'A').store('B.svelte', 'k', () => 1)
        full.end()
        expect(local.keys().length).toBe(1)

        // B 만 다시 그림: 키가 쓰였으므로 남는다. owner 는 B 이다.
        const innerOnly = local.beginPass('B')
        innerOnly.view('B', 'A').store('B.svelte', 'k', () => 1)
        innerOnly.end()
        expect(local.keys().length).toBe(1)

        // A 를 다시 그리는데 B 를 그리지 않음
        const outer = local.beginPass('A')
        outer.view('A', null)
        outer.end()
        expect(local.keys()).toEqual([])
    })

    it('(c) 안쪽만 다시 그릴 때 바깥 영역의 키는 지워지지 않는다', () => {
        const { local } = make()
        const full = local.beginPass('A')
        full.view('A', null).store('A.svelte', 'k', () => 1)
        full.view('B', 'A').store('B.svelte', 'k', () => 1)
        full.end()
        expect(local.keys().length).toBe(2)

        const innerOnly = local.beginPass('B')
        innerOnly.view('B', 'A')
        innerOnly.end()
        // B 의 키는 B 가 쓰지 않아 지워지고, A 의 키는 그대로이다
        expect(local.keys()).toEqual([JSON.stringify(['A.svelte', 'k', null])])
    })

    it('두 단계 안쪽(C 는 B 안, B 는 A 안)의 키도 A 를 다시 그리면 따라 올라가 지워진다', () => {
        const { local } = make()
        const full = local.beginPass('A')
        full.view('A', null)
        full.view('B', 'A')
        full.view('C', 'B').store('C.svelte', 'k', () => 1)
        full.end()
        const outer = local.beginPass('A')
        outer.view('A', null)
        outer.end()
        expect(local.keys()).toEqual([])
    })
})

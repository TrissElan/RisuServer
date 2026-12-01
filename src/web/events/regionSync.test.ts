import { describe, expect, it } from 'vitest'
import { createTestSession } from '../../app/session/session.testkit'
import { regionClose, regionOpen } from '../../view/core'
import type { CreateSessionScreen, SessionScreen } from '../contracts'
import type { RegionMessage } from '../protocol'
import { TEST_ROOT_ID, createTestScreen } from '../web.testkit'
import type { EventHub, EventStream } from './eventHub'
import { createRegionSync, mergeRegionMessages } from './regionSync'

interface Sent { event: string, data: RegionMessage }

function fakeHub(count = 1) {
    const sent: Sent[] = []
    const state = { count }
    const hub: EventHub = {
        connect: () => { throw new Error('unused') },
        send(_sid, event, data) {
            sent.push({ event, data: data as RegionMessage })
            return state.count
        },
        sendTo(_stream, event, data) {
            sent.push({ event, data: data as RegionMessage })
        },
        count: () => state.count,
        sessionIds: () => [],
        heartbeat: () => {},
        closeSession: () => {},
        closeAll: () => {},
    }
    return { hub, sent, state }
}

// 진짜 view/core 영역으로 만든 시험 화면을 감싸 그리기 횟수를 센다. wrap 으로 일부를 바꿀 수 있다.
function setup(options: { connections?: number, wrap?: (inner: SessionScreen) => SessionScreen } = {}) {
    const { session, logger } = createTestSession()
    const fake = fakeHub(options.connections ?? 1)
    const calls = { renderRoot: 0, render: 0 }
    const screen: CreateSessionScreen = (s) => {
        const inner = createTestScreen(s)
        const counted: SessionScreen = {
            rootId: inner.rootId,
            renderRoot() { calls.renderRoot++; return inner.renderRoot() },
            affected: (names) => inner.affected(names),
            render(id) { calls.render++; return inner.render(id) },
        }
        return options.wrap ? options.wrap(counted) : counted
    }
    const sync = createRegionSync({ session, screen, hub: fake.hub, logger })
    session.subscribe((change) => { sync.schedule(change.names) })
    const count = session.local.store<number>('test', 'count', () => 0)
    const extra = session.local.store<boolean>('testExtra', 'extra', () => false)
    const echo = session.local.store<string>('test', 'echo', () => '')
    return { session, sync, fake, logger, calls, count, extra, echo }
}

const stream = { sessionId: 'test', res: {} } as unknown as EventStream

async function settle(): Promise<void> {
    for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setImmediate(resolve))
    }
}

describe('메시지 합치기', () => {
    const msg = (seq: number, regions: Record<string, string>, full = false): RegionMessage => ({ seq, full, regions })

    it('없으면 null, 하나면 그대로', () => {
        expect(mergeRegionMessages([])).toBeNull()
        const one = msg(1, { a: 'x' })
        expect(mergeRegionMessages([one])).toBe(one)
    })

    it('뒤의 것이 같은 키를 덮고 끝으로 옮긴다', () => {
        const merged = mergeRegionMessages([msg(1, { a: 'a1', b: 'b1' }), msg(2, { a: 'a2' })])!
        expect(Object.keys(merged.regions)).toEqual(['b', 'a'])
        expect(merged.regions).toEqual({ a: 'a2', b: 'b1' })
        expect(merged.seq).toBe(2)
        expect(merged.full).toBe(false)
    })

    it('A -> B(A 의 안쪽) -> A 이면 안쪽 B 는 지워진다(바깥 A 가 안쪽을 덮는다). B 가 A 보다 앞에 오지 않는다', () => {
        const a2 = `<p>A2 ${regionOpen('B')}B-new${regionClose('B')}</p>`
        const merged = mergeRegionMessages([
            msg(1, { A: `<p>A1 ${regionOpen('B')}B-old${regionClose('B')}</p>` }),
            msg(2, { B: 'B-mid' }),
            msg(3, { A: a2 }),
        ])!
        expect(Object.keys(merged.regions)).toEqual(['A'])
        expect(merged.regions.A).toBe(a2)
    })

    it('안쪽이 아닌 영역은 지우지 않고, 바깥 뒤에 온 안쪽은 바깥 뒤에 남는다', () => {
        const merged = mergeRegionMessages([
            msg(1, { C: 'c1' }),
            msg(2, { A: `${regionOpen('B')}b${regionClose('B')}` }),
            msg(3, { B: 'b3' }),
            msg(4, { C: 'c4' }),
        ])!
        expect(Object.keys(merged.regions)).toEqual(['A', 'B', 'C'])
        expect(merged.regions).toEqual({ A: `${regionOpen('B')}b${regionClose('B')}`, B: 'b3', C: 'c4' })
    })

    it('하나라도 full 이면 full 이다', () => {
        expect(mergeRegionMessages([msg(1, { r: 'x' }, true), msg(2, { m: 'y' })])!.full).toBe(true)
    })

    it('영역 id 가 다른 id 의 앞부분이어도 정확한 표시만 안쪽으로 본다', () => {
        const merged = mergeRegionMessages([msg(1, { B: 'b' }), msg(2, { A: `${regionOpen('B2')}x${regionClose('B2')}` })])!
        expect(Object.keys(merged.regions)).toEqual(['B', 'A'])
    })
})

describe('영역 동기화', () => {
    it('연결하면 뿌리 영역 하나만 담은 전체를 모든 연결에 보낸다', async () => {
        const t = setup()
        await t.sync.connect(stream)
        expect(t.fake.sent).toHaveLength(1)
        const full = t.fake.sent[0].data
        expect(full.full).toBe(true)
        expect(Object.keys(full.regions)).toEqual([TEST_ROOT_ID])
        // 주석 제외 내용 안에 안쪽 영역 표시가 있다
        expect(full.regions[TEST_ROOT_ID]).toContain(regionOpen('head'))
        expect(full.regions[TEST_ROOT_ID]).toContain(regionOpen('main'))
        expect(full.regions[TEST_ROOT_ID]).toContain('count 0')
        expect(full.regions[TEST_ROOT_ID].startsWith(regionOpen(TEST_ROOT_ID))).toBe(false)
        expect(t.sync.currentSeq()).toBe(full.seq)
    })

    it('바뀐 영역(안쪽 main)만 다시 그려 그것만 보낸다', async () => {
        const t = setup()
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        const before = t.calls.render
        t.count.set(1)
        await settle()
        expect(t.fake.sent).toHaveLength(1)
        const message = t.fake.sent[0].data
        expect(message.full).toBe(false)
        expect(Object.keys(message.regions)).toEqual(['main'])
        expect(message.regions.main).toContain('count 1')
        // 주석 제외 내용이다
        expect(message.regions.main.startsWith('<!--')).toBe(false)
        expect(t.calls.render - before).toBe(1)
        expect(t.calls.renderRoot).toBe(1)
    })

    it('다시 그린 결과가 지난번과 같으면 보내지 않는다', async () => {
        const t = setup()
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        t.echo.set('x')
        await settle()
        expect(t.calls.render).toBeGreaterThan(0)
        expect(t.fake.sent).toEqual([])
    })

    it('바깥 영역이 바뀌면 바깥 하나만 보낸다. 그 뒤 안쪽만 바뀌어도 새 기준과 비교한다', async () => {
        const t = setup()
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        t.extra.set(true)
        await settle()
        expect(Object.keys(t.fake.sent[0].data.regions)).toEqual([TEST_ROOT_ID])
        expect(t.fake.sent[0].data.regions[TEST_ROOT_ID]).toContain('<p>extra</p>')
        t.fake.sent.length = 0
        t.count.set(5)
        await settle()
        expect(Object.keys(t.fake.sent[0].data.regions)).toEqual(['main'])
        // 바깥을 다시 그리면 안쪽 기준도 새 내용으로 정해져, 같은 안쪽 결과는 보내지 않는다
        t.fake.sent.length = 0
        t.extra.set(false)
        await settle()
        expect(Object.keys(t.fake.sent[0].data.regions)).toEqual([TEST_ROOT_ID])
        expect(t.fake.sent[0].data.regions[TEST_ROOT_ID]).toContain('count 5')
        t.fake.sent.length = 0
        t.count.set(5)
        await settle()
        expect(t.fake.sent).toEqual([])
    })

    it('연결이 없으면 바뀜 알림이 와도 그리지 않는다. 다음 연결에서 전체를 보낸다', async () => {
        const t = setup({ connections: 0 })
        t.count.set(1)
        await settle()
        expect(t.calls.render).toBe(0)
        expect(t.calls.renderRoot).toBe(0)
        expect(t.fake.sent).toEqual([])
        t.fake.state.count = 1
        await t.sync.connect(stream)
        expect(t.fake.sent[0].data.regions[TEST_ROOT_ID]).toContain('count 1')
    })

    it('그리는 동안 또 바뀐 것은 끝난 뒤 한 번 더 그려 마지막 상태를 보낸다', async () => {
        let release: () => void = () => {}
        let gateOn = false
        const t = setup({
            wrap: (inner) => ({
                ...inner,
                async render(id) {
                    if (gateOn) {
                        gateOn = false
                        await new Promise<void>((resolve) => { release = resolve })
                    }
                    return inner.render(id)
                },
            }),
        })
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        gateOn = true
        t.count.set(1)
        await settle()
        t.count.set(2)
        await settle()
        expect(t.fake.sent).toEqual([])
        release()
        await settle()
        const last = t.fake.sent[t.fake.sent.length - 1].data
        expect(last.regions.main).toContain('count 2')
    })

    it('since 는 번호 뒤에 나간 메시지를 합쳐 돌려준다', async () => {
        const t = setup()
        await t.sync.connect(stream)
        const mark = t.sync.currentSeq()
        expect(t.sync.since(mark)).toBeNull()
        t.count.set(1)
        await settle()
        t.count.set(2)
        await settle()
        const merged = t.sync.since(mark)!
        expect(Object.keys(merged.regions)).toEqual(['main'])
        expect(merged.regions.main).toContain('count 2')
        expect(merged.seq).toBe(t.sync.currentSeq())
    })

    it('flush 는 모아 둔 이름을 바로 그려 메시지를 돌려준다', async () => {
        const t = setup()
        await t.sync.connect(stream)
        t.count.set(3)
        const message = await t.sync.flush()
        expect(message?.regions.main).toContain('count 3')
        expect(await t.sync.flush()).toBeNull()
    })

    it('영역을 따로 그릴 수 없으면(null) 전체를 다시 그려 보낸다', async () => {
        const t = setup({ wrap: (inner) => ({ ...inner, render: async () => null }) })
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        t.count.set(1)
        await settle()
        expect(t.fake.sent).toHaveLength(1)
        expect(t.fake.sent[0].data.full).toBe(true)
        expect(t.fake.sent[0].data.regions[TEST_ROOT_ID]).toContain('count 1')
    })

    it('그리기가 실패하면 기록하고 다음 그리기는 계속된다', async () => {
        let fail = true
        const t = setup({
            wrap: (inner) => ({
                ...inner,
                async render(id) {
                    if (fail) {
                        fail = false
                        throw new Error('boom')
                    }
                    return inner.render(id)
                },
            }),
        })
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        t.count.set(1)
        await settle()
        expect(t.logger.errors.length).toBe(1)
        t.count.set(2)
        await settle()
        expect(t.fake.sent[t.fake.sent.length - 1].data.regions.main).toContain('count 2')
    })

    it('첫 화면 문서용 HTML 은 영역 표시 주석을 포함하고 기준도 맞춘다', async () => {
        const t = setup({ connections: 0 })
        const html = await t.sync.renderDocumentBody()
        expect(html.startsWith(regionOpen(TEST_ROOT_ID))).toBe(true)
        expect(html.endsWith(regionClose(TEST_ROOT_ID))).toBe(true)
        expect(html).toContain('count 0')
        // 기준이 문서와 같으므로 같은 상태에서 다시 그린 안쪽 영역은 보내지 않는다
        t.fake.state.count = 1
        t.echo.set('y')
        await settle()
        expect(t.fake.sent).toEqual([])
    })

    // 뿌리 R 안에 영역 A 가 있는 가짜 화면. a 는 A 의 내용, tail 은 R 에서 A 밖의 글이다.
    function nestedSetup() {
        const { session, logger } = createTestSession()
        const fake = fakeHub(1)
        const state = { a: '처음', tail: '꼬리' }
        const aHtml = () => `<b>${state.a}</b>`
        const rootContent = () => `<div>${regionOpen('A')}${aHtml()}${regionClose('A')}${state.tail}</div>`
        const screen: CreateSessionScreen = () => ({
            rootId: 'R',
            renderRoot: async () => `${regionOpen('R')}${rootContent()}${regionClose('R')}`,
            affected: (names) => {
                if (names.includes('R')) {
                    return ['R']
                }
                return names.includes('A') ? ['A'] : names.includes('DBState') ? ['R'] : []
            },
            render: async (id) => (id === 'A' ? aHtml() : id === 'R' ? rootContent() : null),
        })
        const sync = createRegionSync({ session, screen, hub: fake.hub, logger })
        return { sync, fake, state }
    }

    it('안쪽 A 를 바꿔 보낸 뒤 A 를 되돌리고 바깥 R 이 다시 그려지면, 브라우저가 든 A 의 내용을 기준으로 R 을 보낸다', async () => {
        const t = nestedSetup()
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        // schedule 이 그리기를 줄에 넣으므로, 보낸 것은 허브에 간 메시지로 본다.
        t.state.a = '알림'
        t.sync.schedule(['A'])
        await settle()
        expect(t.fake.sent).toHaveLength(1)
        expect(Object.keys(t.fake.sent[0].data.regions)).toEqual(['A'])
        expect(t.fake.sent[0].data.regions.A).toContain('알림')
        t.state.a = '처음'
        t.sync.schedule(['R'])
        await settle()
        expect(t.fake.sent).toHaveLength(2)
        expect(Object.keys(t.fake.sent[1].data.regions)).toEqual(['R'])
        expect(t.fake.sent[1].data.regions.R).toContain('처음')
        // 이제 브라우저의 R 과 같으므로 같은 그리기는 보내지 않는다
        t.sync.schedule(['R'])
        await settle()
        expect(t.fake.sent).toHaveLength(2)
    })

    it('바뀐 것이 없으면 R 의 의존 이름만 알려도 아무것도 보내지 않는다. A 를 한 번 바꿔 보낸 뒤에도 같다', async () => {
        const t = nestedSetup()
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        t.sync.schedule(['DBState'])
        await settle()
        expect(t.fake.sent).toEqual([])
        expect(await t.sync.flush()).toBeNull()
        t.state.a = '알림'
        t.sync.schedule(['A'])
        await settle()
        expect(t.fake.sent).toHaveLength(1)
        t.fake.sent.length = 0
        t.sync.schedule(['DBState'])
        await settle()
        expect(t.fake.sent).toEqual([])
        expect(await t.sync.flush()).toBeNull()
    })

    it('문서를 그릴 때 연결된 탭이 있으면 그 탭에도 전체를 보낸다', async () => {
        const t = setup()
        await t.sync.connect(stream)
        t.fake.sent.length = 0
        // 연결이 있는데도 바뀜 알림을 받기 전에 문서를 그리는 경우(새로 고침한 탭)
        t.fake.state.count = 1
        t.count.set(7)
        const html = await t.sync.renderDocumentBody()
        await settle()
        expect(html).toContain('count 7')
        const fulls = t.fake.sent.filter((s) => s.data.full)
        expect(fulls.length).toBe(1)
        expect(fulls[0].data.regions[TEST_ROOT_ID]).toContain('count 7')
    })
})

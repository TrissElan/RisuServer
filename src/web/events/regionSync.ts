// 세션 하나의 화면 동기화. 세션에서 바뀐 이름(스토어, DB)으로 다시 그릴 영역을 찾아, 그 영역만 다시 그려 지난번에 보낸 것과 비교하고 바뀐 것만 보낸다.
// 영역 규약은 src/view/core/region.ts 머리 주석이 유일한 글이다.
//
// - 그리기는 한 번에 하나씩 줄을 세운다(영역 안 지역 상태의 그리기 구간이 하나만 열리기 때문이다). 첫 화면 문서를 그리는 일도 같은 줄에 넣는다.
// - 보낸 것의 기준(baseline)은 세션에 하나이다: 영역 id -> 지난번에 보낸 내용(안쪽 영역 포함). 이벤트 연결이 여럿(탭)이어도 같은 기준을 쓰고 모든 연결에 같은 메시지를 보낸다.
// - 연결이 생기면(그리고 영역을 따로 그릴 수 없을 때) 뿌리 영역을 처음부터 그려 전체를 모든 연결에 보낸다.
// - 동작 응답도 같은 메시지를 받는다(같은 번호라서 이벤트로 먼저 온 것은 브라우저가 버린다).
import type { Session } from '../../app/session/session'
import type { Logger } from '../../ports/logger'
import { regionClose, regionOpen, replaceRegionContent, splitRegionContents } from '../../view/core/region'
import type { CreateSessionScreen, SessionScreen } from '../contracts'
import type { RegionMessage } from '../protocol'
import type { EventHub, EventStream } from './eventHub'

export interface RegionSync {
    // 모아 둔 바뀐 이름으로 다시 그려 바뀐 것을 모든 연결에 보내고, 바뀐 것이 있으면 그 메시지를 돌려준다.
    flush(): Promise<RegionMessage | null>
    // 지금까지 보낸 가장 큰 메시지 번호
    currentSeq(): number
    // 번호 seq 보다 뒤에 모든 연결에 보낸 메시지를 하나로 합친다(없으면 null). 동작 응답이 동작이 일으킨 바뀜을 모두 담는 데 쓴다.
    since(seq: number): RegionMessage | null
    // 바뀜 알림(바뀐 이름들)을 받았을 때 부른다. 이름을 모아 두고 그리기를 줄에 한 번 넣는다. 연결이 없으면 그리지 않고 모은 것을 버린다(다음 연결에서 전체를 보낸다).
    schedule(names: readonly string[]): void
    // 새 연결에 전체를 보낸다(다른 연결에도 같은 전체가 간다).
    connect(stream: EventStream): Promise<void>
    // 첫 화면 문서에 넣을 HTML(뿌리 영역을 영역 표시 주석까지 그린 것). 기준도 이것으로 맞춘다.
    renderDocumentBody(): Promise<string>
}

// 메시지 여러 개를 하나로 합친다. 번호는 마지막 것을 따르고, 하나라도 full 이면 full 이다.
// regions 의 키 순서가 적용 순서이므로, 뒤 메시지의 영역을 넣을 때 같은 키를 지우고 끝에 다시 넣는다.
// 그 내용 안에 다른 키의 영역 표시가 들어 있으면(바깥 영역이 안쪽을 덮는다) 앞의 그 키도 지운다.
export function mergeRegionMessages(list: RegionMessage[]): RegionMessage | null {
    if (list.length === 0) {
        return null
    }
    if (list.length === 1) {
        return list[0]
    }
    const regions: Record<string, string> = {}
    for (const message of list) {
        for (const [id, content] of Object.entries(message.regions)) {
            delete regions[id]
            for (const other of Object.keys(regions)) {
                if (content.includes(`<!--r:${other}-->`)) {
                    delete regions[other]
                }
            }
            regions[id] = content
        }
    }
    const last = list[list.length - 1]
    const merged: RegionMessage = { seq: last.seq, full: list.some((m) => m.full), regions }
    if (last.url !== undefined) {
        merged.url = last.url
    }
    return merged
}

const HISTORY_LIMIT = 64

export function createRegionSync(deps: { session: Session, screen: CreateSessionScreen, hub: EventHub, logger: Logger, currentUrl?: (session: Session) => string }): RegionSync {
    let seq = 0
    let screen: SessionScreen | null = null
    // 지난번에 보낸 것: 영역 id -> 내용(안쪽 영역 표시 포함)
    let baseline = new Map<string, string>()
    // 브라우저가 지금 들고 있는 뿌리 영역의 내용(안쪽 영역 표시 포함, 뿌리 표시는 제외). baseline 은 이것을 나눈 것이다.
    let rootHtml = ''
    let chain: Promise<unknown> = Promise.resolve()
    const pending = new Set<string>()
    let queued = false
    // 모든 연결에 보낸 메시지(최근 것만)
    const history: RegionMessage[] = []

    function getScreen(): SessionScreen {
        screen ??= deps.screen(deps.session)
        return screen
    }

    function broadcast(message: RegionMessage): void {
        history.push(message)
        if (history.length > HISTORY_LIMIT) {
            history.shift()
        }
        deps.hub.send(deps.session.id, 'regions', message)
    }

    // 줄 세운 일 하나를 돌린다. 실패해도 줄은 이어진다.
    function enqueue<T>(job: () => Promise<T>): Promise<T> {
        const result = chain.then(job)
        chain = result.catch(() => undefined)
        return result
    }

    // 뿌리 영역을 처음부터 그려 기준을 통째로 바꾸고, 뿌리 영역의 내용과 주석 포함 HTML 을 돌려준다.
    async function drawRoot(): Promise<{ html: string, rootContent: string }> {
        const current = getScreen()
        pending.clear()
        const html = await current.renderRoot()
        const contents = splitRegionContents(html)
        const rootContent = contents.get(current.rootId)
        if (rootContent === undefined) {
            throw new Error(`뿌리 영역(${current.rootId})이 그려지지 않았다`)
        }
        baseline = contents
        rootHtml = rootContent
        return { html, rootContent }
    }

    function buildMessage(full: boolean, regions: Record<string, string>): RegionMessage {
        const msg: RegionMessage = { seq: ++seq, full, regions }
        if (deps.currentUrl) {
            msg.url = deps.currentUrl(deps.session)
        }
        return msg
    }

    async function sendFull(): Promise<RegionMessage> {
        const { rootContent } = await drawRoot()
        const message = buildMessage(true, { [getScreen().rootId]: rootContent })
        broadcast(message)
        return message
    }

    // 바뀐 이름들로 영역을 다시 그린다.
    async function drawNames(names: string[]): Promise<RegionMessage | null> {
        const current = getScreen()
        const regions: Record<string, string> = {}
        for (const id of current.affected(names)) {
            const content = await current.render(id)
            // 영역을 따로 그릴 수 없거나 브라우저가 모르는 영역이면 전체를 다시 그린다.
            if (content === null || !baseline.has(id)) {
                return sendFull()
            }
            // 비교는 바꿔 넣기 전의 기준으로 한다.
            if (content !== baseline.get(id)) {
                regions[id] = content
            }
        }
        // 보낼 것을 뿌리 영역 내용에 바꿔 넣고 기준을 다시 나눈다(바깥 영역의 기준도 안쪽의 새 내용을 담는다).
        // 한 처리에서 바깥과 안쪽이 함께 오지 않으므로(affected 는 바깥 것만 돌려준다) 영역끼리 겹치지 않는다.
        if (Object.keys(regions).length > 0) {
            const rootId = current.rootId
            let nextRoot = rootHtml
            for (const [id, content] of Object.entries(regions)) {
                nextRoot = id === rootId ? content : replaceRegionContent(nextRoot, id, content)
            }
            const nextBaseline = splitRegionContents(regionOpen(rootId) + nextRoot + regionClose(rootId))
            rootHtml = nextRoot
            baseline = nextBaseline
        }
        if (Object.keys(regions).length === 0) {
            return null
        }
        const message = buildMessage(false, regions)
        broadcast(message)
        return message
    }

    async function drawPending(): Promise<RegionMessage | null> {
        queued = false
        const names = [...pending]
        pending.clear()
        if (names.length === 0) {
            return null
        }
        return drawNames(names)
    }

    function flush(): Promise<RegionMessage | null> {
        return enqueue(drawPending).catch((error) => {
            deps.logger.error('화면을 그리다 오류', error)
            return null
        })
    }

    return {
        flush,
        currentSeq: () => seq,
        since: (from) => mergeRegionMessages(history.filter((m) => m.seq > from)),
        schedule(names) {
            if (deps.hub.count(deps.session.id) === 0) {
                pending.clear()
                return
            }
            for (const name of names) {
                pending.add(name)
            }
            if (queued) {
                return
            }
            queued = true
            void flush()
        },
        async connect(_stream: EventStream) {
            try {
                await enqueue(async () => {
                    await sendFull()
                })
            } catch (error) {
                deps.logger.error('화면을 그리다 오류', error)
            }
        },
        async renderDocumentBody() {
            return enqueue(async () => {
                const { html, rootContent } = await drawRoot()
                // 다른 탭이 연결돼 있으면 그 탭에도 같은 전체를 보낸다. 기준을 문서에 맞췄으므로, 그 탭이 아직 못 받은 바뀜이 있어도 이후의 비교에는 잡히지 않기 때문이다.
                if (deps.hub.count(deps.session.id) > 0) {
                    broadcast(buildMessage(true, { [getScreen().rootId]: rootContent }))
                }
                return html
            })
        },
    }
}

// 원본: reference/src/lib/UI/GUI/LazyPortal.svelte
//
// 원본은 target(기본 document.body)이 화면에 절반 넘게 보일 때(IntersectionObserver 의 threshold 0.5) 처음으로 PortalConsumer 를 target 끝에 mount 한다. 한 번 본 뒤에는 관찰을 멈춘다.
// 이 컴포넌트는 reference/src 의 어느 파일도 가져다 쓰지 않는다(grep: LazyPortal 은 자기 파일에서만 나온다).
//
// 서버판
// - 보였는지는 브라우저가 알려 준다: 보기 전에는 화면 왼쪽 위 모서리에 고정된 1px 요소(항상 화면 안에 있다. 원본의 관찰 대상 document.body 가 거의 언제나 보이는 것과 같게 한다)를 그리고,
//   그 요소가 보이면(visible 이벤트. 관찰 방식은 규약의 기본값 { threshold: 0.5, ratio: 0.5 } 으로 원본과 같다) seen 동작이 지역 상태를 참으로 한다.
// - seen 이 되면 그 요소 대신 Portal 과 같게 내용을 data-portal 요소로 그린다(브라우저 JS 가 body 의 끝으로 옮긴다).
//
// 서버만 쓰는 prop
// - id: 같은 화면에서 겹치지 않는 옮겨 그리기 id(portalId(...)). 영역 id 와 지역 상태의 항목 식별자도 이것이다.
// 원본과 다른 것(보고함)
// - target·root·idx prop 은 DOM 요소를 가리키는 값이라 서버판에 없다. 관찰하는 것도 target 이 아니라 위의 고정 요소이다(idx 는 원본에서 쓰이지 않는다).
// - 보기 전에 자리에 1px 고정 요소가 하나 있다(원본은 아무것도 없다). 본 뒤에는 자리 표시 주석만 남는다.
import { LAZY_PORTAL, LAZY_PORTAL_ACTION, lazyPortalLocalState } from '../../../app/actions/UI/GUI/LazyPortalActions'
import { act, dep, html, regionId } from '../../core'
import { portal } from '../../core/clientElements'
import type { Component, Html } from '../../core'
import { safeInstance } from '../Accordion'
import { PortalConsumer } from './PortalConsumer'

export interface LazyPortalProps {
    id: string
    children: Html
}

export const LazyPortal: Component<LazyPortalProps> = async ({ id, children }, ctx) => {
    const key = safeInstance(id)
    return ctx.region(regionId(LAZY_PORTAL, key), [dep.local(LAZY_PORTAL)], async (c) => {
        if (!lazyPortalLocalState(c.local, key).seen.get()) {
            return html`<div style="position: fixed; top: 0; left: 0; width: 1px; height: 1px; pointer-events: none"${act({ name: LAZY_PORTAL_ACTION.seen, event: 'visible', args: { instance: key } })}></div>`
        }
        return portal(id, await PortalConsumer({ children }, c))
    })
}

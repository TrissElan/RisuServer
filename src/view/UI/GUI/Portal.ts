// 원본: reference/src/lib/UI/GUI/Portal.svelte
//
// 원본은 자기 자리에는 아무것도 그리지 않고, 화면에 나타난 뒤($effect) PortalConsumer 를 target(기본 document.body)의 끝에 mount 해 children 을 그 안에 그린다.
// 서버판은 src/view/core/clientElements.ts 의 portal() 로 같게 한다: 내용을 data-portal 요소에 그리면 브라우저 JS 가 그 요소를 body 의 끝으로 옮기고 제자리에는 주석 자리 표시만 남긴다.
// 영역을 다시 그리면 옮겨 둔 요소를 새 내용으로 고치고, 서버가 더 이상 그리지 않으면 옮겨 둔 요소를 지운다(원본의 unmount).
//
// 서버만 쓰는 prop
// - id: 같은 화면에서 겹치지 않는 옮겨 그리기 id. 같은 portal 은 다시 그려도 같은 id 여야 한다. portalId('<원본 컴포넌트 경로>', ...) 로 만든다.
// 원본과 다른 것(보고함)
// - target·root·idx prop 은 DOM 요소를 가리키는 값이라 서버판에 없다. 옮기는 곳은 언제나 document.body 의 끝이다(root, idx 는 원본에서도 Portal 에는 쓰이지 않는다).
import { portal } from '../../core/clientElements'
import type { Component, Html } from '../../core'
import { PortalConsumer } from './PortalConsumer'

export interface PortalProps {
    id: string
    children: Html
}

export const Portal: Component<PortalProps> = async ({ id, children }, ctx) => {
    return portal(id, await PortalConsumer({ children }, ctx))
}

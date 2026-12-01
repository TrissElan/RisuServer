// 브라우저 JS(client/elements.js)가 요소 표시를 보고 하는 일의 표와 도우미.
// 이름의 기준은 이 파일이다. client/ 의 값은 src/web/protocol.test.ts 가 이 표와 대조한다.
//
//   표시                                  뜻                                                        원본
//   <risu-el data-tag="button" ...>…</risu-el>  HTML 파서가 허용하지 않는 중첩(아래 nested). 브라우저 JS 가 진짜 태그의 요소로 바꾼다     Accordion.svelte, Setting/Pages/Advanced/CustomModelsSettings.svelte:37-58
//   <div data-portal="<id>" style="display: contents">…</div>   내용을 문서 끝(body 의 끝)으로 옮겨 그린다(아래 portal)                          UI/GUI/Portal.svelte, LazyPortal.svelte
//
// 중첩 요소(nested)
// - svelte 는 DOM 을 직접 만들어 button 안의 button 같은 모양이 남지만, 서버가 보낸 HTML 글을 브라우저 파서가 풀면 안쪽 요소가 바깥으로 튀어나온다.
// - 파서가 깨뜨리는 모양: button 안의 button, a 안의 a, p 안의 블록(div, ul, 표 ...: p 가 먼저 닫힌다), form 안의 form, 표 요소(tr, td, th, thead, tbody, tfoot, caption, colgroup, col)가 table 계열이 아닌 부모
//   밑에 있는 것(td 는 사라지고 tr 은 무시된다), li·dd·dt·option·optgroup 이 서로 닫는 것, select 안에 option 말고 다른 것, 제목(h1~h6) 안의 제목.
//   바깥 요소가 문제의 안쪽 요소와 같은 쪽에 서 있어야 하므로, 파서가 깨뜨리는 쪽(안쪽)만이 아니라 그 안쪽을 담는 요소도 nested 로 보낸다
//   (예: p 안의 div 이면 p 도 nested('p', ...), 표를 div 밑에 내려면 table·tbody·tr·td 모두).
// - nested 안에는 일반 HTML 도 그대로 쓸 수 있다. 서버 쪽 HTML 글을 그대로 둔 채 파서가 건드리지 않는 쪽(unknown 요소 risu-el)에 담는 것이다.
// - 브라우저 JS 는 새로 받은 영역과 첫 문서의 risu-el 을 진짜 태그로 바꾼 뒤에 비교·교체한다(morph). 그래서 영역을 다시 그려도 같은 요소가 남는다. data-act 같은 속성은 그대로 옮겨진다.
//
// 옮겨 그리기(portal)
// - 원본 Portal 은 자기 자리에 아무것도 그리지 않고, 화면에 나타난 뒤 내용을 document.body 의 끝에 붙인다. 서버는 제자리에 data-portal 요소로 그린다.
// - 브라우저 JS 가 그 요소를 body 의 끝으로 옮기고 제자리에는 자리 표시(주석 portal:<id>)를 남긴다. 영역을 다시 그리면 옮겨 둔 요소의 속성과 안쪽을 새 내용으로 고치고,
//   서버가 더 이상 그리지 않으면(제자리 표시가 문서에서 사라지면) 옮겨 둔 요소를 지운다.
// - id 는 같은 화면에서 겹치지 않아야 한다. portalId() 는 원본 컴포넌트 경로와 항목 식별자로 만든다(같은 portal 은 다시 그려도 같은 id 여야 한다).
//
// 말풍선(원본 use:tooltip, use:tooltipRight)은 옮기지 않았다: 원본이 tippy.js 위젯인데 tippy.js 가 설치돼 있지 않다. 설치 여부는 최상위 세션이 정한다.
import { Html, av, html } from './html'
import type { Part } from './html'
import { ACTION_ATTRS, CLIENT_EVENTS } from './actionAttrs'

export const CLIENT_ELEMENT_ATTRS = {
    tag: 'data-tag',
    portal: 'data-portal',
} as const

// 중첩 요소를 담는 태그 이름
export const NESTED_ELEMENT = 'risu-el'

// 중첩 요소가 진짜 태그로 바꿀 수 있는 태그 이름. src/view 가 nested() 로 실제로 쓰는 것만 둔다(지금은 button).
// 브라우저 JS(client/elements.js)의 같은 목록과 clientElements.test.ts 가 대조한다.
export const NESTED_TAGS: readonly string[] = ['button']

// 파서가 허용하지 않는 자리에 둘 요소. attrs 는 attr()·classAttr()·styleAttr() 가 만든 속성 글(Html)이다.
// 목록 밖의 태그는 만들지 않고 던진다(브라우저 JS 도 목록 밖이면 진짜 태그로 바꾸지 않는다).
// 원본: svelte 마크업의 <tag attrs>children</tag>
export function nested(tag: string, attrs: Html | null, children: Part): Html {
    if (!NESTED_TAGS.includes(tag) || tag === NESTED_ELEMENT) {
        throw new Error(`nested 의 태그 이름이 올바르지 않다: ${tag}`)
    }
    return html`<${NESTED_ELEMENT} ${CLIENT_ELEMENT_ATTRS.tag}="${tag}"${attrs}>${children}</${NESTED_ELEMENT}>`
}

const PORTAL_ID_PART = /[^A-Za-z0-9_.-]/g

// 같은 화면에서 겹치지 않는 옮겨 그리기 id. parts 는 원본 컴포넌트 경로와, 같은 컴포넌트가 여럿일 때 항목을 가리는 값이다.
// 예: portalId('lib/SideBars/Scripts/TriggerV2List.svelte', 'Portal')
export function portalId(...parts: Array<string | number>): string {
    if (parts.length === 0) {
        throw new Error('portalId 에 값이 없다')
    }
    return parts.map((part) => String(part).replace(PORTAL_ID_PART, '_')).join(':')
}

// 내용을 document.body 의 끝으로 옮겨 그린다. 원본: reference/src/lib/UI/GUI/Portal.svelte (target 기본값 document.body)
export function portal(id: string, children: Part): Html {
    return html`<div ${CLIENT_ELEMENT_ATTRS.portal}="${av(id)}" style="display: contents">${children}</div>`
}

const ACTION_SUFFIXED_KEYS = [
    'act', 'args', 'val', 'key', 'self', 'buttons', 'dragtype', 'prevent', 'stop', 'fields',
    'measure', 'observe', 'client', 'clientArg', 'delay', 'detach', 'files',
] as const satisfies readonly (keyof typeof ACTION_ATTRS)[]

// client/ 가 이름으로 찾는 속성 중 ACTION_ATTRS·CLIENT_ELEMENT_ATTRS 밖의 것
const CLIENT_ONLY_ATTRS = [
    'data-client-render', 'data-nav', 'data-pick-file-button', 'data-segment-btn', 'data-setup-form', 'data-setup-required', 'data-setup-token',
] as const

// 사용자 글(정화를 거쳐 raw 로 들어가는 글)에서 지울 속성 이름. 브라우저 JS(client/)가 뜻을 두는 속성 전부다.
// 정화(src/engine/render/sanitize.ts)가 이 목록의 속성을 지우므로, 사용자 글이 서버 동작(data-act)이나 옮겨 그리기(data-portal)를 흉내 낼 수 없다.
// 이름의 기준은 이 파일과 actionAttrs.ts 이다. client/ 가 읽는 값은 clientElements.test.ts 가 대조한다.
export const USER_CONTENT_STRIP_ATTRS: readonly string[] = [
    ...Object.values(ACTION_ATTRS),
    // 이벤트 이름을 붙인 것(data-act-input, data-args-docclick ...)
    ...ACTION_SUFFIXED_KEYS.flatMap((key) => CLIENT_EVENTS.map((event) => `${ACTION_ATTRS[key]}-${event}`)),
    ...Object.values(CLIENT_ELEMENT_ATTRS),
    ...CLIENT_ONLY_ATTRS,
]

// src/view/core 의 입구. 화면 컴포넌트를 옮기는 작업자는 여기서 가져다 쓴다. 규약은 각 파일의 머리 주석에 있다.
//   html.ts        HTML 만들기(태그드 템플릿, 이스케이프, class·style 속성, 조건·반복)
//   icon.ts        lucide 아이콘(원본 @lucide/svelte 와 같은 SVG)
//   actionAttrs.ts 동작 표시(원본 이벤트 핸들러 자리에 다는 data-* 속성 표)
//   region.ts      영역(다시 그릴 단위)
//   context.ts     컴포넌트 규약, 컨텍스트, 지역 상태·부수 효과 규칙
//   notMoved.ts    아직 옮겨지지 않은 컴포넌트 표시
//   scopeClass.ts  컴포넌트 CSS 의 범위 class(svelte-<해시>) 글
export { Html, raw, esc, html, av, attr, classAttr, styleAttr, each, when, join, EMPTY } from './html'
export type { Part } from './html'
export { icon, lucideKebabName } from './icon'
export type { IconProps } from './icon'
export { act, acts, item, ACTION_ATTRS, EVENT_FIELDS, CLIENT_VERBS, DEFAULT_DELAY, CLIENT_EVENTS, NON_BUBBLING_EVENTS } from './actionAttrs'
export type { Act, ActRef, ActionValueSource, EventField } from './actionAttrs'
export { dep, depMatches, regionId, regionOpen, regionClose, createRegionRegistry, splitRegionContents, REGION_OPEN_PREFIX, REGION_CLOSE_PREFIX, REGION_ID_PATTERN } from './region'
export type { RegionRegistry, RegionRecord } from './region'
export { createViewContext } from './context'
export type { Component, ViewContext, ViewContextDeps, ViewServices, ViewConfig, FetchLog, RenderedBranch, EnvironmentInfo } from './context'
export { notMoved, NotMovedError, NOT_MOVED_PREFIX } from './notMoved'
export { scopeClass } from './scopeClass'
export { USER_CONTENT_STRIP_ATTRS } from './clientElements'

// 컴포넌트 CSS 의 범위 class(svelte 가 <style> 을 가진 컴포넌트의 요소에 붙이는 svelte-<해시>)를 화면 함수에 주는 도우미.
// AGENTS.md '화면을 만드는 방식'의 컴포넌트 CSS 규칙. 표(scopeClasses.ts)와 client/components.css 는 tools/gen-component-css.mjs 가 원본에서 만든다.
//
// 쓰는 방법: scopeClass('lib/UI/GUI/SegmentedControl.svelte') 는 그 컴포넌트의 범위 class 글('svelte-1ya4ehj')을 돌려준다(표에 없으면 빈 글).
//   html`<div class="segmented-control-container ${av(className)} ${scopeClass(P)}">` 처럼 class 글의 끝에 붙이고, class:이름 지시문(classAttr 의 두 번째 인자)은 그 뒤에 온다.
//   classAttr(`segmented-btn ${scopeClass(P)}`, { 'segmented-btn-active': cond })
//   class 속성이 없는 요소도 class="svelte-해시" 하나만 단다. 표의 키는 원본 src 기준 경로이고 P 는 그 컴포넌트를 옮긴 화면 파일이 상수로 둔다.
//
// 어느 요소에 다는가 — 원본 svelte 가 단 요소와 똑같이 단다(요소 구조·class 가 원본과 같아야 하고 parity 가 class 까지 견준다).
//   svelte 는 그 컴포넌트의 템플릿에 직접 쓰인 요소 가운데 <style> 의 어떤 선택자에 걸릴 수 있는 요소에만 class 를 단다. 걸릴 수 없는 요소(예: 어느 규칙도 가리키지 않는 <span>)에는 달지 않는다.
//   - 그 컴포넌트의 템플릿에 쓰인 요소만이다. 자식 컴포넌트가 그리는 요소에는 달지 않는다(자식은 자기 해시를 단다). 자식에게 class 를 prop 으로 넘겨도 그 요소에 부모의 해시는 붙지 않는다.
//   - {@html} 으로 끼운 글 안의 요소에는 달지 않는다(사용자 글이므로 컴포넌트 CSS 가 걸리지 않는 것이 원본과 같다). svelte:element 도 같은 규칙이나 <style> 이 있는 원본에는 쓰인 곳이 없다.
//   - :global(...) 로 감싼 선택자에 걸리는 것만으로는 달지 않는다. 범위가 붙는 부분(해시가 보이는 선택자)에 걸릴 수 있는 요소에 단다.
//   - {#snippet} 과 자식 컴포넌트에 넘기는 조각(children)의 요소는 그 조각을 쓴 컴포넌트의 템플릿이므로 쓴 컴포넌트의 해시를 단다.
//   어느 요소인지는 원본을 컴파일한 결과로 확인한다: `node tools/gen-component-css.mjs --show lib/UI/GUI/SegmentedControl.svelte` 가 해시가 붙은 줄을 보여 준다
//   (정적 class 는 $.from_html 의 템플릿 안에, 동적 class 는 $.set_class 줄에 있다).
//   '그리는 요소 전부에 단다'로 줄이지 않는 까닭: 달지 않아도 되는 요소에 달아도 규칙이 걸리는 요소의 집합은 같지만(걸릴 수 없는 요소는 선택자의 다른 조건에서 걸러지므로),
//   원본과 HTML 이 달라진다.
//
// @keyframes 이름의 해시(svelte-<해시>-이름)는 client/components.css 안에서만 쓰인다. 원본의 HTML·style·class 어디에도 그 이름을 쓰는 곳이 없어(parity/viewCss.test.ts 가 확인) 표에 없다.
import { SCOPE_CLASSES } from './scopeClasses'

const TABLE = new Map(Object.entries(SCOPE_CLASSES))

// 원본: svelte 컴파일러가 붙이는 범위 class(reference/vite.config.ts:10-23 의 컴파일 방식, 이름은 tools/gen-component-css.mjs 가 만든 표)
export function scopeClass(component: string): string {
    return TABLE.get(component) ?? ''
}

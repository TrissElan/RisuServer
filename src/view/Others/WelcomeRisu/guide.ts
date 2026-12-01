// 처음 설정 화면의 안내 글(원본 WelcomeRisu.svelte:113-124 renderMarkdown, onMarkdownClick).
// 원본은 new MarkdownIt({ linkify: true, breaks: true }) 로 그리고 DOMPurify 로 정화한다. 여기서는 같은 옵션의 markdown-it 을 쓴다.
// DOMPurify 는 쓰지 않는다: 이 md 는 html 옵션이 꺼져 있어(기본값) 원시 HTML 을 글로 이스케이프하므로, 정화할 태그·속성이 들어올 수 없다.
// 안내 글은 언어 표와 고정된 주소뿐이라 사용자가 보낸 글이 아니다(추정: 원본 DOMPurify 와 결과가 같다는 것은 시험 WelcomeRisu.test.ts 가 확인한다).
// 링크 클릭은 원본 ol 의 onclick(anchor.href 를 연다)과 같게, 각 링크 요소에 data-prevent 와 open-url 을 단다.
import MarkdownIt from 'markdown-it'
import { act } from '../../core'

const md = new MarkdownIt({ linkify: true, breaks: true })

export function renderGuideMarkdown(text: string): string {
    return md.render(text).replace(/<a href="([^"]*)"/g, (_whole, href: string) => {
        // markdown-it 이 href 를 HTML 글자로 바꿔 둔 것을 되돌린 뒤, act() 가 속성 글자로 다시 바꾼다.
        const url = href.replace(/&amp;/g, '&')
        return `<a href="${href}"${act({ name: '', client: 'open-url', clientArg: url, prevent: true }).html}`
    })
}

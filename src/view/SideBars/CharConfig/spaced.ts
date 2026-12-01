// 원본 svelte 마크업은 요소 사이에 줄바꿈(공백 글자)을 낸다. 서버판의 html 템플릿은 요소를 붙여 쓰므로,
// 원본과 같은 공백 글자를 내려면 조각 사이에 빈칸을 넣어야 한다(parity 의 viewCompare 규칙 8: 인라인 요소 사이의 공백은 남는다).
// 이 도우미는 조각들을 빈칸 하나로 이어 붙인다. 플렉스·그리드 상자 안에서는 공백이 그려지지 않으므로 그 자리에도 안전하다.
import { Html } from '../../core'

export function spaced(parts: readonly Html[]): Html {
    return new Html(parts.map((p) => p.html).join(' '))
}

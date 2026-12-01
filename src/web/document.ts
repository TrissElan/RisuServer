// 전체 HTML 문서. head 는 원본 reference/index.html 을 따른다.
// 원본의 /src/styles.css 자리는 빌드한 CSS(/_/styles.css), /src/main.ts 자리는 client 의 JS 이다.
import { ROUTES } from './protocol'

export function escapeHtml(text: string): string {
    return text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;')
}

// 원본: reference/index.html:1-16
function head(htmlAttrs: string): string {
    return `<!DOCTYPE html>
<html lang="en"${htmlAttrs}>
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" sizes="16x16" href="/logo_16.png" />
    <link rel="icon" type="image/png" sizes="32x32" href="/logo_32.png" />
    <link rel="icon" type="image/png" sizes="256x256" href="/logo_256.png" />
    <link rel="manifest" href="/manifest.json" crossorigin="use-credentials" />
    <link rel="stylesheet" href="${ROUTES.css}" />
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.27/dist/katex.min.css" integrity="sha384-Pu5+C18nP5dwykLJOhd2U4Xen7rjScHN/qusop27hdd2drI+lL5KvX7YntvT8yew" crossorigin="anonymous">
    <meta name="description" content="An AI frontend for both light and core users.">
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link href="https://fonts.googleapis.com/css2?family=Tilt+Prism&family=Yellowtail&display=swap" rel="stylesheet">
    <title>Risuai</title>
    <style>risu-el{display:contents}</style>
  </head>
`
}

// 원본: reference/index.html:21-27 (noscript)
const NOSCRIPT = `<noscript>
        <div class="noscript">
          <h1>JavaScript is disabled</h1>
          <p>Please enable JavaScript to use this website.</p>
        </div>
      </noscript>`

// 원본: reference/index.html:29-40 (로딩 화면. 첫 영역을 받으면 브라우저 JS 가 지운다)
const PRELOADING = `<div id="preloading" class="w-full h-full flex justify-center items-center text-textcolor text-xl bg-gray-900 flex-col absolute top-0 left-0 z-50">
      <div class="flex flex-row items-center">
          <svg class="animate-spin -ml-1 mr-3 h-5 w-5 text-textcolor" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
          </svg>
          <span>Loading...</span>
      </div>
      <span class="text-sm mt-2 text-textcolor2">Loading Risuai...</span>
    </div>`

// 앱 화면 문서. regionsHtml 은 영역들을 이어 붙인 것이다.
// root 는 서버가 뿌리 요소(html, body)에 쓴 CSS 변수·class·속성(src/web/events/rootState.ts)이다. 처음부터 담아 보내 깜빡임이 없게 한다.
export function renderAppDocument(regionsHtml: string, root: { html: string, body: string } = { html: '', body: '' }): string {
    // verbs.js(data-client verb 표) 다음에 textarea.js(textarea-* verb)를 읽는다. actions.js 는 이벤트 때 표를 찾으므로 순서에 상관없지만 main.js 는 마지막이다.
    const scripts = ['morph.js', 'elements.js', 'regions.js', 'commands.js', 'verbs.js', 'textarea.js', 'actions.js', 'main.js']
        .map((name) => `<script defer src="${ROUTES.clientDir}${name}"></script>`)
        .join('\n    ')
    return `${head(root.html)}
  <body${root.body}>
    <div id="app">
      ${NOSCRIPT}${regionsHtml}</div>
    ${PRELOADING}
    ${scripts}
  </body>
</html>
`
}

// 로그인 화면 문서. bodyHtml 은 대화창 하나이다.
export function renderLoginDocument(bodyHtml: string): string {
    return `${head('')}
  <body>
    <div id="app">
      ${NOSCRIPT}${bodyHtml}</div>
    <script defer src="${ROUTES.clientDir}login.js"></script>
  </body>
</html>
`
}

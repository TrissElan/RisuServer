// 로그인 화면(서버가 그린 HTML 폼). 글은 원본에서 비밀번호를 묻던 창과 같다.
// 원본: reference/src/ts/storage/nodeStorage.ts:245-322 (checkAuth). 그때는 앱의 DB 가 아직 읽히기 전이라 언어는 영어다.
// 입력칸의 속성 순서는 src/view/UI/GUI/TextInput.ts 와 같다(class, list, autocomplete, ... id, type). 원본은 AlertComp.svelte:360 에서 list="alert-input-list" 를 주고,
// datalist 는 $alertStore.datalist 가 있을 때만 그린다(AlertComp.svelte:369). 로그인 화면에는 데이터 목록이 없으므로 datalist 를 그리지 않는다.
// 창의 모양은 reference/src/lib/Others/AlertComp.svelte:166-175, 359-376 (input 창), 이 창의 error 창과 같다.
import { languageFor } from '../../shared/lang'
import { escapeHtml, renderLoginDocument } from '../document'
import { ROUTES } from '../protocol'

export type LoginPageState =
    // 비밀번호가 있어서 묻는다
    | { kind: 'login' }
    // 비밀번호가 아직 없다. 설정 주소(#setup=...)로 들어온 브라우저만 비밀번호를 정할 수 있다(브라우저 JS 가 폼을 연다).
    | { kind: 'setup' }
    // 오류 창(확인을 누르면 처음 화면으로 돌아간다)
    | { kind: 'error', message: string }

const language = languageFor('en')

// 원본: reference/src/lib/UI/GUI/Button.svelte (styled primary, size md)
const BUTTON_CLASS = 'bg-darkbutton hover:bg-selected focus:ring-selected border-darkborderc border text-textcolor rounded-md shadow-xs focus:outline-hidden focus:ring-2 transition-colors duration-200 mt-4 px-4 py-2 text-md'
// 원본: reference/src/lib/UI/GUI/TextInput.svelte (size md, marginTop)
const INPUT_CLASS = 'border border-darkborderc peer focus:border-borderc rounded-md shadow-xs text-textcolor bg-transparent focus:ring-borderc focus:ring-2 focus:outline-hidden transition-colors duration-200 text-md px-4 py-2 mt-4'

const WRAP_OPEN = '<div class="absolute w-full h-full z-1100 bg-black/50 flex justify-center items-center"><div class="bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl max-h-full overflow-y-auto">'
const WRAP_CLOSE = '</div></div>'

function inputDialog(message: string, action: string, extra: string, hidden: boolean): string {
    return `${hidden ? '<div data-setup-form hidden>' : '<div>'}${WRAP_OPEN}
<h2 class="text-green-700 mt-0 mb-2 w-40 max-w-full">Input</h2>
<span class="text-gray-300 whitespace-pre-wrap">${escapeHtml(message)}</span>
<form method="post" action="${action}" class="flex flex-col" autocomplete="off">
${extra}<input class="${INPUT_CLASS}" list="alert-input-list" autocomplete="off" id="alert-input" name="password" type="text" />
<button class="${BUTTON_CLASS}" type="submit">OK</button>
</form>${WRAP_CLOSE}</div>`
}

function errorDialog(message: string, attributes = ''): string {
    return `<div${attributes}>${WRAP_OPEN}
<h2 class="text-red-700 mt-0 mb-2 w-40 max-w-full">Error</h2>
<span class="text-gray-300 whitespace-pre-wrap">${escapeHtml(message)}</span>
<form method="get" action="${ROUTES.page}"><button class="${BUTTON_CLASS}" type="submit">OK</button></form>${WRAP_CLOSE}</div>`
}

export function renderLoginPage(state: LoginPageState): string {
    if (state.kind === 'login') {
        return renderLoginDocument(inputDialog(language.inputNodePassword, ROUTES.login, '', false))
    }
    if (state.kind === 'setup') {
        const form = inputDialog(language.setNodePassword, ROUTES.setup, '<input type="hidden" name="setupToken" value="" data-setup-token />\n', true)
        return renderLoginDocument(errorDialog(language.nodeSetupLinkRequired, ' data-setup-required') + form)
    }
    return renderLoginDocument(errorDialog(state.message))
}

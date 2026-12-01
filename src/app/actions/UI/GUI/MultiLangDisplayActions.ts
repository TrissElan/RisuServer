// 다국어 글 보기(원본 reference/src/lib/UI/GUI/MultiLangDisplay.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   언어 단추 onclick={(e) => {e.stopPropagation(); selectedLang = lang}} (43-46행, 54-57행)   → select (stopPropagation 은 요소의 data-stop 이 한다)
//
// 지역 상태: 원본의 $state selectedLang(23행)과 그것을 defaultLang 으로 맞추는 $effect.pre(24-26행)를 한 값으로 나타낸다.
//   { lang, forDefault }: 사용자가 forDefault(그때의 defaultLang) 아래에서 lang 을 골랐다는 기록. 지금의 defaultLang 이 forDefault 와 같을 때만 lang 을 쓰고,
//   defaultLang 이 바뀌었으면 원본의 $effect.pre 가 다시 돌아 selectedLang 을 defaultLang 으로 되돌린 것과 같게 defaultLang 을 쓴다.
//   (차이: defaultLang 이 A → B → A 로 되돌아오고 그 사이에 고르지 않았다면, 원본은 A 로 되돌려 놓지만 서버판은 처음에 고른 언어를 그대로 쓴다.)
// 한 화면에 이 위젯이 여럿이면 위젯마다 다른 instance 를 준다(원본의 컴포넌트 인스턴스에 해당).
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { isRecord } from '../../core/args'

export const MULTILANG_DISPLAY = 'lib/UI/GUI/MultiLangDisplay.svelte'

export const MULTILANG_DISPLAY_ACTION = {
    select: `${MULTILANG_DISPLAY}#select`,
} as const

export interface MultiLangSelection {
    lang: string
    forDefault: string
}

export function multiLangDisplayState(local: LocalStateAccess, instance: string) {
    return {
        selection: local.store<MultiLangSelection | null>(MULTILANG_DISPLAY, 'selection', () => null, instance),
    }
}

interface SelectArgs {
    instance: string
    lang: string
    defaultLang: string
}

function parseSelectArgs(raw: unknown): SelectArgs {
    if (!isRecord(raw) || typeof raw.instance !== 'string' || typeof raw.lang !== 'string' || typeof raw.defaultLang !== 'string') {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { instance: raw.instance, lang: raw.lang, defaultLang: raw.defaultLang }
}

export function registerMultiLangDisplayActions(registry: ActionRegistry): void {
    registry.register<SelectArgs, null>({
        name: MULTILANG_DISPLAY_ACTION.select,
        parseArgs: parseSelectArgs,
        run({ session, args }) {
            multiLangDisplayState(session.local, args.instance).selection.set({ lang: args.lang, forDefault: args.defaultLang })
        },
    })
}

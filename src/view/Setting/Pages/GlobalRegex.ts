// 원본: reference/src/lib/Setting/Pages/GlobalRegex.svelte (전체)
//
// 전역 정규식 스크립트 설정. 동작은 src/app/actions/Setting/Pages/Misc/GlobalRegexActions.ts 에 있다.
// 목록(RegexList bind:value={DBState.db.globalscript})은 SideBars/Scripts/RegexList 를 source 'global' 로 그린다.
// 서버만 쓰는 prop regexList 로 바꿔 끼울 수 있다(시험이 쓴다. 원본 prop 이 아니다).
import { GLOBAL_REGEX_ACTION as A } from '../../../app/actions/Setting/Pages/Misc/GlobalRegexActions'
import { act, dep, html, icon, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import { RegexList } from '../../SideBars/Scripts/RegexList'

export const GLOBAL_REGEX = 'lib/Setting/Pages/GlobalRegex.svelte'

// 원본: <RegexList bind:value={DBState.db.globalscript} /> (lib/SideBars/Scripts/RegexList.svelte)
const defaultRegexList: RegexListView = async (_props, c) => RegexList({ value: c.getDatabase()?.globalscript, source: { kind: 'global' } }, c)

export type RegexListView = (props: Record<string, never>, ctx: ViewContext) => Promise<Html>

export interface GlobalRegexProps {
    // 서버만 쓰는 prop: RegexList 자리
    regexList?: RegexListView
}

export const GlobalRegex: Component<GlobalRegexProps> = async (props, ctx) => {
    return ctx.region(regionId(GLOBAL_REGEX), [dep.db], async (c) => {
        const help = await Help({ key: 'regexScript' }, c)
        const list = await (props.regexList ?? defaultRegexList)({}, c)
        const button = (name: string, iconName: string) => html`<button class="font-medium cursor-pointer hover:text-green-500"${act({ name })}>${icon(iconName)}</button>`
        return html`<h2 class="mb-2 text-2xl font-bold mt-2">${c.language.globalRegexScript} ${help}</h2> ${list} <div class="text-textcolor2 mt-2 flex gap-2">${button(A.add, 'PlusIcon')} ${button(A.exportRegexScripts, 'DownloadIcon')} ${button(A.importRegexScripts, 'HardDriveUploadIcon')}</div>`
    })
}

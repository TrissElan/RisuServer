// 원본: reference/src/lib/SideBars/CharConfig.svelte 688-692행 (SubMenu 3, 로어북)
//
// 원본은 <LoreBook /> 하나만 그린다. LoreBookSetting 은 이미 옮겨진 화면이다(자기 동작을 스스로 등록한다).
// 원본의 <style> 은 .tabler·.char-grid 뿐이라 이 서브메뉴에는 범위 class 가 붙지 않는다.
import { EMPTY, html } from '../../core'
import { spaced } from './spaced'
import type { Html, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import { LoreBookSetting } from '../LoreBook/LoreBookSetting'

export async function loreBook(ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const mobile = ctx.stores.MobileGUI.get()
    const heading = mobile ? EMPTY : html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.loreBook} ${await Help({ key: 'lorebook' }, ctx)}</h2>`
    return spaced([heading, await LoreBookSetting({}, ctx)])
}

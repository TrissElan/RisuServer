// 원본: reference/src/lib/SideBars/CharConfig.svelte 693-735행 (SubMenu 4, 스크립트)
//
// 원본은 캐릭터일 때만 그린다. RegexList·TriggerList·OnboardingEditor 는 이미 옮겨진 화면이다(자기 동작을 스스로 등록한다).
// 원본의 <style> 은 .tabler·.char-grid 뿐이라 이 서브메뉴에는 범위 class 가 붙지 않는다.
import { CHAR_CONFIG_SCRIPTS_ACTION as A } from '../../../app/actions/SideBars/CharConfig/scriptsActions'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import { act, EMPTY, html, icon } from '../../core'
import { spaced } from './spaced'
import type { Html, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { OnboardingEditor } from '../OnboardingEditor'
import { RegexList } from '../Scripts/RegexList'
import { TriggerList } from '../Scripts/TriggerList'

export async function scripts(ctx: ViewContext, db: Database, char: character | groupChat): Promise<Html> {
    if (char.type !== 'character') {
        return EMPTY
    }
    const language = ctx.language
    const c = char as character
    const mobile = ctx.stores.MobileGUI.get()
    const selectedCharID = ctx.stores.selectedCharID.get()
    const heading = mobile ? EMPTY : html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.scripts}</h2>`

    // 원본 699-700행
    const background = html`<span class="text-textcolor mt-2">${language.backgroundHTML} ${await Help({ key: 'backgroundHTML' }, ctx)}</span> ${await TextAreaInput({ highlight: true, margin: 'both', autocomplete: 'off', value: c.backgroundHTML, bind: { name: A.setField, args: { path: ['backgroundHTML'] } }, instance: 'CharConfig/backgroundHTML' }, ctx)}`

    // 원본 702-723행
    const regex = html`<span class="text-textcolor mt-4">${language.regexScript} ${await Help({ key: 'regexScript' }, ctx)}</span> ${await RegexList({ source: { kind: 'character' } }, ctx)} <div class="text-textcolor2 mt-2 flex gap-2"><button class="font-medium cursor-pointer hover:text-green-500"${act({ name: A.addRegex })}>${icon('PlusIcon')}</button> <button class="font-medium cursor-pointer hover:text-green-500"${act({ name: A.exportRegex })}>${icon('DownloadIcon')}</button> <button class="font-medium cursor-pointer hover:text-green-500"${act({ name: A.importRegex })}>${icon('HardDriveUploadIcon')}</button> </div>`

    // 원본 725-726행
    const trigger = html`<span class="text-textcolor mt-4">${language.triggerScript} ${await Help({ key: 'triggerScript' }, ctx)}</span> ${await TriggerList({ locator: { kind: 'character', charIndex: selectedCharID }, lowLevelAble: c.lowLevelAccess }, ctx)}`

    // 원본 728행
    const onboarding = await OnboardingEditor({}, ctx)

    // 원본 731-734행
    const virtual = (c.virtualscript || db.showUnrecommended)
        ? html`<span class="text-textcolor mt-4">${language.charjs} ${await Help({ key: 'charjs', unrecommended: true }, ctx)}</span> ${await TextAreaInput({ margin: 'both', autocomplete: 'off', value: c.virtualscript, bind: { name: A.setField, args: { path: ['virtualscript'] } }, instance: 'CharConfig/virtualscript' }, ctx)}`
        : EMPTY

    return spaced([heading, background, regex, trigger, onboarding, virtual])
}

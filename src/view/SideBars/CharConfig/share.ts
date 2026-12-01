// 원본: reference/src/lib/SideBars/CharConfig.svelte 736-767행 (SubMenu 6, 공유)
//
// 원본의 <style> 은 .tabler·.char-grid 뿐이라 이 서브메뉴에는 범위 class 가 붙지 않는다.
// 원본의 <Button> 은 이미 옮겨진 Button 을 부른다.
import { CHAR_CONFIG_SHARE_ACTION as A } from '../../../app/actions/SideBars/CharConfig/shareActions'
import type { character, groupChat } from '../../../domain/character'
import { html } from '../../core'
import { spaced } from './spaced'
import type { Html, ViewContext } from '../../core'
import { Button } from '../../UI/GUI/Button'

export async function share(ctx: ViewContext, char: character | groupChat): Promise<Html> {
    const language = ctx.language
    const c = char as character
    const parts: Html[] = []
    // 원본 738-752행
    if (c.license !== 'CC BY-NC-SA 4.0' && c.license !== 'CC BY-SA 4.0') {
        parts.push(await Button({ size: 'lg', onclick: { name: A.share }, className: 'mt-2', children: html`${c.realmId ? language.updateRealm : language.shareCloud}` }, ctx))
    }
    // 원본 754-762행
    if (c.license !== 'CC BY-NC-SA 4.0' && c.license !== 'CC BY-SA 4.0' && c.license !== 'CC BY-ND 4.0' && c.license !== 'CC BY-NC-ND 4.0') {
        parts.push(await Button({ size: 'sm', onclick: { name: A.exportCharacter }, className: 'mt-2', children: html`${language.exportCharacter}` }, ctx))
    }
    // 원본 764-766행
    parts.push(await Button({ onclick: { name: A.removeCharacter }, className: 'mt-2', size: 'sm', children: html`${char.type === 'group' ? language.removeGroup : language.removeCharacter}` }, ctx))
    return spaced(parts)
}

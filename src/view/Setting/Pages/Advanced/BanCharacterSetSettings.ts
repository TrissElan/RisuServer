// 원본: reference/src/lib/Setting/Pages/Advanced/BanCharacterSetSettings.svelte (전체)
//
// 문자 집합 금지 단추들. 동작은 src/app/actions/Setting/Pages/Advanced/BanCharacterSetSettingsActions.ts 에 있다.
// 단추 글의 문자 집합 이름은 원본이 navigator.language 로 만든 Intl.DisplayNames 이다. 서버판은 그 브라우저의 언어(ClientInfo.language)로 만든다.
import { BAN_CHARACTER_SET_SETTINGS_ACTION as A, characterSets, characterSetsPreview } from '../../../../app/actions/Setting/Pages/Advanced/BanCharacterSetSettingsActions'
import { dep, html, regionId } from '../../../core'
import type { Component } from '../../../core'
import { Accordion } from '../../../UI/Accordion'
import { Button } from '../../../UI/GUI/Button'

export const BAN_CHARACTER_SET_SETTINGS_REGION = 'lib/Setting/Pages/Advanced/BanCharacterSetSettings.svelte'

function scriptName(set: string, browserLanguage: string): string | undefined {
    try {
        return new Intl.DisplayNames([browserLanguage, 'en'], { type: 'script' }).of(set)
    } catch {
        return new Intl.DisplayNames(['en'], { type: 'script' }).of(set)
    }
}

export const BanCharacterSetSettings: Component = async (_props, ctx) => {
    return ctx.region(regionId(BAN_CHARACTER_SET_SETTINGS_REGION), [dep.dbField('banCharacterset')], async (c) => {
        const db = c.getDatabase()!
        const buttons = await Promise.all(characterSets.map((set) => Button({
            styled: db.banCharacterset.includes(set) ? 'primary' : 'outlined',
            onclick: { name: A.toggle, args: { set } },
            children: html`${scriptName(set, c.clientInfo.language)} (${characterSetsPreview[set]})`,
        }, c)))
        return Accordion({ styled: true, name: c.language.banCharacterset, children: html`${buttons}` }, c)
    })
}

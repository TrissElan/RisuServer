// 그 밖의 봇 설정 쪽(원본 reference/src/lib/Setting/Pages/OtherBotSettings.svelte)을 하위 메뉴마다 나눈 도우미 파일들이 함께 쓰는 값과 위젯 묶음.
// 원본에는 없다(원본 한 파일을 파일마다 나눈 것). 이 폴더의 파일은 모두 원본 OtherBotSettings.svelte 의 한 부분이다.
import { accordionLocalState } from '../../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../../app/actions/UI/model/modelArgs'
import { OTHER_BOT_SETTINGS_ACTION, otherBotSettingsLocalState } from '../../../../app/actions/Setting/Pages/OtherBot/otherBotSettingsModel'
import type { Database } from '../../../../domain/database'
import { EMPTY, html } from '../../../core'
import type { ActRef, Html, ViewContext } from '../../../core'
import { Accordion } from '../../../UI/Accordion'
import { CheckInput } from '../../../UI/GUI/CheckInput'
import { NumberInput } from '../../../UI/GUI/NumberInput'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'
import { SliderInput } from '../../../UI/GUI/SliderInput'
import { TextInput } from '../../../UI/GUI/TextInput'


// 이 쪽 하나를 그리는 동안 함께 쓰는 값
export interface OtherBotEnv {
    ctx: ViewContext
    db: Database
    // 원본 25행의 submenu. -1 이면 모든 칸을 한꺼번에 그린다(옛 GUI).
    submenu: number
    state: ReturnType<typeof otherBotSettingsLocalState>
}

// 원본에는 없다(원본의 bind:value / bind:check 자리). 이 쪽의 setField 동작에 칸의 경로를 실어 보낸다.
export const field = (path: readonly (string | number)[]): ActRef => ({ name: OTHER_BOT_SETTINGS_ACTION.setField, args: { path: [...path] } })

// 원본에는 없다(원본의 <span class="..."> 한 줄)
export const label = (cls: string, content: Html | string): Html => html`<span class="${cls}">${content}</span>`

// 원본에는 없다. DB 에서 경로가 가리키는 값(원본의 DBState.db.a.b[0] 식)
export function readPath(db: unknown, path: readonly (string | number)[]): unknown {
    let cur: unknown = db
    for (const seg of path) {
        cur = (cur as Record<string | number, unknown>)[seg]
    }
    return cur
}

type TextProps = Parameters<typeof TextInput>[0]
type NumberProps = Parameters<typeof NumberInput>[0]
type SliderProps = Parameters<typeof SliderInput>[0]
type CheckProps = Parameters<typeof CheckInput>[0]

// 원본에는 없다(원본의 위젯 호출을 칸의 경로 하나로 줄인 도우미). 값은 DB 에서 읽고, 값이 바뀌면 setField 동작으로 보낸다.
export function createWidgets(env: OtherBotEnv) {
    const { ctx, db } = env
    return {
        text: (path: readonly (string | number)[], props: Omit<TextProps, 'value' | 'bind'> = {}) =>
            TextInput({ value: readPath(db, path) as string, bind: field(path), ...props }, ctx),
        number: (path: readonly (string | number)[], props: Omit<NumberProps, 'value' | 'bind'> = {}) =>
            NumberInput({ value: readPath(db, path) as number, bind: field(path), ...props }, ctx),
        slider: (path: readonly (string | number)[], props: Omit<SliderProps, 'value' | 'bind'> = {}) =>
            SliderInput({ value: readPath(db, path) as number, bind: field(path), ...props }, ctx),
        check: (path: readonly (string | number)[], props: Omit<CheckProps, 'check' | 'bind'> = {}) =>
            CheckInput({ check: readPath(db, path) as boolean, bind: field(path), ...props }, ctx),
        // 원본 <SelectInput bind:value=...><OptionInput value=...>이름</OptionInput>...</SelectInput>
        select: async (path: readonly (string | number)[], entries: readonly (readonly [string, string])[], className?: string): Promise<Html> => {
            const current = readPath(db, path)
            return SelectInput({
                value: current as string,
                className,
                bind: field(path),
                children: await options(env, entries, current),
            }, ctx)
        },
    }
}

// 원본에는 없다(원본의 <OptionInput value=...>이름</OptionInput> 여러 개). current 와 같은 값이 고른 값이다(부모 select 의 bind:value).
export async function options(env: Pick<OtherBotEnv, 'ctx'>, entries: readonly (readonly [string | number, string])[], current: unknown): Promise<Html> {
    const out: Html[] = []
    for (const [value, name] of entries) {
        out.push(await OptionInput({ value, bound: current !== undefined && current !== null && String(value) === String(current), children: html`${name}` }, env.ctx))
    }
    return html`${out}`
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:269, 962, 987, 998 (<Accordion name=... styled disabled={submenu !== -1}>). 원본처럼 열렸을 때만(또는 disabled 라 늘) 안쪽을 만든다.
export async function accordion(env: OtherBotEnv, instance: string, name: string, build: () => Promise<Html>): Promise<Html> {
    const disabled = env.submenu !== -1
    const open = disabled || accordionLocalState(env.ctx.local, instanceKey(instance)).open.get()
    return Accordion({ name, styled: true, disabled, instance, children: open ? await build() : EMPTY }, env.ctx)
}

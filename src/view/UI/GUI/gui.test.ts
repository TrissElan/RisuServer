import { afterAll, describe, expect, it } from 'vitest'
import { html } from '../../core'
import { cleanupSvelte, normalizeHtml, renderSvelteSource, stripActionAttrs } from '../../core/svelte.testkit'
import { createTestView } from '../../core/view.testkit'
import { BarIcon } from '../../SideBars/BarIcon'
import { Button } from './Button'
import type { ButtonProps } from './Button'
import { OptionInput } from './OptionInput'
import { SelectInput } from './SelectInput'
import { TextAreaInput } from './TextAreaInput'
import { TextInput } from './TextInput'
import type { TextInputProps } from './TextInput'

afterAll(() => cleanupSvelte())

const ref = 'D:/project999/reference/src/lib'
const mine = (value: { html: string }) => normalizeHtml(stripActionAttrs(value.html))
const theirs = (value: string) => normalizeHtml(value)

describe('Button: 원본 Button.svelte 와 같은 HTML', () => {
    const cases: [string, ButtonProps, string][] = [
        ['기본', {}, ''],
        ['selected', { selected: true }, 'selected'],
        ['outlined + sm', { styled: 'outlined', size: 'sm' }, 'styled="outlined" size="sm"'],
        ['danger + selected + lg', { styled: 'danger', selected: true, size: 'lg' }, 'styled="danger" selected size="lg"'],
        ['disabled + className', { disabled: true, className: 'mt-4 grow' }, 'disabled className="mt-4 grow"'],
    ]
    for (const [name, props, attrs] of cases) {
        it(name, async () => {
            const { ctx } = createTestView()
            const got = await Button({ ...props, children: html`Hello <b>x</b>` }, ctx)
            const original = await renderSvelteSource(`<script>import Button from '${ref}/UI/GUI/Button.svelte'</script><Button ${attrs}>Hello <b>x</b></Button>`)
            expect(mine(got)).toBe(theirs(original))
        })
    }

    it('onclick 은 data-act 로 나간다', async () => {
        const { ctx } = createTestView()
        const got = await Button({ onclick: { name: 'a/B.svelte#go', args: { n: 1 } }, children: html`x` }, ctx)
        expect(got.html).toContain(' data-act="a/B.svelte#go" data-args="{&quot;n&quot;:1}"')
    })
})

describe('TextInput: 원본 TextInput.svelte 와 같은 HTML', () => {
    const cases: [string, TextInputProps, string][] = [
        ['기본', { value: 'v' }, 'value="v"'],
        ['id, marginTop, list', { value: undefined, id: 'alert-input', autocomplete: 'off', marginTop: true, list: 'alert-input-list' }, 'value={undefined} id="alert-input" autocomplete="off" marginTop list="alert-input-list"'],
        ['sm, padding 없음, fullwidth, disabled', { value: 'a"b', size: 'sm', padding: false, fullwidth: true, disabled: true, className: 'x' }, 'value={\'a"b\'} size="sm" padding={false} fullwidth disabled className="x"'],
        ['xl, marginBottom, fullh, placeholder', { value: '', size: 'xl', marginBottom: true, fullh: true, placeholder: 'p<q' }, 'value="" size="xl" marginBottom fullh placeholder="p<q"'],
        ['lg', { value: 'q', size: 'lg' }, 'value="q" size="lg"'],
        ['hideText', { value: 'secret', hideText: true, id: 'pw', list: 'l' }, 'value="secret" hideText id="pw" list="l"'],
    ]
    for (const [name, props, attrs] of cases) {
        it(name, async () => {
            const { ctx } = createTestView()
            const got = await TextInput(props, ctx)
            const original = await renderSvelteSource(`<script>import TextInput from '${ref}/UI/GUI/TextInput.svelte'</script><TextInput ${attrs} />`)
            expect(mine(got)).toBe(theirs(original))
        })
    }

    it('bind 와 oninput 을 함께 줄 수 없다', async () => {
        const { ctx } = createTestView()
        await expect(TextInput({ value: '', bind: { name: 'a#b' }, oninput: { name: 'a#c' } }, ctx)).rejects.toThrow('bind 와 oninput')
    })

    it('bind 는 input 이벤트에 입력 칸의 값(self)을 실어 보낸다', async () => {
        const { ctx } = createTestView()
        const got = await TextInput({ value: 'v', bind: { name: 'a/B.svelte#set', args: { k: 1 } } }, ctx)
        expect(got.html).toContain(' data-act-input="a/B.svelte#set" data-args-input="{&quot;k&quot;:1}" data-val-input="self"')
    })
})

describe('SelectInput, OptionInput: 원본과 같은 HTML', () => {
    it('select + option(선택된 것)', async () => {
        const { ctx } = createTestView()
        const options = await Promise.all([['charx', 'CHARX'], ['', 'PNG'], ['json', 'JSON']].map(([value, label]) =>
            OptionInput({ value, bound: '' === value, children: html`${label}` }, ctx)))
        const got = await SelectInput({ value: '', className: 'mt-2', children: html`${options}` }, ctx)
        const original = await renderSvelteSource(`<script>
            import SelectInput from '${ref}/UI/GUI/SelectInput.svelte'
            import OptionInput from '${ref}/UI/GUI/OptionInput.svelte'
            let v = $state('')
        </script>
        <SelectInput bind:value={v} className="mt-2"><OptionInput value="charx">CHARX</OptionInput><OptionInput value="">PNG</OptionInput><OptionInput value="json">JSON</OptionInput></SelectInput>`)
        expect(mine(got)).toBe(theirs(original))
    })

    it('size 마다 class', async () => {
        const { ctx } = createTestView()
        for (const size of ['sm', 'md', 'lg', 'xl'] as const) {
            const got = await SelectInput({ value: 'a', size, children: html`` }, ctx)
            const original = await renderSvelteSource(`<script>import SelectInput from '${ref}/UI/GUI/SelectInput.svelte'
            let v = $state('a')</script><SelectInput bind:value={v} size="${size}"></SelectInput>`)
            expect(mine(got)).toBe(theirs(original))
        }
    })
})

describe('BarIcon: 원본 BarIcon.svelte 와 같은 HTML', () => {
    it('style 이 있을 때와 없을 때', async () => {
        const { ctx } = createTestView()
        const withStyle = await BarIcon({ additionalStyle: 'background: url("x");' }, ctx)
        const o1 = await renderSvelteSource(`<script>import BarIcon from '${ref}/SideBars/BarIcon.svelte'</script><BarIcon additionalStyle={'background: url("x");'} />`)
        expect(mine(withStyle)).toBe(theirs(o1))
        const noStyle = await BarIcon({ children: html`<i>c</i>` }, ctx)
        const o2 = await renderSvelteSource(`<script>import BarIcon from '${ref}/SideBars/BarIcon.svelte'</script><BarIcon><i>c</i></BarIcon>`)
        expect(mine(noStyle)).toBe(theirs(o2))
    })
})

describe('TextAreaInput', () => {
    it('textarea 칸의 모양(textarea 와 자동완성 상자)이 원본 구조와 같다', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [] } })
        const got = await TextAreaInput({ value: 'a<b', id: 'x', placeholder: 'ph' }, ctx)
        // 원본은 소스 안의 모듈(src/ts)을 가져와 컴파일해 그릴 수 없다. 원본 소스에서 읽은 구조를 기대값으로 쓴다(TextAreaInput.svelte:1-3, 34-41, 133-160 행).
        const text = normalizeHtml(stripActionAttrs(got.html))
        expect(text).toBe(normalizeHtml(
            '<div class="border border-darkborderc relative n-scroll focus-within:border-borderc rounded-md shadow-xs text-textcolor bg-transparent focus-within:ring-borderc focus-within:ring-2 focus-within:outline-hidden transition-colors duration-200 z-20 focus-within:z-40 text-xs h-40 min-h-40">'
            + '<textarea class="w-full h-full bg-transparent focus-within:outline-hidden resize-none absolute top-0 left-0 z-50 overflow-y-auto px-4 py-2" autocomplete="off" placeholder="ph" id="x">a&lt;b</textarea>'
            + '<div class="hidden absolute z-100 bg-bgcolor border border-darkborderc p-2 flex-col"></div></div>'))
    })

    it('높이·글자 크기는 shared 스토어에서 온다', async () => {
        const { ctx, shared } = createTestView({ db: { hotkeys: [] } })
        shared.textAreaSize.set(3)
        shared.textAreaTextSize.set(2)
        const got = await TextAreaInput({ value: '' }, ctx)
        expect(got.html).toContain(' text-md h-52 min-h-64"')
    })

    it('단축키가 있으면 keydown 동작에 키 조건이 실린다', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [{ key: 'E', ctrl: true, alt: true, action: 'popupEditor' }], longPressToPopupEditor: true } })
        const got = await TextAreaInput({ value: 'v', instance: 'i1', bind: { name: 'a/B.svelte#set' } }, ctx)
        expect(got.html).toContain(' data-act-keydown="lib/UI/GUI/TextAreaInput.svelte#popupKey"')
        expect(got.html).toContain(' data-key-keydown="^ctrl+alt+E"')
        expect(got.html).toContain(' data-prevent-keydown')
        expect(got.html).toContain(' data-act-contextmenu="lib/UI/GUI/TextAreaInput.svelte#popupContext"')
        expect(got.html).toContain(' data-act-input="lib/UI/GUI/TextAreaInput.svelte#input"')
    })

    it('modifier 가 없는 단축키는 keydown 을 달지 않는다(원본은 modifier 가 눌려야 검사한다)', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [{ key: 'e', action: 'popupEditor' }] } })
        const got = await TextAreaInput({ value: 'v' }, ctx)
        expect(got.html).not.toContain('data-act-keydown')
    })

    it('highlight 이면 contenteditable 과 브라우저 일(verb)이 달린다. disableHighlight 가 켜져 있으면 textarea', async () => {
        const { ctx, session } = createTestView({ db: { hotkeys: [] } })
        const off = await TextAreaInput({ value: 'v', highlight: true }, ctx)
        expect(off.html).toContain('<textarea')
        session.stores.disableHighlight.set(false)
        const on = await TextAreaInput({ value: 'v', highlight: true, instance: 'h1' }, ctx)
        expect(on.html).toContain('contenteditable="true"')
        expect(on.html).toContain(' data-client-render="textarea-highlight" data-client-arg-render="h1"')
        expect(on.html).toContain(' data-client-keydown="textarea-keydown"')
        expect(on.html).not.toContain('<textarea')
    })
})

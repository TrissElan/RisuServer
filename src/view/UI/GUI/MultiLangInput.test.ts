import { describe, expect, it } from 'vitest'
import { MULTILANG_INPUT_ACTION } from '../../../app/actions/UI/GUI/MultiLangInputActions'
import { toLangName } from '../../../shared/multilang'
import { createTestView } from '../../core/view.testkit'
import { MultiLangInput } from './MultiLangInput'

// 기대 HTML 은 원본 MultiLangInput.svelte(13-67행)를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiGuiMultiLang.test.ts.
const bind = { name: 'a/B.svelte#set' }
const strip = (s: string) => s.replace(/<!--\/?r:[^>]*-->/g, '')
const buttonsOf = (html: string) => [...html.matchAll(/<button class="([^"]*)"[^>]*>([^<]*)<\/button>/g)].map((m) => [m[2], m[1]])

describe('MultiLangInput', () => {
    it('언어 표시가 없는 글은 만들어질 때 en 이 된다: en 단추(ring-1), + 단추, 글 칸에 그 글', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [] } })
        const got = strip((await MultiLangInput({ value: 'hello', bind }, ctx)).html)
        expect(buttonsOf(got)).toEqual([['English', 'bg-bgcolor py-2 rounded-lg px-4 ring-1'], ['+', 'text-nowrap bg-bgcolor py-2 rounded-lg px-4']])
        expect(got).toContain('>hello</textarea>')
        expect(got).toContain('<div class="flex flex-wrap max-w-fit p-1 gap-2">')
    })

    it('빈 글은 en 이 공백 하나', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [] } })
        const got = strip((await MultiLangInput({ value: '', bind }, ctx)).html)
        expect(got).toContain('> </textarea>')
    })

    it('여러 언어: 글 순서대로 단추, 고른 언어(en)의 글. xx 단추는 없다', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [] } })
        const got = strip((await MultiLangInput({ value: '\n# `ko`\n안녕\n# `en`\nHi', bind }, ctx)).html)
        expect(buttonsOf(got).map((b) => b[0])).toEqual(['한국어', 'English', '+'])
        expect(got).toContain('>Hi</textarea>')
    })

    it('className 은 안쪽 글 칸에(원본 TextAreaInput 처럼 class:mt-2={false} 같은 지시문과 겹치는 이름은 빠진다)', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [] } })
        const got = strip((await MultiLangInput({ value: 'a', bind, className: 'my-class' }, ctx)).html)
        expect(got).toContain("focus-within:z-40 my-class text-xs ")
    })

    it('언어·+ 단추와 글 칸은 이 위젯의 동작을 단다', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [] } })
        const got = strip((await MultiLangInput({ value: 'a', bind, onInput: { name: 'a/B.svelte#done' }, instance: 'i' }, ctx)).html)
        expect(got).toContain(`data-act="${MULTILANG_INPUT_ACTION.selectLang}"`)
        expect(got).toContain(`data-act="${MULTILANG_INPUT_ACTION.toggleAdding}"`)
        // 글 칸(TextAreaInput)의 bind·onInput 이 이 위젯의 setText·inputDone 이다
        expect(got).toContain('&quot;bind&quot;:{&quot;name&quot;:&quot;lib/UI/GUI/MultiLangInput.svelte#setText&quot;')
        expect(got).toContain('&quot;onInput&quot;:{&quot;name&quot;:&quot;lib/UI/GUI/MultiLangInput.svelte#inputDone&quot;')
        // 안쪽 입력 칸의 지역 상태 열쇠는 위젯 식별자를 품는다
        expect(got).toContain('lib/UI/GUI/MultiLangInput.svelte/i')
    })

    it('+ 를 눌러 추가 창이 열리면 번역 이름이 있는 언어 단추가 나온다', async () => {
        const t = createTestView({ db: { hotkeys: [] } })
        t.session.local.store('lib/UI/GUI/MultiLangInput.svelte', 'addingLang', () => false, 'default').set(true)
        const got = strip((await MultiLangInput({ value: 'a', bind }, t.ctx)).html)
        expect(got).toContain('<div class="m-1 p-1 g-2 flex max-w-fit rounded-md border-t-bgcolor flex-wrap gap-1">')
        const names = buttonsOf(got).map((b) => b[0])
        expect(names).toContain(toLangName('zu'))
        expect(names).toContain(toLangName('de'))
        // 위쪽 줄의 + 단추가 ring-1 이다
        expect(got).toContain('text-nowrap bg-bgcolor py-2 rounded-lg px-4 ring-1')
        expect(got).toContain(`data-act="${MULTILANG_INPUT_ACTION.addLang}"`)
    })

    it('부모의 글이 바뀌면 고친 것은 버린다(원본의 $effect.pre)', async () => {
        const t = createTestView({ db: { hotkeys: [] } })
        const state = t.session.local.store('lib/UI/GUI/MultiLangInput.svelte', 'edits', () => null as unknown, 'default')
        const norm = '\n# `en`\nhello'
        state.set({ base: norm, valueObject: { en: 'edited' } })
        // value 'hello' 는 만들어질 때 norm 으로 정리된다. base 가 같으므로 고친 글을 쓴다.
        expect(strip((await MultiLangInput({ value: 'hello', bind }, t.ctx)).html)).toContain('>edited</textarea>')
        // 부모가 다른 글을 주면 base 가 달라 고친 것을 쓰지 않는다
        expect(strip((await MultiLangInput({ value: '\n# `en`\nother', bind }, t.ctx)).html)).toContain('>other</textarea>')
    })

    it('영역은 지역 상태·DB·글 칸 크기 스토어가 바뀔 때 다시 그려진다', async () => {
        const { ctx } = createTestView({ db: { hotkeys: [] } })
        await MultiLangInput({ value: 'a', bind, instance: 'z' }, ctx)
        const id = 'lib/UI/GUI/MultiLangInput.svelte/z'
        expect(ctx.regions.affected(['DBState'])).toEqual([id])
        expect(ctx.regions.affected(['shared:textAreaSize'])).toEqual([id])
        expect(ctx.regions.affected(['shared:textAreaTextSize'])).toEqual([id])
        expect(ctx.regions.affected(['shared:ColorSchemeTypeStore'])).toEqual([])
    })
})

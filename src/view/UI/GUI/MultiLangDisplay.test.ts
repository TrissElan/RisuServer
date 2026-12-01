import { describe, expect, it } from 'vitest'
import { MULTILANG_DISPLAY_ACTION, multiLangDisplayState } from '../../../app/actions/UI/GUI/MultiLangDisplayActions'
import { createTestView } from '../../core/view.testkit'
import { MultiLangDisplay } from './MultiLangDisplay'

// 기대 HTML 은 원본 MultiLangDisplay.svelte(13-71행)를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiGuiMultiLang.test.ts.
const MULTI = 'x\n# `en`\nEnglish <b>\n# `ko`\n안녕'
const strip = (s: string) => s.replace(/<!--\/?r:[^>]*-->/g, '')

describe('MultiLangDisplay', () => {
    it('사용자 언어(ko)가 맨 앞, 구분선, 나머지(en). xx 단추는 없다. 고른 언어는 ring-1', async () => {
        const { ctx } = createTestView({ db: { language: 'ko' } })
        const got = strip((await MultiLangDisplay({ value: MULTI }, ctx)).html)
        const buttons = [...got.matchAll(/<button class="([^"]*)"[^>]*>([^<]*)<\/button>/g)].map((m) => [m[2], m[1]])
        expect(buttons).toEqual([['한국어', 'bg-bgcolor py-2 rounded-lg px-4 ring-1'], ['English', 'bg-bgcolor py-2 rounded-lg px-4']])
        expect(got).toContain('</button><div class="border-l border-l-selected h-6"></div><button')
        // 고른 언어(ko)의 글
        expect(got).toContain('chattext prose prose-invert">안녕</div>')
    })

    it('사용자 언어가 글에 없으면 en 을 고른다', async () => {
        const { ctx } = createTestView({ db: { language: 'de' } })
        const got = strip((await MultiLangDisplay({ value: MULTI }, ctx)).html)
        expect(got).not.toContain('border-l-selected')
        expect(got).toContain('prose-invert">English &lt;b&gt;</div>')
    })

    it('en 도 없으면 xx 를 고르고, xx 하나뿐일 때만 xx 단추가 나온다', async () => {
        const { ctx } = createTestView({ db: { language: 'en' } })
        const only = strip((await MultiLangDisplay({ value: 'plain' }, ctx)).html)
        expect(only).toContain('>Unknown Language</button>')
        expect(only).toContain('prose-invert">plain</div>')
        const koOnly = strip((await MultiLangDisplay({ value: '# `ko`\n안녕' }, ctx)).html)
        expect(koOnly).not.toContain('Unknown Language')
        // 고른 언어는 xx(빈 글)
        expect(koOnly).toContain('prose-invert"></div>')
    })

    it('markdown 이면 고른 언어의 글을 parseMarkdown 으로 그린다(이스케이프하지 않는다)', async () => {
        const { ctx } = createTestView({ db: { language: 'en' } })
        const got = strip((await MultiLangDisplay({ value: '# `en`\nhi', markdown: true }, ctx)).html)
        expect(got).toContain('prose-invert"><p>hi</p></div>')
    })

    it('언어 단추는 stopPropagation 과 함께 select 동작을 달고, 인자에 위젯 식별자·언어·defaultLang 이 실린다', async () => {
        const { ctx } = createTestView({ db: { language: 'ko' } })
        const got = (await MultiLangDisplay({ value: MULTI, instance: 'w1' }, ctx)).html
        expect(got).toContain(`data-act="${MULTILANG_DISPLAY_ACTION.select}" data-args="{&quot;instance&quot;:&quot;w1&quot;,&quot;lang&quot;:&quot;ko&quot;,&quot;defaultLang&quot;:&quot;ko&quot;}" data-stop`)
    })

    it('영역 id 는 위젯마다 다르고, 지역 상태·DB 가 바뀔 때 다시 그려진다', async () => {
        const { ctx } = createTestView({ db: { language: 'ko' } })
        const got = (await MultiLangDisplay({ value: MULTI, instance: 'w 1' }, ctx)).html
        expect(got.startsWith('<!--r:lib/UI/GUI/MultiLangDisplay.svelte/w@201-->')).toBe(true)
        expect(ctx.regions.affected(['DBState'])).toEqual(['lib/UI/GUI/MultiLangDisplay.svelte/w@201'])
        expect(ctx.regions.affected(['shared:ColorSchemeTypeStore'])).toEqual(['lib/UI/GUI/MultiLangDisplay.svelte/w@201'])
    })

    it('고른 언어는 지역 상태에서 온다. defaultLang 이 달라졌으면 defaultLang', async () => {
        const t = createTestView({ db: { language: 'ko' } })
        multiLangDisplayState(t.session.local, 'default').selection.set({ lang: 'en', forDefault: 'ko' })
        const picked = strip((await MultiLangDisplay({ value: MULTI }, t.ctx)).html)
        expect(picked).toContain('prose-invert">English &lt;b&gt;</div>')
        expect(picked).toContain('ring-1" data-act="lib/UI/GUI/MultiLangDisplay.svelte#select" data-args="{&quot;instance&quot;:&quot;default&quot;,&quot;lang&quot;:&quot;en&quot;')
        // 같은 선택이 다른 defaultLang 아래에서 만들어졌으면 효과가 다시 돈 것과 같게 defaultLang(ko)을 쓴다
        multiLangDisplayState(t.session.local, 'default').selection.set({ lang: 'en', forDefault: 'xx' })
        const reset = strip((await MultiLangDisplay({ value: MULTI }, t.ctx)).html)
        expect(reset).toContain('prose-invert">안녕</div>')
    })
})

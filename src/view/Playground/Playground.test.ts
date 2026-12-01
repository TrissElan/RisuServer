import { describe, expect, it } from 'vitest'
import { playgroundDocsLocalState } from '../../app/actions/Playground/PlaygroundDocsActions'
import { playgroundEmbeddingLocalState } from '../../app/actions/Playground/PlaygroundEmbeddingActions'
import { playgroundImageGenLocalState } from '../../app/actions/Playground/PlaygroundImageGenActions'
import { playgroundJinjaLocalState } from '../../app/actions/Playground/PlaygroundJinjaActions'
import { playgroundMCPLocalState } from '../../app/actions/Playground/PlaygroundMCPActions'
import { playgroundMenuLocalState, PLAYGROUND_MENU_ACTION } from '../../app/actions/Playground/PlaygroundMenuActions'
import { playgroundParserLocalState } from '../../app/actions/Playground/PlaygroundParserActions'
import { playgroundSyntaxLocalState } from '../../app/actions/Playground/PlaygroundSyntaxActions'
import { playgroundTokenizerLocalState, PLAYGROUND_TOKENIZER_ACTION } from '../../app/actions/Playground/PlaygroundTokenizerActions'
import { toolConversionLocalState } from '../../app/actions/Playground/ToolConversionActions'
import type { Database } from '../../domain/database'
import { createTestView } from '../core/view.testkit'
import type { Component } from '../core'
import { PlaygroundDocs } from './PlaygroundDocs'
import { PlaygroundEmbedding } from './PlaygroundEmbedding'
import { PlaygroundImageGen } from './PlaygroundImageGen'
import { PlaygroundJinja } from './PlaygroundJinja'
import { PlaygroundMCP } from './PlaygroundMCP'
import { PlaygroundMenu } from './PlaygroundMenu'
import { PlaygroundParser } from './PlaygroundParser'
import { PlaygroundSyntax } from './PlaygroundSyntax'
import { PlaygroundTokenizer } from './PlaygroundTokenizer'
import { ToolConversion } from './ToolConversion'

// 기대 HTML 은 원본 reference/src/lib/Playground/*.svelte 를 읽어 구했다. 원본 mount 비교는 parity/viewPlayground*.test.ts.
const body = (html: string) => html.replace(/<!--\/?r:[^>]*-->/g, '')

function setup(db: Partial<Database> = {}) {
    const t = createTestView({ db: { hypaCustomSettings: { url: 'http://e', key: 'k', model: 'm' }, ...db } })
    const render = async (component: Component) => body((await component({}, t.ctx)).html)
    return { t, render }
}

describe('PlaygroundMenu 화면', () => {
    it('메뉴는 원본 순서의 단추를 그리고 제외 기능인 다중 사용자 방은 없다', async () => {
        const { t, render } = setup()
        t.session.stores.PlaygroundStore.set(1)
        const got = await render(PlaygroundMenu)
        for (const text of ['Chat', 'CBS Doc', 'Embedding', 'Tokenizer', 'Syntax', 'Jinja', 'Image Generation', 'Parser', 'Subtitles', 'Image Translation', 'Translator', 'MCP', 'Inlay Assets Explorer', 'Prompt Convertion']) {
            expect(got).toContain(text)
        }
        expect(got).not.toContain('Multiuser')
        expect(got).not.toContain('joinMultiuserRoom')
        expect(got).toContain(PLAYGROUND_MENU_ACTION.playgroundChat)
        expect(got).toContain('🤗 Coming soon')
    })

    it('이스터에그는 10·30·50을 넘을 때 원본 문구로 바뀌고 그 뒤에는 비운다', async () => {
        const { t, render } = setup()
        t.session.stores.PlaygroundStore.set(1)
        const state = playgroundMenuLocalState(t.session.local).easterEggTouch
        state.set(11)
        expect(await render(PlaygroundMenu)).toContain('🤗 Still coming soon')
        state.set(31)
        expect(await render(PlaygroundMenu)).toContain('😇 Really soon')
        state.set(51)
        expect(await render(PlaygroundMenu)).not.toContain('Really soon')
    })

    it('하위 화면은 되돌아가기와 작은 화면 여백을 그리고 큰 화면도 실제 컴포넌트로 연다', async () => {
        const { t, render } = setup()
        t.session.stores.PlaygroundStore.set(4)
        t.session.stores.SizeStore.set({ w: 800, h: 600 })
        const got = await render(PlaygroundMenu)
        expect(got).toContain('<div class="mt-14"></div>')
        expect(got).toContain(`data-act="${PLAYGROUND_MENU_ACTION.setPage}" data-args="{&quot;page&quot;:1}"`)
        expect(got).toContain('Tokenizer')
        t.session.stores.PlaygroundStore.set(9)
        expect(await render(PlaygroundMenu)).toContain('Subtitles')
    })
})

describe('PlaygroundTokenizer·Syntax·Jinja·Parser 화면', () => {
    it('Tokenizer 는 원본 옵션, 결과, 개수와 시간을 보인다', async () => {
        const { t, render } = setup()
        const state = playgroundTokenizerLocalState(t.session.local)
        state.input.set('in')
        state.output.set('[1,2]')
        state.outputLength.set(2)
        state.time.set(1.25)
        const got = await render(PlaygroundTokenizer)
        expect(got).toContain('Tiktoken (OpenAI)')
        expect(got).toContain('DeepSeek V4')
        expect(got).toContain(`data-act-change="${PLAYGROUND_TOKENIZER_ACTION.onTokenizerChange}"`)
        expect(got).toContain('>2 Tokens</span>')
        expect(got).toContain('>1.25 ms</span>')
        expect(got).toContain('>[1,2]</textarea>')
    })

    it('Syntax·Jinja·Parser 는 각 입력과 결과를 원본 자리에 보인다', async () => {
        const { t, render } = setup()
        playgroundSyntaxLocalState(t.session.local).input.set('{{char}}')
        playgroundSyntaxLocalState(t.session.local).output.set('bot')
        t.session.stores.disableHighlight.set(false)
        const syntax = await render(PlaygroundSyntax)
        expect(syntax).toContain('>Syntax</h2>')
        expect(syntax).toContain('contenteditable="true"')
        expect(syntax).toContain('>bot</textarea>')
        playgroundJinjaLocalState(t.session.local).output.set('rendered')
        const jinja = await render(PlaygroundJinja)
        expect(jinja).toContain('Data (JSON)')
        expect(jinja).toContain('Hello, I&#39;m a user!')
        expect(jinja).toContain('>rendered</textarea>')
        playgroundParserLocalState(t.session.local).output.set('<p>x</p>')
        const parser = await render(PlaygroundParser)
        expect(parser).toContain('Output HTML')
        expect(parser).toContain('>&lt;p&gt;x&lt;/p&gt;</textarea>')
    })
})

describe('PlaygroundEmbedding·Docs 화면', () => {
    it('Embedding 은 모델 선택 없이 custom 칸만 늘 보이고 데이터와 점수를 그린다', async () => {
        const { t, render } = setup()
        const state = playgroundEmbeddingLocalState(t.session.local)
        state.query.set('q')
        state.data.set(['a', 'b'])
        state.dataresult.set([['a', 0.25]])
        const got = await render(PlaygroundEmbedding)
        expect(got).toContain('URL')
        expect(got).toContain('http://e')
        expect(got).not.toContain('MiniLM')
        expect(got).not.toContain('OpenAI API Key')
        expect(got).not.toContain('Custom (OpenAI-compatible)')
        expect(got).toContain('<span>a</span><span>0.25</span>')
        expect(got).toContain('>RUN</button>')
        state.running.set(true)
        expect(await render(PlaygroundEmbedding)).toContain('<div class="loadmove"></div>')
    })

    it('Docs 는 이름·별칭으로 거르고 정화된 설명은 raw, 이름과 별칭은 이스케이프해 그린다', async () => {
        const { t, render } = setup()
        const state = playgroundDocsLocalState(t.session.local)
        state.doc.set([
            { name: 'time', description: '<p>safe</p>', alias: ['clock'] },
            { name: '<random>', description: '<p>other</p>', alias: [] },
        ])
        state.searchTerm.set('clo')
        const got = await render(PlaygroundDocs)
        expect(got).toContain('<h3 class="text-xl font-semibold text-textcolor">time</h3>')
        expect(got).toContain('<p>safe</p>')
        expect(got).toContain('>clock</span>')
        expect(got).not.toContain('&lt;random&gt;')
        state.doc.set([])
        expect(await render(PlaygroundDocs)).toContain('No documentation found')
    })
})

describe('ToolConversion·MCP·ImageGen 화면', () => {
    it('ToolConversion 은 파일 종류에 따라 파랑·빨강 표시를 하고 Delete 에는 원본처럼 동작이 없다', async () => {
        const { t, render } = setup()
        toolConversionLocalState(t.session.local).files.set([
            { name: 'a.json', content: '', type: 'STCHAT' },
            { name: '<b>.json', content: '', type: 'NOTSUPPORTED' },
        ])
        const got = await render(ToolConversion)
        expect(got).toContain('bg-blue-500')
        expect(got).toContain('bg-red-500')
        expect(got).toContain('&lt;b&gt;.json')
        expect(got).toMatch(/<button class="[^"]*">Delete<\/button>/)
    })

    it('MCP 는 메타·도구·스키마와 각 도구의 입력·실행 동작을 그린다', async () => {
        const { t, render } = setup()
        const state = playgroundMCPLocalState(t.session.local)
        state.metadatas.set('{"a":1}')
        state.tools.set([{ name: 'echo', description: 'desc', inputSchema: { type: 'object' }, mcpURL: 'test:' }])
        state.toolInputs.echo = '{"x":1}'
        const got = await render(PlaygroundMCP)
        expect(got).toContain('>echo</h3>')
        expect(got).toContain('Input for this tool')
        expect(got).toContain('Execute echo')
        expect(got).toContain('&quot;x&quot;:1')
        expect(got).toContain('Refresh')
    })

    it('ImageGen 은 만든 그림과 실행 중 표시를 원본 자리에 그린다', async () => {
        const { t, render } = setup()
        const state = playgroundImageGenLocalState(t.session.local)
        state.img.set('data:image/png;base64,AA')
        expect(await render(PlaygroundImageGen)).toContain('<img src="data:image/png;base64,AA" class="max-w-full mt-4" alt="Generated"/>')
        state.generating.set(true)
        expect(await render(PlaygroundImageGen)).toContain('<div class="loadmove"></div>')
    })
})

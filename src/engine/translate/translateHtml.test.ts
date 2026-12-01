import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import type { customscript } from '../../domain/script'
import { UnsupportedFeatureError } from '../../shared/unsupportedFeature'
import { createTranslator } from './createTranslator'
import { googleReply, makeDatabase, makeTranslatorDeps } from './translate.testkit'

// 기대값은 원본 reference/src/ts/translator/translator.ts:257-501 의 순서와 XMLSerializer 의 출력 규칙에서 구했다.
describe('translateHTML: 글 노드만 번역하기', () => {
    it('빈 글은 그대로 돌려준다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        expect(await createTranslator(deps).translateHTML('', false)).toBe('')
        expect(calls.fetchNative).toEqual([])
    })

    it('태그는 두고 글만 번역한다', async () => {
        const { deps } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const out = await createTranslator(deps).translateHTML('<p>Hello <b>World</b></p><p>Bye</p>', false)
        expect(out).toBe('<p>T(Hello)<b>T(World)</b></p><p>T(Bye)</p>')
    })

    it('script, style 안의 글과 translate="no" 요소는 번역하지 않는다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const out = await createTranslator(deps).translateHTML('<style>a{}</style><script>var a</script><p translate="no">keep</p><p>go</p>', false)
        expect(out).toBe('<style>a{}</style><script>var a</script><p translate="no">keep</p><p>T(go)</p>')
        expect(calls.fetchNative.map((c) => decodeURIComponent(c.url.split('&q=')[1]))).toEqual(['go'])
    })

    it('빈 줄(\\n\\n)로 나눈 덩어리마다 번역해 다시 \\n\\n 으로 붙인다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const out = await createTranslator(deps).translateHTML('<p>a\n\nb</p>', false)
        expect(out).toBe('<p>T(a)\n\nT(b)</p>')
        expect(calls.fetchNative).toHaveLength(2)
    })

    it('공백뿐인 글 노드는 번역하지 않는다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const out = await createTranslator(deps).translateHTML('<p>a</p> \n <p>b</p>', false)
        expect(out).toBe('<p>T(a)</p> \n <p>T(b)</p>')
        expect(calls.fetchNative).toHaveLength(2)
    })

    it('같은 글은 번역 캐시를 쓴다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const tr = createTranslator(deps)
        await tr.translateHTML('<p>a</p>', false)
        await tr.translateHTML('<p>a</p>', false)
        expect(calls.fetchNative).toHaveLength(1)
    })

    it('번역이 끝난 뒤 edittrans 정규식을 적용한다. charArg 가 빈 글이면 적용하지 않는다', async () => {
        const script = { comment: '', in: 'T\\((.*?)\\)', out: '[$1]', type: 'edittrans' } as customscript
        const db = makeDatabase({ presetRegex: [script] })
        const a = makeTranslatorDeps(db, { fetchNative: googleReply })
        expect(await createTranslator(a.deps).translateHTML('<p>a</p>', false, 'x', 3)).toBe('<p>[a]</p>')
        const b = makeTranslatorDeps(db, { fetchNative: googleReply })
        expect(await createTranslator(b.deps).translateHTML('<p>a</p>', false, '', 3)).toBe('<p>T(a)</p>')
    })

    it('문자열 charArg 는 지금 선택된 캐릭터의 스크립트를 쓴다', async () => {
        const script = { comment: '', in: 'T\\(a\\)', out: 'Z', type: 'edittrans' } as customscript
        const { deps } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply }, {
            getSelectedCharacter: () => ({ type: 'character', customscript: [script] } as unknown as character),
        })
        expect(await createTranslator(deps).translateHTML('<p>a</p>', false, 'x')).toBe('<p>Z</p>')
    })

    it('채팅이 진행 중이면 외부 번역(deepl 등)은 건너뛰고 원문을 돌려준다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'deepl' }), {}, { isDoingChat: () => true })
        expect(await createTranslator(deps).translateHTML('<p>a</p>', false)).toBe('<p>a</p>')
        expect(calls.globalFetch).toEqual([])
    })

    it('채팅이 진행 중이어도 구글 번역은 한다(원본은 isExpTranslator 일 때만 건너뛴다)', async () => {
        const { deps } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply }, { isDoingChat: () => true })
        expect(await createTranslator(deps).translateHTML('<p>a</p>', false)).toBe('<p>T(a)</p>')
    })
})

describe('translateHTML: combineTranslation', () => {
    const db = () => makeDatabase({ combineTranslation: true })

    it('br 로 나뉜 p 는 문장마다 span 으로 번역하고 br 을 다시 붙인다', async () => {
        const { deps, calls } = makeTranslatorDeps(db(), { fetchNative: googleReply })
        const out = await createTranslator(deps).translateHTML('<p>Hi<br>There</p>', false, 'x', 5)
        expect(out).toBe('<p><span>T(Hi)</span><br /><span>T(There)</span><br /></p>')
        expect(calls.scriptCalls).toEqual([
            { data: 'T(Hi)', mode: 'editdisplay', chatID: 5 },
            { data: 'T(There)', mode: 'editdisplay', chatID: 5 },
        ])
        expect(calls.markdownNodes).toEqual(['SPAN', 'SPAN'])
    })

    it('한 문장 p 는 p 안의 글을 번역한다', async () => {
        const { deps, calls } = makeTranslatorDeps(db(), { fetchNative: googleReply })
        expect(await createTranslator(deps).translateHTML('<p>Hi</p>', false, 'x')).toBe('<p>T(Hi)</p>')
        expect(calls.markdownNodes).toEqual(['P'])
    })

    it('editdisplay 처리 결과가 번역과 다르면 노드를 새 요소로 바꾸고 마크다운을 적용한다', async () => {
        const { deps, calls } = makeTranslatorDeps(db(), { fetchNative: googleReply, processScriptFull: (d) => '<i>' + d + '</i>' })
        const out = await createTranslator(deps).translateHTML('<p>Hi<br>There</p>', false, 'x')
        expect(out).toBe('<p><span><i>T(Hi)</i></span><br /><span><i>T(There)</i></span><br /></p>')
        expect(calls.markdownNodes).toEqual(['SPAN', 'SPAN'])
        const single = makeTranslatorDeps(db(), { fetchNative: googleReply, processScriptFull: (d) => '<i>' + d + '</i>' })
        expect(await createTranslator(single.deps).translateHTML('<p>Hi</p>', false, 'x')).toBe('<p><i>T(Hi)</i></p>')
        expect(single.calls.markdownNodes).toEqual(['P'])
    })

    it('p 안에 img 같은 막힌 태그가 있거나 translate="no" 이면 합치지 않고 글 노드마다 번역한다', async () => {
        const { deps, calls } = makeTranslatorDeps(db(), { fetchNative: googleReply })
        const out = await createTranslator(deps).translateHTML('<p>a<img src="x">b</p><p translate="no">c</p>', false, 'x')
        expect(out).toBe('<p>T(a)<img src="x" />T(b)</p><p translate="no">c</p>')
        expect(calls.scriptCalls).toEqual([])
    })

    it('combineTranslation 이 꺼져 있으면 p 도 일반 요소처럼 다룬다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        await createTranslator(deps).translateHTML('<p>Hi<br>There</p>', false, 'x')
        expect(calls.scriptCalls).toEqual([])
    })
})

describe('translateHTML: DeepLX 는 여러 글을 ■ 로 묶어 한 번에 보낸다', () => {
    const dbx = () => makeDatabase({ translatorType: 'deeplX' })

    it('묶어서 한 번 요청하고 ■ 로 나눠 노드에 돌려준다', async () => {
        const { deps, calls } = makeTranslatorDeps(dbx(), {
            globalFetch: () => ({ ok: true, data: { data: 'X■Y' }, headers: {}, status: 200 }),
        })
        const out = await createTranslator(deps).translateHTML('<p>A</p><p>B</p>', false)
        expect(out).toBe('<p>X</p><p>Y</p>')
        expect(calls.globalFetch).toHaveLength(1)
        expect((calls.globalFetch[0].arg as { body: unknown }).body).toEqual({ text: 'A■B', target_lang: 'KO', source_lang: 'EN' })
    })

    it('나눈 개수가 맞지 않으면 하나씩 다시 번역한다', async () => {
        const { deps, calls } = makeTranslatorDeps(dbx(), {
            globalFetch: (_url, arg) => {
                const text = (arg as { body: { text: string } }).body.text
                return { ok: true, data: { data: text === 'A■B' ? 'X' : text.toLowerCase() }, headers: {}, status: 200 }
            },
        })
        const out = await createTranslator(deps).translateHTML('<p>A</p><p>B</p>', false)
        expect(out).toBe('<p>a</p><p>b</p>')
        expect(calls.globalFetch).toHaveLength(3)
    })

    it('글 길이가 5000 을 넘으면 그 앞까지를 먼저 보내고 새 묶음을 시작한다', async () => {
        const long = 'x'.repeat(5000)
        const { deps, calls } = makeTranslatorDeps(dbx(), {
            globalFetch: (_url, arg) => {
                const text = (arg as { body: { text: string } }).body.text
                return { ok: true, data: { data: text === 'A' ? 'a' : text === long ? 'L' : 'zz' }, headers: {}, status: 200 }
            },
        })
        const out = await createTranslator(deps).translateHTML(`<p>A</p><p>${long}</p>`, false)
        expect(out).toBe('<p>a</p><p>L</p>')
        expect(calls.globalFetch.map((c) => (c.arg as { body: { text: string } }).body.text)).toEqual(['A', long])
    })
})

describe('translateHTML: LLM', () => {
    it('HTML 전체를 한 번에 LLM 에 보내고 결과에 edittrans 를 적용한다', async () => {
        const script = { comment: '', in: 'LLM', out: 'done', type: 'edittrans' } as customscript
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm', presetRegex: [script] }))
        const out = await createTranslator(deps).translateHTML('<p>a</p>', false, 'x')
        expect(out).toBe('done')
        expect(calls.requests).toHaveLength(1)
        expect(calls.requests[0].arg.formated[1]).toEqual({ role: 'user', content: '<p>a</p>' })
    })

    it('받는 언어는 translator(없으면 en), 보내는 언어는 translatorInputLanguage', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm', translator: '' }))
        await createTranslator(deps).translateHTML('<p>a</p>', false)
        expect(calls.requests[0].arg.formated[0].content).toContain('into en.')
    })

    it('캐시에 있으면 요청하지 않고, regenerate 이면 캐시를 무시한다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }))
        const tr = createTranslator(deps)
        await tr.translateHTML('<p>a</p>', false)
        await tr.translateHTML('<p>a</p>', false)
        expect(calls.requests).toHaveLength(1)
        await tr.translateHTML('<p>a</p>', false, '', 0, true)
        expect(calls.requests).toHaveLength(2)
    })

    it('채팅 진행 중에는 캐시에 있는 것만 번역한다', async () => {
        const first = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }))
        await createTranslator(first.deps).translateHTML('<p>a</p>', false)
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }), {}, { isDoingChat: () => true, blobStore: first.blobStore })
        const tr = createTranslator(deps)
        expect(await tr.translateHTML('<p>a</p>', false)).toBe('LLM')
        expect(await tr.translateHTML('<p>b</p>', false)).toBe('<p>b</p>')
        expect(calls.requests).toEqual([])
    })

    it('번역이 끝나면 설정에 따라 알림 소리를 낸다', async () => {
        const on = makeTranslatorDeps(makeDatabase({ translatorType: 'llm', playMessageOnTranslateEnd: true }))
        await createTranslator(on.deps).translateHTML('<p>a</p>', false)
        expect(on.calls.sounds).toBe(1)
        const off = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }))
        await createTranslator(off.deps).translateHTML('<p>a</p>', false)
        expect(off.calls.sounds).toBe(0)
    })

    it('알림 소리가 실패해도 번역은 끝난다', async () => {
        const { deps } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm', playMessageOnTranslateEnd: true }), {}, {
            playTranslateEndSound: () => Promise.reject(new Error('no audio')),
        })
        expect(await createTranslator(deps).translateHTML('<p>a</p>', false)).toBe('LLM')
    })
})

describe('translateHTML: Bergamot', () => {
    it('HTML 번역을 켠 Bergamot 은 지원하지 않는 기능 오류', async () => {
        const { deps } = makeTranslatorDeps(makeDatabase({ translatorType: 'bergamot', htmlTranslation: true }))
        const err = await createTranslator(deps).translateHTML('<p>a</p>', false).then(() => null, (e) => e)
        await expect(createTranslator(deps).translateHTML('<p>a</p>', false)).rejects.toThrow('지원하지 않는 기능')
        expect(err).toBeInstanceOf(UnsupportedFeatureError)
        expect((err as UnsupportedFeatureError).feature).toBe('bergamot')
    })
})

import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import { UnsupportedFeatureError } from '../../shared/unsupportedFeature'
import { createTranslator } from './createTranslator'
import { googleReply, makeDatabase, makeTranslatorDeps } from './translate.testkit'

const GOOGLE = (sl: string, tl: string, q: string) =>
    `https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=${sl}&tl=${tl}&q=${encodeURIComponent(q)}`

describe('번역 방식: 구글(translate_a/single)', () => {
    // 기대 URL 은 원본 reference/src/ts/translator/translator.ts:215 의 문자열에서 구했다.
    it('GET 요청을 보내고 첫 항목의 글을 이어 붙인다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const tr = createTranslator(deps)
        expect(await tr.translate('Hello', false)).toBe('T(Hello)')
        expect(calls.fetchNative).toEqual([{ url: GOOGLE('en', 'ko', 'Hello'), arg: { method: 'GET' } }])
        expect(calls.globalFetch).toEqual([])
    })

    it('여러 조각은 빈 조각을 거르고 이어 붙인다', async () => {
        const { deps } = makeTranslatorDeps(makeDatabase(), { fetchNative: () => [[['a'], [''], ['b']]] })
        expect(await createTranslator(deps).translate('q', false)).toBe('ab')
    })

    it('별표 안쪽의 앞뒤 공백을 지운다(두 정규식)', async () => {
        const a = makeTranslatorDeps(makeDatabase(), { fetchNative: () => [[['hi * a* there']]] })
        expect(await createTranslator(a.deps).translate('q', false)).toBe('hi *a* there')
        const b = makeTranslatorDeps(makeDatabase(), { fetchNative: () => [[['hi *a * there']]] })
        expect(await createTranslator(b.deps).translate('q', false)).toBe('hi *a* there')
    })

    it('응답이 문자열이면 그대로, 비었으면 원문을 돌려준다', async () => {
        const a = makeTranslatorDeps(makeDatabase(), { fetchNative: () => 'plain' })
        expect(await createTranslator(a.deps).translate('q', false)).toBe('plain')
        const b = makeTranslatorDeps(makeDatabase(), { fetchNative: () => [[]] })
        expect(await createTranslator(b.deps).translate('q', false)).toBe('q')
        const c = makeTranslatorDeps(makeDatabase(), { fetchNative: () => [] })
        expect(await createTranslator(c.deps).translate('q', false)).toBe('q')
    })

    it('받는 언어는 설정의 translator, 보내는 언어는 translatorInputLanguage 이다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translator: 'fr', translatorInputLanguage: 'de' }), { fetchNative: googleReply })
        await createTranslator(deps).translate('Hi', false)
        expect(calls.fetchNative[0].url).toBe(GOOGLE('de', 'fr', 'Hi'))
    })

    it('모델 이름이 novellist 로 시작하면 원문 언어를 ja 로 본다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ aiModel: 'novellist_x' }), { fetchNative: googleReply })
        await createTranslator(deps).translate('Hi', false)
        expect(calls.fetchNative[0].url).toBe(GOOGLE('en', 'ko', 'Hi'))
        // reverse=false 이면 to = db.translator, from = 'ja'
        const r = makeTranslatorDeps(makeDatabase({ aiModel: 'novellist_x' }), { fetchNative: googleReply })
        await createTranslator(r.deps).translate('Hi', true)
        expect(r.calls.fetchNative[0].url).toBe(GOOGLE('en', 'ja', 'Hi'))
    })

    it('실험용 구글 번역: 모바일 페이지에서 result-container 를 읽는다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ useExperimentalGoogleTranslator: true }), {
            globalFetch: () => ({ ok: true, data: '<html><body><div class="result-container"> 안녕 </div></body></html>', headers: {}, status: 200 }),
        })
        expect(await createTranslator(deps).translate('Hello', false)).toBe('안녕')
        expect(calls.globalFetch).toEqual([{
            url: 'https://translate.google.com/m?tl=ko&sl=en&q=Hello',
            arg: { headers: { 'User-Agent': 'UA', 'Accept': '*/*' }, method: 'GET' },
        }])
        expect(calls.fetchNative).toEqual([])
    })

    it('실험용 구글 번역: 결과가 없거나 오류면 translate_a/single 로 넘어간다', async () => {
        const a = makeTranslatorDeps(makeDatabase({ useExperimentalGoogleTranslator: true }), {
            globalFetch: () => ({ ok: true, data: '<html></html>', headers: {}, status: 200 }),
            fetchNative: googleReply,
        })
        expect(await createTranslator(a.deps).translate('Hello', false)).toBe('T(Hello)')
        const b = makeTranslatorDeps(makeDatabase({ useExperimentalGoogleTranslator: true }), {
            globalFetch: () => { throw new Error('x') },
            fetchNative: googleReply,
        })
        expect(await createTranslator(b.deps).translate('Hello', false)).toBe('T(Hello)')
    })
})

describe('번역 방식: DeepL / DeepLX', () => {
    // 기대 요청은 원본 reference/src/ts/translator/translator.ts:127-146 에서 구했다.
    it('DeepL: 유료 주소와 인증 머리글, 대문자 언어 코드', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'deepl' }), {
            globalFetch: () => ({ ok: true, data: { translations: [{ text: 'D' }] }, headers: {}, status: 200 }),
        })
        expect(await createTranslator(deps).translate('Hello', false)).toBe('D')
        expect(calls.globalFetch).toEqual([{
            url: 'https://api.deepl.com/v2/translate',
            arg: {
                headers: { 'Authorization': 'DeepL-Auth-Key KEY', 'Content-Type': 'application/json' },
                body: { text: ['Hello'], target_lang: 'KO' },
            },
        }])
    })

    it('DeepL: freeApi 이면 무료 주소', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'deepl', deeplOptions: { key: 'K', freeApi: true } }), {
            globalFetch: () => ({ ok: true, data: { translations: [{ text: 'D' }] }, headers: {}, status: 200 }),
        })
        await createTranslator(deps).translate('Hello', false)
        expect(calls.globalFetch[0].url).toBe('https://api-free.deepl.com/v2/translate')
    })

    it('DeepL 실패: ERR:: 글을 알리고 원문을 돌려주며 캐시에 넣지 않는다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'deepl' }), {
            globalFetch: () => ({ ok: false, data: 'boom', headers: {}, status: 400 }),
        })
        const tr = createTranslator(deps)
        expect(await tr.translate('Hello', false)).toBe('Hello')
        expect(calls.errors).toEqual(['ERR::DeepL API Errorboom'])
        await tr.translate('Hello', false)
        expect(calls.globalFetch).toHaveLength(2)
    })

    it('DeepLX: 주소 끝에 /translate 를 붙이고, 토큰이 있으면 Bearer 를 보낸다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({
            translatorType: 'deeplX',
            deeplXOptions: { url: 'http://x:1188/', token: ' tok ' },
        }), { globalFetch: () => ({ ok: true, data: { data: 'X' }, headers: {}, status: 200 }) })
        expect(await createTranslator(deps).translate('Hello', false)).toBe('X')
        expect(calls.globalFetch).toEqual([{
            url: 'http://x:1188/translate',
            arg: {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer  tok ' },
                body: { text: 'Hello', target_lang: 'KO', source_lang: 'EN' },
                plainFetchForce: true,
            },
        }])
    })

    it('DeepLX: 주소가 비어 있으면 기본 주소, 이미 /translate 로 끝나면 그대로, 실패는 ERR::', async () => {
        const a = makeTranslatorDeps(makeDatabase({
            translatorType: 'deeplX',
            deeplXOptions: { url: undefined as unknown as string, token: '' },
        }), { globalFetch: () => ({ ok: false, data: 'bad', headers: {}, status: 400 }) })
        expect(await createTranslator(a.deps).translate('Hello', false)).toBe('Hello')
        expect(a.calls.globalFetch[0].url).toBe('http://localhost:1188/translate')
        expect(a.calls.errors).toEqual(['ERR::DeepLX API Errorbad'])
        const b = makeTranslatorDeps(makeDatabase({
            translatorType: 'deeplX',
            deeplXOptions: { url: 'http://h/translate', token: '' },
        }), { globalFetch: () => ({ ok: true, data: { data: 'X' }, headers: {}, status: 200 }) })
        await createTranslator(b.deps).translate('Hello', false)
        expect(b.calls.globalFetch[0].url).toBe('http://h/translate')
    })

    it('DeepLX: 기다리는 시각은 원본대로 한 번도 갱신되지 않으므로 기다리지 않는다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'deeplX' }), {
            globalFetch: () => ({ ok: true, data: { data: 'X' }, headers: {}, status: 200 }),
        })
        const tr = createTranslator(deps)
        await tr.translate('a', false)
        await tr.translate('b', false)
        expect(calls.sleeps).toEqual([])
    })
})

describe('번역 방식: LLM', () => {
    const defaultPrompt = 'You are a translator. translate the following html or text into ko. do not output anything other than the translation.'

    it('기본 프롬프트로 system/user 두 줄을 만들어 translate 모드로 요청한다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }))
        const tr = createTranslator(deps)
        expect(await tr.translate('Hello', false)).toBe('LLM')
        expect(calls.requests).toEqual([{
            model: 'translate',
            arg: {
                formated: [{ role: 'system', content: defaultPrompt }, { role: 'user', content: 'Hello' }],
                bias: {},
                useStreaming: false,
                noMultiGen: true,
                maxTokens: 1000,
            },
        }])
        expect(await tr.getLLMCache('Hello')).toBe('LLM')
    })

    it('ChatML 프롬프트는 자리표시자를 바꾼 글을 파서에 넘기고, 파서가 돌려준 것을 그대로 쓴다', async () => {
        const parsedInputs: string[] = []
        const db = makeDatabase({
            translatorType: 'llm',
            translatorPresets: [{ name: 'p', prompt: '<|im_start|>system {{slot::from}}->{{slot}} {{slot::content}} [{{slot::tnote}}]', maxResponse: 50 }],
            translatorPresetId: 0,
        } as never)
        const { deps, calls } = makeTranslatorDeps(db, {}, {
            getSelectedCharacter: () => ({ type: 'character', translatorNote: 'CN' } as unknown as character),
            parseChatML: (data) => { parsedInputs.push(data); return [{ role: 'system', content: 'P' }] },
        })
        await createTranslator(deps).translate('Hello', false)
        expect(parsedInputs).toEqual(['<|im_start|>system en->ko Hello [CN]'])
        expect(calls.requests[0].arg.formated).toEqual([{ role: 'system', content: 'P' }])
        expect(calls.requests[0].arg.maxTokens).toBe(50)
    })

    it('번역 메모는 인자로 받은 것이 캐릭터의 것보다 먼저다', async () => {
        const parsedInputs: string[] = []
        const db = makeDatabase({
            translatorType: 'llm',
            translatorPresets: [{ name: 'p', prompt: '<|im_start|>system [{{slot::tnote}}]', maxResponse: 1 }],
            translatorPresetId: 0,
        } as never)
        const { deps } = makeTranslatorDeps(db, {}, {
            getSelectedCharacter: () => ({ type: 'character', translatorNote: 'CN' } as unknown as character),
            parseChatML: (data) => { parsedInputs.push(data); return null },
        })
        await createTranslator(deps).runTranslator('Hello', false, 'ko', 'en', { translatorNote: 'ARG' })
        expect(parsedInputs).toEqual(['<|im_start|>system [ARG]'])
    })

    it('risu-style 은 자리표시 태그로 바꿔 보내고, 응답에서 되돌린다. 캐시 키는 바꾼 글이다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }), {
            requestChatData: () => ({ type: 'success', result: '<style-data style-index="0"/>안녕</style-data>' }),
        })
        const tr = createTranslator(deps)
        expect(await tr.translate('<risu-style>a{}</risu-style>hi', false)).toBe('a{}안녕')
        expect(calls.requests[0].arg.formated[1].content).toBe('<style-data style-index="0"></style-data>hi')
        expect(await tr.getLLMCache('<style-data style-index="0"></style-data>hi')).toBe('a{}안녕')
        expect(await tr.getLLMCache('<risu-style>a{}</risu-style>hi')).toBeNull()
    })

    it('캐시에 있으면 요청하지 않는다(다른 번역 묶음에서도 같은 저장소를 쓰면)', async () => {
        const first = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }))
        await createTranslator(first.deps).translate('Hello', false)
        const second = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }), {}, { blobStore: first.blobStore })
        expect(await createTranslator(second.deps).translate('Hello', false)).toBe('LLM')
        expect(second.calls.requests).toEqual([])
    })

    it('요청이 실패하면 오류를 알리고 원문을 돌려준다(runTranslator 는 그 결과를 번역으로 캐시한다)', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }), {
            requestChatData: () => ({ type: 'fail', result: 'bad' }),
        })
        expect(await createTranslator(deps).translate('Hello', false)).toBe('Hello')
        expect(calls.errors).toEqual(['bad'])
    })

    it('스트리밍·여러 줄 응답은 예상 밖 응답 오류', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }), {
            requestChatData: () => ({ type: 'multiline', result: [] }),
        })
        expect(await createTranslator(deps).translate('Hello', false)).toBe('Hello')
        expect(calls.errors).toEqual(['Unexpected response type'])
    })

    it('받는 언어가 비어 있으면 en 으로 요청한다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'llm' }))
        // reverse=true: from = 인자 from, to = 인자 target
        await createTranslator(deps).runTranslator('Hello', true, 'ko', '')
        expect(calls.requests[0].arg.formated[0].content).toContain('into en.')
    })
})

describe('번역 방식: Bergamot', () => {
    it('브라우저 안 번역기는 지원하지 않는 기능 오류', async () => {
        const { deps } = makeTranslatorDeps(makeDatabase({ translatorType: 'bergamot' }))
        const err = await createTranslator(deps).translate('Hello', false).then(() => null, (e) => e)
        await expect(createTranslator(deps).translate('Hello', false)).rejects.toThrow('지원하지 않는 기능')
        expect(err).toBeInstanceOf(UnsupportedFeatureError)
        expect((err as UnsupportedFeatureError).feature).toBe('bergamot')
    })
})

describe('글을 나누고 다시 붙이기 / 캐시', () => {
    it('이미지·오디오 같은 줄과 빈 줄은 번역하지 않고, 이어진 줄은 줄바꿈 없이 한 덩어리로 번역한다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const out = await createTranslator(deps).translate('a\nb\n\n{{img::x}}\nc', false)
        expect(out).toBe('T(ab)\n\n\n{{img::x}}\nT(c)')
        expect(calls.fetchNative.map((c) => c.url)).toEqual([GOOGLE('en', 'ko', 'ab'), GOOGLE('en', 'ko', 'c')])
    })

    it('{{audio 로 시작하는 줄은 }} 로 끝날 때만, {{img {{raw {{video 는 끝과 상관없이 건너뛴다(원본의 연산자 우선순위)', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const out = await createTranslator(deps).translate('{{audio::x\n{{audio::y}}\n{{video::z', false)
        // 첫 줄은 }} 로 끝나지 않아 글로 취급되어 번역 덩어리에 붙는다
        expect(out).toBe('T({{audio::x)\n{{audio::y}}\n\n{{video::z')
        expect(calls.fetchNative).toHaveLength(1)
    })

    it('번역 결과는 양쪽 공백을 지운다', async () => {
        const { deps } = makeTranslatorDeps(makeDatabase(), { fetchNative: () => [[['  X  ']]] })
        expect(await createTranslator(deps).translate('  a  ', false)).toBe('X')
    })

    it('같은 글을 다시 번역하면 요청하지 않고, 번역 결과를 reverse 로 넣으면 원문을 돌려준다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const tr = createTranslator(deps)
        expect(await tr.translate('Hello', false)).toBe('T(Hello)')
        expect(await tr.translate('Hello', false)).toBe('T(Hello)')
        expect(await tr.translate('T(Hello)', true)).toBe('Hello')
        expect(calls.fetchNative).toHaveLength(1)
    })

    it('빈 글은 캐시 첫 칸과 같아 요청 없이 빈 글', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        expect(await createTranslator(deps).translate('', false)).toBe('')
        expect(calls.fetchNative).toEqual([])
    })

    it('reverse 로 번역하면 캐시의 원문 쪽에 결과를 넣는다', async () => {
        const { deps } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        const tr = createTranslator(deps)
        expect(await tr.translate('안녕', true)).toBe('T(안녕)')
        expect(await tr.translate('T(안녕)', false)).toBe('안녕')
    })

    it('translateVox 는 영어를 일본어로 번역한다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase(), { fetchNative: googleReply })
        expect(await createTranslator(deps).translateVox('Hello')).toBe('T(Hello)')
        expect(calls.fetchNative[0].url).toBe(GOOGLE('en', 'ja', 'Hello'))
    })

    it('runTranslator 의 reverse=false 는 from/target 을 바꿔 쓴다', async () => {
        const { deps, calls } = makeTranslatorDeps(makeDatabase({ translatorType: 'deepl' }), {
            globalFetch: () => ({ ok: true, data: { translations: [{ text: 'D' }] }, headers: {}, status: 200 }),
        })
        await createTranslator(deps).runTranslator('Hello', false, 'ko', 'en')
        expect((calls.globalFetch[0].arg as { body: { target_lang: string } }).body.target_lang).toBe('KO')
        await createTranslator(deps).runTranslator('Hello', true, 'ko', 'en')
        expect((calls.globalFetch[1].arg as { body: { target_lang: string } }).body.target_lang).toBe('EN')
    })

    it('isExpTranslator: llm, deepl, deeplX 만 참', () => {
        const check = (translatorType: string) => createTranslator(makeTranslatorDeps(makeDatabase({ translatorType: translatorType as never })).deps).isExpTranslator()
        expect(['llm', 'deepl', 'deeplX', 'google', 'none', 'bergamot'].map(check)).toEqual([true, true, true, false, false, false])
    })
})

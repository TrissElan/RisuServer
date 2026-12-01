import { Template } from '@huggingface/jinja'
import { describe, expect, it } from 'vitest'
import { playgroundDocsLocalState, PLAYGROUND_DOCS_ACTION } from './PlaygroundDocsActions'
import { playgroundEmbeddingLocalState, PLAYGROUND_EMBEDDING_ACTION } from './PlaygroundEmbeddingActions'
import { playgroundImageGenLocalState, PLAYGROUND_IMAGE_GEN_ACTION } from './PlaygroundImageGenActions'
import { playgroundImageTransLocalState, PLAYGROUND_IMAGE_TRANS_ACTION, PLAYGROUND_IMAGE_TRANS_MANUAL_PROMPT } from './PlaygroundImageTransActions'
import { playgroundInlayExplorerLocalState, PLAYGROUND_INLAY_EXPLORER_ACTION } from './PlaygroundInlayExplorerActions'
import { playgroundJinjaLocalState, PLAYGROUND_JINJA_ACTION } from './PlaygroundJinjaActions'
import { playgroundMCPLocalState, PLAYGROUND_MCP_ACTION } from './PlaygroundMCPActions'
import { playgroundMenuLocalState, PLAYGROUND_MENU_ACTION } from './PlaygroundMenuActions'
import { playgroundParserLocalState, PLAYGROUND_PARSER_ACTION } from './PlaygroundParserActions'
import { playgroundSubtitleLocalState, PLAYGROUND_SUBTITLE_ACTION } from './PlaygroundSubtitleActions'
import { playgroundSyntaxLocalState, PLAYGROUND_SYNTAX_ACTION } from './PlaygroundSyntaxActions'
import { playgroundTokenizerLocalState, PLAYGROUND_TOKENIZER_ACTION } from './PlaygroundTokenizerActions'
import { playgroundTranslationLocalState, PLAYGROUND_TRANSLATION_ACTION } from './PlaygroundTranslationActions'
import { toolConversionLocalState, TOOL_CONVERSION_ACTION } from './ToolConversionActions'
import type { InlayAsset } from '../../../engine/contracts/inlay'
import type { FetchNativeArgs } from '../../../ports/http'
import type { DownloadFile } from '../../shared/fileTransfer'
import type { PlaygroundActionDeps } from './index'
import { setupPlaygroundActions } from './playground.testkit'

// 기대값은 원본 reference/src/lib/Playground/*.svelte 의 핸들러를 읽어 구했다.
function deferred<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((r) => { resolve = r })
    return { promise, resolve }
}

function streamText(text: string): ReadableStream<Record<string, string>> {
    return new ReadableStream({
        start(controller) {
            controller.enqueue({ text })
            controller.close()
        },
    })
}

describe('PlaygroundTokenizer 동작', () => {
    it('입력을 토큰화해 배열, 개수, 걸린 시간을 원본 순서대로 적는다', async () => {
        const seen: string[] = []
        const s = setupPlaygroundActions({
            encodeWithTokenizer: async (_data, type) => {
                seen.push(type)
                s.clock.value += 5
                return new Uint32Array([3, 1, 4])
            },
        })
        await s.run(PLAYGROUND_TOKENIZER_ACTION.setInput, null, 'abc')
        await s.run(PLAYGROUND_TOKENIZER_ACTION.onInput)
        expect(seen).toEqual(['tik'])
        expect(playgroundTokenizerLocalState(s.session.local).output.get()).toBe('[3,1,4]')
        expect(playgroundTokenizerLocalState(s.session.local).outputLength.get()).toBe(3)
        expect(playgroundTokenizerLocalState(s.session.local).time.get()).toBe(5)
        await s.run(PLAYGROUND_TOKENIZER_ACTION.onTokenizerChange, null, 'claude')
        expect(seen).toEqual(['tik', 'claude'])
    })

    it('빈 입력에서는 토크나이저만 바꾸고, 오류는 원본 문자열로 결과 칸에 둔다', async () => {
        let calls = 0
        const s = setupPlaygroundActions({ encodeWithTokenizer: async () => { calls++; throw new Error('bad') } })
        await s.run(PLAYGROUND_TOKENIZER_ACTION.onTokenizerChange, null, 'mistral')
        expect(calls).toBe(0)
        await s.run(PLAYGROUND_TOKENIZER_ACTION.onInput)
        expect(playgroundTokenizerLocalState(s.session.local).output.get()).toBe('Error: Error: bad')
        expect(s.registry.start(s.session, PLAYGROUND_TOKENIZER_ACTION.onTokenizerChange, null, 'unknown')).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})

describe('PlaygroundSyntax·Jinja·Parser 동작', () => {
    it('Syntax 는 consistantChar 를 켜 CBS 를 적용하고 오류를 결과에 쓴다', async () => {
        const args: unknown[] = []
        const s = setupPlaygroundActions({ risuChatParser: (text, arg) => { args.push(arg); return `CBS:${text}` } })
        await s.run(PLAYGROUND_SYNTAX_ACTION.setInput, null, '{{char}}')
        await s.run(PLAYGROUND_SYNTAX_ACTION.onInput)
        expect(args).toEqual([{ consistantChar: true }])
        expect(playgroundSyntaxLocalState(s.session.local).output.get()).toBe('CBS:{{char}}')
    })

    it('Jinja 는 현재 템플릿과 JSON 을 렌더하고 잘못된 JSON 은 결과에 쓴다', async () => {
        const s = setupPlaygroundActions()
        await s.run(PLAYGROUND_JINJA_ACTION.setInput, null, '{{ messages[0].content }}')
        await s.run(PLAYGROUND_JINJA_ACTION.onInput)
        expect(playgroundJinjaLocalState(s.session.local).output.get()).toBe("Hello, I'm a user!")
        await s.run(PLAYGROUND_JINJA_ACTION.setJson, null, '{bad')
        await s.run(PLAYGROUND_JINJA_ACTION.onInput)
        expect(playgroundJinjaLocalState(s.session.local).output.get()).toMatch(/^Error: SyntaxError:/)
        await s.run(PLAYGROUND_JINJA_ACTION.setInput, null, '{{')
        await s.run(PLAYGROUND_JINJA_ACTION.onInput)
        let expected = ''
        try {
            const template = new Template('{{')
            expected = template.render(JSON.parse('{bad'))
        } catch (error) {
            expected = `Error: ${String(error)}`
        }
        expect(playgroundJinjaLocalState(s.session.local).output.get()).toBe(expected)
    })

    it('Parser 는 ParseMarkdown 을 기다려 결과에 쓴다', async () => {
        const s = setupPlaygroundActions({ parseMarkdown: async (data) => `<p>${data}</p>` })
        await s.run(PLAYGROUND_PARSER_ACTION.setInput, null, '**bold**')
        await s.run(PLAYGROUND_PARSER_ACTION.onInput)
        expect(playgroundParserLocalState(s.session.local).output.get()).toBe('<p>**bold**</p>')
    })
})

describe('PlaygroundEmbedding 동작', () => {
    it('custom 처리기에 데이터와 질문을 넣고 점수 결과를 적는다', async () => {
        const calls: unknown[] = []
        const s = setupPlaygroundActions({
            createEmbeddingProcessor: (model, url) => {
                calls.push(['create', model, url])
                return {
                    addText: async (data) => { calls.push(['add', data]) },
                    similaritySearchScored: async (query) => { calls.push(['query', query]); return [['a', 0.25]] },
                }
            },
        })
        await s.run(PLAYGROUND_EMBEDDING_ACTION.addData)
        await s.run(PLAYGROUND_EMBEDDING_ACTION.setData, { index: 0 }, 'a')
        await s.run(PLAYGROUND_EMBEDDING_ACTION.setQuery, null, 'q')
        await s.run(PLAYGROUND_EMBEDDING_ACTION.run)
        expect(calls).toEqual([['create', 'custom', ''], ['add', ['a']], ['query', 'q']])
        expect(playgroundEmbeddingLocalState(s.session.local).dataresult.get()).toEqual([['a', 0.25]])
        expect(playgroundEmbeddingLocalState(s.session.local).running.get()).toBe(false)
    })

    it('이미 실행 중이면 처리기를 또 만들지 않고, 실패하면 원본처럼 실행 중이 남는다', async () => {
        const pending = deferred<void>()
        let creates = 0
        const s = setupPlaygroundActions({
            createEmbeddingProcessor: () => {
                creates++
                return { addText: () => pending.promise, similaritySearchScored: async () => [] }
            },
        })
        const first = s.registry.start(s.session, PLAYGROUND_EMBEDDING_ACTION.run, null, null)
        await s.run(PLAYGROUND_EMBEDDING_ACTION.run)
        expect(creates).toBe(1)
        pending.resolve()
        if (first.status === 'started') await first.done
        const failed = setupPlaygroundActions({ createEmbeddingProcessor: () => ({ addText: async () => { throw new Error('x') }, similaritySearchScored: async () => [] }) })
        await failed.run(PLAYGROUND_EMBEDDING_ACTION.run)
        expect(playgroundEmbeddingLocalState(failed.session.local).running.get()).toBe(true)
    })

    it('사용자 지정 설정만 DB 에 쓰고 목록 밖 데이터 번호는 무시한다', async () => {
        const s = setupPlaygroundActions()
        await s.run(PLAYGROUND_EMBEDDING_ACTION.setCustomSetting, { field: 'url' }, 'http://e')
        expect(s.db.hypaCustomSettings.url).toBe('http://e')
        await s.run(PLAYGROUND_EMBEDDING_ACTION.setData, { index: 0 }, 'x')
        expect(playgroundEmbeddingLocalState(s.session.local).data.get()).toEqual([])
        expect(s.registry.start(s.session, PLAYGROUND_EMBEDDING_ACTION.setCustomSetting, { field: 'other' }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

describe('PlaygroundDocs·ToolConversion 동작', () => {
    it('CBS 문서를 모아 내부 항목을 빼고 설명을 안전한 HTML 로 바꾼다', async () => {
        const s = setupPlaygroundActions({ parseMarkdownSafe: (data, arg) => `safe(${arg?.forbidTags?.join(',')}):${data}` })
        const result = await s.run(PLAYGROUND_DOCS_ACTION.load)
        expect(result).toMatchObject({ status: 'started', touchesDatabase: false })
        const doc = playgroundDocsLocalState(s.session.local).doc.get()
        expect(doc.length).toBeGreaterThan(0)
        expect(doc.every((item) => item.description.startsWith('safe(mark):'))).toBe(true)
        expect(doc.some((item) => item.name === 'internal')).toBe(false)
        await s.run(PLAYGROUND_DOCS_ACTION.setSearchTerm, null, 'time')
        expect(playgroundDocsLocalState(s.session.local).searchTerm.get()).toBe('time')
    })

    it('JSON 파일을 골라 종류를 판별하고 변환 함수에 같은 파일을 넘긴다', async () => {
        const converted: unknown[] = []
        const content = JSON.stringify({ story_string: 's', chat_start: 'c' })
        const s = setupPlaygroundActions({
            pickFiles: async (_session, accept) => {
                expect(accept).toEqual(['json'])
                return [{ name: 'a.json', data: new TextEncoder().encode(content) }]
            },
            promptConvertion: (files) => { converted.push(files) },
        })
        await s.run(TOOL_CONVERSION_ACTION.addFile)
        expect(toolConversionLocalState(s.session.local).files.get()).toEqual([{ name: 'a.json', content, type: 'STCONTEXT' }])
        await s.run(TOOL_CONVERSION_ACTION.run)
        expect(converted).toEqual([toolConversionLocalState(s.session.local).files.get()])
    })
})

describe('PlaygroundMCP·ImageGen 동작', () => {
    it('Refresh 는 초기화 뒤 메타와 도구를 차례로 받고 Execute 는 JSON 인자와 마크다운 알림을 쓴다', async () => {
        const calls: string[] = []
        const s = setupPlaygroundActions({
            mcp: {
                initializeMCPs: async () => { calls.push('init') },
                getMCPMeta: async () => { calls.push('meta'); return { server: { name: 's' } } },
                getMCPTools: async () => { calls.push('tools'); return [{ name: 'echo', description: 'd', inputSchema: { type: 'object' }, mcpURL: 'test:' }] },
                callMCPTool: async (name, args) => { calls.push(`call:${name}:${JSON.stringify(args)}`); return [{ type: 'text', text: 'ok' }] },
            },
        })
        await s.run(PLAYGROUND_MCP_ACTION.refresh)
        expect(calls).toEqual(['init', 'meta', 'tools'])
        expect(playgroundMCPLocalState(s.session.local).metadatas.get()).toBe(JSON.stringify({ server: { name: 's' } }, null, 4))
        await s.run(PLAYGROUND_MCP_ACTION.setToolInput, { name: 'echo' }, '{"x":1}')
        await s.run(PLAYGROUND_MCP_ACTION.execute, { name: 'echo' })
        expect(calls.at(-1)).toBe('call:echo:{"x":1}')
        expect(s.session.stores.alertStore.get()).toMatchObject({ type: 'markdown' })
        expect(s.session.stores.alertStore.get().msg).toBe('Tool echo executed\n\nResponse:\n```json\n[\n  {\n    "type": "text",\n    "text": "ok"\n  }\n]\n```')
        await s.run(PLAYGROUND_MCP_ACTION.setToolInput, { name: 'unknown' }, 'not-json')
        await s.run(PLAYGROUND_MCP_ACTION.execute, { name: 'unknown' })
        expect(playgroundMCPLocalState(s.session.local).toolInputs).not.toHaveProperty('unknown')
        expect(calls.filter((call) => call.startsWith('call:'))).toHaveLength(1)
    })

    it('Generate 는 빈 캐릭터와 두 프롬프트로 그림을 만들고 결과 주소를 적는다', async () => {
        const calls: unknown[] = []
        const s = setupPlaygroundActions({
            generateAIImage: async (prompt, char, neg, mode) => {
                calls.push([prompt, char.name, char.chaId, neg, mode])
                return 'data:image/png;base64,AA'
            },
        })
        await s.run(PLAYGROUND_IMAGE_GEN_ACTION.setPrompt, null, 'p')
        await s.run(PLAYGROUND_IMAGE_GEN_ACTION.setNegPrompt, null, 'n')
        await s.run(PLAYGROUND_IMAGE_GEN_ACTION.run)
        expect(calls).toEqual([['p', '', 'sid-1', 'n', 'inlay']])
        expect(playgroundImageGenLocalState(s.session.local).img.get()).toBe('data:image/png;base64,AA')
        expect(playgroundImageGenLocalState(s.session.local).generating.get()).toBe(false)
    })
})

describe('PlaygroundSubtitle 동작', () => {
    it('LLM 모드는 소리 파일을 스트리밍 요청하고 마지막 코드 블록을 WebVTT 로 만든다', async () => {
        const calls: Array<Parameters<PlaygroundActionDeps['requestChatData']>> = []
        let sounds = 0
        const s = setupPlaygroundActions({
            pickFiles: async () => [{ name: 'a.mp3', data: new Uint8Array([1, 2]) }],
            requestChatData: async (...args) => {
                calls.push(args)
                return { type: 'streaming', result: streamText('```webvtt\n[00:00] Hi\n[00:01] There\n```') }
            },
            playSendSound: async () => { sounds++ },
        })
        const state = playgroundSubtitleLocalState(s.session.local)
        await s.run(PLAYGROUND_SUBTITLE_ACTION.setPrompt, null, 'caption {{slot}}')
        await s.run(PLAYGROUND_SUBTITLE_ACTION.setSelLang, null, 'ko')
        await s.run(PLAYGROUND_SUBTITLE_ACTION.run)
        expect(calls).toHaveLength(1)
        expect(calls[0][0].useStreaming).toBe(true)
        expect(calls[0][0].formated[0].content).toBe('caption ko')
        expect(calls[0][0].formated[0].multimodals).toEqual([{ type: 'audio', base64: 'data:audio/mp3;base64,AQI=' }])
        expect(state.outputText.get()).toBe('WEBVTT\n\n00:00.000 --> 00:01.000\n Hi\n\n00:01.000 --> 99:99.000\n There\n\n')
        expect(state.vobj.get()).toEqual([
            { start: '00:00.000', end: '00:01.000', text: ' Hi' },
            { start: '00:01.000', end: '99:99.000', text: ' There' },
        ])
        expect(state.vttB64.get().startsWith('data:text/vtt;base64,')).toBe(true)
        expect(sounds).toBe(1)
    })

    it('미디어 길이가 필요한 기본 LLM 프롬프트는 연결되지 않은 브라우저 일을 알리고 요청하지 않는다', async () => {
        let requests = 0
        const s = setupPlaygroundActions({
            pickFiles: async () => [{ name: 'a.mp3', data: new Uint8Array([1]) }],
            requestChatData: async () => { requests++; return { type: 'success', result: '' } },
        })
        const state = playgroundSubtitleLocalState(s.session.local)
        await s.run(PLAYGROUND_SUBTITLE_ACTION.run)
        expect(requests).toBe(0)
        expect(state.outputText.get()).toBe('')
        expect(s.session.stores.alertStore.get().msg).toContain('media duration')
    })

    // 파일 이름의 확장자에 줄바꿈·따옴표가 있으면 Content-Type 머리글을 깨므로 걸러 낸다(이름 안의 같은 글자는 safeName 이 '_' 로 바꾼다).
    it('Whisper 요청의 Content-Type 에는 줄바꿈과 따옴표가 들어가지 않는다', async () => {
        const httpCalls: Array<[string, FetchNativeArgs]> = []
        const s = setupPlaygroundActions({
            // 브라우저가 알려 준 종류(File.type)에 줄바꿈과 따옴표가 섞여 와도 머리글은 깨지지 않는다
            pickFiles: async () => [{ name: 'a.wav\r\nX-Evil: 1', type: 'audio/wav\r\nX-Evil: 1', data: new Uint8Array([1, 2]) }],
            getHttp: () => ({
                fetchNative: async (url, args) => {
                    httpCalls.push([url, args])
                    return new Response('WEBVTT\n\n')
                },
            }),
            requestChatData: async () => ({
                type: 'streaming',
                result: streamText('```\nWEBVTT\n\n```'),
            }),
            download: () => {},
        }, { openAIKey: 'key' })
        await s.run(PLAYGROUND_SUBTITLE_ACTION.setMode, null, 'whisper')
        await s.run(PLAYGROUND_SUBTITLE_ACTION.run)
        expect(httpCalls).toHaveLength(1)
        const requestBody = httpCalls[0][1].body
        if (!(requestBody instanceof Uint8Array)) throw new Error('Whisper 요청 본문이 바이트가 아니다')
        const body = new TextDecoder().decode(requestBody)
        expect(body).not.toContain('\r\nX-Evil')
        expect(body).toContain('Content-Type: audio/wavX-Evil: 1\r\n\r\n')
        expect(body).toContain('filename="a.wav__X-Evil: 1"')
    })

    it('Whisper 모드는 multipart 전사 뒤 번역하고 SRT 내려받기와 Reset 을 처리한다', async () => {
        const httpCalls: Array<[string, FetchNativeArgs]> = []
        const downloads: DownloadFile[] = []
        const s = setupPlaygroundActions({
            pickFiles: async () => [{ name: 'a.mp3', data: new Uint8Array([1, 2]) }],
            getHttp: () => ({
                fetchNative: async (url, args) => {
                    httpCalls.push([url, args])
                    return new Response('WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello\n\n')
                },
            }),
            requestChatData: async () => ({
                type: 'streaming',
                result: streamText('```\nWEBVTT\n\n00:00:00.000 --> 00:00:01.000\n안녕\n\n```'),
            }),
            download: (_session, file) => { downloads.push(file) },
        }, { openAIKey: 'key' })
        const state = playgroundSubtitleLocalState(s.session.local)
        await s.run(PLAYGROUND_SUBTITLE_ACTION.setMode, null, 'whisper')
        await s.run(PLAYGROUND_SUBTITLE_ACTION.run)
        expect(httpCalls).toHaveLength(1)
        expect(httpCalls[0][0]).toBe('https://api.openai.com/v1/audio/transcriptions')
        expect(httpCalls[0][1].headers?.Authorization).toBe('Bearer key')
        const requestBody = httpCalls[0][1].body
        if (!(requestBody instanceof Uint8Array)) throw new Error('Whisper 요청 본문이 바이트가 아니다')
        const body = new TextDecoder().decode(requestBody)
        expect(body).toContain('name="file"; filename="a.mp3"')
        expect(body).toContain('whisper-1')
        expect(body).toContain('response_format')
        expect(body).toContain('vtt')
        expect(state.outputText.get()).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n안녕')
        expect(state.fileB64.get()).toBe('data:audio/wav;base64,AQI=')
        s.session.dialog.alertSelect = async () => '1'
        await s.run(PLAYGROUND_SUBTITLE_ACTION.download)
        expect(downloads).toHaveLength(1)
        expect(downloads[0].name).toBe('subtitle.srt')
        expect(new TextDecoder().decode(downloads[0].data)).toBe('1\n00:00:00,000 --> 00:00:01,000\n안녕')
        await s.run(PLAYGROUND_SUBTITLE_ACTION.reset)
        expect(state.outputText.get()).toBe('')
        expect(state.fileB64.get()).toBe('')
        expect(state.vttB64.get()).toBe('')
    })

    it('Whisper 요청의 파일 Content-Type 은 브라우저가 알려 준 종류를 그대로 쓰고, 종류가 없으면 application/octet-stream 이며, 머리글을 깨는 글자는 걸러 낸다', async () => {
        const cases: Array<{ type: string | undefined, expected: string }> = [
            { type: 'audio/wav', expected: 'Content-Type: audio/wav' },
            { type: '', expected: 'Content-Type: application/octet-stream' },
            { type: undefined, expected: 'Content-Type: application/octet-stream' },
            { type: 'audio/wav"\r\nX-Injected: 1', expected: 'Content-Type: audio/wavX-Injected: 1' },
        ]
        for (const c of cases) {
            const httpCalls: Array<[string, FetchNativeArgs]> = []
            const s = setupPlaygroundActions({
                pickFiles: async () => [{ name: 'a.wav', type: c.type, data: new Uint8Array([1, 2]) }],
                getHttp: () => ({
                    fetchNative: async (url, args) => {
                        httpCalls.push([url, args])
                        return new Response('WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello\n\n')
                    },
                }),
                requestChatData: async () => ({
                    type: 'streaming',
                    result: streamText('```\nWEBVTT\n\n00:00:00.000 --> 00:00:01.000\n안녕\n\n```'),
                }),
                download: () => {},
            }, { openAIKey: 'key' })
            await s.run(PLAYGROUND_SUBTITLE_ACTION.setMode, null, 'whisper')
            await s.run(PLAYGROUND_SUBTITLE_ACTION.run)
            expect(httpCalls).toHaveLength(1)
            const requestBody = httpCalls[0][1].body
            if (!(requestBody instanceof Uint8Array)) throw new Error('Whisper 요청 본문이 바이트가 아니다')
            const body = new TextDecoder().decode(requestBody)
            // 파일 머리글의 줄은 CRLF 로 끝난다. 종류 글만 확인한다
            const headerLine = body.split('\r\n').find((line) => line.startsWith('Content-Disposition: form-data; name="file"')) ?? ''
            expect(body.split('\r\n'), `종류 머리글: ${JSON.stringify(c.type)}`).toContain(c.expected)
            expect(headerLine).toContain('filename="a.wav"')
        }
    })

    it('Whisper 영상 변환은 현재 수단이 없으면 HTTP 요청 전에 멈춘다', async () => {
        let httpCalls = 0
        const s = setupPlaygroundActions({
            pickFiles: async () => [{ name: 'a.mp4', data: new Uint8Array([1]) }],
            getHttp: () => ({ fetchNative: async () => { httpCalls++; return new Response('') } }),
        })
        await s.run(PLAYGROUND_SUBTITLE_ACTION.setMode, null, 'whisper')
        await s.run(PLAYGROUND_SUBTITLE_ACTION.run)
        expect(httpCalls).toBe(0)
        expect(s.session.stores.alertStore.get().msg).toContain('video to mp3 conversion')
    })
})

describe('PlaygroundImageTrans 동작', () => {
    it('자동 모드는 고른 그림을 PNG data URL 로 넣어 번역 요청하고 JSON 을 펼쳐 쓴다', async () => {
        const calls: Array<Parameters<PlaygroundActionDeps['requestChatData']>> = []
        const result = [{ bg_hex_color: '#fff', content: 'hello', text_hex_color: '#000', x_max: 1, x_min: 0, y_max: 1, y_min: 0, translation: '안녕' }]
        const s = setupPlaygroundActions({
            pickFiles: async (_session, accept) => {
                expect(accept).toEqual(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif'])
                return [{ name: 'a.jpg', data: new Uint8Array([1, 2, 3]) }]
            },
            image: {
                getSize: async () => ({ width: 640, height: 480 }),
                reencodeImage: async () => new Uint8Array([4, 5]),
            },
            requestChatData: async (...args) => { calls.push(args); return { type: 'success', result: JSON.stringify(result) } },
        })
        const state = playgroundImageTransLocalState(s.session.local)
        await s.run(PLAYGROUND_IMAGE_TRANS_ACTION.setSelLang, null, 'ko')
        expect(calls).toEqual([])
        await s.run(PLAYGROUND_IMAGE_TRANS_ACTION.imageTranslate)
        expect(calls).toHaveLength(1)
        expect(calls[0][1]).toBe('translate')
        expect(calls[0][0].formated[0].content).toContain('ko')
        expect(calls[0][0].formated[0].multimodals).toEqual([{ type: 'image', base64: 'data:image/png;base64,BAU=' }])
        expect(JSON.parse(calls[0][0].schema!).type).toBe('ARRAY')
        expect(state.output.get()).toBe(JSON.stringify(result, null, 2))
        expect(state.imageSize.get()).toEqual({ width: 640, height: 480 })
        expect(state.loading.get()).toBe(false)
    })

    it('모드에 맞는 프롬프트를 놓고 수동 모드는 그림이 없으면 원본 오류를 알린다', async () => {
        const s = setupPlaygroundActions()
        const state = playgroundImageTransLocalState(s.session.local)
        await s.run(PLAYGROUND_IMAGE_TRANS_ACTION.setMode, null, 'manual')
        expect(state.prompt.get()).toBe(PLAYGROUND_IMAGE_TRANS_MANUAL_PROMPT)
        await s.run(PLAYGROUND_IMAGE_TRANS_ACTION.setFontSize, null, null)
        expect(state.fontSize.get()).toBeNull()
        await s.run(PLAYGROUND_IMAGE_TRANS_ACTION.imageTranslate)
        expect(s.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'Please select an image first' })
        expect(state.loading.get()).toBe(false)
        expect(s.registry.start(s.session, PLAYGROUND_IMAGE_TRANS_ACTION.setMode, null, 'other')).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})

function inlay(id: string, type: InlayAsset['type'] = 'image'): [string, InlayAsset] {
    return [id, {
        data: { data: new Uint8Array(2048), type: type === 'image' ? 'image/png' : `${type}/${type}` },
        ext: type === 'image' ? 'png' : type,
        name: `${id}.png`,
        type,
        width: 20,
        height: 10,
    }]
}

describe('PlaygroundInlayExplorer 동작', () => {
    it('목록을 36개씩 늘리고 표시되는 항목의 서버 미리보기 주소를 채운다', async () => {
        const assets = Array.from({ length: 40 }, (_, i) => inlay(`id-${i}`))
        const s = setupPlaygroundActions({
            listInlayAssets: async () => assets,
            getInlayPreviewUrl: (id) => `/inlay/${id}`,
        })
        const state = playgroundInlayExplorerLocalState(s.session.local)
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.load)
        expect(state.loading.get()).toBe(false)
        expect(state.displayCount.get()).toBe(36)
        expect(Object.keys(state.previewURLs.get())).toHaveLength(36)
        expect(state.previewURLs.get()['id-0']).toBe('/inlay/id-0')
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.loadMore)
        expect(state.displayCount.get()).toBe(72)
        expect(Object.keys(state.previewURLs.get())).toHaveLength(40)
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.toggleSelect, { id: 'id-0' })
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.toggleSelect, { id: 'missing' })
        expect(state.selection.get()).toEqual(['id-0'])
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.selectAll)
        expect(state.selection.get()).toHaveLength(40)
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.deselectAll)
        expect(state.selection.get()).toEqual([])
    })

    it('확인한 인레이만 지우고 선택과 미리보기도 함께 정리한다', async () => {
        const removed: string[] = []
        const confirms: string[] = []
        const s = setupPlaygroundActions({
            listInlayAssets: async () => [inlay('a'), inlay('b'), inlay('c')],
            removeInlayAsset: async (id) => { removed.push(id) },
        })
        s.session.dialog.alertConfirm = async (message) => { confirms.push(message); return true }
        const state = playgroundInlayExplorerLocalState(s.session.local)
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.load)
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.toggleSelect, { id: 'a' })
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.deleteAsset, { id: 'a' })
        expect(removed).toEqual(['a'])
        expect(confirms[0]).toContain('a.png')
        expect(state.allAssets.get().map(([id]) => id)).toEqual(['b', 'c'])
        expect(state.selection.get()).toEqual([])
        expect(state.previewURLs.get()).not.toHaveProperty('a')
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.selectAll)
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.deleteSelected)
        expect(removed).toEqual(['a', 'b', 'c'])
        expect(confirms[1]).toContain('2')
        expect(state.allAssets.get()).toEqual([])
        expect(state.previewURLs.get()).toEqual({})
        await s.run(PLAYGROUND_INLAY_EXPLORER_ACTION.deleteAsset, { id: 'missing' })
        expect(confirms).toHaveLength(2)
    })
})

describe('PlaygroundTranslation 동작', () => {
    it('Translate 를 눌렀을 때만 현재 입력과 언어로 번역하고 캐시를 지운다', async () => {
        const calls: unknown[] = []
        let cleared = 0
        const s = setupPlaygroundActions({
            runTranslator: async (...args) => { calls.push(args); return '번역됨' },
            clearLLMCache: async () => { cleared++ },
        })
        const state = playgroundTranslationLocalState(s.session.local)
        await s.run(PLAYGROUND_TRANSLATION_ACTION.setInput, null, 'hello')
        await s.run(PLAYGROUND_TRANSLATION_ACTION.setSourceLang, null, 'en')
        await s.run(PLAYGROUND_TRANSLATION_ACTION.setOutputLang, null, 'ko')
        expect(calls).toEqual([])
        await s.run(PLAYGROUND_TRANSLATION_ACTION.translate)
        expect(calls).toEqual([['hello', false, 'en', 'ko']])
        expect(state.output.get()).toBe('번역됨')
        expect(state.loading.get()).toBe(false)
        await s.run(PLAYGROUND_TRANSLATION_ACTION.clearCache)
        expect(cleared).toBe(1)
    })

    it('Bulk JSON 을 순서대로 번역하고 빈 chunk 와 이전 문맥을 원본 규칙대로 처리한다', async () => {
        const calls: Array<Parameters<PlaygroundActionDeps['runTranslator']>> = []
        const tokenized: string[] = []
        const s = setupPlaygroundActions({
            runTranslator: async (...args) => { calls.push(args); return `T:${args[0]}` },
            tokenize: async (text) => { tokenized.push(text); return 12 },
        })
        const state = playgroundTranslationLocalState(s.session.local)
        await s.run(PLAYGROUND_TRANSLATION_ACTION.setBulk, null, true)
        await s.run(PLAYGROUND_TRANSLATION_ACTION.setKeepContext, null, true)
        await s.run(PLAYGROUND_TRANSLATION_ACTION.setInput, null, JSON.stringify([{ text: 'a' }, { text: '' }, { text: 'b' }]))
        await s.run(PLAYGROUND_TRANSLATION_ACTION.translate)
        expect(calls).toHaveLength(2)
        expect(calls[0][0]).toBe('a')
        expect(calls[1][0]).toBe('b')
        expect(calls[1][4]?.translatorNote).toContain('<Original>a</Original><Translated>T:a</Translated>')
        expect(tokenized).toHaveLength(1)
        expect(state.output.get()).toBe(JSON.stringify([{ text: 'T:a' }, { text: '' }, { text: 'T:b' }], null, 2))
        expect(state.bulkProgressText.get()).toBe('(3 of 3) (previous 12 tokens)')
        expect(state.loading.get()).toBe(false)
    })
})

describe('PlaygroundMenu 동작', () => {
    it('페이지와 이스터에그를 바꾸고 CBS 문서 페이지는 열 때 문서를 읽는다', async () => {
        const s = setupPlaygroundActions()
        await s.run(PLAYGROUND_MENU_ACTION.setPage, { page: 13 })
        expect(s.session.stores.PlaygroundStore.get()).toBe(13)
        expect(playgroundDocsLocalState(s.session.local).doc.get().length).toBeGreaterThan(0)
        await s.run(PLAYGROUND_MENU_ACTION.setPage, { page: 14 })
        expect(playgroundInlayExplorerLocalState(s.session.local).loading.get()).toBe(false)
        await s.run(PLAYGROUND_MENU_ACTION.setPage, { page: 1 })
        await s.run(PLAYGROUND_MENU_ACTION.easterEgg)
        expect(playgroundMenuLocalState(s.session.local).easterEggTouch.get()).toBe(1)
        expect(s.registry.start(s.session, PLAYGROUND_MENU_ACTION.setPage, { page: 999 }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })

    it('놀이터 캐릭터를 만들거나 기존 것을 고쳐 선택하고 2페이지로 간다', async () => {
        const s = setupPlaygroundActions()
        await s.run(PLAYGROUND_MENU_ACTION.playgroundChat)
        expect(s.db.characters).toHaveLength(1)
        expect(s.db.characters[0]).toMatchObject({ chaId: '§playground', utilityBot: true, name: 'assistant', firstMessage: '{{none}}' })
        expect(s.session.stores.selectedCharID.get()).toBe(0)
        expect(s.session.stores.PlaygroundStore.get()).toBe(2)
        await s.run(PLAYGROUND_MENU_ACTION.playgroundChat)
        expect(s.db.characters).toHaveLength(1)
    })
})

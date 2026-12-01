import { describe, expect, test } from 'vitest'
import type { Chat } from '../../domain/chat'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { postChatFile, chatFilePickerExts, type ChatFileDeps } from './chatFiles'

// 기대값은 원본 reference/src/ts/process/files/multisend.ts 를 따라가 손으로 구했다.
const enc = (s: string) => new TextEncoder().encode(s)
const b64 = (s: string) => BrowserBuffer.from(s).toString('base64')

function makeDeps(over: Partial<ChatFileDeps> = {}) {
    const log: string[] = []
    const errors: unknown[] = []
    const chat: Chat = { message: [], note: '', name: 'c', localLore: [] } as unknown as Chat
    const downloads: [string, string][] = []
    const deps: ChatFileDeps = {
        selectMultipleFile: async () => null,
        postInlayAsset: async (f) => { log.push(`post:${f.name}`); return f.name === 'nope.mpeg' ? null : `id-${f.name}` },
        // addText 로 받은 후보를 순서 그대로 돌려주는 가짜 색인
        createFileIndex: () => {
            let cands: string[] = []
            return {
                addText: async (t) => { log.push('add'); cands = t },
                similaritySearch: async (q) => { log.push(`search:${q}`); return cands },
            }
        },
        logger: { error: (...a: unknown[]) => { errors.push(a[0]) } },
        extractPdfText: async (d) => [`got:${d}`],
        extractXmlNodeTexts: (xml) => xml.split('|'),
        getCurrentChat: () => chat,
        resetDoingChat: () => { log.push('reset') },
        sendChat: async () => { log.push('send'); chat.message.push({ role: 'char', data: 'a "b"\n\nc' }) },
        downloadFile: async (n, d) => { downloads.push([n, d]) },
        ...over,
    }
    return { deps, log, chat, downloads, errors }
}

describe('postChatFile', () => {
    test('picker list is the original one (multisend.ts:200-225)', () => {
        expect(chatFilePickerExts).toEqual(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'wav', 'mp3', 'ogg', 'flac', 'mp4', 'webm', 'mpeg', 'avi', 'po', 'txt'])
    })

    test('string query opens the picker; null result returns null', async () => {
        const { deps } = makeDeps({ selectMultipleFile: async (ext) => (ext.includes('txt') ? null : []) })
        expect(await postChatFile(deps, 'q')).toBeNull()
    })

    test('string query passes the query to the search, object input uses an empty query', async () => {
        const { deps, log } = makeDeps({ selectMultipleFile: async () => [{ name: 'a.txt', data: enc('x\n\ny') }] })
        await postChatFile(deps, 'Q')
        await postChatFile(deps, { name: 'a.txt', data: enc('x') })
        expect(log).toEqual(['add', 'search:Q', 'add', 'search:'])
    })

    test('txt: non-empty lines, "\\n"-prefixed, at most 7 results, wrapped in <File> and base64', async () => {
        const { deps } = makeDeps()
        const lines = Array.from({ length: 10 }, (_, i) => `l${i}`)
        const r = await postChatFile(deps, { name: 'a.txt', data: enc(lines.join('\n\n')) })
        // 원본 148-153: i>5 에서 break 하므로 i=0..6, 7개
        const msg = lines.slice(0, 7).map((l) => '\n' + l).join('')
        expect(r).toEqual([{ type: 'text', data: b64(`<File>\n${msg}\n</File>\n`), name: 'a.txt' }])
    })

    test('xml: node texts come from the injected extractor', async () => {
        const { deps } = makeDeps()
        const r = await postChatFile(deps, { name: 'a.xml', data: enc('p|q') })
        expect(r).toEqual([{ type: 'text', data: b64('<File>\n\np\nq\n</File>\n'), name: 'a.xml' }])
    })

    test('pdf: uses the injected extractor with the decoded text', async () => {
        const { deps } = makeDeps()
        expect(await postChatFile(deps, { name: 'a.pdf', data: enc('PDF') })).toEqual([{ type: 'text', data: b64('<File>\n\ngot:PDF\n</File>\n'), name: 'a.pdf' }])
    })

    test('색인 쌓기를 기다리지 않는다: addText 가 끝나지 않아도 끝나고, 순서는 addText 다음 similaritySearch', async () => {
        const { deps, log } = makeDeps({
            createFileIndex: () => ({
                addText: () => { log.push('add'); return new Promise<void>(() => {}) },
                similaritySearch: async (q) => { log.push(`search:${q}`); return [] },
            }),
        })
        const r = await postChatFile(deps, { name: 'a.txt', data: enc('x') })
        expect(r).toEqual([{ type: 'text', data: b64('<File>\n\n</File>\n'), name: 'a.txt' }])
        expect(log).toEqual(['add', 'search:'])
    })

    test('색인 쌓기가 거부되면 logger.error 로 남기고 결과는 정상이다', async () => {
        const boom = new Error('boom')
        const { deps, errors } = makeDeps({
            createFileIndex: () => ({
                addText: async () => { throw boom },
                similaritySearch: async () => ['k'],
            }),
        })
        const r = await postChatFile(deps, { name: 'a.txt', data: enc('x') })
        expect(r).toEqual([{ type: 'text', data: b64('<File>\n\nk\n</File>\n'), name: 'a.txt' }])
        await new Promise((res) => setTimeout(res, 0))
        expect(errors).toEqual([boom])
    })

    test('색인 만드는 자리: xml 은 해석 전에, txt 는 후보를 만든 뒤', async () => {
        const order: string[] = []
        const mk = () => makeDeps({
            createFileIndex: () => { order.push('index'); return { addText: async () => {}, similaritySearch: async () => [] } },
            extractXmlNodeTexts: () => { order.push('xml'); return [] },
        }).deps
        await postChatFile(mk(), { name: 'a.xml', data: enc('') })
        await postChatFile(mk(), { name: 'a.txt', data: enc('') })
        expect(order).toEqual(['index', 'xml', 'index'])
    })

    test('image/audio/video go to postInlayAsset; null results are skipped (continue)', async () => {
        const { deps } = makeDeps({
            selectMultipleFile: async () => ['a.png', 'b.mp3', 'nope.mpeg', 'c.avi'].map((name) => ({ name, data: enc('') })),
        })
        expect(await postChatFile(deps, '')).toEqual([
            { type: 'asset', data: 'id-a.png' }, { type: 'asset', data: 'id-b.mp3' }, { type: 'asset', data: 'id-c.avi' },
        ])
    })

    test('unknown extensions are ignored; extension match is case-sensitive', async () => {
        const { deps, log } = makeDeps()
        expect(await postChatFile(deps, { name: 'a.PNG', data: enc('') })).toEqual([])
        expect(await postChatFile(deps, { name: 'a.mkv', data: enc('') })).toEqual([])
        expect(log).toEqual([])
    })

    test('po: translates each entry through sendChat and saves the po text', async () => {
        const { deps, log, chat, downloads } = makeDeps()
        const po = ['# head', '#. Speaker = Bob', 'msgid "Hello"', 'msgstr ""', '', ''].join('\n')
        const r = await postChatFile(deps, { name: 'a.po', data: enc(po) })
        expect(r).toEqual([{ type: 'void' }])
        expect(chat.message[0]).toEqual({ role: 'user', data: 'Speaker: Bob\nHello' })
        expect(log).toEqual(['reset', 'send'])
        // 원본 16-109: 줄마다 result 에 쌓는다.
        // '# head' → "# head\n", 'Speaker' 줄은 건너뜀(continue), 'msgid "Hello"' → 그 줄, 'msgstr ""' 는 msgId 가 있어 건너뜀(parseMode 2),
        // 첫 '' → msgstr 블록, 둘째 '' → msgId 가 비어서 '\n'
        expect(downloads).toEqual([['translated.po', '# head\nmsgid "Hello"\nmsgstr ""\n"a \\"b\\""\n"c"\n\n\n']])
    })

    test('po: the "#. Note =" line keeps the original quirk (it replaces "#. Notes =", so the prefix stays)', async () => {
        const { deps, chat } = makeDeps()
        await postChatFile(deps, { name: 'a.po', data: enc('#. Note = hi\nmsgid "x"\nmsgstr ""\n\n') })
        expect(chat.message[0].data).toBe('Note: #. Note = hi\nx')
    })

    test('po: multi-line msgid is joined (parseMode 1)', async () => {
        const { deps, chat } = makeDeps()
        await postChatFile(deps, { name: 'a.po', data: enc('msgid ""\n"ab\\"c"\n"d"\nmsgstr ""\n\n') })
        expect(chat.message[0].data).toBe('ab"cd')
    })
})

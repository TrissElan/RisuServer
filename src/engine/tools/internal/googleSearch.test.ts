import { describe, expect, test } from 'vitest'
import { GoogleSearchClient } from './googleSearch'
import { jsonResponse, makeHttp, makeStore, makeUserDialog } from '../tools.testkit'

// 기대값은 원본 reference/src/ts/process/mcp/googlesearchclient.ts:49-282 를 따라가 손으로 구했다.
const KEY = 'google-search-credentials/credentials/google-search-creds'
const BASE = 'https://customsearch.googleapis.com/customsearch/v1'

function setup(handler: Parameters<typeof makeHttp>[0], answers: string[] = []) {
    const { http, calls } = makeHttp(handler)
    const store = makeStore()
    const userDialog = makeUserDialog(answers)
    const client = new GoogleSearchClient({ http, userDialog, store })
    return { client, calls, store, userDialog }
}

async function ready(handler: Parameters<typeof makeHttp>[0]) {
    const s = setup(handler, ['  K  ', '  C  '])
    await s.client.checkHandshake()
    return s
}

describe('GoogleSearchClient credentials', () => {
    test('asks for both values, trims, stores them and does not ask again', async () => {
        const s = setup(() => jsonResponse({}), ['  K  ', ' C '])
        await s.client.checkHandshake()
        expect(s.userDialog.inputs.map((i) => i.msg)).toEqual([
            'Please enter your Google Custom Search API Key:',
            'Please enter your Google Custom Search Engine ID:',
        ])
        expect(JSON.parse(new TextDecoder().decode(s.store.map.get(KEY)!))).toEqual({ apiKey: 'K', searchEngineId: 'C' })
        await s.client.checkHandshake()
        expect(s.userDialog.inputs.length).toBe(2)
    })

    test('uses stored credentials without asking', async () => {
        const s = setup(() => jsonResponse({ items: [{ link: 'l' }] }))
        s.store.map.set(KEY, new TextEncoder().encode(JSON.stringify({ apiKey: 'SK', searchEngineId: 'SC' })))
        await s.client.checkHandshake()
        expect(s.userDialog.inputs).toEqual([])
        await s.client.callTool('google_search', { query: 'q' })
        expect(s.calls[0].url).toBe(`${BASE}?key=SK&cx=SC&q=q&num=10&start=1&safe=active`)
    })

    test('blank api key or engine id is an error', async () => {
        await expect(setup(() => jsonResponse({}), ['  ']).client.checkHandshake()).rejects.toThrow('Google Custom Search API Key is required')
        await expect(setup(() => jsonResponse({}), ['K', '']).client.checkHandshake()).rejects.toThrow('Google Custom Search Engine ID is required')
    })

    test('destroy clears the credentials so the next call asks for configuration', async () => {
        const s = await ready(() => jsonResponse({}))
        s.client.destroy()
        const r = await s.client.callTool('google_search', { query: 'q' })
        expect(r).toEqual([{ type: 'text', text: 'Google Custom Search API key and Search Engine ID must be configured.' }])
    })
})

describe('GoogleSearchClient tools', () => {
    test('server info and tool list', async () => {
        const s = setup(() => jsonResponse({}))
        expect(s.client.url).toBe('internal:googlesearch')
        expect(s.client.serverInfo.serverInfo).toEqual({ name: 'Google Search Client', version: '1.0.0' })
        const tools = await s.client.getToolList()
        expect(tools.map((t) => t.name)).toEqual(['google_search', 'google_search_images'])
        expect(Object.keys(tools[0].inputSchema.properties)).toEqual(['query', 'num', 'start', 'dateRestrict', 'siteSearch', 'fileType', 'language', 'safe'])
        expect(Object.keys(tools[1].inputSchema.properties)).toEqual(['query', 'num', 'start', 'imageSize', 'imageType', 'imageColorType', 'safe'])
    })

    test('web search builds the url in the original order and shapes the result', async () => {
        const s = await ready(() => jsonResponse({
            searchInformation: { totalResults: '12', searchTime: 0.1 },
            items: [
                { title: 'T1', link: 'L1', snippet: 'S1', displayLink: 'D1' },
                { link: 'L2' },
            ],
        }))
        const r = await s.client.callTool('google_search', {
            query: '  hello world ', num: 5, start: 3, dateRestrict: 'd1', siteSearch: 'x.com', fileType: 'pdf', language: 'ko', safe: 'off',
        })
        expect(s.calls[0].url).toBe(`${BASE}?key=K&cx=C&q=hello+world&num=5&start=3&safe=off&dateRestrict=d1&siteSearch=x.com&fileType=pdf&hl=ko`)
        expect(s.calls[0].args).toEqual({ method: 'GET', headers: { Accept: 'application/json' } })
        const summary = {
            query: '  hello world ',
            totalResults: '12',
            searchTime: 0.1,
            resultsCount: 2,
            results: [
                { position: 3, title: 'T1', link: 'L1', snippet: 'S1', displayLink: 'D1' },
                { position: 4, title: 'No title', link: 'L2', snippet: 'No snippet available' },
            ],
        }
        expect(r).toEqual([{ type: 'text', text: JSON.stringify(summary, null, 2) }])
    })

    test('web search without searchInformation says unknown', async () => {
        const s = await ready(() => jsonResponse({ items: [{ link: 'L' }] }))
        const r = await s.client.callTool('google_search', { query: 'q' })
        const parsed = JSON.parse((r[0] as { text: string }).text)
        expect(parsed.totalResults).toBe('unknown')
        expect(parsed.searchTime).toBe('unknown')
    })

    test('web search messages', async () => {
        const s = await ready(() => jsonResponse({ items: [] }))
        expect(await s.client.callTool('google_search', { query: '   ' })).toEqual([{ type: 'text', text: 'Search query cannot be empty.' }])
        expect(await s.client.callTool('google_search', { query: 'zz' })).toEqual([{ type: 'text', text: 'No search results found for query: "zz"' }])
        const bad = await ready(() => new Response('denied', { status: 403 }))
        expect(await bad.client.callTool('google_search', { query: 'q' })).toEqual([{ type: 'text', text: 'Search API error (403): denied' }])
        const down = await ready(() => { throw new Error('offline') })
        expect(await down.client.callTool('google_search', { query: 'q' })).toEqual([{ type: 'text', text: 'Search failed: offline' }])
    })

    test('image search', async () => {
        const s = await ready(() => jsonResponse({
            searchInformation: { totalResults: '3', searchTime: 0.2 },
            items: [{ title: 'I', link: 'L', displayLink: 'D', snippet: 'S', image: { thumbnailLink: 'TH', contextLink: 'CX', width: 10, height: 20, byteSize: 30 } }],
        }))
        const r = await s.client.callTool('google_search_images', { query: 'cat', imageSize: 'large', imageType: 'photo', imageColorType: 'color' })
        expect(s.calls[0].url).toBe(`${BASE}?key=K&cx=C&q=cat&num=10&start=1&searchType=image&safe=active&imgSize=large&imgType=photo&imgColorType=color`)
        const summary = {
            query: 'cat', totalResults: '3', searchTime: 0.2, resultsCount: 1,
            results: [{ position: 1, title: 'I', link: 'L', displayLink: 'D', thumbnail: 'TH', contextLink: 'CX', width: 10, height: 20, size: 30, snippet: 'S' }],
        }
        expect(r).toEqual([{ type: 'text', text: JSON.stringify(summary, null, 2) }])
    })

    test('image search messages', async () => {
        const s = await ready(() => jsonResponse({}))
        expect(await s.client.callTool('google_search_images', { query: '' })).toEqual([{ type: 'text', text: 'Search query cannot be empty.' }])
        expect(await s.client.callTool('google_search_images', { query: 'zz' })).toEqual([{ type: 'text', text: 'No image results found for query: "zz"' }])
        const bad = await ready(() => new Response('nope', { status: 500 }))
        expect(await bad.client.callTool('google_search_images', { query: 'q' })).toEqual([{ type: 'text', text: 'Image search API error (500): nope' }])
        const down = await ready(() => { throw new Error('offline') })
        expect(await down.client.callTool('google_search_images', { query: 'q' })).toEqual([{ type: 'text', text: 'Image search failed: offline' }])
    })

    test('unknown tool', async () => {
        const s = await ready(() => jsonResponse({}))
        expect(await s.client.callTool('zzz', {})).toEqual([{ type: 'text', text: 'Unknown tool: zzz' }])
    })
})

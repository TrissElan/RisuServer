import { describe, expect, test } from 'vitest'
import { GraphMemClient, type GraphMemEmbedder } from './graphMem'

// 기대값은 원본 reference/src/ts/process/mcp/graphmem.ts:69-165 와
// 채팅 변수 읽기(reference/src/ts/parser/chatVar.svelte.ts:6-26, 변수가 없으면 문자열 'null')를 따라가 손으로 구했다.
function setup(initial: Record<string, string> = {}, search: Record<string, string[]> = {}) {
    const vars: Record<string, string> = { ...initial }
    const embedded: string[][] = []
    const searched: string[] = []
    let embedders = 0
    const client = new GraphMemClient({
        chatVars: {
            getChatVar: (k) => (k in vars ? vars[k] : 'null'),
            setChatVar: (k, v) => { vars[k] = v; return true },
        },
        createEmbedder: (): GraphMemEmbedder => {
            embedders += 1
            return {
                embedDocuments: async (texts) => { embedded.push(texts) },
                similaritySearch: async (q) => { searched.push(q); return search[q] ?? [] },
            }
        },
    })
    return { client, vars, embedded, searched, embedderCount: () => embedders }
}

const graph = [
    { name: 'A', summary: 'sa', connections: ['B'] },
    { name: 'B', summary: 'sb', connections: [] },
]

describe('GraphMemClient', () => {
    test('server info and tools', async () => {
        const { client } = setup()
        expect(client.url).toBe('internal:graphmem')
        expect(client.serverInfo.serverInfo).toEqual({ name: 'GraphMem', version: '1.0.0' })
        expect(client.serverInfo.instructions).toBe('Memory management using graph database.')
        const tools = await client.getToolList()
        expect(tools.map((t) => t.name)).toEqual(['writeMemory', 'readMemory'])
        expect(tools[0].inputSchema.required).toEqual(['name', 'summary'])
        expect(tools[1].inputSchema.required).toEqual(['query'])
    })

    test('writeMemory appends to the graph stored in the chat variable', async () => {
        const { client, vars } = setup({ graphmem_graph: '[]' })
        const r = await client.callTool('writeMemory', { name: 'A', summary: 'sa', connections: ['B'] })
        expect(r).toEqual([{ type: 'text', text: 'Memory entry "A" written successfully.' }])
        await client.callTool('writeMemory', { name: 'B', summary: 'sb' })
        expect(JSON.parse(vars.graphmem_graph)).toEqual(graph)
    })

    test('writeMemory fails like the original when the variable is not set yet (JSON.parse("null") is null)', async () => {
        const { client, vars } = setup()
        const r = await client.callTool('writeMemory', { name: 'A', summary: 'sa' })
        expect(r).toEqual([{ type: 'text', text: "Error: Cannot read properties of null (reading 'push')" }])
        expect(vars.graphmem_graph).toBeUndefined()
    })

    test('writeMemory starts a new graph when the variable is not JSON', async () => {
        const { client, vars } = setup({ graphmem_graph: 'not json' })
        await client.callTool('writeMemory', { name: 'A', summary: 'sa' })
        expect(JSON.parse(vars.graphmem_graph)).toEqual([{ name: 'A', summary: 'sa', connections: [] }])
    })

    test('readMemory checks the query first', async () => {
        const { client } = setup({ graphmem_graph: JSON.stringify(graph) })
        const expected = [{ type: 'text', text: 'Query must be a non-empty array of strings.' }]
        expect(await client.callTool('readMemory', { query: [] })).toEqual(expected)
        expect(await client.callTool('readMemory', { query: 'A' })).toEqual(expected)
    })

    test('readMemory with an empty or missing graph', async () => {
        const expected = [{ type: 'text', text: 'No memory entries found in the graph database.' }]
        expect(await setup({ graphmem_graph: '[]' }).client.callTool('readMemory', { query: ['q'] })).toEqual(expected)
        expect(await setup().client.callTool('readMemory', { query: ['q'] })).toEqual(expected)
        expect(await setup({ graphmem_graph: 'x' }).client.callTool('readMemory', { query: ['q'] })).toEqual(expected)
    })

    test('readMemory follows connections up to search_depth (default 2)', async () => {
        const { client, embedded, searched, embedderCount } = setup(
            { graphmem_graph: JSON.stringify(graph) },
            { q: ['A'], B: ['B', 'A'] },
        )
        const r = await client.callTool('readMemory', { query: ['q'] })
        // depth0: q -> A (connections B) / depth1: B -> B, A(A 는 이미 있어 제외)
        const expected = [{ queryTerm: 'q', entries: graph }]
        expect(r).toEqual([{ type: 'text', text: JSON.stringify(expected, null, 2) }])
        expect(embedded).toEqual([['A', 'B']])
        expect(searched).toEqual(['q', 'B'])
        expect(embedderCount()).toBe(1)
    })

    test('readMemory with search_depth 1 stops after the first level', async () => {
        const { client, searched } = setup(
            { graphmem_graph: JSON.stringify(graph) },
            { q: ['A'], B: ['B'] },
        )
        const r = await client.callTool('readMemory', { query: ['q'], search_depth: 1 })
        expect(r).toEqual([{ type: 'text', text: JSON.stringify([{ queryTerm: 'q', entries: [graph[0]] }], null, 2) }])
        expect(searched).toEqual(['q'])
    })

    test('readMemory returns empty entries when the search finds nothing (the original never adds vectors)', async () => {
        const { client } = setup({ graphmem_graph: JSON.stringify(graph) })
        const r = await client.callTool('readMemory', { query: ['q1', 'q2'] })
        expect(r).toEqual([{ type: 'text', text: JSON.stringify([{ queryTerm: 'q1', entries: [] }, { queryTerm: 'q2', entries: [] }], null, 2) }])
    })

    test('unknown tool and thrown errors', async () => {
        const { client } = setup()
        expect(await client.callTool('zzz', {})).toEqual([{ type: 'text', text: 'Unknown tool: zzz' }])
    })
})

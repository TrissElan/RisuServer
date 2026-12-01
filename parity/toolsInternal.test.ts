// 내부 도구 묶음(internal:aiaccess, internal:dice, internal:googlesearch, internal:graphmem) 교차 확인.
// 원본 reference/src/ts/process/mcp/{aiaccess,dice,googlesearchclient,graphmem}.ts 를 mcp.ts 로 실제 실행해 이 프로젝트와 비교한다.
// 난수는 양쪽에 같은 수열, 네트워크는 같은 가짜 응답(llmProvidersNet.ts), AI 요청·임베딩은 같은 가짜 함수를 준다.
import { describe, expect, it } from 'vitest'
import { expectToolsParity } from './helpers/toolsScenario'
import type { ToolsScenario } from './helpers/toolsScenario'
import { mcpModule, modA, toolsDb } from './fixtures/tools'
import { jsonRes, networkFailureRes, textRes } from './helpers/llmProvidersNet'
import type { Responder } from './helpers/llmProvidersNet'
import { embeddingServer, header, json, many } from './helpers/toolsServer'

const withMcp = (...urls: string[]): Record<string, any> => {
  const mods = urls.map((u, i) => mcpModule(`mod-mcp${i}`, u))
  return toolsDb({ modules: [modA(), ...mods], enabledModules: ['mod-a', ...mods.map((m) => m.id)] })
}
const call = (name: string, args: any) => ({ kind: 'call' as const, name, args })
const textOf = (r: any): string => (r.ok as any[]).map((c) => c.text).join('\n')
const last = (o: { results: any[] }): any => o.results[o.results.length - 1]

describe('internal:dice', () => {
  const dice = (notation: any, random: number[] = [0.1, 0.5, 0.99, 0.3, 0.75]) =>
    ({ db: withMcp('internal:dice'), random, steps: [call('rollDice', { notation })] }) satisfies ToolsScenario
  const notations = ['2d6+3', 'd20', '3d4-1', '1d1+0', 'abc', '2d6+1d8', '2d6 + 1d4-2', '0d6', 'd0', '10d1', '', '4d6+0', '2d10-10', 'xx 5d3+2 yy']
  for (const n of notations) {
    it(`rollDice ${JSON.stringify(n)}`, async () => {
      const o = await expectToolsParity(dice(n), (o) => expect(textOf(o.results[0])).toMatch(/^Rolled /))
      void o
    })
  }
  it('rollDice 의 notation 이 없다', async () => {
    await expectToolsParity({ db: withMcp('internal:dice'), steps: [call('rollDice', {})] }, (o) => expect(textOf(o.results[0])).toMatch(/Rolled undefined: 0/))
  })
  it('rollDice 의 notation 이 숫자다', async () => {
    await expectToolsParity({ db: withMcp('internal:dice'), steps: [call('rollDice', { notation: 5 })] })
  })
  it('rollDice 인자가 없다(원본은 던진다)', async () => {
    await expectToolsParity({ db: withMcp('internal:dice'), steps: [call('rollDice', undefined)] }, (o) => expect(o.results[0]).toHaveProperty('thrown'))
  })
  it('난수 수열이 같은 순서로 쓰인다(여러 번 부름)', async () => {
    await expectToolsParity({ db: withMcp('internal:dice'), random: [0, 0.34, 0.67, 0.999], steps: [call('rollDice', { notation: '3d6' }), call('rollDice', { notation: '2d20+5' })] }, (o) => {
      expect(textOf(o.results[0])).toContain('3d6: [1, 3, 5]')
    })
  })
  it('목록과 서버 정보', async () => {
    await expectToolsParity({ db: withMcp('internal:dice'), steps: [{ kind: 'list' }, { kind: 'meta' }] })
  })
})

describe('internal:aiaccess', () => {
  const ok = (result: string) => () => ({ type: 'success' as const, result })
  const base = (args: any, llm = ok('hello')): ToolsScenario => ({ db: withMcp('internal:aiaccess'), llm, steps: [call('runLLM', args)] })
  const msgs = [{ role: 'system', content: 'be nice' }, { role: 'user', content: 'hi' }]

  it('normal 모델은 model 모드로 부른다', async () => {
    await expectToolsParity(base({ model: 'normal', messages: msgs }), (o) => {
      expect(o.llmCalls).toHaveLength(1)
      expect(o.llmCalls[0].model).toBe('model')
      expect(JSON.parse(textOf(o.results[0]))).toEqual({ success: true, message: 'hello' })
    })
  })
  it('lite 모델은 otherAx 모드로 부른다', async () => {
    await expectToolsParity(base({ model: 'lite', messages: msgs }), (o) => expect(o.llmCalls[0].model).toBe('otherAx'))
  })
  it('알 수 없는 model 값도 model 모드다', async () => {
    await expectToolsParity(base({ model: 'huge', messages: msgs }), (o) => expect(o.llmCalls[0].model).toBe('model'))
  })
  it('메시지에 여분 필드가 있으면 role, content 만 넘긴다', async () => {
    await expectToolsParity(base({ model: 'normal', messages: [{ role: 'user', content: 'x', extra: 1 }, { role: 'assistant' }] }), (o) => expect(o.llmCalls[0].formated).toEqual([{ role: 'user', content: 'x' }, { role: 'assistant' }]))
  })
  it('AI 요청이 실패하면 success 가 false 다', async () => {
    await expectToolsParity(base({ model: 'normal', messages: msgs }, () => ({ type: 'fail', result: 'boom' })), (o) => expect(JSON.parse(textOf(o.results[0]))).toEqual({ success: false, message: 'boom' }))
  })
  it('빈 메시지 배열도 부른다', async () => {
    await expectToolsParity(base({ model: 'normal', messages: [] }), (o) => expect(o.llmCalls).toHaveLength(1))
  })
  for (const [label, args] of [
    ['model 이 없다', { messages: msgs }],
    ['messages 가 없다', { model: 'normal' }],
    ['messages 가 배열이 아니다', { model: 'normal', messages: 'x' }],
    ['model 이 빈 문자열', { model: '', messages: msgs }],
    ['빈 인자', {}],
  ] as [string, any][]) {
    it(`잘못된 인자: ${label}`, async () => {
      await expectToolsParity(base(args), (o) => {
        expect(textOf(o.results[0])).toMatch(/Invalid arguments for runLLM/)
        expect(o.llmCalls).toHaveLength(0)
      })
    })
  }
  it('인자가 없다(원본은 구조 분해에서 던진다)', async () => {
    await expectToolsParity(base(undefined), (o) => expect(o.results[0]).toHaveProperty('thrown'))
  })
  it('AI 요청이 던지면 그대로 던진다', async () => {
    await expectToolsParity({ db: withMcp('internal:aiaccess'), llm: () => { throw new Error('llm down') }, steps: [call('runLLM', { model: 'normal', messages: msgs })] }, (o) => expect(o.results[0]).toEqual({ thrown: 'Error: llm down' }))
  })
  it('목록과 서버 정보', async () => {
    await expectToolsParity({ db: withMcp('internal:aiaccess'), steps: [{ kind: 'list' }, { kind: 'meta' }] })
  })
})

describe('internal:googlesearch', () => {
  const web = { items: [{ title: 'T1', link: 'https://a', snippet: 'S1', displayLink: 'a' }, { link: 'https://b' }], searchInformation: { totalResults: '99', searchTime: 0.12 } }
  const img = { items: [{ title: 'I1', link: 'https://i/1.png', displayLink: 'i', image: { thumbnailLink: 'https://t', contextLink: 'https://c', width: 10, height: 20, byteSize: 300 } }, { link: 'https://i/2.png' }] }
  const gs = (steps: any[], responders: Responder[] = [], answers: string[] = [' KEY ', ' CX '], extra: Partial<ToolsScenario> = {}): ToolsScenario => ({
    db: withMcp('internal:googlesearch'),
    answers,
    responders,
    steps,
    ...extra,
  })

  it('처음 연결할 때 키와 검색 엔진 id 를 묻고 앞뒤 공백을 지운다', async () => {
    await expectToolsParity(gs([{ kind: 'list' }]), (o) => {
      expect(o.alerts.map((a) => a.type)).toEqual(['input', 'input'])
      expect((o.results[0] as any).ok).toHaveLength(2)
    })
  })
  it('연결을 다시 만들면 저장된 키를 읽고 묻지 않는다', async () => {
    await expectToolsParity(gs([{ kind: 'list' }, { kind: 'reconnect' }, { kind: 'list' }, { kind: 'call', name: 'google_search', args: { query: 'q' } }], [jsonRes(web)]), (o) => {
      expect(o.alerts.filter((a) => a.type === 'input')).toHaveLength(2)
      expect(o.requests[0].url).toContain('key=KEY&cx=CX')
    })
  })
  it('키가 비어 있으면 던진다', async () => {
    await expectToolsParity(gs([{ kind: 'list' }], [], ['   ']), (o) => expect(o.results[0]).toEqual({ thrown: 'Error: Google Custom Search API Key is required' }))
  })
  it('검색 엔진 id 가 비어 있으면 던진다', async () => {
    await expectToolsParity(gs([{ kind: 'list' }], [], ['K', '']), (o) => expect(o.results[0]).toEqual({ thrown: 'Error: Google Custom Search Engine ID is required' }))
  })
  it('목록과 서버 정보', async () => {
    await expectToolsParity(gs([{ kind: 'list' }, { kind: 'meta' }]))
  })

  const search = (args: any, responders: Responder[], extra: Partial<ToolsScenario> = {}) => gs([{ kind: 'call', name: 'google_search', args }], responders, [' KEY ', ' CX '], extra)
  it('웹 검색 기본', async () => {
    await expectToolsParity(search({ query: ' cats ' }, [jsonRes(web)]), (o) => {
      const r = JSON.parse(textOf(o.results[0]))
      expect(r.resultsCount).toBe(2)
      expect(o.requests).toHaveLength(1)
    })
  })
  it('웹 검색 모든 매개변수', async () => {
    await expectToolsParity(search({ query: 'dogs', num: 3, start: 11, dateRestrict: 'w1', siteSearch: 'reddit.com', fileType: 'pdf', language: 'ko', safe: 'off' }, [jsonRes(web)]), (o) => {
      expect(o.requests[0].url).toContain('hl=ko')
      expect(JSON.parse(textOf(o.results[0])).results[0].position).toBe(11)
    })
  })
  it('웹 검색 결과가 없다', async () => {
    await expectToolsParity(search({ query: 'zzz' }, [jsonRes({})]), (o) => expect(textOf(o.results[0])).toMatch(/No search results found/))
  })
  it('웹 검색 결과 목록이 비어 있다', async () => {
    await expectToolsParity(search({ query: 'zzz' }, [jsonRes({ items: [] })]), (o) => expect(textOf(o.results[0])).toMatch(/No search results found/))
  })
  it('웹 검색 서버 오류', async () => {
    await expectToolsParity(search({ query: 'q' }, [textRes('quota', 429)]), (o) => expect(textOf(o.results[0])).toBe('Search API error (429): quota'))
  })
  it('웹 검색 응답이 JSON 이 아니다', async () => {
    await expectToolsParity(search({ query: 'q' }, [textRes('<html>', 200)]), (o) => expect(textOf(o.results[0])).toMatch(/^Search failed: /))
  })
  it('웹 검색 요청이 던진다', async () => {
    await expectToolsParity(search({ query: 'q' }, [networkFailureRes()]), (o) => expect(textOf(o.results[0])).toBe('Search failed: Failed to fetch'))
  })
  it('웹 검색 빈 질의', async () => {
    await expectToolsParity(search({ query: '   ' }, []), (o) => {
      expect(textOf(o.results[0])).toBe('Search query cannot be empty.')
      expect(o.requests).toHaveLength(0)
    })
  })
  it('웹 검색 질의가 없다', async () => {
    await expectToolsParity(search({}, []), (o) => expect(textOf(o.results[0])).toBe('Search query cannot be empty.'))
  })
  it('웹 검색 인자가 없다(원본은 구조 분해에서 던진다)', async () => {
    await expectToolsParity(search(undefined, []), (o) => expect(textOf(o.results[0])).toMatch(/^Error: /))
  })
  it('웹 검색 num 이 문자열', async () => {
    await expectToolsParity(search({ query: 'q', num: '5', start: '3' }, [jsonRes(web)]))
  })

  const image = (args: any, responders: Responder[]) => gs([{ kind: 'call', name: 'google_search_images', args }], responders)
  it('이미지 검색 기본', async () => {
    await expectToolsParity(image({ query: 'cats' }, [jsonRes(img)]), (o) => {
      expect(o.requests[0].url).toContain('searchType=image')
      expect(JSON.parse(textOf(o.results[0])).results[0].thumbnail).toBe('https://t')
    })
  })
  it('이미지 검색 모든 매개변수', async () => {
    await expectToolsParity(image({ query: 'cats', num: 2, start: 5, imageSize: 'large', imageType: 'photo', imageColorType: 'gray', safe: 'off' }, [jsonRes(img)]), (o) => expect(o.requests[0].url).toContain('imgSize=large&imgType=photo&imgColorType=gray'))
  })
  it('이미지 검색 결과가 없다', async () => {
    await expectToolsParity(image({ query: 'zzz' }, [jsonRes({ items: [] })]), (o) => expect(textOf(o.results[0])).toMatch(/No image results found/))
  })
  it('이미지 검색 서버 오류', async () => {
    await expectToolsParity(image({ query: 'q' }, [textRes('denied', 403)]), (o) => expect(textOf(o.results[0])).toBe('Image search API error (403): denied'))
  })
  it('이미지 검색 요청이 던진다', async () => {
    await expectToolsParity(image({ query: 'q' }, [() => { throw new Error('offline') }]), (o) => expect(textOf(o.results[0])).toBe('Image search failed: offline'))
  })
  it('이미지 검색 빈 질의', async () => {
    await expectToolsParity(image({ query: '' }, []), (o) => expect(textOf(o.results[0])).toBe('Search query cannot be empty.'))
  })
  it('두 검색을 이어서 부른다', async () => {
    await expectToolsParity(gs([{ kind: 'call', name: 'google_search', args: { query: 'a' } }, { kind: 'call', name: 'google_search_images', args: { query: 'b' } }, { kind: 'call', name: 'google_nope', args: {} }], [jsonRes(web), jsonRes(img)]), (o) => {
      expect(o.requests).toHaveLength(2)
      expect(textOf(last(o))).toMatch(/not found on any MCP/)
    })
  })
})

describe('internal:graphmem', () => {
  // 원본은 채팅 변수 graphmem_graph 가 없으면 JSON.parse('null') 이 null 이라 첫 writeMemory 가 오류가 된다(graphmem.ts:93-97,106). 아래 사례는 '[]' 로 시작한다.
  const emptyGraphDb = () => {
    const db = withMcp('internal:graphmem')
    db.characters[0].chats[0].scriptstate = { $graphmem_graph: '[]' }
    return db
  }
  const gm = (steps: any[], extra: Partial<ToolsScenario> = {}): ToolsScenario => ({ db: emptyGraphDb(), steps, ...extra })
  const write = (name: string, summary: string, connections?: string[]) => call('writeMemory', { name, summary, ...(connections ? { connections } : {}) })
  const read = (query: any, search_depth?: any) => call('readMemory', { query, ...(search_depth !== undefined ? { search_depth } : {}) })
  const near: ToolsScenario['similar'] = (q) => ({ A: ['A', 'Zed'], B: ['B', 'A'], C: ['C'], Zed: [] } as Record<string, string[]>)[q] ?? []

  it('writeMemory 가 채팅 변수에 쌓고 DB 가 바뀐다', async () => {
    await expectToolsParity(gm([write('A', 'sA', ['B']), write('B', 'sB')]), (o, start) => {
      expect(textOf(o.results[0])).toBe('Memory entry "A" written successfully.')
      expect(JSON.stringify(o.db)).not.toBe(JSON.stringify(start))
    })
  })
  it('채팅 변수가 처음 비어 있으면(원본 quirk) 첫 writeMemory 가 오류가 된다', async () => {
    await expectToolsParity({ db: withMcp('internal:graphmem'), steps: [write('A', 's'), read(['A'])] }, (o) => {
      expect(textOf(o.results[0])).toBe("Error: Cannot read properties of null (reading 'push')")
      expect(textOf(o.results[1])).toBe('No memory entries found in the graph database.')
    })
  })
  it('빈 그래프를 읽는다', async () => {
    await expectToolsParity(gm([read(['A'])]), (o) => expect(textOf(o.results[0])).toBe('No memory entries found in the graph database.'))
  })
  it('질의가 비어 있거나 배열이 아니다', async () => {
    await expectToolsParity(gm([write('A', 's'), read([]), read('A'), call('readMemory', {})]), (o) => expect(textOf(o.results[1])).toBe('Query must be a non-empty array of strings.'))
  })
  it('읽기: 기본 깊이 2, 연결을 따라간다', async () => {
    await expectToolsParity(gm([write('A', 'sA', ['B']), write('B', 'sB', ['C']), write('C', 'sC'), read(['A'])], { similar: near }), (o) => {
      expect(o.embedCalls[0]).toEqual(['embedDocuments', ['A', 'B', 'C']])
      expect(JSON.parse(textOf(last(o)))[0].entries.map((e: any) => e.name)).toEqual(['A', 'B'])
    })
  })
  it('읽기: 깊이 1, 3', async () => {
    await expectToolsParity(gm([write('A', 'sA', ['B']), write('B', 'sB', ['C']), write('C', 'sC'), read(['A'], 1), read(['A'], 3), read(['A'], 0)], { similar: near }))
  })
  it('읽기: 여러 질의어, 그래프에 없는 이름은 버린다', async () => {
    await expectToolsParity(gm([write('A', 'sA', ['B']), write('B', 'sB'), read(['A', 'B', 'nothing'])], { similar: near }), (o) => expect(JSON.parse(textOf(last(o)))).toHaveLength(3))
  })
  it('읽기: 같은 이름이 두 번 쓰여 있다', async () => {
    await expectToolsParity(gm([write('A', 'one'), write('A', 'two'), read(['A'])], { similar: near }))
  })
  it('읽기: search_depth 가 문자열', async () => {
    await expectToolsParity(gm([write('A', 'sA'), read(['A'], '2')], { similar: near }))
  })
  it('읽기: 유사도 검색이 없는 결과만 준다', async () => {
    await expectToolsParity(gm([write('A', 'sA'), read(['A'])]))
  })
  it('저장된 그래프가 JSON 이 아니면 새로 시작한다', async () => {
    const db = withMcp('internal:graphmem')
    db.characters[0].chats[0].scriptstate = { $graphmem_graph: 'garbage' }
    await expectToolsParity({ db, steps: [write('A', 's'), read(['A'])], similar: near })
  })
  it('저장된 그래프가 배열이 아니면 쓰기가 오류가 된다', async () => {
    const db = withMcp('internal:graphmem')
    db.characters[0].chats[0].scriptstate = { $graphmem_graph: '{"a":1}' }
    await expectToolsParity({ db, steps: [write('A', 's'), read(['A'])], similar: near }, (o) => expect(textOf(o.results[0])).toMatch(/^Error: /))
  })
  it('저장된 그래프가 있는 채로 시작한다', async () => {
    const db = withMcp('internal:graphmem')
    db.characters[0].chats[0].scriptstate = { $graphmem_graph: JSON.stringify([{ name: 'A', summary: 'pre', connections: ['B'] }, { name: 'B', summary: 'preB', connections: [] }]) }
    await expectToolsParity({ db, steps: [read(['A']), write('C', 'new')], similar: near })
  })
  it('선택된 캐릭터가 없으면 쓰기가 오류가 된다', async () => {
    await expectToolsParity({ db: toolsDb({ characters: [], modules: [mcpModule('mod-g', 'internal:graphmem')], enabledModules: ['mod-g'] }), steps: [write('A', 's'), read(['A'])] }, (o) => expect(textOf(o.results[0])).toMatch(/^Error: /))
  })
  it('인자가 없다', async () => {
    await expectToolsParity(gm([call('writeMemory', undefined), call('readMemory', undefined)]), (o) => expect(textOf(o.results[0])).toMatch(/^Error: /))
  })
  it('목록과 서버 정보', async () => {
    await expectToolsParity(gm([{ kind: 'list' }, { kind: 'meta' }]))
  })

  // 진짜 HypaProcesser 를 양쪽에 꽂는다. 원본 graphmem.ts:134-155: readMemory 마다 new HypaProcesser(), embedDocuments(이름들), 검색어마다 similaritySearch.
  // 등록된 벡터가 없어도 검색어 임베딩 요청은 나가고 결과는 빈 목록이다.
  describe('진짜 임베딩 처리기', () => {
    const real = (steps: any[], settings: Record<string, any>, responders: ToolsScenario['responders'], db: Record<string, any> = emptyGraphDb()): ToolsScenario =>
      ({ db: Object.assign(db, { usePlainFetch: true }, settings), steps, realEmbedder: true, responders })
    const inputOf = (r: { body: string | null }): any => JSON.parse(r.body ?? '{}').input
    const custom = (over = {}) => ({ hypaModel: 'custom', hypaCustomSettings: { url: 'https://emb.example.test/v1', key: '', model: '', ...over } })
    it('custom(키·모델 없음): 문서 한 번, 검색어마다 한 번 요청한다', async () => {
      await expectToolsParity(real([write('A', 'sA', ['B']), write('B', 'sB'), read(['A', 'B'])], custom(), many(embeddingServer())), (o) => {
        expect(o.requests).toHaveLength(3)
        for (const r of o.requests) {
          expect(r.url).toBe('https://emb.example.test/v1/embeddings')
          expect(header(r, 'authorization')).toBeUndefined()
          expect(JSON.parse(r.body ?? '{}')).not.toHaveProperty('model')
        }
        expect(inputOf(o.requests[0])).toEqual(['A', 'B'])
        expect(JSON.parse(textOf(last(o))).map((e: any) => e.entries)).toEqual([[], []])
      })
    })
    it('custom: 설정한 주소와 모델로 요청한다', async () => {
      await expectToolsParity(real([write('A', 'sA'), read(['A'])], { hypaModel: 'custom', hypaCustomSettings: { url: 'https://emb.example.test/v1', key: 'k1', model: 'm1' } }, many(embeddingServer())), (o) => {
        expect(o.requests[0].url).toBe('https://emb.example.test/v1/embeddings')
        expect(JSON.parse(o.requests[0].body ?? '{}').model).toBe('m1')
        expect(header(o.requests[0], 'authorization')).toBe('Bearer k1')
      })
    })
    it('이름이 51개면 문서 요청을 50개씩 나눈다', async () => {
      const db = withMcp('internal:graphmem')
      db.characters[0].chats[0].scriptstate = { $graphmem_graph: JSON.stringify(Array.from({ length: 51 }, (_, i) => ({ name: `n${i}`, summary: `s${i}`, connections: [] }))) }
      await expectToolsParity(real([read(['n0'])], custom(), many(embeddingServer()), db), (o) => {
        const docs = o.requests.filter((r) => Array.isArray(inputOf(r)))
        expect(docs.map((r) => inputOf(r).length)).toEqual([50, 1])
      })
    })
    it('임베딩 서버가 500 으로 답한다', async () => {
      await expectToolsParity(real([write('A', 'sA'), read(['A'])], custom(), many(() => json({ error: 'x' }, { status: 500 }))), (o) => {
        expect(textOf(last(o))).toMatch(/^Error: /)
      })
    })
    it('서버 주소가 비었으면 요청 없이 오류', async () => {
      await expectToolsParity(real([write('A', 'sA'), read(['A'])], custom({ url: '', key: 'k', model: 'm' }), many(embeddingServer())), (o) => {
        expect(o.requests).toHaveLength(0)
        expect(textOf(last(o))).toMatch(/Custom model requires a Custom Server URL/)
      })
    })
    it('주소 끝이 /embeddings 이면 그대로, 키·모델의 앞뒤 공백은 지운다', async () => {
      await expectToolsParity(real([write('A', 'sA'), read(['A'])], custom({ url: 'https://emb.example.test/v1/embeddings', key: ' k2 ', model: ' m2 ' }), many(embeddingServer())), (o) => {
        expect(o.requests[0].url).toBe('https://emb.example.test/v1/embeddings')
        expect(header(o.requests[0], 'authorization')).toBe('Bearer k2')
        expect(JSON.parse(o.requests[0].body ?? '{}').model).toBe('m2')
      })
    })
    it('키·모델이 공백뿐이면 없는 것으로 친다', async () => {
      await expectToolsParity(real([write('A', 'sA'), read(['A'])], custom({ key: '   ', model: '   ' }), many(embeddingServer())), (o) => {
        expect(header(o.requests[0], 'authorization')).toBeUndefined()
        expect(JSON.parse(o.requests[0].body ?? '{}')).not.toHaveProperty('model')
      })
    })
  })
})

describe('묶음 안의 알 수 없는 도구 이름(mcp.ts 를 거치지 않고 클래스를 직접 부른다)', () => {
  // 원본 mcp.ts 는 목록에 있는 이름만 부르므로 이 분기는 클래스를 직접 불러야 닿는다.
  it('각 묶음이 같은 글을 돌려주거나 같은 오류를 던진다', async () => {
    const { runDirectClients } = await import('./helpers/toolsDirect')
    const r = await runDirectClients()
    expect(r.project).toEqual(r.original)
    expect(Object.keys(r.original)).toEqual(['aiaccess', 'dice', 'googlesearch', 'graphmem', 'base'])
  })
})


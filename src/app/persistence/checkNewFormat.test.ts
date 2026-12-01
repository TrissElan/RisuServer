import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { createBlankChar } from '../../domain/characterLookup'
import { defaultMainPrompt, oldMainPrompt } from '../../domain/defaultPrompts'
import { createPresetTemplate } from '../../domain/preset'
import { languageFor } from '../../shared/lang'
import { checkNewFormat } from './checkNewFormat'
import { assignIds } from './assignIds'
import { makeDatabase, makeDialog, makeFakeTime, makeIds, makeLogger, makeStore } from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/bootstrap.ts:338-510 (checkNewFormat), 657-684 (assignIds)

function run(db: Database, opts: { confirms?: boolean[], now?: number } = {}) {
    const store = makeStore<Database | null>(db)
    const { logger, errors } = makeLogger()
    const { dialog, calls } = makeDialog({ alertConfirm: opts.confirms })
    const time = makeFakeTime(opts.now ?? 1_700_000_000_000)
    const ids = makeIds('uuid')
    const language = languageFor('en')
    const promise = checkNewFormat({ db: store, presetTemplate: createPresetTemplate(), clock: time.clock, ids, dialog, logger, language })
    return { promise, store, errors, calls, language }
}

describe('checkNewFormat', () => {
    it('빠진 캐릭터 필드를 채우고 null 캐릭터를 걸러 낸다', async () => {
        const db = makeDatabase()
        db.characters = [null as any, { name: 'x' } as any]
        const r = run(db)
        await r.promise
        expect(db.characters).toHaveLength(1)
        const c = db.characters[0] as any
        expect(c).toMatchObject({
            chaId: expect.stringMatching(/^uuid-/), type: 'character', chatPage: 0, chats: [], customscript: [],
            firstMessage: '', globalLore: [], name: 'x', viewScreen: 'none', emotionImages: [],
            bias: [], characterVersion: '', creator: '', desc: '', utilityBot: false, tags: [], systemPrompt: '', scenario: '',
        })
    })

    it('그룹 캐릭터에는 캐릭터 전용 필드를 채우지 않는다', async () => {
        const db = makeDatabase()
        db.characters = [{ name: 'g', type: 'group', chaId: 'g1' } as any]
        await run(db).promise
        expect((db.characters[0] as any).bias).toBeUndefined()
        expect((db.characters[0] as any).chats).toEqual([])
    })

    it('페르소나에 없는 id 를 채운다', async () => {
        const db = makeDatabase()
        db.personas = [{ name: 'p' } as any, { name: 'q', id: 'keep' } as any]
        await run(db).promise
        expect(db.personas.map((p) => p.id)).toEqual([expect.stringMatching(/^uuid-/), 'keep'])
    })

    it('formatversion 이 없으면 5 까지 올리고 loreBookToken 은 8000 미만이면 8000 이 된다', async () => {
        const db = makeDatabase()
        expect(db.formatversion).toBeFalsy()
        await run(db).promise
        expect(db.formatversion).toBe(5)
        expect(db.loreBookToken).toBe(8000)
    })

    it('이미 5 이상이면 loreBookToken 을 건드리지 않는다', async () => {
        const db = makeDatabase()
        db.formatversion = 5
        db.loreBookToken = 100
        await run(db).promise
        expect(db.loreBookToken).toBe(100)
    })

    it('형식 2 이전의 에셋 경로는 assets/ 부터로 자른다', async () => {
        const db = makeDatabase()
        db.customBackground = 'C:\\data\\assets\\bg.png'
        db.userIcon = 'ab'
        const c = createBlankChar(makeIds('c').uuid)
        c.image = '/home/x/assets/face.png'
        c.emotionImages = [['happy', 'D:\\z\\assets\\h.png']]
        db.characters = [c]
        await run(db).promise
        expect(db.customBackground).toBe('assets/bg.png')
        expect(db.userIcon).toBe('ab')
        expect(db.characters[0].image).toBe('assets/face.png')
        expect(db.characters[0].emotionImages[0][1]).toBe('assets/h.png')
    })

    it('형식 3 미만이면 캐릭터에 sdData 를 채운다', async () => {
        const db = makeDatabase()
        db.formatversion = 2
        const c = createBlankChar(makeIds('c').uuid) as any
        c.sdData = undefined
        db.characters = [c]
        await run(db).promise
        expect(Array.isArray((db.characters[0] as any).sdData)).toBe(true)
    })

    it('옛 메인 프롬프트는 지금 기본값으로 바뀐다', async () => {
        const db = makeDatabase()
        db.mainPrompt = oldMainPrompt
        await run(db).promise
        expect(db.mainPrompt).toBe(defaultMainPrompt)
    })

    it('휴지통에 3일이 넘게 있던 캐릭터는 지운다', async () => {
        const now = 1_700_000_000_000
        const day = 1000 * 60 * 60 * 24
        const db = makeDatabase()
        const mk = (name: string, trashTime?: number) => {
            const c = createBlankChar(makeIds('c').uuid)
            c.name = name
            c.trashTime = trashTime
            return c
        }
        db.characters = [mk('old', now - 3 * day - 1), mk('edge', now - 3 * day), mk('new', now - day), mk('none')]
        await run(db, { now }).promise
        expect(db.characters.map((c) => c.name)).toEqual(['edge', 'new', 'none'])
    })

    it('characterOrder 가 없으면 만들고 캐릭터를 순서에 넣는다', async () => {
        const db = makeDatabase()
        const c = createBlankChar(makeIds('c').uuid)
        db.characters = [c]
        ;(db as any).characterOrder = undefined
        await run(db).promise
        expect(db.characterOrder).toEqual([c.chaId])
    })

    it('처리한 데이터베이스를 저장소에 다시 넣는다(같은 객체)', async () => {
        const db = makeDatabase()
        const r = run(db)
        await r.promise
        expect(r.store.get()).toBe(db)
    })

    it('모듈의 lorebook 이 배열이면 옛 형식을 고친다', async () => {
        const db = makeDatabase()
        db.modules = [{ name: 'm', id: 'm1', lorebook: [{ key: 'k', comment: '', content: 'a <user> b @@end', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }] } as any]
        await run(db).promise
        expect(db.modules[0].lorebook![0].content).toBe('a {{user}} b @@depth 0')
        expect(db.modules[0].lorebook![0].bookVersion).toBe(2)
    })

    it('모듈의 lorebook 이 배열이 아니면 알리고 묻는다: 초기화를 고르면 빈 배열', async () => {
        const db = makeDatabase()
        db.modules = [{ name: 'broken', id: 'm1', lorebook: { a: 1 } } as any]
        const r = run(db, { confirms: [false, true] })
        await r.promise
        expect(db.modules[0].lorebook).toEqual([])
        const names = r.calls.map((c) => c.name)
        expect(names).toEqual(['alertError', 'waitAlert', 'alertConfirm', 'alertConfirm'])
        expect(r.calls[0].args).toEqual([r.language.bootstrap.dataCorruptionDetected('broken', 'object')])
        expect(r.calls[2].args).toEqual([r.language.bootstrap.reportErrorQuestion])
        expect(r.calls[3].args).toEqual([r.language.bootstrap.resetLorebookQuestion])
    })

    it('초기화를 고르지 않으면 깨진 데이터를 그대로 둔다', async () => {
        const db = makeDatabase()
        db.modules = [{ name: 'broken', id: 'm1', lorebook: 'text' } as any]
        await run(db, { confirms: [false, false] }).promise
        expect(db.modules[0].lorebook).toBe('text')
    })

    it('보고를 고르면 진단 정보를 보여 준다', async () => {
        const now = 1_700_000_000_000
        const db = makeDatabase()
        db.modules = [{ name: 'broken', id: 'm1', lorebook: { a: 1 } } as any]
        const r = run(db, { confirms: [true, false], now })
        await r.promise
        const md = r.calls.find((c) => c.name === 'alertMd')!
        const report = JSON.stringify({
            timestamp: new Date(now).toISOString(), moduleName: 'broken', lorebookType: 'object',
            lorebookValue: '{"a":1}', isArray: false, keys: 'a', formatVersion: 'Unknown',
        }, null, 2)
        expect(md.args).toEqual([r.language.bootstrap.diagnosticInformation(report)])
    })

    it('null 모듈은 걸러 낸다', async () => {
        const db = makeDatabase()
        db.modules = [null as any, { name: 'm', id: 'm1' } as any]
        await run(db).promise
        expect(db.modules).toHaveLength(1)
    })
})

describe('assignIds', () => {
    it('없는 id 를 채우고 겹치는 id 는 새로 바꾼다', () => {
        const ids = makeIds('n')
        const { logger, warns } = makeLogger()
        const a = createBlankChar(() => 'same')
        const b = createBlankChar(() => 'same')
        a.chats = [{ message: [], note: '', name: 'c1', localLore: [], id: 'chat1' } as any, { message: [], note: '', name: 'c2', localLore: [] } as any]
        b.chats = [{ message: [], note: '', name: 'c3', localLore: [], id: 'chat1' } as any]
        const c = createBlankChar(() => 'x')
        c.chaId = ''
        const db = { characters: [a, b, c] } as unknown as Database
        assignIds(db, ids, logger)
        expect(a.chaId).toBe('same')
        expect(b.chaId).not.toBe('same')
        expect(c.chaId).not.toBe('')
        expect(a.chats[0].id).toBe('chat1')
        expect(a.chats[1].id).toMatch(/^n-/)
        expect(b.chats[0].id).not.toBe('chat1')
        expect(warns.map((w) => String(w[0]))).toEqual([
            'Duplicate chaId found: same. Assigning new ID.',
            'Duplicate chat ID found: chat1. Assigning new ID.',
        ])
    })

    it('데이터베이스나 characters 가 없으면 아무것도 하지 않는다', () => {
        const { logger } = makeLogger()
        expect(() => assignIds(null, makeIds(), logger)).not.toThrow()
        expect(() => assignIds({} as Database, makeIds(), logger)).not.toThrow()
    })
})

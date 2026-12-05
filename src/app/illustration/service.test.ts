import * as fflate from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import type { Database } from '../../domain/database'
import { defaultIllustrationSettings } from '../../domain/illustration'
import { createEmptyUnifiedModel } from '../../domain/unifiedModel'
import { createIllustrationService } from './service'

function makeDb(): Database {
    const textModel = { ...createEmptyUnifiedModel('t1', 'text'), name: '프롬프트AI', model: 'gemini-2.5-flash' }
    const imgModel = { ...createEmptyUnifiedModel('i1', 'image'), name: 'NAI V5', apiKey: 'pst-key' }
    return {
        username: 'User',
        unifiedModels: [textModel, imgModel],
        unifiedModelSlots: { textMain: 't1', image: 'i1' },
        illustrationSettings: {
            ...defaultIllustrationSettings(),
            promptModelId: 't1',
        },
        characters: [{
            type: 'character',
            name: 'Alice',
            desc: 'Silver long hair, crimson eyes, wearing a navy blazer.',
            personality: 'Cheerful and curious.',
            scenario: 'After school in the library.',
            chaId: 'c1',
            chatPage: 0,
            chats: [{
                id: 'chat-1',
                name: 'Chat 1',
                note: '',
                localLore: [],
                hypaV3Data: {
                    summaries: [{ text: 'Alice and User met in the library earlier.', chatMemos: [], isImportant: true }],
                },
                message: [
                    { role: 'user', data: '안녕!' },
                    { role: 'char', data: '첫째 문단입니다.\n\n둘째 문단에서 앨리스가 웃었다.' },
                ],
            }],
        }],
    } as unknown as Database
}

describe('삽화 생성 서비스', () => {
    it('별도 Text AI로 그림 설명과 문단 위치를 뽑아 NovelAI 생성 후 메시지에 저장하고, 삭제 시 에셋을 정리한다', async () => {
        const db = makeDb()
        const blobs = new Map<string, Uint8Array>()
        const zipBytes = fflate.zipSync({ '0.png': new Uint8Array([1, 2, 3, 4]) })
        let seq = 0
        const notifyDatabaseChanged = vi.fn()
        const markDatabaseChanged = vi.fn()

        let capturedDirectorPrompt = ''
        const service = createIllustrationService({
            getDb: () => db,
            blobStore: {
                get: async (k) => blobs.get(k) ?? null,
                set: async (k, v) => { blobs.set(k, v) },
                remove: async (k) => { blobs.delete(k) },
            },
            http: {
                globalFetch: async () => ({ ok: true, status: 200, data: zipBytes, headers: {} }),
            },
            image: {
                encodeWebp: async () => new Uint8Array([9, 8, 7]),
            },
            clock: { now: () => 1700000000000 },
            ids: { uuid: () => `id-${++seq}` },
            random: { random: () => 0.25 },
            logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
            loadActiveLorebook: async () => ['Royal Academy Library has towering bookshelves.'],
            getPersonaPrompt: () => 'Black hair student with glasses.',
            requestTextWithModel: async (_model, messages) => {
                capturedDirectorPrompt = messages.map((m) => m.content).join('\n')
                return JSON.stringify({
                    illustrations: [{
                        afterParagraph: 2,
                        orientation: 'portrait',
                        basePrompt: '1girl, smiling',
                        globalUc: '0.6::nsfw::',
                        characters: [{ name: 'Alice', prompt: 'silver hair, crimson eyes', uc: '', center: { x: 0.5, y: 0.5 } }],
                    }],
                    memoryUpdates: { Alice: 'silver long hair, crimson eyes, navy blazer' },
                })
            },
            notifyDatabaseChanged,
            markDatabaseChanged,
        })

        await service.generateForMessage(0, 0, 1, { auto: false })

        // 캐릭터 프로필·로어북·페르소나·장기기억이 모두 그림 설명 AI에 전달된다.
        expect(capturedDirectorPrompt).toContain('Silver long hair, crimson eyes')
        expect(capturedDirectorPrompt).toContain('Royal Academy Library')
        expect(capturedDirectorPrompt).toContain('Black hair student with glasses.')
        expect(capturedDirectorPrompt).toContain('Alice and User met in the library earlier.')
        // 외형 기억 메모가 채팅방에 누적된다.
        expect(db.characters[0].chats[0].illustrationChunks).toEqual({
            Alice: 'silver long hair, crimson eyes, navy blazer',
        })

        const msg = db.characters[0].chats[0].message[1]
        expect(msg.illustrations).toHaveLength(1)
        const ill = msg.illustrations![0]
        expect(ill.status).toBe('done')
        expect(ill.afterParagraph).toBe(2)
        expect(ill.width).toBe(832)
        expect(ill.height).toBe(1216)
        expect(ill.assetId).toMatch(/^assets\/ill_.*\.webp$/)
        expect(ill.variants).toHaveLength(1)
        expect(ill.selectedVariant).toBe(0)
        expect(ill.finalBasePrompt).toContain('masterpiece')
        expect(ill.finalBasePrompt).toContain('1girl, smiling')
        expect(blobs.has(ill.assetId)).toBe(true)
        expect(markDatabaseChanged).toHaveBeenCalled()

        // 재생성 시 이전 그림은 후보 이력(variants)으로 보관된다.
        const firstAssetId = ill.assetId
        await service.regenerate(0, 0, 1, ill.id, { ...ill.prompt, orientation: 'landscape' }, 1)
        expect(ill.width).toBe(1216)
        expect(ill.height).toBe(832)
        expect(ill.afterParagraph).toBe(1)
        expect(ill.assetId).not.toBe(firstAssetId)
        expect(ill.variants).toHaveLength(2)
        expect(ill.selectedVariant).toBe(1)
        expect(blobs.has(firstAssetId)).toBe(true)
        expect(blobs.has(ill.assetId)).toBe(true)

        // 후보 전환(이전 후보)으로 첫 그림으로 되돌릴 수 있다.
        const secondAssetId = ill.assetId
        service.selectVariant(0, 0, 1, ill.id, -1)
        expect(ill.selectedVariant).toBe(0)
        expect(ill.assetId).toBe(firstAssetId)
        expect(ill.width).toBe(832)

        // 삽화 삭제 시 모든 후보 에셋이 함께 정리된다.
        await service.deleteIllustration(0, 0, 1, ill.id)
        expect(msg.illustrations).toBeUndefined()
        expect(blobs.has(firstAssetId)).toBe(false)
        expect(blobs.has(secondAssetId)).toBe(false)
    })

    it('그림 설명 실패로 프롬프트가 비어 있는 카드에서 다시 시도하면 빈 프롬프트로 NovelAI를 부르지 않고 그림 설명부터 다시 실행한다', async () => {
        const db = makeDb()
        const blobs = new Map<string, Uint8Array>()
        const zipBytes = fflate.zipSync({ '0.png': new Uint8Array([1, 2, 3, 4]) })
        let seq = 0
        let directorCalls = 0
        const novelAiCalls: string[] = []

        const service = createIllustrationService({
            getDb: () => db,
            blobStore: {
                get: async (k) => blobs.get(k) ?? null,
                set: async (k, v) => { blobs.set(k, v) },
                remove: async (k) => { blobs.delete(k) },
            },
            http: {
                globalFetch: async (_url, init) => {
                    const body = init?.body as Record<string, unknown>
                    novelAiCalls.push(String(body?.input ?? ''))
                    return { ok: true, status: 200, data: zipBytes, headers: {} }
                },
            },
            image: { encodeWebp: async () => new Uint8Array([9, 8, 7]) },
            clock: { now: () => 1700000000000 },
            ids: { uuid: () => `id-${++seq}` },
            random: { random: () => 0.25 },
            logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
            requestTextWithModel: async () => {
                directorCalls++
                if (directorCalls === 1) {
                    return 'not valid json at all'
                }
                return JSON.stringify({
                    illustrations: [{
                        afterParagraph: 2,
                        orientation: 'portrait',
                        basePrompt: '1girl, library, smiling',
                        globalUc: '0.6::nsfw::',
                        characters: [{ name: 'Alice', prompt: 'silver hair', uc: '', center: { x: 0.5, y: 0.5 } }],
                    }],
                })
            },
            notifyDatabaseChanged: () => {},
            markDatabaseChanged: () => {},
        })

        // 1차 시도: 그림 설명 파싱 실패 -> 오류 카드만 남고 NovelAI는 호출되지 않는다.
        await service.generateForMessage(0, 0, 1, { auto: false })
        const msg = db.characters[0].chats[0].message[1]
        expect(msg.illustrations).toHaveLength(1)
        expect(msg.illustrations![0].status).toBe('error')
        expect(msg.illustrations![0].prompt.basePrompt).toBe('')
        expect(novelAiCalls).toHaveLength(0)

        // 실패 카드에서 '다시 시도(regenerate)' -> 그림 설명부터 재실행해 정상 프롬프트로 생성된다.
        await service.regenerate(0, 0, 1, msg.illustrations![0].id)
        expect(directorCalls).toBe(2)
        expect(novelAiCalls).toHaveLength(1)
        expect(novelAiCalls[0]).toContain('1girl, library, smiling')
        expect(msg.illustrations).toHaveLength(1)
        expect(msg.illustrations![0].status).toBe('done')

        // 설정에서 활성 프리셋을 바꾼 뒤 '설명 재작성(redraft)'을 누르면 새 프리셋과 새 그림 설명으로 후보가 추가된다.
        db.illustrationSettings!.activeStylePresetId = 'preset-cute'
        await service.redraft(0, 0, 1, msg.illustrations![0].id)
        expect(directorCalls).toBe(3)
        expect(novelAiCalls).toHaveLength(2)
        expect(msg.illustrations![0].prompt.stylePresetId).toBe('preset-cute')
        expect(msg.illustrations![0].variants).toHaveLength(2)
        expect(msg.illustrations![0].finalBasePrompt).toContain('soft outlines')
    })
})

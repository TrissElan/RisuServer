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
            chaId: 'c1',
            chatPage: 0,
            chats: [{
                name: 'Chat 1',
                note: '',
                localLore: [],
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
            requestTextWithModel: async () => JSON.stringify({
                illustrations: [{
                    afterParagraph: 2,
                    orientation: 'portrait',
                    basePrompt: '1girl, smiling',
                    globalUc: 'lowres',
                    characters: [{ name: 'Alice', prompt: 'blonde hair', uc: '', center: { x: 0.5, y: 0.5 } }],
                }],
            }),
            notifyDatabaseChanged,
            markDatabaseChanged,
        })

        await service.generateForMessage(0, 0, 1, { auto: false })

        const msg = db.characters[0].chats[0].message[1]
        expect(msg.illustrations).toHaveLength(1)
        const ill = msg.illustrations![0]
        expect(ill.status).toBe('done')
        expect(ill.afterParagraph).toBe(2)
        expect(ill.width).toBe(832)
        expect(ill.height).toBe(1216)
        expect(ill.assetId).toMatch(/^assets\/ill_.*\.webp$/)
        expect(blobs.has(ill.assetId)).toBe(true)
        expect(markDatabaseChanged).toHaveBeenCalled()

        const oldAssetId = ill.assetId
        await service.regenerate(0, 0, 1, ill.id, { ...ill.prompt, orientation: 'landscape' }, 1)
        expect(ill.width).toBe(1216)
        expect(ill.height).toBe(832)
        expect(ill.afterParagraph).toBe(1)
        expect(ill.assetId).not.toBe(oldAssetId)
        expect(blobs.has(oldAssetId)).toBe(false)
        expect(blobs.has(ill.assetId)).toBe(true)

        const latestAssetId = ill.assetId
        await service.deleteIllustration(0, 0, 1, ill.id)
        expect(msg.illustrations).toBeUndefined()
        expect(blobs.has(latestAssetId)).toBe(false)
    })
})

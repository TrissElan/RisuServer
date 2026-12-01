import { describe, expect, it } from 'vitest'
import { languageFor } from '../../shared/lang'
import { exportAsDataset } from './exportAsDataset'

// 기대값은 원본 reference/src/ts/storage/exportAsDataset.ts 를 읽어 손으로 구했다. 원본 함수와의 바이트 비교는 parity/viewAppServices.test.ts 가 한다.
function setup(characters: unknown[]) {
    const downloads: { name: string, data: Uint8Array }[] = []
    const notices: string[] = []
    const order: string[] = []
    const run = () => exportAsDataset({
        db: { characters } as never,
        dialog: { alertNormal: (msg: string) => { notices.push(msg); order.push('alert') } },
        lang: languageFor('en'),
        downloadFile: async (file) => { downloads.push(file); order.push('download') },
    })
    return { run, downloads, notices, order }
}

describe('exportAsDataset', () => {
    it('그룹을 뺀 캐릭터의 채팅마다 한 줄을 4칸 들여쓴 JSON 으로 담아 dataset.json 으로 내려 준다', async () => {
        const s = setup([
            { type: 'character', name: 'A', desc: 'da', globalLore: [], chats: [{ message: [{ role: 'user', data: 'x' }] }, { message: [] }] },
            { type: 'group', name: 'G', chats: [{ message: [] }] },
            { type: 'character', name: 'B', desc: '', globalLore: [], chats: [{ message: [] }] },
        ])
        await s.run()
        expect(s.downloads).toHaveLength(1)
        expect(s.downloads[0].name).toBe('dataset.json')
        const expected = [
            { name: 'A', description: 'da', chats: [{ role: 'user', data: 'x' }], lorebook: [] },
            { name: 'A', description: 'da', chats: [], lorebook: [] },
            { name: 'B', description: '', chats: [], lorebook: [] },
        ]
        expect(new TextDecoder().decode(s.downloads[0].data)).toBe(JSON.stringify(expected, null, 4))
    })

    it('내려받기가 끝난 뒤에 성공 알림을 띄운다', async () => {
        const s = setup([])
        await s.run()
        expect(s.order).toEqual(['download', 'alert'])
        expect(s.notices).toEqual([languageFor('en').successExport])
        expect(new TextDecoder().decode(s.downloads[0].data)).toBe('[]')
    })

    it('내려받기가 실패하면 성공 알림을 띄우지 않고 오류를 그대로 올린다', async () => {
        const notices: string[] = []
        await expect(exportAsDataset({
            db: { characters: [] } as never,
            dialog: { alertNormal: (msg: string) => { notices.push(msg) } },
            lang: languageFor('en'),
            downloadFile: async () => { throw new Error('연결된 브라우저가 없다') },
        })).rejects.toThrow('연결된 브라우저가 없다')
        expect(notices).toEqual([])
    })
})

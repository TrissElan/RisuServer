import { describe, expect, it } from 'vitest'
import { createFakeDialog, createIds, createStore, makeChar, makeDb, makeGroup } from './characters.testkit'
import { makeGroupImage } from './groupImage'

// 기대값은 reference/src/ts/characters.ts:722-798 에서 읽었다(256x256 격자, 저장, 알림 순서).
function setup(over: { hideAllImages?: boolean } = {}) {
    const fake = createFakeDialog()
    const a = makeChar({ name: 'A', chaId: 'a', image: 'assets/a.png' })
    const b = makeChar({ name: 'B', chaId: 'b', image: 'assets/b.png' })
    const group = makeGroup({ characters: ['a', 'b'] })
    const db = makeDb({ characters: [a, b, group], hideAllImages: over.hideAllImages ?? false })
    const grid: { images: Uint8Array[], size: number }[] = []
    const saved: Uint8Array[] = []
    const deps = {
        db,
        dialog: fake.dialog,
        stores: { selectedCharID: createStore(2) },
        ids: createIds(),
        assets: {
            readImage: async (p: string) => p === 'assets/a.png' ? new Uint8Array([1]) : p === 'assets/b.png' ? new Uint8Array([2]) : null,
            saveAsset: async (d: Uint8Array) => { saved.push(d); return 'assets/group.png' },
        },
        noneImage: { getNoneImage: async () => new Uint8Array([9]) },
        image: { gridPng: async (images: Uint8Array[], size: number) => { grid.push({ images, size }); return new Uint8Array([7, 7]) } },
    }
    return { fake, group, db, deps, grid, saved }
}

describe('makeGroupImage', () => {
    it('멤버들의 그림을 순서대로 256 크기 격자로 이어 붙여 그룹 그림으로 저장하고, 불러오는 중 알림을 닫는다', async () => {
        const { fake, group, deps, grid, saved } = setup()
        await makeGroupImage(deps)
        expect(grid).toEqual([{ images: [new Uint8Array([1]), new Uint8Array([2])], size: 256 }])
        expect(saved).toEqual([new Uint8Array([7, 7])])
        expect(group.image).toBe('assets/group.png')
        expect(fake.of('setAlert')).toEqual([[{ type: 'wait', msg: 'Loading..' }], [{ type: 'none', msg: '' }]])
        expect(fake.of('alertError')).toEqual([])
    })
    it('hideAllImages 가 켜져 있으면 모든 칸에 기본 그림을 쓴다', async () => {
        const { deps, grid } = setup({ hideAllImages: true })
        await makeGroupImage(deps)
        expect(grid[0].images).toEqual([new Uint8Array([9]), new Uint8Array([9])])
    })
    it('그룹이 아니면 불러오는 중 알림만 띄우고 끝난다', async () => {
        const { fake, deps, grid } = setup()
        deps.stores.selectedCharID.set(0)
        await makeGroupImage(deps)
        expect(grid).toEqual([])
        expect(fake.of('setAlert')).toEqual([[{ type: 'wait', msg: 'Loading..' }]])
    })
    it('그릴 수 없는 그림(그림이 없는 멤버, 읽을 수 없는 파일)은 오류로 끝내고 알린다', async () => {
        const noImage = setup()
        ;(noImage.db.characters[1] as { image?: string }).image = ''
        await makeGroupImage(noImage.deps)
        expect(noImage.fake.of('alertError')).toHaveLength(1)
        expect(noImage.group.image).toBeUndefined()
        expect(noImage.grid).toEqual([])

        const unreadable = setup()
        unreadable.deps.assets.readImage = async () => null
        await makeGroupImage(unreadable.deps)
        expect(unreadable.fake.of('alertError')).toHaveLength(1)
    })
})

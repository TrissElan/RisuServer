import { describe, expect, it } from 'vitest'
import { createStore, makeChar, makeDb, makeGroup } from './characters.testkit'
import { addCharEmotion, rmCharEmotion } from './emotion'

// 기대값은 reference/src/ts/characters.ts:160-189 에서 읽었다.
function make(db: ReturnType<typeof makeDb>) {
    const addingEmotion = createStore(false)
    let n = 0
    return {
        addingEmotion,
        deps: { db, stores: { addingEmotion }, assets: { saveAsset: async () => `assets/e${++n}.png` } },
    }
}

describe('addCharEmotion', () => {
    it('고른 파일마다 .png, .webp 를 뗀 이름으로 감정 그림을 더하고 addingEmotion 을 켰다 끈다', async () => {
        const c = makeChar()
        const { deps, addingEmotion } = make(makeDb({ characters: [c] }))
        await addCharEmotion(deps, 0, [
            { name: 'happy.png', data: new Uint8Array([1]) },
            { name: 'sad.webp', data: new Uint8Array([2]) },
            { name: 'angry.gif', data: new Uint8Array([3]) },
        ])
        expect(c.emotionImages).toEqual([['happy', 'assets/e1.png'], ['sad', 'assets/e2.png'], ['angry.gif', 'assets/e3.png']])
        expect(addingEmotion.history).toEqual([true, false])
    })
    it('고르지 않으면 켰다 바로 끈다', async () => {
        const c = makeChar()
        const { deps, addingEmotion } = make(makeDb({ characters: [c] }))
        await addCharEmotion(deps, 0, null)
        expect(c.emotionImages).toEqual([])
        expect(addingEmotion.history).toEqual([true, false])
    })
    it('그룹에는 더하지 않는다', async () => {
        const g = makeGroup()
        const { deps } = make(makeDb({ characters: [g] }))
        await addCharEmotion(deps, 0, [{ name: 'a.png', data: new Uint8Array([1]) }])
        expect(g.emotionImages).toEqual([])
    })
})

describe('rmCharEmotion', () => {
    it('번호의 감정 그림을 지운다', () => {
        const c = makeChar({ emotionImages: [['a', '1'], ['b', '2'], ['c', '3']] })
        rmCharEmotion(makeDb({ characters: [c] }), 0, 1)
        expect(c.emotionImages).toEqual([['a', '1'], ['c', '3']])
    })
    it('그룹은 건드리지 않는다', () => {
        const g = makeGroup({ emotionImages: [['a', '1']] })
        rmCharEmotion(makeDb({ characters: [g] }), 0, 0)
        expect(g.emotionImages).toEqual([['a', '1']])
    })
})

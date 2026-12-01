import { describe, expect, test } from 'vitest'
import type { character } from '../../domain/character'
import { runInlayScreen, updateInlayScreen } from './inlayScreen'

// 기대값은 원본 reference/src/ts/process/inlayScreen.ts 를 따라가 손으로 구했다.
function char(over: Partial<character>): character {
    return { newGenData: { prompt: 'P {{slot}}', negative: 'N', instructions: '', emotionInstructions: '' }, ...over } as character
}

const noDeps = {
    generateAIImage: async () => { throw new Error('not expected') },
    writeInlayImageFromSrc: async () => { throw new Error('not expected') },
}

describe('runInlayScreen', () => {
    test('returns the text unchanged when inlayViewScreen is off', () => {
        expect(runInlayScreen(noDeps, char({ inlayViewScreen: false, viewScreen: 'emotion' }), '<Emotion="a">')).toEqual({ text: '<Emotion="a">' })
    })

    test('emotion: <Emotion="x"> becomes {{emotion::x}} (case-insensitive, all matches)', () => {
        const r = runInlayScreen(noDeps, char({ inlayViewScreen: true, viewScreen: 'emotion' }), 'a<Emotion="Agree">b<emotion="Sad">')
        expect(r).toEqual({ text: 'a{{emotion::Agree}}b{{emotion::Sad}}' })
    })

    test('none view screen returns the text unchanged', () => {
        expect(runInlayScreen(noDeps, char({ inlayViewScreen: true, viewScreen: 'none' }), 'x')).toEqual({ text: 'x' })
    })

    test('imggen: text shows [Generating...] and the promise replaces both syntaxes with inlays', async () => {
        const prompts: string[] = []
        const written: string[] = []
        const deps = {
            generateAIImage: async (prompt: string, _c: character, neg: string, mode: string) => {
                prompts.push(`${prompt}|${neg}|${mode}`)
                return `data:${prompt}`
            },
            writeInlayImageFromSrc: async (src: string) => { written.push(src); return `id${written.length}` },
        }
        const r = runInlayScreen(deps, char({ inlayViewScreen: true, viewScreen: 'imggen' }), 'a<ImgGen="cat">b{{ImgGen="dog"}}c')
        expect(r.text).toBe('a[Generating...]b[Generating...]c')
        expect(await r.promise).toBe('a{{inlay::id1}}b{{inlay::id2}}c')
        expect(prompts).toEqual(['P cat|N|inlay', 'P dog|N|inlay'])
        expect(written).toEqual(['data:P cat', 'data:P dog'])
    })

    test('imggen: failed generation (false or empty) removes the syntax', async () => {
        const results = [false, '']
        const deps = {
            generateAIImage: async () => results.shift() as string | false,
            writeInlayImageFromSrc: async () => 'never',
        }
        const r = runInlayScreen(deps, char({ inlayViewScreen: true, viewScreen: 'imggen' }), 'a<ImgGen="1">b<ImgGen="2">c')
        expect(await r.promise).toBe('abc')
    })

    test('imggen: a failing write rejects the promise', async () => {
        const deps = {
            generateAIImage: async () => 'data:x',
            writeInlayImageFromSrc: async () => { throw new Error('Failed to decode inlay image data') },
        }
        const r = runInlayScreen(deps, char({ inlayViewScreen: true, viewScreen: 'imggen' }), '<ImgGen="1">')
        await expect(r.promise).rejects.toThrow('Failed to decode')
    })
})

describe('updateInlayScreen', () => {
    test('emotion without inlay', () => {
        const c = updateInlayScreen(char({ viewScreen: 'emotion' }))
        expect(c.newGenData).toEqual({
            prompt: '', negative: '', instructions: '',
            emotionInstructions: `You must always output the character's emotional image as a command. The command must be selected from a given list, only output the command, depending on the character's emotion. List of commands: {{slot}}`,
        })
    })

    test('emotion with inlay', () => {
        const c = updateInlayScreen(char({ viewScreen: 'emotion', inlayViewScreen: true }))
        expect(c.newGenData!.emotionInstructions.startsWith(`You must always output the character's emotional image as a command at the end of a conversation.`)).toBe(true)
        expect(c.newGenData!.emotionInstructions.endsWith('List of commands: {{slot}}')).toBe(true)
        expect(c.newGenData!.prompt).toBe('')
    })

    test('imggen without and with inlay', () => {
        const a = updateInlayScreen(char({ viewScreen: 'imggen' })).newGenData!
        expect(a.prompt).toBe('best quality, {{slot}}')
        expect(a.negative).toBe('worse quality')
        expect(a.instructions.endsWith('keyword should be long enough.')).toBe(true)
        const b = updateInlayScreen(char({ viewScreen: 'imggen', inlayViewScreen: true })).newGenData!
        expect(b.instructions.endsWith('Form: <ImgGen="<keyword-formatted prompt>">')).toBe(true)
        expect(b.emotionInstructions).toBe('')
    })

    test('other view screens clear everything', () => {
        expect(updateInlayScreen(char({ viewScreen: 'none' })).newGenData).toEqual({ prompt: '', negative: '', instructions: '', emotionInstructions: '' })
    })

    test('mutates and returns the same object', () => {
        const c = char({ viewScreen: 'none' })
        expect(updateInlayScreen(c)).toBe(c)
    })
})

// 화면에 보여 줄 캐릭터 그림(감정 그림, 생성한 그림, 배경)을 고르는 규칙.
// 그림 주소를 만드는 일(원본의 getCharImage)은 인자로 받는다.
import type { character, groupChat } from './character'

// 원본: reference/src/ts/stores.svelte.ts:29 (CharEmotion 스토어가 담는 값). 캐릭터 id 마다 [이름, 그림, 시각] 목록
export type CharEmotionMap = { [key: string]: [string, string, number][] }

// 원본: reference/src/ts/characters.ts:54 (getCharImage 의 시그니처)
export type GetCharImage = (loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss') => Promise<string>

// 원본: reference/src/ts/util.ts:279-289
export function defaultEmotion(em: [string, string][]): string {
    if (!em) {
        return ''
    }
    for (const v of em) {
        if (v[0] === 'neutral') {
            return v[1]
        }
    }
    return ''
}

export interface EmotionImageDeps {
    // 원본: reference/src/ts/util.ts:242-254 (findCharacterbyId. src/domain/characterLookup.ts 의 것을 감싸 넘긴다)
    findCharacterbyId(id: string): character
    getCharImage: GetCharImage
}

// 원본: reference/src/ts/util.ts:291-360 (getEmotion)
// selectedChar 는 원본이 스토어 selectedCharID 에서 읽던 "지금 선택된 캐릭터" 번호, characters 는 원본의 db.characters 이다.
// 돌려주는 값은 맨 앞에 'emp' 나 'normal' 이 오고 이어서 그림 주소들이다.
export async function getEmotion(
    characters: (character | groupChat)[],
    selectedChar: number,
    chaEmotion: CharEmotionMap,
    type: 'contain' | 'plain' | 'css',
    deps: EmotionImageDeps
): Promise<string[]> {
    const currentDat = characters[selectedChar]
    if (!currentDat) {
        return []
    }
    let charIdList: string[] = []

    if (currentDat.type === 'group') {
        if (currentDat.characters.length === 0) {
            return []
        }
        switch (currentDat.viewScreen) {
            case "multiple":
                charIdList = currentDat.characters
                break
            case "single": {
                let newist: [string, string, number] = ['', '', 0]
                let newistChar = currentDat.characters[0]
                for (const currentChar of currentDat.characters) {
                    const cha = chaEmotion[currentChar]
                    if (cha) {
                        const latestEmotion = cha[cha.length - 1]
                        if (latestEmotion && latestEmotion[2] > newist[2]) {
                            newist = latestEmotion
                            newistChar = currentChar
                        }
                    }
                }
                charIdList = [newistChar]
                break
            }
            case "emp": {
                charIdList = currentDat.characters
                break
            }
        }
    }
    else {
        charIdList = [currentDat.chaId]
    }

    const datas: string[] = [currentDat.viewScreen === 'emp' ? 'emp' : 'normal' as const]
    for (const chaid of charIdList) {
        const currentChar = deps.findCharacterbyId(chaid)
        if (currentChar.viewScreen === 'emotion') {
            const currEmotion = chaEmotion[currentChar.chaId]
            let im = ''
            if (!currEmotion || currEmotion.length === 0) {
                im = (await deps.getCharImage(defaultEmotion(currentChar?.emotionImages), type))
            }
            else {
                im = (await deps.getCharImage(currEmotion[currEmotion.length - 1][1], type))
            }
            if (im && im.length > 2) {
                datas.push(im)
            }
        }
        else if (currentChar.viewScreen === 'imggen') {
            const currEmotion = chaEmotion[currentChar.chaId]
            if (!currEmotion || currEmotion.length === 0) {
                datas.push(await deps.getCharImage(currentChar.image ?? '', 'plain'))
            }
            else {
                datas.push(currEmotion[currEmotion.length - 1][1])
            }
        }
    }
    return datas
}

// 원본: reference/src/ts/util.ts:232-240 (getCustomBackground)
// db 는 원본의 이름 그대로 사용자가 고른 배경 그림 값이다(길이가 2 보다 짧으면 배경 없음).
export async function getCustomBackground(db: string, getCharImage: GetCharImage): Promise<string> {
    if (db.length < 2) {
        return ''
    }
    else {
        const filesrc = await getCharImage(db, 'plain')
        return `background: url("${filesrc}"); background-size: cover;`
    }
}

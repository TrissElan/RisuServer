// V2 트리거 효과 중 캐릭터 globalLore(캐릭터에 붙은 로어북) 읽기·쓰기.
// 모든 효과가 먼저 char.globalLore = char.globalLore ?? [] 를 한다(원본 그대로).
import { setCurrentCharacter, storeAssign } from './dbWrite'
import { parseText, readTyped, type EffectHandlerMap, type TriggerRunState } from './runState'

// 원본이 `db.characters[selectedCharId].globalLore = char.globalLore` 로 쓰던 자리(dbWrite.ts 규칙).
// displayMode 가 아니면 char 가 복사본이므로 DB 가 감싸 넣고(dbWrite.ts 의 보기 객체), displayMode 면 그대로 넣는다.
function assignGlobalLoreToDb(run: TriggerRunState): void {
    const selectedCharId = run.ctx.getSelectedCharIndex()
    const dbChar = run.ctx.db.characters[selectedCharId]
    if (run.arg.displayMode) {
        dbChar.globalLore = run.char.globalLore
    } else {
        storeAssign(run.store, dbChar, 'globalLore', run.char.globalLore)
    }
}

// 원본: reference/src/ts/process/triggers.ts:1979-1994 등에서 쓰는 `v[0]`, `[1]`, `[2]` 는 객체 항목에 숫자 키를 읽고 쓰는 것이다.
type NumericKeyed = Record<number, unknown>

// 원본: reference/src/ts/process/triggers.ts:1979-2035, 2473-2608 중 로어북 효과
export const v2LorebookHandlers: EffectHandlerMap = {
    // 원본: reference/src/ts/process/triggers.ts:1979-1994
    v2ModifyLorebook(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const target = readTyped(run, effect.target, effect.targetType)
        const value = readTyped(run, effect.value, effect.valueType)

        const index = char.globalLore.findIndex((v) => (v as unknown as NumericKeyed)[0] === target)
        if (index !== -1) {
            (char.globalLore[index] as unknown as NumericKeyed)[1] = value
        }

        assignGlobalLoreToDb(run)
        // 같은 객체라 그대로 다시 넣는다
        const selectedCharId = run.ctx.getSelectedCharIndex()
        setCurrentCharacter(run.ctx, run.ctx.db.characters[selectedCharId], run.store)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1995-2001
    v2GetLorebook(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const target = readTyped(run, effect.target, effect.targetType)
        const index = char.globalLore.findIndex((v) => (v as unknown as NumericKeyed)[0] === target)
        run.vars.setVar(parseText(run, effect.outputVar), index === -1 ? 'null' : (char.globalLore[index] as unknown as NumericKeyed)[1] as string)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2002-2006
    v2GetLorebookCount(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        run.vars.setVar(parseText(run, effect.outputVar), char.globalLore.length.toString())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2007-2015
    v2GetLorebookEntry(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        let index = Number(readTyped(run, effect.index, effect.indexType))
        if (Number.isNaN(index)) {
            index = 0
        }
        run.vars.setVar(parseText(run, effect.outputVar), ((char.globalLore[index] as unknown as NumericKeyed | undefined)?.[1] ?? 'null') as string)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2016-2028 (범위 밖이면 TypeError 그대로)
    v2SetLorebookActivation(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const index = Number(readTyped(run, effect.index, effect.indexType))
        const value = effect.value;
        (char.globalLore[index] as unknown as NumericKeyed)[2] = value

        assignGlobalLoreToDb(run)
        setCurrentCharacter(run.ctx, char, run.store)

        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2029-2035
    v2GetLorebookIndexViaName(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const name = readTyped(run, effect.name, effect.nameType)
        const index = char.globalLore.findIndex((v) => (v as unknown as NumericKeyed)[0] === name)
        run.vars.setVar(parseText(run, effect.outputVar), index.toString())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2473-2483
    v2GetAllLorebooks(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const allPrompts: string[] = []
        for (const lore of char.globalLore) {
            if (lore && lore.content !== undefined) {
                allPrompts.push(lore.content)
            }
        }
        run.vars.setVar(parseText(run, effect.outputVar), JSON.stringify(allPrompts))
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2484-2497 (잘못된 정규식이면 예외 그대로)
    v2GetLorebookByName(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const name = readTyped(run, effect.name, effect.nameType)
        const regex = new RegExp(name, 'i')
        const matchingIndices: number[] = []
        for (let i = 0; i < char.globalLore.length; i++) {
            const lore = char.globalLore[i]
            if (lore && lore.comment !== undefined && regex.test(lore.comment)) {
                matchingIndices.push(i)
            }
        }
        run.vars.setVar(parseText(run, effect.outputVar), JSON.stringify(matchingIndices))
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2498-2512
    v2GetLorebookByIndex(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const index = Number(readTyped(run, effect.index, effect.indexType))
        if (Number.isNaN(index) || index < 0 || index >= char.globalLore.length) {
            run.vars.setVar(parseText(run, effect.outputVar), 'null')
        } else {
            const loreEntry = char.globalLore[index]
            if (loreEntry && loreEntry.content !== undefined) {
                run.vars.setVar(parseText(run, effect.outputVar), loreEntry.content)
            } else {
                run.vars.setVar(parseText(run, effect.outputVar), 'null')
            }
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2513-2536
    v2CreateLorebook(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const name = readTyped(run, effect.name, effect.nameType)
        const key = readTyped(run, effect.key, effect.keyType)
        const content = readTyped(run, effect.content, effect.contentType)
        const insertOrder = Number(readTyped(run, effect.insertOrder, effect.insertOrderType))

        char.globalLore.push({
            key: key,
            comment: name,
            content: content,
            mode: 'normal',
            insertorder: Number.isNaN(insertOrder) ? 100 : insertOrder,
            alwaysActive: false,
            secondkey: '',
            selective: false
        })

        assignGlobalLoreToDb(run)
        setCurrentCharacter(run.ctx, char, run.store)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2537-2571
    v2ModifyLorebookByIndex(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const index = Number(readTyped(run, effect.index, effect.indexType))

        if (Number.isNaN(index) || index < 0 || index >= char.globalLore.length || !char.globalLore[index]) {
            return 'next'
        }

        const currentLore = char.globalLore[index]

        let name = readTyped(run, effect.name, effect.nameType)
        name = name.replace(/{{slot}}/g, currentLore.comment || '')
        char.globalLore[index].comment = name

        let key = readTyped(run, effect.key, effect.keyType)
        key = key.replace(/{{slot}}/g, currentLore.key || '')
        char.globalLore[index].key = key

        let content = readTyped(run, effect.content, effect.contentType)
        content = content.replace(/{{slot}}/g, currentLore.content || '')
        char.globalLore[index].content = content

        let insertOrder = readTyped(run, effect.insertOrder, effect.insertOrderType)
        insertOrder = insertOrder.replace(/{{slot}}/g, (currentLore.insertorder || 100).toString())
        const insertOrderNum = Number(insertOrder)
        if (!Number.isNaN(insertOrderNum)) {
            char.globalLore[index].insertorder = insertOrderNum
        }

        assignGlobalLoreToDb(run)
        setCurrentCharacter(run.ctx, char, run.store)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2572-2587
    v2DeleteLorebookByIndex(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const index = Number(readTyped(run, effect.index, effect.indexType))

        if (Number.isNaN(index) || index < 0 || index >= char.globalLore.length || !char.globalLore[index]) {
            return 'next'
        }

        char.globalLore.splice(index, 1)

        assignGlobalLoreToDb(run)
        setCurrentCharacter(run.ctx, char, run.store)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2588-2592
    v2GetLorebookCountNew(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        run.vars.setVar(parseText(run, effect.outputVar), char.globalLore.length.toString())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2593-2608
    v2SetLorebookAlwaysActive(run, effect) {
        const char = run.char
        char.globalLore = char.globalLore ?? []
        const index = Number(readTyped(run, effect.index, effect.indexType))

        if (Number.isNaN(index) || index < 0 || index >= char.globalLore.length || !char.globalLore[index]) {
            return 'next'
        }

        char.globalLore[index].alwaysActive = effect.value

        assignGlobalLoreToDb(run)
        setCurrentCharacter(run.ctx, char, run.store)
        return 'next'
    },
}

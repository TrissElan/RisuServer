// 캐릭터, 페르소나, 배경 API. 대상은 선택된 캐릭터(db.characters[selectedCharID])다.
// 원본의 DBState.db / getDatabase() 는 둘 다 env.db 다.
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:438-495,680-784
export function declareCharacterApi(declare: LuaDeclare, scope: LuaApiScope): void {
    const { state, keys, creation, deps } = scope
    const safe = (id: string) => keys.safe.has(id)
    const selected = (): any => {
        const env = state.env!
        return env.db.characters[env.selectedCharID]
    }

    declare('getCharacterImageMain', async (id: string) => {
        try {
            const env = state.env!
            const db = env.db
            const selectedChar = env.selectedCharID

            if (selectedChar < 0 || selectedChar >= db.characters.length) {
                return ''
            }

            const character: any = db.characters[selectedChar]

            if (!character || character.type === 'group' || !character.image) {
                return ''
            }

            const img = await env.readImage(character.image)
            const extention = character.image.split('.').at(-1)

            const imgid = await env.inlays.writeFromBytes(img, { name: character.image, ext: extention, id: character.image })

            if (imgid) {
                return `{{inlayed::${imgid}}}`
            }
            deps.logger.warn('Failed to create character image inlay')
            return ''
        } catch (error) {
            deps.logger.error('Error in getCharacterImageMain:', error)
            return ''
        }
    })

    declare('getPersonaImageMain', async (id: string) => {
        try {
            const env = state.env!
            const icon = env.getUserIcon()

            if (!icon) {
                return ''
            }

            const img = await env.readImage(icon)
            const extention = icon.split('.').at(-1) as string

            const imgid = await env.inlays.writeFromBytes(img, { name: icon, ext: extention, id: icon })

            if (imgid) {
                return `{{inlayed::${imgid}}}`
            }

            deps.logger.warn('Failed to create character image inlay')
            return ''
        } catch (error) {
            deps.logger.error('Error in getCharacterImageMain:', error)
            return ''
        }
    })

    declare('getName', (id: string) => {
        const char = selected()
        return char.name
    })

    declare('setName', (id: string, name: string) => {
        if (!safe(id)) {
            return
        }
        if (typeof name !== 'string') {
            throw ('Invalid data type')
        }
        selected().name = name
        state.env!.onMutated?.('character')
    })

    declare('getDescription', (id: string) => {
        if (!safe(id)) {
            return
        }
        const char = selected()
        if (char.type === 'group') {
            throw ('Character is a group')
        }
        return char.desc
    })

    declare('setDescription', (id: string, desc: string) => {
        if (!safe(id)) {
            return
        }
        const char = selected()
        // 원본은 desc 가 아니라 엔진을 만든 호출의 data 를 검사한다(원본 결함이지만 그대로)
        if (typeof creation.data !== 'string') {
            throw ('Invalid data type')
        }
        if (char.type === 'group') {
            throw ('Character is a group')
        }
        char.desc = desc
        state.env!.onMutated?.('character')
    })

    declare('getCharacterFirstMessage', (id: string) => {
        const char = selected()
        return char.firstMessage
    })

    declare('setCharacterFirstMessage', (id: string, data: string) => {
        if (!safe(id)) {
            return
        }
        const char = selected()
        if (typeof data !== 'string') {
            return false
        }
        char.firstMessage = data
        state.env!.onMutated?.('character')
        return true
    })

    declare('getPersonaName', (id: string) => {
        return state.env!.getUserName()
    })

    declare('getPersonaDescription', (id: string) => {
        const env = state.env!
        const char = selected()
        return env.parseCbs(env.getPersonaPrompt(), { chara: char })
    })

    declare('getBackgroundEmbedding', (id: string) => {
        if (!safe(id)) {
            return
        }
        const char = selected()
        return char.backgroundHTML
    })

    declare('setBackgroundEmbedding', (id: string, data: string) => {
        if (!safe(id)) {
            return
        }
        if (typeof data !== 'string') {
            return false
        }
        selected().backgroundHTML = data
        state.env!.onMutated?.('character')
        return true
    })
}

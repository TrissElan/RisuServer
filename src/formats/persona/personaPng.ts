// 페르소나를 PNG 파일로 내보내고, PNG 파일에서 페르소나를 읽는다.
// 파일 선택·다운로드, 알림창, 데이터베이스에 넣는 일은 하지 않는다. 내보내기는 파일 내용을 돌려주고, 가져오기는 페르소나를 돌려준다.
import { BrowserBuffer } from '../../shared/browserBuffer'
import type { RisuPersona } from '../../domain/persona'
import { safeStructuredClone } from '../../shared/clone'
import { AppendableBuffer } from '../../shared/png/appendableBuffer'
import { PngChunk } from '../../shared/png/chunk'
import type { CardAssetStore, CardImageProcessor, CardIdMaker, CardProgress, CardSleeper } from '../card/common/interfaces'

// PNG 의 tEXt 청크 이름
// 원본: reference/src/ts/persona.ts:90, 114
export const PERSONA_CHUNK_KEY = 'persona'

// PNG 청크에 JSON 으로 들어가는 페르소나 카드
// 원본: reference/src/ts/persona.ts:48-52 (PersonaCard)
export interface PersonaCard {
    name: string
    personaPrompt: string
    note?: string
}

// 내보낼 페르소나. 원본이 읽던 db.username, db.personaPrompt, db.userNote, db.userIcon 이다.
// 원본: reference/src/ts/persona.ts:55-80 (exportUserPersona)
export interface PersonaExportSource {
    username: string
    personaPrompt: string
    userNote: string
    userIcon: string
}

// 아이콘이 없을 때 쓰는 이미지. 원본은 캔버스에 rgb(100, 116, 139) 로 칠한 256x256 PNG 를 만들었다. 그 PNG 의 바이트를 돌려준다.
// 원본: reference/src/ts/persona.ts:62-71
export interface PersonaBlankIconSource {
    getBlankIcon(): Promise<Uint8Array>
}

// 내보내기가 바깥에서 받는 것.
// readImage: 원본 readImage(db.userIcon). reencodeImage: 원본 reencodeImage(PNG 로 바꾸기). set: 진행 표시. sleep: 쓰기 전후 대기.
// 원본: reference/src/ts/persona.ts:73, 82-98
export type PersonaExportDeps =
    Pick<CardAssetStore, 'readImage'>
    & Pick<CardImageProcessor, 'reencodeImage'>
    & PersonaBlankIconSource
    & CardProgress
    & CardSleeper

// 가져오기가 바깥에서 받는 것. saveAsset 은 원본 saveImage(= saveAsset), reencodeImage 는 PNG 로 바꾸기, newId 는 원본의 v4().
// 원본: reference/src/ts/persona.ts:128, 131
export type PersonaImportDeps =
    Pick<CardAssetStore, 'saveAsset'>
    & Pick<CardImageProcessor, 'reencodeImage'>
    & CardIdMaker

// 원본: reference/src/ts/persona.ts:99
export function getPersonaExportFileName(username: string): string {
    return `${username.replace(/[<>:"/\\|?*\.\,]/g, "")}_export.png`
}

// 원본이 alertError 로 알리고 끝내던 경우. 원본의 문구는 영어 문장 그대로다.
// emptyUsernameOrPrompt: alertError("username or persona prompt is empty")
export type PersonaExportResult =
    | { status: 'exported', fileName: string, data: Uint8Array }
    | { status: 'error', error: 'emptyUsernameOrPrompt', message: string }

// 원본: reference/src/ts/persona.ts:54-102 (exportUserPersona)
// 성공 알림(language.successExport)은 부르는 쪽이 띄운다.
// 아이콘을 읽지 못하면(없는 경로) 원본은 undefined 를 reencodeImage 에 넘겨 TypeError 로 끝난다. 여기서는 그 자리에서 오류를 던진다.
export async function exportUserPersonaPng(source: PersonaExportSource, deps: PersonaExportDeps): Promise<PersonaExportResult> {
    if ((!source.username) || (!source.personaPrompt)) {
        return { status: 'error', error: 'emptyUsernameOrPrompt', message: 'username or persona prompt is empty' }
    }

    let img: Uint8Array
    if (!source.userIcon) {
        img = await deps.getBlankIcon()
    } else {
        const read = await deps.readImage(source.userIcon)
        if (!read) {
            throw new Error(`Asset not found: ${source.userIcon}`)
        }
        img = read
    }

    const card: PersonaCard = safeStructuredClone({
        name: source.username,
        personaPrompt: source.personaPrompt,
        note: source.userNote,
    })

    deps.set({
        type: 'wait',
        msg: 'Loading... (Writing Exif)'
    })

    await deps.sleep(10)

    img = (await PngChunk.write(await deps.reencodeImage(img), {
        [PERSONA_CHUNK_KEY]: BrowserBuffer.from(JSON.stringify(card)).toString('base64')
    })) as Uint8Array

    deps.set({
        type: 'wait',
        msg: 'Loading... (Writing)'
    })

    await deps.sleep(10)
    return { status: 'exported', fileName: getPersonaExportFileName(source.username), data: img }
}

// noData: 원본 alertError(language.errors.noData). 페르소나 청크가 없거나, 청크의 name 또는 personaPrompt 가 비어 있다.
// exception: 원본 try/catch 의 alertError(error). 깨진 JSON, 이미지 처리나 저장 실패 등 던져진 값이 cause 에 있다.
export type PersonaImportResult =
    | { status: 'imported', persona: RisuPersona }
    | { status: 'error', error: 'noData' }
    | { status: 'error', error: 'exception', cause: unknown }

// 원본: reference/src/ts/persona.ts:104-141 (importUserPersona)
// 성공 알림(language.successImport)은 부르는 쪽이 띄운다. 데이터베이스에 넣는 일(DBState.db.personas.push)도 부르는 쪽이 한다.
export async function importUserPersonaPng(data: Uint8Array, deps: PersonaImportDeps): Promise<PersonaImportResult> {
    try {
        const readGenerator = PngChunk.readGenerator(data)
        let decoded: string | undefined

        for await (const chunk of readGenerator) {
            if (chunk && !(chunk instanceof AppendableBuffer) && chunk.key === PERSONA_CHUNK_KEY) {
                decoded = chunk.value
                break
            }
        }

        if (!decoded) {
            return { status: 'error', error: 'noData' }
        }
        const card: PersonaCard = JSON.parse(BrowserBuffer.from(decoded, 'base64').toString('utf-8'))
        if (card.name && card.personaPrompt) {
            const persona: RisuPersona = {
                name: card.name,
                icon: await deps.saveAsset(await deps.reencodeImage(data)),
                personaPrompt: card.personaPrompt,
                note: card.note,
                id: deps.newId(),
            }
            return { status: 'imported', persona }
        } else {
            return { status: 'error', error: 'noData' }
        }
    } catch (error) {
        return { status: 'error', error: 'exception', cause: error }
    }
}

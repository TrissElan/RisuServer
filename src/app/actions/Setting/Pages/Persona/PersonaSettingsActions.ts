// 설정의 페르소나 쪽(원본 reference/src/lib/Setting/Pages/PersonaSettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   목록의 페르소나 단추 onclick (changeUserPersona(i). 74-76행)                          → select (인자 index)
//   '+' 단추 onClick (alertSelect 로 새로 만들기·가져오기를 고른다. 98-115행)              → add
//   큰 그림 단추 onclick (selectUserImg(). 131행)                                         → selectImage
//   이름 칸 bind:value={DBState.db.username} (146행)                                       → setName
//   메모 칸 bind:value={DBState.db.userNote} (148행)                                       → setNote
//   설명 칸 bind:value={DBState.db.personaPrompt} (150행)                                  → setPrompt
//   내보내기 단추 onclick={exportUserPersona} (152행)                                      → exportPersona
//   가져오기 단추 onclick={importUserPersona} (153행)                                      → importPersona
//   지우기 단추 onclick (155-167행)                                                        → remove
//   큰 그림 체크 칸 bind:check={DBState.db.personas[DBState.db.selectedPersona].largePortrait} (168행) → setLargePortrait
//   Sortable 의 onStart (21-26행), onEnd (27-50행)                                         → reorderStart, reorderEnd
//   Sortable 이 끌기 동안 하는 요소 옮기기(라이브러리 안의 일)                              → reorderOver
//
// 끌어서 순서 바꾸기(Sortable). 원본은 sortablejs 가 끄는 동안 DOM 의 요소를 직접 옮기고, onEnd 가 끝난 뒤의 DOM 순서(data-risu-idx)를 읽는다.
// 서버판은 끌기를 요소의 dragstart·dragover·dragend 로 받고(브라우저 일은 data-client 말투), 끄는 동안의 순서를 지역 상태(order)로 들고 화면이 그 순서로 그린다.
// 끌기 라이브러리의 자리 바꾸기 규칙과 다른 점은 화면 파일(PersonaSettings.ts) 머리에 적었다.
// 원본 onEnd 는 끝난 뒤 목록 영역을 다시 만든다(sorted += 1, sleep(1), createStb). 그 일은 서버가 영역을 다시 그리는 것으로 갈음한다.
//
// 파일 고르기·내려받기는 브라우저의 일이라 deps 가 받는다(연결하는 쪽이 그 세션의 브라우저로 이어 준다).
import type { Database } from '../../../../../domain/database'
import type { RisuPersona } from '../../../../../domain/persona'
import type { CardAssetStore } from '../../../../../formats/card/common/interfaces'
import { exportUserPersonaPng, importUserPersonaPng } from '../../../../../formats/persona/personaPng'
import type { IdGenerator } from '../../../../../ports/id'
import type { ImageProcessor } from '../../../../../ports/image'
import type { Logger } from '../../../../../ports/logger'
import type { alertData } from '../../../../../ports/userDialog'
import type { LanguageTable } from '../../../../../shared/lang'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import type { Session } from '../../../../session/session'
import type { DownloadFile, PickedFile } from '../../../../shared/fileTransfer'
import { isRecord, parseBoolean, parseInputMeasures, parseNone, parseText, requireMeasure } from '../../../core/args'
import { changeUserPersona, saveUserPersona } from './personaOps'

export const PERSONA_SETTINGS = 'lib/Setting/Pages/PersonaSettings.svelte'

export const PERSONA_SETTINGS_ACTION = {
    select: `${PERSONA_SETTINGS}#select`,
    add: `${PERSONA_SETTINGS}#add`,
    selectImage: `${PERSONA_SETTINGS}#selectImage`,
    setName: `${PERSONA_SETTINGS}#setName`,
    setNote: `${PERSONA_SETTINGS}#setNote`,
    setPrompt: `${PERSONA_SETTINGS}#setPrompt`,
    exportPersona: `${PERSONA_SETTINGS}#exportPersona`,
    importPersona: `${PERSONA_SETTINGS}#importPersona`,
    remove: `${PERSONA_SETTINGS}#remove`,
    setLargePortrait: `${PERSONA_SETTINGS}#setLargePortrait`,
    reorderStart: `${PERSONA_SETTINGS}#reorderStart`,
    reorderOver: `${PERSONA_SETTINGS}#reorderOver`,
    reorderEnd: `${PERSONA_SETTINGS}#reorderEnd`,
} as const

// 끄는 것이 목록 요소의 끌기임을 알리는 끌기 데이터 종류. 원본에는 없다(sortablejs 는 'Text' 만 넣는다). 다른 끌기(글, 파일)와 가리려고 서버판이 더했다.
export const PERSONA_SORT_DRAG_TYPE = 'application/x-risu-persona-sort'

// Sortable 이 끌기 동안 DOM 에 들고 있던 것의 서버 쪽. order 는 끄는 동안 목록에 보이는 순서(원래 순번의 목록), dragged 는 끌리는 요소의 원래 순번이다. 끄는 중이 아니면 둘 다 null.
export function personaSettingsLocalState(local: LocalStateAccess) {
    return {
        order: local.store<number[] | null>(PERSONA_SETTINGS, 'order', () => null),
        dragged: local.store<number | null>(PERSONA_SETTINGS, 'dragged', () => null),
    }
}

export interface PersonaSettingsActionDeps {
    logger: Logger
    getDatabase: () => Database
    // 지금 고른 언어의 표(원본의 모듈 전역 language)
    getLanguage: () => LanguageTable
    ids: IdGenerator
    // 원본 saveImage, readImage
    assets: Pick<CardAssetStore, 'saveAsset' | 'readImage'>
    image: Pick<ImageProcessor, 'reencodeImage' | 'solidColorPng'>
    sleep: (ms: number) => Promise<void>
    // 원본 selectSingleFile(accept). 사용자가 브라우저에서 파일을 고르게 한다. 고르지 않았으면 빈 목록.
    pickFiles: (session: Session, accept: string[]) => Promise<PickedFile[]>
    // 원본 downloadFile
    download: (session: Session, file: DownloadFile) => void
}

interface IndexArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

// 끄는 동안 지나가는 요소 위의 입력: { value, fields: { clientX }, measures: { self: { left, width, ... } } }
interface OverInput {
    clientX: number
    rectLeft: number
    rectWidth: number
}

function parseOverInput(raw: unknown): OverInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const clientX = raw.fields.clientX
    if (typeof clientX !== 'number' || !Number.isFinite(clientX)) {
        throw new ActionInputError('clientX 가 숫자가 아니다')
    }
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { clientX, rectLeft: self.left, rectWidth: self.width }
}

export function registerPersonaSettingsActions(registry: ActionRegistry, deps: PersonaSettingsActionDeps): void {
    const A = PERSONA_SETTINGS_ACTION
    // 끌기 시작 때 정해 두는 지금 고른 페르소나의 id (원본 15행 selectedId). 세션마다 따로이다.
    const dragSelected = new WeakMap<Session, string | null>()

    // 원본 persona.ts:104-141 (importUserPersona). 성공하면 목록에 더하고 알린다.
    async function importPersona(session: Session, notifyDatabaseChanged: (field?: string) => void): Promise<void> {
        try {
            const v = (await deps.pickFiles(session, ['png']))[0]
            if (!v) {
                return
            }
            const result = await importUserPersonaPng(v.data, {
                saveAsset: (data) => deps.assets.saveAsset(data),
                reencodeImage: (img) => deps.image.reencodeImage(img),
                newId: () => deps.ids.uuid(),
            })
            const language = deps.getLanguage()
            if (result.status === 'imported') {
                deps.getDatabase().personas.push(result.persona)
                notifyDatabaseChanged('personas')
                session.dialog.alertNormal(language.successImport)
            } else if (result.error === 'noData') {
                session.dialog.alertError(language.errors.noData)
            } else {
                session.dialog.alertError(result.cause as Error)
            }
        } catch (error) {
            session.dialog.alertError(error as Error)
        }
    }

    // 원본 74-76행
    registry.register<IndexArgs, null>({
        name: A.select,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            // 화면과 어긋난 채 눌린(목록이 줄어든) 단추는 무시한다.
            if (args.index >= db.personas.length) {
                return
            }
            changeUserPersona(db, args.index)
            notifyDatabaseChanged()
        },
    })

    // 원본 98-115행
    registry.register<null, null>({
        name: A.add,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const language = deps.getLanguage()
            const sel = parseInt(await session.dialog.alertSelect([language.createfromScratch, language.importCharacter]))
            const db = deps.getDatabase()
            if (sel === 0) {
                db.personas.push({
                    name: 'New Persona',
                    icon: '',
                    personaPrompt: '',
                    note: '',
                })
                changeUserPersona(db, db.personas.length - 1)
                notifyDatabaseChanged()
            } else if (sel === 1) {
                await importPersona(session, notifyDatabaseChanged)
            }
        },
    })

    // 원본 persona.ts:11-27 (selectUserImg)
    registry.register<null, null>({
        name: A.selectImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const selected = (await deps.pickFiles(session, ['png']))[0]
            if (!selected) {
                return
            }
            const imgp = await deps.assets.saveAsset(selected.data)
            const db = deps.getDatabase()
            db.userIcon = imgp
            db.personas[db.selectedPersona] = {
                ...db.personas[db.selectedPersona],
                name: db.username,
                icon: db.userIcon,
                personaPrompt: db.personaPrompt,
                note: db.userNote,
                id: deps.ids.uuid(),
            }
            notifyDatabaseChanged()
        },
    })

    registry.register<null, string>({
        name: A.setName,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input, notifyDatabaseChanged }) {
            deps.getDatabase().username = input
            notifyDatabaseChanged('username')
        },
    })

    registry.register<null, string>({
        name: A.setNote,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input, notifyDatabaseChanged }) {
            deps.getDatabase().userNote = input
            notifyDatabaseChanged('userNote')
        },
    })

    registry.register<null, string>({
        name: A.setPrompt,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input, notifyDatabaseChanged }) {
            deps.getDatabase().personaPrompt = input
            notifyDatabaseChanged('personaPrompt')
        },
    })

    // 원본 persona.ts:54-102 (exportUserPersona). 실패하면 오류만 알리고 끝낸다(AGENTS.md 연결할 때 지킬 것).
    registry.register<null, null>({
        name: A.exportPersona,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = deps.getDatabase()
            try {
                const result = await exportUserPersonaPng(
                    { username: db.username, personaPrompt: db.personaPrompt, userNote: db.userNote, userIcon: db.userIcon },
                    {
                        readImage: (path) => deps.assets.readImage(path),
                        reencodeImage: (img) => deps.image.reencodeImage(img),
                        getBlankIcon: () => deps.image.solidColorPng(256, 256, { r: 100, g: 116, b: 139 }),
                        set: (data) => session.dialog.setAlert(data as alertData),
                        sleep: deps.sleep,
                    },
                )
                if (result.status === 'error') {
                    session.dialog.alertError(result.message)
                    return
                }
                deps.download(session, { name: result.fileName, data: result.data })
                session.dialog.alertNormal(deps.getLanguage().successExport)
            } catch (error) {
                deps.logger.error('페르소나 내보내기 실패', error)
                session.dialog.alertError(error as Error)
            }
        },
    })

    // 원본 153행
    registry.register<null, null>({
        name: A.importPersona,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            await importPersona(session, notifyDatabaseChanged)
        },
    })

    // 원본 155-167행
    registry.register<null, null>({
        name: A.remove,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const before = deps.getDatabase()
            if (before.personas.length === 1) {
                return
            }
            const d = await session.dialog.alertConfirm(`${deps.getLanguage().removeConfirm}${before.personas[before.selectedPersona].name}`)
            if (d) {
                const db = deps.getDatabase()
                saveUserPersona(db)
                const personas = db.personas
                personas.splice(db.selectedPersona, 1)
                db.personas = personas
                changeUserPersona(db, 0, 'noSave')
                notifyDatabaseChanged()
            }
        },
    })

    // 원본 168행
    registry.register<null, boolean>({
        name: A.setLargePortrait,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            db.personas[db.selectedPersona].largePortrait = input
            notifyDatabaseChanged('personas')
        },
    })

    // 원본 21-26행 (Sortable onStart). 끌기가 시작된 요소의 원래 순번을 인자로 받는다. Sortable 이 DOM 에 들고 있던 순서는 지역 상태(order)로 들고 시작한다.
    registry.register<IndexArgs, null>({
        name: A.reorderStart,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (args.index >= db.personas.length) {
                throw new ActionInputError('목록에 없는 순번이다')
            }
            db.personas[db.selectedPersona].id ??= deps.ids.uuid()
            dragSelected.set(session, db.personas[db.selectedPersona].id as string)
            saveUserPersona(db)
            const state = personaSettingsLocalState(session.local)
            state.dragged.set(args.index)
            state.order.set(db.personas.map((_, i) => i))
            notifyDatabaseChanged('personas')
        },
    })

    // Sortable 이 끄는 동안 하는 일(요소를 지나가는 요소 앞이나 뒤로 DOM 에서 옮기기)의 서버 쪽. 원본 코드에는 없고 라이브러리가 한다.
    // 끄는 요소를 target 의 가운데보다 왼쪽에서 놓으면 target 앞에, 오른쪽이면 뒤에 둔다(요소의 위치와 너비는 브라우저가 재어 보낸다. 같은 입력은 몇 번 와도 같은 결과이다).
    registry.register<IndexArgs, OverInput>({
        name: A.reorderOver,
        parseArgs: parseIndexArgs,
        parseInput: parseOverInput,
        touchesDatabase: false,
        run({ session, args, input }) {
            const state = personaSettingsLocalState(session.local)
            const order = state.order.get()
            const dragged = state.dragged.get()
            if (order === null || dragged === null || args.index === dragged || !order.includes(args.index)) {
                return
            }
            const rest = order.filter((i) => i !== dragged)
            const at = rest.indexOf(args.index) + (input.clientX < input.rectLeft + input.rectWidth / 2 ? 0 : 1)
            rest.splice(at, 0, dragged)
            if (rest.some((v, i) => v !== order[i])) {
                state.order.set(rest)
            }
        },
    })

    // 원본 27-50행 (Sortable onEnd). 끌기가 끝난 뒤의 순서는 서버가 들고 있던 order 이다(원본은 화면의 data-risu-idx 순서를 읽는다).
    // 끌기가 시작된 적 없으면(order 가 없으면) 아무것도 하지 않는다.
    registry.register<null, null>({
        name: A.reorderEnd,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const state = personaSettingsLocalState(session.local)
            const order = state.order.get()
            state.order.set(null)
            state.dragged.set(null)
            if (order === null) {
                return
            }
            const db = deps.getDatabase()
            const newValue: RisuPersona[] = []
            for (const i of order) {
                if (i >= db.personas.length) {
                    throw new ActionInputError('목록에 없는 순번이다')
                }
                newValue.push(db.personas[i])
            }
            db.personas = newValue
            const selectedId = dragSelected.get(session) ?? null
            const selectedPersona = db.personas.findIndex((e) => e.id === selectedId)
            changeUserPersona(db, selectedPersona !== -1 ? selectedPersona : 0, 'noSave')
            notifyDatabaseChanged()
        },
    })
}

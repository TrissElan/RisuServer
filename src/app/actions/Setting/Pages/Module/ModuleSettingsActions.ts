// 모듈 목록 쪽(원본 reference/src/lib/Setting/Pages/Module/ModuleSettings.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   검색 칸 bind:value={moduleSearch} (45행)                                   → setSearch
//   캐릭터로 바꾸기 단추 onclick (charConversionMode 일 때. 63-70행)           → convert (인자 id)
//   전역 켜기·끄기 단추 onclick (75-91행)                                       → toggleEnabled (인자 id)
//   내려받기 단추 onclick (alertSelect 로 CharX 와 RisuM 을 고른다. 95-104행)    → exportModule (인자 id)
//   고치기 단추 onclick (107-113행)                                             → edit (인자 id)
//   지우기 단추 onclick (확인창 뒤 지운다. 124-136행)                            → remove (인자 id)
//   '+' 단추 onclick (빈 모듈을 목록에 넣고 만들기 화면으로. 151-159행)           → add
//   사람 단추 onclick (charConversionMode 뒤집기. 162-164행)                     → toggleCharConversion
//   MCP 단추 onclick (importMCPModule(). 167-169행)                              → importMcp
//   올리기 단추 onclick (importModule(). 172-174행)                              → importModule
//   만들기 화면의 닫기 단추 onclick (mode = 0. 181-183행)                         → closeCreate
//   고치기 화면의 고치기 단추 onclick (modules[editModuleIndex] = tempModule, mode = 0. 188-191행) → finishEdit
//
// 원본의 tempModule 은 목록 안 모듈 객체를 가리키는 $state 라서, 만들기와 고치기 화면에서 칸을 고치면 목록 안의 모듈이 바로 고쳐진다.
// 서버판은 tempModule 대신 그 모듈의 id(tempModuleId)를 지역 상태에 두고 동작마다 목록에서 찾는다(src/app/actions/Setting/Pages/Module/ModuleMenuActions.ts 가 같은 id 로 찾는다).
// 고치기 화면의 단추가 하는 modules[editModuleIndex] = tempModule 은 같은 객체를 같은 자리에 다시 넣는 일이라 목록이 바뀌지 않는다. finishEdit 은 mode 만 0 으로 되돌린다.
// onDestroy 의 refreshModules() 는 모듈 목록 캐시를 비우는 일인데, 서버판의 켜진 모듈 목록(src/app/compose/selection.ts 의 modules())은 캐시를 두지 않아 부를 일이 없다.
import type { Database } from '../../../../../domain/database'
import { convertModuleToCharacter } from '../../../../../domain/interchange'
import { checkCharOrder } from '../../../../../domain/characterFormat'
import type { RisuModule } from '../../../../../domain/module'
import type { IdGenerator } from '../../../../../ports/id'
import type { LanguageTable } from '../../../../../shared/lang'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import type { Session } from '../../../../session/session'
import { parseNone, parseText } from '../../../core/args'
import { parseIdArgs } from './moduleArgs'
import type { IdArgs } from './moduleArgs'
import { applyModuleMenuDefaults } from './ModuleMenuActions'
import type { ModuleTransfer } from './moduleTransfer'

export const MODULE_SETTINGS = 'lib/Setting/Pages/Module/ModuleSettings.svelte'

export const MODULE_SETTINGS_ACTION = {
    setSearch: `${MODULE_SETTINGS}#setSearch`,
    convert: `${MODULE_SETTINGS}#convert`,
    toggleEnabled: `${MODULE_SETTINGS}#toggleEnabled`,
    exportModule: `${MODULE_SETTINGS}#exportModule`,
    edit: `${MODULE_SETTINGS}#edit`,
    remove: `${MODULE_SETTINGS}#remove`,
    add: `${MODULE_SETTINGS}#add`,
    toggleCharConversion: `${MODULE_SETTINGS}#toggleCharConversion`,
    importMcp: `${MODULE_SETTINGS}#importMcp`,
    importModule: `${MODULE_SETTINGS}#importModule`,
    closeCreate: `${MODULE_SETTINGS}#closeCreate`,
    finishEdit: `${MODULE_SETTINGS}#finishEdit`,
} as const

// 원본 ModuleSettings.svelte:17-25 의 $state
export function moduleSettingsLocalState(local: LocalStateAccess) {
    return {
        mode: local.store(MODULE_SETTINGS, 'mode', () => 0),
        moduleSearch: local.store(MODULE_SETTINGS, 'moduleSearch', () => ''),
        charConversionMode: local.store(MODULE_SETTINGS, 'charConversionMode', () => false),
        // 원본의 tempModule 이 가리키는 모듈의 id (아직 고르지 않았으면 null)
        tempModuleId: local.store<string | null>(MODULE_SETTINGS, 'tempModuleId', () => null),
        editModuleIndex: local.store(MODULE_SETTINGS, 'editModuleIndex', () => -1),
    }
}

// 원본이 모듈 전역으로 부르던 것(DBState, alertConfirm, alertSelect, importModule, exportModule, importMCPModule, v4)을 동작이 받는 것
export interface ModuleSettingsActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    transfer: ModuleTransfer
    // 원본: reference/src/ts/process/mcp/mcp.ts:286-344 (importMCPModule). src/engine/tools/mcp/importModule.ts 의 createImportMcpModule 이 만든 함수를 그 세션의 알림창으로 이어 준다.
    importMcpModule: (session: Session) => Promise<void>
}

// 원본: reference/src/lib/Setting/Pages/Module/ModuleSettings.svelte:42-193 (이벤트 핸들러 전부)
export function registerModuleSettingsActions(registry: ActionRegistry, deps: ModuleSettingsActionDeps): void {
    const A = MODULE_SETTINGS_ACTION
    const find = (id: string): RisuModule | undefined => deps.getDatabase().modules.find((v) => v.id === id)

    registry.register<null, string>({
        name: A.setSearch,
        parseArgs: parseNone,
        parseInput: parseText,
        touchesDatabase: false,
        run({ session, input }) {
            moduleSettingsLocalState(session.local).moduleSearch.set(input)
        },
    })

    // 원본 63-70행
    registry.register<IdArgs, null>({
        name: A.convert,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const module = find(args.id)
            if (!module) {
                return
            }
            const char = convertModuleToCharacter(module, () => deps.ids.uuid())
            db.characters.push(char)
            session.dialog.alertNormal(deps.getLanguage().successfullyConverted)
            checkCharOrder(db)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 81-91행
    registry.register<IdArgs, null>({
        name: A.toggleEnabled,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (!find(args.id)) {
                return
            }
            if (db.enabledModules.includes(args.id)) {
                db.enabledModules.splice(db.enabledModules.indexOf(args.id), 1)
            } else {
                db.enabledModules.push(args.id)
            }
            moduleSettingsLocalState(session.local).charConversionMode.set(false)
            notifyDatabaseChanged('enabledModules')
        },
    })

    // 원본 95-104행. 어느 쪽이든 DB 를 고치지 않는다(내려받기 파일을 만든다).
    registry.register<IdArgs, null>({
        name: A.exportModule,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            const module = find(args.id)
            if (!module) {
                return
            }
            const language = deps.getLanguage()
            const sel = parseInt(await session.dialog.alertSelect([`CharX (${language.recommended})`, `RisuM (Legacy)`]))
            if (sel === 0) {
                await deps.transfer.exportModule(session, module)
            } else {
                await deps.transfer.exportModuleLegacy(session, module)
            }
        },
    })

    // 원본 107-113행. 고치기 화면의 첫 쪽(기본 정보)이 열리며 아이콘 숨기기 칸의 처음 값이 모듈에 쓰인다(applyModuleMenuDefaults).
    registry.register<IdArgs, null>({
        name: A.edit,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const index = deps.getDatabase().modules.findIndex((v) => v.id === args.id)
            if (index === -1) {
                return
            }
            applyModuleMenuDefaults(deps.getDatabase().modules[index], 0)
            notifyDatabaseChanged('modules')
            const state = moduleSettingsLocalState(session.local)
            state.tempModuleId.set(args.id)
            state.editModuleIndex.set(index)
            state.mode.set(2)
        },
    })

    // 원본 124-136행
    registry.register<IdArgs, null>({
        name: A.remove,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module) {
                return
            }
            const d = await session.dialog.alertConfirm(`${deps.getLanguage().removeConfirm}` + module.name)
            if (!d) {
                return
            }
            const db = deps.getDatabase()
            if (db.enabledModules.includes(module.id)) {
                db.enabledModules.splice(db.enabledModules.indexOf(module.id), 1)
                notifyDatabaseChanged('enabledModules')
            }
            const index = db.modules.findIndex((v) => v.id === module.id)
            // 확인창이 열려 있는 동안 다른 곳에서 이미 지워졌으면 지울 것이 없다(원본은 한 화면이라 없는 경우)
            if (index === -1) {
                return
            }
            db.modules.splice(index, 1)
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 151-159행
    registry.register<null, null>({
        name: A.add,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const tempModule: RisuModule = {
                name: '',
                description: '',
                id: deps.ids.uuid(),
            }
            deps.getDatabase().modules.push(tempModule)
            applyModuleMenuDefaults(tempModule, 0)
            const state = moduleSettingsLocalState(session.local)
            state.tempModuleId.set(tempModule.id)
            state.mode.set(1)
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 162-164행
    registry.register<null, null>({
        name: A.toggleCharConversion,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const state = moduleSettingsLocalState(session.local)
            state.charConversionMode.set(!state.charConversionMode.get())
        },
    })

    // 원본 167-169행
    registry.register<null, null>({
        name: A.importMcp,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            await deps.importMcpModule(session)
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 172-174행
    registry.register<null, null>({
        name: A.importModule,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            await deps.transfer.importModule(session, notifyDatabaseChanged)
        },
    })

    // 원본 181-183행
    registry.register<null, null>({
        name: A.closeCreate,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            moduleSettingsLocalState(session.local).mode.set(0)
        },
    })

    // 원본 188-191행
    registry.register<null, null>({
        name: A.finishEdit,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            moduleSettingsLocalState(session.local).mode.set(0)
        },
    })
}

// 카드 가져오기가 바깥에서 받는 것과 돌려주는 결과의 타입.
// 원본이 처리 중간에 띄우던 알림(alertError, alertNormal)은 결과의 status 로 돌린다.
import type { character } from '../../../domain/character'
import type {
    CardAssetStore, CardIdMaker, CardProgress, CardSleeper, CardUserPrompts, HubResourceSource,
} from '../common/interfaces'

// 카드 데이터(V2, V3)를 캐릭터로 바꿀 때 필요한 것.
// 원본: reference/src/ts/characterCards.ts:774-1091 (importCharacterCardSpec 이 부르던 saveAsset, alertStore, sleep, alertConfirm, uuidv4, getHubResources)
export interface CardSpecImportDeps {
    assets: Pick<CardAssetStore, 'saveAsset'>
    progress: CardProgress
    prompts: Pick<CardUserPrompts, 'confirmLowLevelAccess'>
    ids: CardIdMaker
    sleeper: CardSleeper
    // mode 가 'hub' 일 때만 쓴다. 없는데 hub 모드로 부르면 오류를 던진다.
    hub?: HubResourceSource
}

// 파일 하나를 가져올 때 필요한 것.
export interface CardFileImportDeps extends CardSpecImportDeps {
    prompts: CardUserPrompts
    // 원본 characterCards.ts:87-88 의 db.statics.imports += 1 자리. 이름이 json 으로 끝나지 않는 파일이면 형식 판별(charx·jpg·jpeg·png 분기) 전에 한 번 부른다. 형식을 알아보지 못하는 파일도 센다.
    countImport?: () => void
}

// 원본이 alertError 로 띄우고 계속 진행하던 것. 가져오기는 끝까지 이어진다.
// 원본: reference/src/ts/characterCards.ts:933 (alertError('Data URI too large'))
export type CardImportWarning = { kind: 'dataUriTooLarge' }

// 원본 importCharacterCardSpec 의 returnValue 경로가 돌려주던 캐릭터와 경고.
export interface CardSpecImportOutput {
    character: character
    warnings: CardImportWarning[]
}

export interface CardFileInput {
    name: string
    // 바이트 전체, 또는 바이트 조각의 비동기 반복(스트림). 원본의 File 은 받지 않는다(서버에서 쓰지 않음).
    data: Uint8Array | AsyncIterable<Uint8Array>
    // 원본 returnCharacter. 참이면 notice 가 null 이다(원본은 이때 데이터베이스에 넣지도, 알림을 띄우지도 않는다).
    returnCharacter?: boolean
}

// 원본의 언어 문구 키: importedCharacter = language.importedCharacter, noData = language.errors.noData, wrongPassword = language.errors.wrongPassword
export type CardImportResult =
    // 가져오기 성공. 데이터베이스에 넣는 것은 부르는 쪽이 한다. notice 가 있으면 성공 알림(language.importedCharacter)을 띄울 자리다.
    | { status: 'imported', character: character, notice: 'importedCharacter' | null, warnings: CardImportWarning[] }
    // 사용자가 그만둔 경우. password: 비밀번호 입력이 비어 있음, lowLevelAccess: 확인을 거부함
    | { status: 'cancelled', reason: 'password' | 'lowLevelAccess' }
    // 원본이 alertError 로 알리고 끝내던 경우
    | { status: 'error', error: 'noData' | 'wrongPassword' }
    // 원본이 아무 알림 없이 null 을 돌려주던 경우(json 파일이 스트림으로 들어옴)
    | { status: 'ignored' }

// charx 안 module.risum 을 읽지 못했을 때 원본이 던지던 TypeError 자리. 원본은 이것이 던져지기 직전에 noData 알림을 한 번 띄웠다(precedingNotice).
// 원본: reference/src/ts/process/modules.ts:144-153,162-166,224-227 (noData 알림 뒤 undefined), reference/src/ts/characterCards.ts:159-163 (md.trigger 에서 TypeError)
export class CharxModuleUnreadableError extends TypeError {
    readonly precedingNotice = 'noData' as const
    constructor() {
        super("Cannot read properties of undefined (reading 'trigger')")
    }
}

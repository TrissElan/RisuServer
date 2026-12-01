// 카드 가져오기·내보내기와 charx 가 바깥 세계에 기대는 지점의 인터페이스(구현 없음).
// 원본이 처리 중간에 부르던 에셋 저장소, 이미지 처리, 알림창, 입력창, 식별자, 대기, 허브 호출을 인자로 돌린다.
// 원본의 오류·성공 알림(alertError, alertNormal 등)은 여기에 없다. 그 자리는 결과 값이나 예외로 돌린다.

// 에셋 저장소. 저장된 경로는 "assets/<해시>.<확장자>" 모양이다.
// readImage, loadAsset 은 없는 경로이면 원본이 undefined 를 돌려줄 수 있어 null/undefined 를 허용한다.
// 원본: reference/src/ts/globalApi.svelte.ts:211-224 (readImage), 234-264 (saveAsset), 272-279 (loadAsset)
export interface CardAssetStore {
    // customId 가 비어 있지 않으면 그것을 id 로 쓴다. fileName 의 마지막 '.' 뒤가 확장자가 된다(없으면 png).
    saveAsset(data: Uint8Array, customId?: string, fileName?: string): Promise<string>
    readImage(path: string): Promise<Uint8Array | null | undefined>
    loadAsset(id: string): Promise<Uint8Array | null | undefined>
}

// 이미지 처리. 원본은 브라우저의 canvas 로 처리하던 것들이다.
export interface CardImageProcessor {
    // PNG 이면 그대로 돌려주고, 아니면 PNG 로 바꿔 돌려준다.
    // 원본: reference/src/ts/process/files/inlays.ts:264-281 (reencodeImage)
    reencodeImage(img: Uint8Array): Promise<Uint8Array>
    // 이미지 압축 설정이 꺼져 있거나 압축 대상이 아니면 그대로 돌려준다.
    // 원본: reference/src/ts/media/compressImage/compressImage.ts:5-16 (compressImage)
    compressImage(data: Uint8Array): Promise<Uint8Array>
    // JPEG 를 JPEG 로 다시 인코딩한다. 그릴 수 없는 환경이면 null(원본 writeJpeg 가 아무것도 쓰지 않고 끝나던 자리).
    // 원본: reference/src/ts/process/processzip.ts:68-87 (CharXWriter.writeJpeg)
    reencodeJpeg(img: Uint8Array): Promise<Uint8Array | null>
}

// 진행 표시. 원본 alertStore.set 에 넣던 값 중 처리 중간에 쓰는 세 종류.
// 'wait'(msg), 'progress'(msg, submsg 는 퍼센트 문자열), 'none'(msg 는 빈 문자열)
// 원본: reference/src/ts/alert.ts:8-18 (alertData), 25-29 (alertStore), 168-174 (alertWait)
export interface CardProgressData {
    type: 'wait' | 'progress' | 'none'
    msg: string
    submsg?: string
}

export interface CardProgress {
    set(data: CardProgressData): void
}

// 사용자에게 묻기. 처리 도중에 답을 받아야 하는 두 곳.
export interface CardUserPrompts {
    // 비밀번호가 걸린 카드를 열 때 비밀번호를 입력받는다. 원본은 돌려받은 문자열이 비어 있으면(falsy) 취소로 보고 가져오기를 끝낸다.
    // 원본: reference/src/ts/characterCards.ts:344 (alertInput(language.inputCardPassword)), alert.ts 의 alertInput
    inputCardPassword(): Promise<string>
    // lowLevelAccess 가 켜진 카드를 가져올 때 확인을 받는다. 거절하면 false.
    // 원본: reference/src/ts/characterCards.ts:499 (#import_module= 해시로 모듈 가져오기), 969-974 (importCharacterCardSpec 의 alertConfirm(language.lowLevelAccessConfirm))
    confirmLowLevelAccess(): Promise<boolean>
}

// 새 식별자. 하이픈이 들어간 uuid v4 문자열을 돌려준다(원본이 하이픈을 지우던 자리는 부르는 쪽이 지운다).
// 원본: reference/src/ts/characterCards.ts 의 v4(), uuidv4() 호출(495, 539, 621, 695, 877, 1022, 1550줄)
export interface CardIdMaker {
    newId(): string
}

// 대기. 원본: reference/src/ts/util.ts:40-42 (sleep)
export interface CardSleeper {
    sleep(ms: number): Promise<void>
}

// 현재 시각(밀리초). 카드의 modification_date, charx 파일 이름 대체, charx zip 항목 시각에 쓴다.
// 원본: reference/src/ts/characterCards.ts:1720 (Date.now()), reference/src/ts/process/processzip.ts:120 (Date.now()), processzip.ts:102,138 (fflate 안의 Date.now)
export interface CardClock {
    now(): number
}

// 사용자 브라우저의 시간대(IANA 이름, ClientInfo.timeZone). 원본: reference/src/ts/process/processzip.ts:99-101 (zip 항목 시각이 브라우저의 지역 시각으로 적힌다)
export interface CardTimeZone {
    timeZone(): string
}

// 허브(Realm) 리소스 받기. 카드 가져오기의 hub 모드가 이미지·에셋을 이 id 로 받아 온다.
// 받지 못하면 원본은 응답 본문 문자열을 던진다. 구현은 오류를 던진다.
// 원본: reference/src/ts/characterCards.ts:1947-1953 (getHubResources)
export interface HubResourceSource {
    getHubResources(id: string): Promise<Uint8Array>
}

// 캐릭터에 이미지가 없을 때 쓰는 기본 이미지(원본의 /none.webp). 받지 못하면 오류를 던진다.
// 원본: reference/src/ts/characterCards.ts:728-732, 762-770 (fetch('/none.webp'))
export interface CardFallbackImageSource {
    getNoneImage(): Promise<Uint8Array>
}

// 원본 alertCardExport(type) 의 인자. 창의 submsg 로 쓰여 단추 구성을 바꾼다. '' 는 캐릭터.
// 원본: reference/src/ts/alert.ts:219-226
export type CardExportChoiceTarget = '' | 'preset' | 'module'

// 내보내기 형식 선택값. 원본 alertCardExport 가 돌려주던 값과 같은 모양이다. 처리 도중에 묻지 않고, 부르는 쪽이 미리 받아 인자로 넘긴다.
// 창을 열 때마다 처음 값은 type 'realm', type2 '' 다. (reference/src/lib/Others/AlertComp.svelte:134-138)
// 단추:
//  - X 단추는 { type: 'cancel', type2: 그때의 type2 } 를 돌려준다. (AlertComp.svelte:733-742)
//  - 아래 내보내기 단추는 { type, type2 } 를 그대로 돌려준다. (AlertComp.svelte:788-795)
//  - 바깥 배경(726줄 onclick={close})은 컴포넌트 안에 close 가 없다. 전역 window.close 로 풀린다고 추정하며(추정), 이때 창은 값을 돌려주지 않는다. (AlertComp.svelte:726)
//  - 대상 'preset' 이면 단추는 RisuRealm('realm'), Risupreset(''). (AlertComp.svelte:724-797)
//  - 대상 'module' 이면 단추는 RisuRealm('realm'), RisuM(''). (AlertComp.svelte:724-797)
//  - 대상 '' (캐릭터)이면 단추는 RisuRealm('realm'), Character Card V3(type '' 와 함께 type2='charxJpeg' 로 바꿈), Character Card V2('ccv2'). (AlertComp.svelte:724-797)
//  - 형식 고르기(type2)는 대상 '' 이고 type '' 일 때만 보인다: CHARX 'charx', CHARX-JPEG 'charxJpeg', PNG '', JSON 'json'. 프리셋·모듈에서는 type2 가 언제나 ''. (AlertComp.svelte:785-793)
//  - type 'json' 은 설명 분기만 있고 그 값을 넣는 단추가 없어 나오지 않는다. (AlertComp.svelte:761)
// 원본이 값을 쓰는 곳:
//  - 캐릭터: 그룹이면 묻지 않고 '' 를 돌려준다. (characterCards.ts:724-726)
//  - 캐릭터: 이미지가 없으면 묻기 전에 /none.webp 를 저장해 char.image 로 쓴다. 취소해도 이미 저장된다. (characterCards.ts:728-732)
//  - 캐릭터: type '' → exportCharacterCard(char, type2==='json'?'json': type2==='charx'?'charx': type2==='charxJpeg'?'charxJpeg':'png', {spec:'v3'}). (characterCards.ts:720-748)
//  - 캐릭터: type 'ccv2' → exportCharacterCard(char, 'png', {spec:'v2'}). (characterCards.ts:720-748)
//  - 캐릭터: type 'realm' → ShowRealmFrameStore.set('character') (허브 올리기 창). (characterCards.ts:720-748)
//  - 캐릭터: 그 밖('cancel' 등)은 exportChar 가 option.type 을 돌려주고 아무것도 하지 않는다. 부르는 쪽은 돌려받은 값을 쓰지 않는다. (characterCards.ts:720-748, reference/src/lib/SideBars/CharConfig.svelte:760)
//  - 프리셋: type '' → downloadPreset(i,'risupreset'). (reference/src/lib/Setting/botpreset.svelte:228-235)
//  - 프리셋: type 'realm' → ShowRealmFrameStore = `preset:${i}`. (botpreset.svelte:228-235)
//  - 프리셋: 그 밖은 아무것도 하지 않는다. (botpreset.svelte:228-235)
//  - 모듈: alertCardExport('module') 를 부르는 곳이 원본에 없다. (reference/src 전체 검색 결과 두 곳뿐)
// 지금 코드와 맞춰 본 것:
//  - exportCharacterCard(char, type, arg, deps) 의 type(CardExportType)은 위 type2 의 변환 결과('png'|'json'|'charx'|'charxJpeg')다. (src/formats/card/export/exportCharacterCard.ts:121)
//  - arg.spec 은 선택값 type 이 '' 이면 'v3', 'ccv2' 이면 'v2' 다. arg.spec 을 빼면 'v2' 가 된다. (exportCharacterCard.ts:126)
//  - 'realm'·'cancel' 은 내보내기 함수를 부르지 않는다. (characterCards.ts:720-748)
// 원본: reference/src/ts/alert.ts:219-233, reference/src/lib/Others/AlertComp.svelte:134-138, 724-797
export interface CardExportChoice {
    type: 'realm' | '' | 'ccv2' | 'cancel'
    type2: '' | 'charx' | 'charxJpeg' | 'json'
}

// 사용자에게 알리고 묻는 곳(구현 없음). 묻는 메서드는 답이 올 때까지 기다린다.
import type { MessageGenerationInfo } from '../domain/chat'

// 원본: reference/src/ts/alert.ts:8-17
export interface alertData{
    type: 'error'|'normal'|'none'|'ask'|'wait'|'selectChar'
            |'input'|'toast'|'wait2'|'markdown'|'select'|'login'
            |'tos'|'cardexport'|'requestdata'|'addchar'|'hypaV2'|'selectModule'
            |'chatOptions'|'pukmakkurit'|'branches'|'progress'|'pluginconfirm'|'requestlogs',
    msg: string,
    submsg?: string
    datalist?: [string, string][],
    stackTrace?: string;
    defaultValue?: string
}

// 원본: reference/src/ts/alert.ts:19-22
export type AlertGenerationInfoStoreData = {
    genInfo: MessageGenerationInfo,
    idx: number
}

export interface UserDialog {
    // 원본: reference/src/ts/alert.ts:23-27 (alertStore.set) 및 alertStoreImported.set 을 직접 부르는 자리
    setAlert(data: alertData): void
    // 원본: reference/src/ts/alert.ts:31-74 (alertError)
    // 다듬기(Error 면 message·stack, 문자열이 아니면 JSON.stringify, trim, '{}' 무시, 'Failed to fetch' 등이면 submsg)는 구현하는 쪽이 원본대로 한다.
    // 부르는 쪽은 받은 값을 그대로 넘긴다(Lua 는 문자열이 아닌 값을 줄 수 있다).
    alertError(msg: string | Error): void
    // 원본: reference/src/ts/alert.ts:76-83 (type 이 'none' 이 될 때까지 기다린다)
    waitAlert(): Promise<void>
    // 원본: reference/src/ts/alert.ts:85-90
    alertNormal(msg: string): void
    // 원본: reference/src/ts/alert.ts:92-98
    alertNormalWait(msg: string): Promise<void>
    // 원본: reference/src/ts/alert.ts:100-108. 화면이 msg 에 넣은 문자열을 돌려준다.
    alertAddCharacter(): Promise<string>
    // 원본: reference/src/ts/alert.ts:110-118. parseInt(msg) 결과를 돌려준다(NaN 일 수 있다).
    alertChatOptions(): Promise<number>
    // 원본: reference/src/ts/alert.ts:119-128 (alertLogin) 은 계정 동기화 제외 기능이라 뺀다.
    // 원본: reference/src/ts/alert.ts:130-140. 고른 항목의 번호(0부터)를 문자열로 돌려준다
    // (reference/src/lib/Others/AlertComp.svelte 가 i.toString() 을 넣는다).
    // 원본은 display 가 있으면 `__DISPLAY__${display}||` 를 앞에 붙이고 항목을 '||' 로 이어 보낸 뒤 화면이 다시 나누므로 항목 안의 '||' 는 항목을 더 나눈다. 구현하는 쪽이 이 동작을 맞춘다.
    alertSelect(msg: string[], display?: string): Promise<string>
    // 원본: reference/src/ts/alert.ts:142-148 (type 'wait2')
    alertErrorWait(msg: string): Promise<void>
    // 원본: reference/src/ts/alert.ts:150-155
    alertMd(msg: string): void
    // 원본: reference/src/ts/alert.ts:157-159. type 이 none·toast·wait 가 아니면 참
    doingAlert(): boolean
    // 원본: reference/src/ts/alert.ts:161-166
    alertToast(msg: string): void
    // 원본: reference/src/ts/alert.ts:168-174
    alertWait(msg: string): void
    // 원본: reference/src/ts/alert.ts:177-182
    alertClear(): void
    // 원본: reference/src/ts/alert.ts:184-193. 화면이 msg 에 넣은 문자열을 돌려준다.
    alertSelectChar(): Promise<string>
    // 원본: reference/src/ts/alert.ts:195-205. msg === 'yes' 이면 참
    alertConfirm(msg: string): Promise<boolean>
    // 원본: reference/src/ts/alert.ts:207-217
    alertPluginConfirm(msg: string): Promise<boolean>
    // 원본: reference/src/ts/alert.ts:219-233. 원본 기본값 type='' , 결과는 JSON.parse(msg)
    alertCardExport(type?: string): Promise<{ type: string, type2: string }>
    // 원본: reference/src/ts/alert.ts:235-259. 원본은 브라우저 localStorage 의 'tos4'·'tos2' 를 읽고 쓴다. 구현하는 쪽이 그 저장을 맡는다.
    alertTOS(): Promise<boolean>
    // 원본: reference/src/ts/alert.ts:261-273. 사용자가 넣은 문자열을 돌려준다(datalist 기본 [], defaultValue 기본 '').
    alertInput(msg: string, datalist?: [string, string][], defaultValue?: string): Promise<string>
    // 원본: reference/src/ts/alert.ts:275-290. 화면이 msg 에 넣은 문자열을 돌려준다.
    alertModuleSelect(): Promise<string>
    // 원본: reference/src/ts/alert.ts:292-298. alertGenerationInfoStore 에 info 를 넣고 type 'requestdata', msg 는 info.genInfo.generationId ?? 'none'
    alertRequestData(info: AlertGenerationInfoStoreData): void
    // 원본: reference/src/ts/alert.ts:300-305
    showHypaV2Alert(): void
    // 원본: reference/src/ts/alert.ts:307-312
    alertRequestLogs(): void
}

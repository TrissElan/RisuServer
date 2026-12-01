// CBS 함수 등록표의 진입점. 항목은 table 폴더에 원본 순서대로 나뉘어 있다.
import type { CBSRegisterArg, CbsModelInfo } from './types'
import { registerChatInfoFunctions } from './table/chatInfo'
import { registerVariablesAndStringFunctions } from './table/variablesAndStrings'
import { registerListAndMiscFunctions } from './table/listsAndMisc'
import { registerCryptoAndRandomFunctions } from './table/cryptoAndRandom'
import { registerDocOnlyFunctions } from './table/docOnly'

// 원본: reference/src/ts/cbs.ts:9-51
// 원본은 dateTimeFormat 에서 new Date(), pickHashRand 에서 Math.random() 을 직접 불렀다. 여기서는 now, random 으로 받는다.
// 원본에 없던 필드(now, random, clientInfo, getCurrentTriggerId)는 문서 목록만 모을 때 쓰는 자리 채움 값이다.
export function createDefaultCBSRegisterArg(now: () => number, random: () => number): CBSRegisterArg {
    return {
        registerFunction: () => { throw new Error('registerFunction not implemented') },
        getDatabase: () => { throw new Error('getDatabase not implemented') },
        getUserName: () => 'placeholder_user',
        getPersonaPrompt: () => 'placeholder_persona',
        risuChatParser: (text: string) => text,
        makeArray: (arr: unknown[]) => JSON.stringify(arr),
        safeStructuredClone: <T>(obj: T) => JSON.parse(JSON.stringify(obj)),
        parseArray: (str: string) => {
            try { return JSON.parse(str) }
            catch { return [] }
        },
        parseDict: (str: string) => {
            try { return JSON.parse(str) }
            catch { return {} }
        },
        getChatVar: () => '',
        setChatVar: () => {},
        getGlobalChatVar: () => '',
        calcString: () => 0,
        dateTimeFormat: (format: string, timestamp?: number) => {
            const date = timestamp ? new Date(timestamp * 1000) : new Date(now());
            return date.toISOString();
        },
        getModules: () => [],
        getModuleLorebooks: () => [],
        pickHashRand: () => random(),
        getSelectedCharID: () => 0,
        callInternalFunction: (args: string[]) => {return ''},
        isTauri: false,
        isNodeServer: false,
        isMobile: false,
        appVer: '0.0.0',
        getModelInfo: () => ({
            id: 'placeholder',
            name: 'Placeholder Model',
            shortName: 'Placeholder',
            internalID: 'placeholder',
            format: 0,
            provider: 0,
            tokenizer: 0,
            flags: [],
        } as CbsModelInfo),
        now,
        random,
        clientInfo: { screenWidth: 0, screenHeight: 0, language: 'en', timeZone: 'UTC' },
        getCurrentTriggerId: () => null,
    }
}

// 원본: reference/src/ts/cbs.ts:118-2509
// 같은 이름이 두 번 등록되면 나중 것이 이긴다(원본의 matcherMap.set 과 같다). 이름 'time' 이 두 번 등록되며, 두 번째(table/listsAndMisc.ts)가 이긴다.
export function registerCBS(arg: CBSRegisterArg) {
    registerChatInfoFunctions(arg)
    registerVariablesAndStringFunctions(arg)
    registerListAndMiscFunctions(arg)
    registerCryptoAndRandomFunctions(arg)
    registerDocOnlyFunctions(arg)
}

// 세션 엔진(sessionEngine.ts) 안에 있고 채팅 사용 사례(chatUseCases.ts)가 꺼내 쓰는 것의 모양.
// 두 파일이 서로 타입을 가져오면 순환이 되므로 모양만 이 파일에 둔다.
import type { LuaCallEnv } from '../../engine/lua/types'
import type { InlayFileIndexFactory } from '../../engine/contracts/inlay'
import type { MultiCommandRunner, TriggerRunner } from '../../engine/contracts/trigger'
import type { Prereroller } from '../../engine/chat/prereroll'

// 세션 엔진 안에 있는 것. sessionEngine.ts 가 chatParts 로 내놓는다.
export interface SessionChatParts {
    // sendChat 이 쓰는 것과 같은 객체(createPrereroller() 로 한 번 만든 것)
    prereroller: Prereroller
    // 세션의 트리거 실행기(createTriggerRunner 의 결과)
    triggerRunner: { runTrigger: TriggerRunner, processMultiCommand: MultiCommandRunner }
    // Lua 호출이 쓰는 환경(지금의 DB·선택된 캐릭터를 담아 매번 새로 만든다)
    luaEnv(): LuaCallEnv
    // 원본: new HypaProcesser() (파일 내용 유사도 검색)
    createFileIndex: InlayFileIndexFactory
    // 원본: new DOMParser().parseFromString(xml, 'text/xml') 의 모든 요소 textContent (reference/src/ts/process/files/multisend.ts:160-166)
    extractXmlNodeTexts(xml: string): string[]
}


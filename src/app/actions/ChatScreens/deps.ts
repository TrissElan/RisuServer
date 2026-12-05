// ChatScreens 동작이 함께 쓰는 의존. 조립은 세션마다 만든 C0 사용 사례를 chat(session)으로 돌려준다.
import type { Database } from '../../../domain/database'
import type { Logger } from '../../../ports/logger'
import type { ChatUseCases } from '../../chat'
import type { IllustrationService } from '../../illustration/service'
import type { Session } from '../../session/session'
import type { PickedFile } from '../../shared/fileTransfer'

export interface ChatScreensActionDeps {
    logger: Logger
    getDatabase(): Database
    chat(session: Session): ChatUseCases
    pickFiles(session: Session, extensions: string[]): Promise<PickedFile[]>
    saveAsset(data: Uint8Array, customId?: string, fileName?: string): Promise<string>
    // 원본 DefaultChatScreen.svelte:450-504. 브라우저 canvas·파일 내려받기를 조립이 맡는다.
    screenShot(session: Session): Promise<void>
    // 원본 Chats.svelte:188-195 의 scrollToLatestMessage 에 해당하는 브라우저 명령.
    scrollToLatestMessage(session: Session): void
    // 원본 DefaultChatScreen.svelte:74-136. 대상 메시지를 찾고 그림 로드를 기다려 스크롤·강조한다.
    scrollToMessage(session: Session, index: number): Promise<void>
    // 원본 Chat.svelte:836-847 의 navigator.clipboard.writeText 자리. 클립보드 쓰기는 브라우저 일이라 조립이 연결한다(client/ 가 받아 쓴다).
    // 없으면 복사 동작은 '아직 연결되지 않음' 오류로 끝난다. 조립 쪽에서는 screenWiring 의 copyText 와 같은 수단을 넘기면 된다.
    copyText?(session: Session, text: string): Promise<void>
    // 서버 내장 삽화 생성·재생성·삭제 서비스(선택).
    illustrations?(session: Session): IllustrationService
}

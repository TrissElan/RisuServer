// 알림 단계. 원본 reference/src/ts/process/index.svelte.ts:1947-1964
// 설정에서 알림이 켜져 있으면 응답 글을 알림으로 띄운다. 서버는 브라우저 알림을 띄울 수 없어 deps.showNotification 으로 돌린다.
import { CONTINUE, type Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:1947-1961
// 원본의 peerSync()(1963)는 다중 사용자 방 기능이라(AGENTS.md 제외 기능) 옮기지 않았다.
export const notification: Stage = async (state, deps) => {
    if(deps.db.notification){
        try {
            // 원본: Notification.requestPermission() 이 granted 일 때만 new Notification('Risuai', {body: result})
            await deps.showNotification('Risuai', state.result)
        } catch (error) {

        }
    }
    return CONTINUE
}

// 아직 옮겨지지 않은 컴포넌트 자리. 원본 컴포넌트를 부르는 자리에서 그 컴포넌트가 아직 src/view 에 없으면 이것을 부른다.
// 조용히 비워 두지 않고 던진다. 그 컴포넌트를 옮기는 작업자는 이 호출을 import 와 실제 호출로 바꾼다(그 자리만 바꾼다).
// 시험은 이 오류 문구(NOT_MOVED_PREFIX + 이름)로 '이 자리에서 이 컴포넌트를 부른다'를 확인할 수 있다.
export const NOT_MOVED_PREFIX = '아직 옮겨지지 않은 컴포넌트: '

export class NotMovedError extends Error {
    constructor(readonly componentName: string) {
        super(NOT_MOVED_PREFIX + componentName)
        this.name = 'NotMovedError'
    }
}

// 원본 컴포넌트 이름(예 'Sidebar', 'ModuleChatMenu')을 준다. 반환 타입은 never 이다.
export function notMoved(componentName: string): never {
    throw new NotMovedError(componentName)
}

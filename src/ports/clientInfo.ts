// 사용자 브라우저에서만 알 수 있는 값. 브라우저가 서버로 보내 준 것을 담는다.
// 원본이 window.innerWidth, navigator.language, 브라우저의 시간대를 직접 읽던 자리에 쓴다.
export interface ClientInfo {
    // window.innerWidth
    screenWidth: number
    // window.innerHeight
    screenHeight: number
    // navigator.language (예: "ko-KR")
    language: string
    // 원본 navigator.languages. 브라우저가 우선순위대로 알려 준 언어 목록이다. 첫 요청에서는 없을 수 있다.
    // 선택 필드인 이유는 userAgent 와 같다.
    languages?: string[]
    // 브라우저의 시간대 이름 (예: "Asia/Seoul")
    timeZone: string
    // 원본 navigator.userAgent. 브라우저가 알려 준 값이다. 첫 요청에서는 웹 계층이 요청 머리의 User-Agent 로 채운다.
    // 선택 필드인 이유: ClientInfo 를 만드는 자리가 저장소에 26곳 있고 대부분 이 작업의 범위 밖이라, 필수로 두면 한꺼번에 타입 오류가 난다.
    userAgent?: string
}

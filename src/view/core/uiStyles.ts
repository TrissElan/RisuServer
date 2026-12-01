// 원본에 없는 화면이 함께 쓰는 class 묶음(Tailwind). 원본 컴포넌트를 옮긴 화면은 원본의 class 를 그대로 쓰므로 이것을 쓰지 않는다.
// 쓰는 곳: 첫 화면·RisuRealm(UI/MainMenu), 통합 모델 설정·장기 기억 설정·프롬프트 설정의 프리셋 줄(Setting/Pages), HypaV3 메모리 화면(Others/HypaV3MemoryPage),
//          채팅 사이드바의 모델·프리셋 패널(SideBars/ChatBindingPanel).
// 단추·입력 칸의 모양(간격, 테두리, 초점 고리, disabled 표시)은 여기 한 곳에서만 정한다. 화면 파일에 같은 class 글을 다시 적지 않는다.
// 화면은 배치용 class(flex-1, w-full, font-mono 등)만 덧붙여 쓴다.

// 입력 칸·고르기 칸이 함께 쓰는 테두리와 초점 표시
const FIELD_BASE = 'rounded-md border border-darkborderc bg-transparent text-textcolor focus:border-borderc focus:ring-2 focus:ring-borderc focus:outline-hidden transition-colors duration-200'
// 단추가 함께 쓰는 배치, 초점 고리, disabled 표시
const BTN_BASE = 'inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-sm focus:outline-hidden focus:ring-2 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed'

// 아이콘만 든 단추가 함께 쓰는 모양
const ICON_BTN_BASE = 'inline-flex items-center justify-center rounded-md border border-darkborderc bg-darkbutton text-textcolor2 hover:bg-selected hover:text-textcolor focus:outline-hidden focus:ring-2 focus:ring-selected transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed'

// 본문 폭의 화면(설정, 첫 화면, RisuRealm, 메모리 화면)
export const INPUT_CLASS = `${FIELD_BASE} px-3 py-1.5 text-sm placeholder:text-textcolor2`
// 줄 안에 끼우는 작은 입력 칸(슬라이더 옆의 숫자 칸 등)
export const INPUT_SMALL_CLASS = `${FIELD_BASE} px-2 py-1 text-sm`
export const TEXTAREA_CLASS = `w-full ${FIELD_BASE} px-3 py-2 text-sm resize-y`
export const SELECT_CLASS = `risu-select ${FIELD_BASE} px-3 py-1.5 text-sm`
export const ICON_BTN_CLASS = `${ICON_BTN_BASE} p-1.5`
export const OPT_CLASS = 'bg-darkbg appearance-none'
export const LABEL_CLASS = 'text-sm text-textcolor'
export const BTN_PRIMARY = `${BTN_BASE} border-darkborderc bg-darkbutton text-textcolor hover:bg-selected focus:ring-selected`
export const BTN_OUTLINED = `${BTN_BASE} border-darkborderc bg-transparent text-textcolor2 hover:bg-darkbg hover:text-textcolor focus:ring-selected`
export const BTN_DANGER = `${BTN_BASE} border-draculared/50 bg-transparent text-draculared hover:bg-draculared/15 focus:ring-draculared`

// 채팅 사이드바(폭이 좁다): 같은 모양을 작은 글자와 좁은 안쪽 여백으로 쓴다. 고르기 칸은 사이드바 폭을 다 쓴다.
export const SIDEBAR_SELECT_CLASS = `risu-select w-full ${FIELD_BASE} px-2 py-1 text-xs`
export const SIDEBAR_LABEL_CLASS = 'text-xs text-textcolor2'
export const SIDEBAR_ICON_BTN_CLASS = `shrink-0 ${ICON_BTN_BASE} p-1`

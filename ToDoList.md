# 남은 작업

2026-11-30 11:05 기준으로 작업을 일시정지하면서 적었고, 16:45 에 돌고 있던 것(T1)의 결과를 반영했다. 지금 돌고 있는 작업은 없다.

## 지금 되는 것

- 실제 브라우저에서 확인한 것(이 PC, 프로젝트 안 임시 저장 폴더): 비밀번호 설정 → 로그인 → 약관 화면 → 처음 설정 → 첫 화면 → 새 캐릭터 만들기 → 설정 창에서 모델·주소·스트리밍 바꾸기 → 채팅 보내기(스트리밍으로 받기) → 다시 만들기 → 새로고침 뒤에도 채팅이 남음.
- 마지막 전체 수치(10:55쯤): 타입 오류 0, 계층 위반 0, 단위 테스트 7,756개 전부 통과(건너뜀 3). 원본 교차 확인은 9,415개 통과, 44개 실패 — 실패는 전부 `parity/viewSideBarTriggerV2*`(그때 opencode 가 만들고 있던 TriggerV2List)다. 그 뒤 T1 이 끝나 그 범위(`parity/viewSideBarTrigger`)는 186개 통과·todo 1개가 됐다. 전체는 그 뒤로 다시 돌리지 않았다.
- 메시지 복사 단추(글 복사), 그림 없는 캐릭터의 기본 그림(`/none.webp`), 메시지 편집·부분 고치기 도중 채팅을 바꿔도 다른 채팅이 덮어써지지 않는 것은 고쳐졌고 검토를 통과했다.
- 사용자·AI 글 안의 `data-act`, `data-portal` 같은 규약 속성은 정화에서 지운다(실제 조립 경로와 실제 브라우저에서 확인).
- 자동 번역은 제외하는 기능으로 정해 걷어 냈다(AGENTS.md "제외하는 기능").

## 12-01 00:13 에 도중에 멈춘 묶음 (지금 돌고 있는 것은 없다)

11-30 22:35 에 "빨리 끝나는 것"이라고 골라 시작했지만 2시간 가까이 걸려 도중에 멈췄다. 아래는 멈춘 때의 상태다. **구현이 끝난 것도 전체 테스트와 Sonnet 검토를 받지 않았다.** 지시문은 `node_modules/.tmp/wf/p/` 의 `B0`~`B7.md`, 검토 초점은 `review-RB1`~`RB3.md`, 실행 스크립트는 `node_modules/.tmp/wf/stage-impl-2.js` 다.

- 구현이 끝났다고 작업자가 보고한 것(자기 범위의 시험은 통과했다고 함. 내가 대조하지 않았다):
  - B0: AllSeperateParameters 의 검토 지적 다섯(시험 둘, 타입 오류 둘, `overrides` 키의 틈, 교차 확인 갈래, 부분 고치기의 release)
  - B7: TriggerV2List 의 검토 지적(놓일 자리, `indent` 의 CSS 끼워 넣기, 처리하는 키만 보내기와 기본 동작 막기, 분류 보정)
  - B1: `GridCatalog` — `src/view/Others/GridCatalog.ts`, `src/app/actions/Others/GridCatalogActions.ts`
  - B2: `BookmarkList` — `src/view/Others/BookmarkList.ts`, `src/app/actions/Others/BookmarkListActions.ts`. `showGenerationInfo` 의 번호 0 미만 갈래도 고쳤다(`genInfo.ts:17` 이 인자를 실어 주는 일은 남음).
  - B4: `PopupEditor` — `src/view/Others/PopupEditor.ts`, `src/app/actions/Others/PopupEditorActions.ts`. 고치는 칸은 `MonacoEditor` 가 없어 `notMoved` 다(이어 놓으면 창을 열 때 오류가 난다).
  - B5: `CustomSidebarConfig` — `src/view/Others/CustomSidebarConfig.ts`, `src/app/actions/Others/CustomSidebarConfigActions.ts`
- [ ] B3 `EasyPanel`: **만드는 도중에 멈췄다.** `src/view/Others/ProTools/EasyPanel.ts`, `src/app/actions/Others/ProTools/EasyPanelActions.ts`, `parity/viewOthersEasyPanel.test.ts` 가 있지만 끝난 것인지 모른다. 지시문 B3 으로 다시 확인해야 한다.
- [ ] B6 잇기: **시작하지 않았다.** 다섯 창은 `src/view/App.ts` 에서 아직 `notMoved` 이고 동작도 조립(`src/app/compose/screenWiring.ts`)에 등록돼 있지 않다. 잇는 방법은 각 동작 파일의 머리 주석에 있다.
- [ ] 전체 테스트·원본 교차 확인 수치와 Sonnet 검토 셋(RB1, RB2, RB3): **돌리지 않았다.**
- 멈춘 직후(00:14) 확인한 것: 타입 오류 0, 남은 시험 프로세스 0. 그 밖의 수치는 돌리지 않았다.
- 이어서 하려면 위 스크립트를 같은 인자로 다시 돌리면 된다(화면 하나를 옮기는 묶음은 구현·전체 테스트·검토까지 45분쯤 걸린다).

## 그 전에 끝난 것

- [x] opencode T1(16:42 끝남): 사이드바의 TriggerV2List(원본 4,158줄)를 옮기고 TriggerList 에 연결했다. 효과 98종과 `v2Else` 의 편집 칸, 서버 동작 50개. 범위 수치: 단위 11개 파일 323개 통과, 원본 교차 확인 8개 파일 186개 통과·todo 1개, 타입 오류 0, 계층 위반 0(파일 1,579개). 보고는 `node_modules/.tmp/wf/p/report-T1.md`. 원본과 다르게 남은 셋(끌기 그림, 끌기 중 자동 스크롤, 안내선)은 아래 3번에 적었다. **Sonnet 검토는 아직 안 받았다**(아래 6번).
- [x] Haiku N 묶음(11:04 끝남): 복사 단추 연결, `/none.webp` 404, 빈 DB 저장의 원본 대조(N1, 검토 통과) / 부분 고치기 상태의 덮어쓰기 막기, 분기 만들기의 번호 검사(N2, 사소한 지적 둘 — 아래 5번에 옮겨 적음).

## 1. 옮겨야 하는 화면

원본 `reference/src/lib/Others` 가운데 남은 것:

- [ ] HypaV3 창: `HypaV3Modal.svelte`(867줄)와 `HypaV3Modal/` 아래 7개, `HypaV3Progress.svelte` — 합쳐 약 2,600줄
- [ ] `PromptDiffModal.svelte`(1,842줄)
- [ ] `IrisModal.svelte`(540줄)
- [ ] `OnboardingModal.svelte`(312줄)
- [ ] `LoadoutModal.svelte`(283줄)
- [ ] `BookmarkList.svelte`(213줄)
- [ ] `CustomSidebarConfig.svelte`(175줄)
- [ ] `GridCatalog.svelte`(163줄)
- [ ] `ProTools/EasyPanel.svelte`(150줄)
- [ ] `PopupEditor.svelte`(125줄)
- [x] `AllSeperateParameters.svelte`(122줄) — 옮기고 설정에 이었다. 검토 지적(시험 둘, `overrides` 키의 틈, 교차 확인 갈래)은 고치는 중.
- [ ] `MonacoEditor.svelte`(112줄)
- [x] `QuickSettingsGUI.svelte`(28줄) — 옮기고 사이드바에 이었다(검토 통과). 단, 빠른 설정을 여는 단축키가 아직 없어 화면에서 열 길이 없다(아래 4번).
- `GithubStars.svelte`(42줄)는 원본 어디에서도 쓰이지 않아 옮기지 않는다.

허브 화면(원본 `reference/src/lib/UI/Realm`, 7개 약 800줄):

- [ ] `RealmMain`, `RealmFrame`, `RealmPopUp`, `RealmUpload`, `RealmHubIcon`, `RealmLicense`, `RealmBlockedCreators`

그 밖:

- `UI/Googli.svelte`(42줄)는 광고 영역(제외하는 기능)이라 옮기지 않는다.

## 2. 첫 화면과 조립에 잇기

위 화면을 옮긴 뒤 아래 빈자리(`notMoved`)를 실제 화면으로 바꾼다.

- [ ] `src/view/App.ts`: GridCatalog, RealmPopUp, RealmFrame, BookmarkList, HypaV3Modal, HypaV3Progress, EasyPanel, PopupEditor, LoadoutModal, OnboardingModal, IrisModal, CustomSidebarConfig
- [ ] `src/view/Mobile/MobileBody.ts`: ChatScreen, RealmMain, Settings
- [ ] `src/view/UI/MainMenu.ts`: RisuHubIcon, Hub (캐릭터를 고르지 않은 첫 화면의 본문에 지금 "옮겨지지 않은 컴포넌트" 안내가 보인다)
- [ ] `src/view/Setting/botpreset.ts`: PromptDiffModal
- [x] `src/view/Setting/Pages/SeparateParametersSection.ts`: AllSeperateParameters
- [ ] `src/view/SideBars/OnboardingEditor.ts`: OnboardingModal
- [x] `src/view/SideBars/Sidebar/content.ts`: QuickSettingsGui
- [x] `src/view/SideBars/Scripts/TriggerList.ts`: TriggerV2List (T1 이 이었다)

## 3. 브라우저에서만 되는 일의 수단(규약) 넓히기

규약의 기준은 `src/view/core/actionAttrs.ts`·`clientElements.ts` 와 `client/` 다. 지금 수단이 없어 원본과 다르게 남은 자리:

- [ ] 말풍선: 원본이 쓰는 `tippy.js`(^6.3.7)가 설치돼 있지 않다. 설치(`package.json` 변경)부터 필요하다. 원본의 `use:tooltip` 자리 전부가 대상이다.
- [ ] 한글 입력기로 조합 중일 때 Enter 를 막지 않기(원본 `DefaultChatScreen.svelte:602`). 지금은 조합 중 Enter 도 막는다. 실제 한글 입력기로는 아직 확인하지 못했다.
- [ ] 채팅 본문 안의 단추(`risu-btn`, `risu-trigger`)를 눌렀을 때 그 속성과 폼 값을 읽어 보내기(원본 `Chat.svelte:306-386`)
- [ ] 부분 고치기의 자동 hover·선택 판별(원본 `PartialEditController.svelte:477-623`)
- [ ] 끌 때 강조색 켜고 끄기, 끌기 그림을 안쪽 요소로 쓰기, 이름만 든 끌기 그림(사이드바, 프롬프트 항목, 프리셋)
- [ ] TriggerV2List 의 끌기 그림: 원본은 임시 요소를 만들어 `setDragImage` 에 쓴다(원본 `TriggerV2List.svelte:2521-2533`, `2840-2848`). 지금은 끄는 요소 자신이 그림이다.
- [ ] TriggerV2List 의 끌기 중 자동 스크롤(원본 `TriggerV2List.svelte:293-315`, 16ms 마다): 끌기 중에 `scrollTop` 을 주기적으로 바꾸는 수단이 없어 옮기지 않았다.
- [ ] TriggerV2List 의 안내선(원본 `TriggerV2List.svelte:2714-2744`): 효과 요소마다 크기를 재야 하는데 크기 재기 수단이 `self`·`#id`·`window` 만 받고 원본 요소에는 id 가 없다. 서버 계산과 그리기 함수는 있지만 지금은 안내선이 그려지지 않는다. 교차 확인도 todo 다(`parity/viewSideBarTriggerV2Interactions.test.ts:453`).
- [ ] 단축키로 "지금 캐릭터로 스크롤"(사용자 정의 window 이벤트), 모바일 제스처(원본 `hotkey.ts:377-427`)
- [ ] canvas·video 가 필요한 것: 그림 번역 놀이터의 영역 자르기와 결과 그리기, 자막 놀이터의 길이 재기와 mp3 변환, 채팅 화면 스크린샷
- [ ] 메시지 복사의 `text/html` 복사(원본 `Chat.svelte:630-855`). 지금은 글만 복사한다.
- [ ] 채팅 스크롤: 특정 메시지로 갈 때 그림 읽기 기다림과 앞쪽 더 불러오기(원본 `DefaultChatScreen.svelte:74-107`)
- [ ] 목록에 없는 값의 select 를 원본처럼 빈 칸으로 보이기
- [ ] 브라우저의 기본 글자 크기를 서버에 알리기(처음 설정 화면의 "짧은 화면" 판정이 지금 512px 고정)

## 4. 연결이 안 됐거나 구현이 없는 것

- [ ] `src/app/actions/Playground/PlaygroundImageTransActions.ts:196`, `PlaygroundSubtitleActions.ts:198, 231` (위 3번의 canvas·video 수단이 먼저)
- [ ] 채팅 화면 스크린샷(`screenShot`)
- [ ] 플러그인이 화면을 건드리는 API(`src/app/compose/browserPorts.ts` 의 `PluginUi.*`)
- [ ] 인레이 그림·소리를 내려 주는 서버 주소(`getInlayPreviewUrl`)의 실제 구현 — 지금은 시험용에만 있다
- [ ] OpenRouter 무료 모델 목록(`getFreeOpenRouterModels`) — `parity/llmOpenaiModels.test.ts:274` 의 todo
- [ ] 빠른 설정을 여는 단축키(원본 `reference/src/ts/hotkey.ts:150-151`)가 옮겨져 있지 않다. 옮길 때 연 뒤에 `openQuickSettingsPage` 를 불러야 한다(`src/app/actions/Others/QuickSettingsGUIActions.ts`).
- [ ] 설정 창이 Bot·OtherBot 쪽을 열 때 그 쪽의 '열릴 때 부르는 동작'(`BOT_SETTINGS_ACTION.open`, `OTHER_BOT_SETTINGS_ACTION.open`)을 부르지 않는다(지금 부르는 곳은 빠른 설정뿐). 원본 컴포넌트의 첫 `$effect` 에 해당하는 일이 설정 창에서는 돌지 않는다.
- [ ] AllSeperateParameters 의 가져오기가 실패하면 원본은 브라우저 기본 알림(`alert(language.noData)`)을 띄운다. 규약에 그 수단이 없어 지금은 서버 로그만 남는다.
- [ ] AllSeperateParameters 의 reasoning_effort 보정(원본 63-70행)은 칸이 열릴 때와 값을 쓴 뒤에만 돈다. 원본은 모델이 바뀔 때도 돈다.

## 5. 검토에서 나왔는데 아직 안 고친 것

- [ ] 플러그인 엔진의 기본 언어 감싸기: `Intl` 을 감싼 것이 오류 스택으로 원래 것과 구별된다(세 번 고쳤는데 남음). 감싸지 않고 플러그인 프로세스를 띄울 때 환경 변수(`LC_ALL`)로 정하는 방법이 있는데 윈도우에서는 통하지 않고, 리눅스에서 되는지는 확인하지 못했다. **정해야 한다.**
- [ ] 플러그인 코드가 보는 `Date.toString()` 의 시간대 이름 언어, 플러그인에 없는 전역(FileReader, PerformanceObserver, ErrorEvent 류, DOMRect 류)
- [ ] 사이드바가 열릴 때 부르는 동작(`A.open`)의 DB 깃발: 지금은 "DB 를 고친다"로 두고, 페이지를 열 때는 DB 를 견주어 바뀐 때만 저장한다. 그대로 둘지 **정해야 한다.**
- [ ] 브라우저가 보내는 글의 크기 상한이 없는 자리: `LazyPortalActions` 의 instance, 부분 고치기의 html·text. 한도 숫자를 **정해야 한다.** (`LazyPortal` 은 원본에서도 쓰이지 않는 컴포넌트다. 부분 고치기는 번호 범위 검사가 들어가 번호마다 쌓이는 길은 막혔다.)
- [ ] TriggerV2List 의 문서 키 입력 동작은 DB 를 고친다고 등록돼 있어, 실제로 고치지 않은 키에도 저장 표시와 모든 세션 알림이 일어난다. 처리하는 키만 보내도록 줄이는 중이고, '실제로 고친 때만 알리는' 틀을 동작 규약에 더할지는 **정해야 한다.**
- [ ] 페르소나 순서 바꾸기 도중 다른 세션이 페르소나를 더하면 그 항목이 사라질 수 있다(`PersonaSettingsActions.ts:364`)
- [ ] 채팅 메시지를 DB 가 바뀔 때마다 전부 다시 그린 뒤 바뀐 것만 보낸다(`Chats.ts:50`). 메시지가 많으면 서버가 느려질 수 있다.
- [x] 번역 표시를 되돌리는 조건에 원본의 `totalLengthPointer`(마지막 6개 메시지)를 넣었다(검토 통과).
- [ ] 컴포넌트 CSS 의 범위 class 를 아직 안 단 컴포넌트(K2 보고 기준 12개), 중첩 요소를 써야 하는 원본 컴포넌트 목록의 대조
- [x] `src/view/Setting/Settings.ts` 의 pluginMenus 계산 자리(메뉴가 보일 때만 계산. 검토 통과)
- [x] 새 저장 폴더에서 한 번 찍히는 오류 기록(`Error processing block preset` 등 다섯 블록): 원본 인코더·디코더를 실제로 돌려 견준 결과 원본도 똑같이 기록한다(`parity/saveEmptyDb.test.ts`). 고치지 않는다.
- [ ] 메시지 복사가 원본과 다른 점: 원본은 스트리밍 중이면 그때의 글을 쓰고, 서식·그림이 든 `text/html` 도 같이 복사한다(`ChatActions.ts:345-361`, 원본 `Chat.svelte:628-860`). 위 3번의 `text/html` 복사와 같이 한다.
- [ ] `showGenerationInfo` 가 번호 -1 을 받는 경우(원본 `Chat.svelte:452-456`): 원본에서는 BookmarkList 가 그렇게 부른다. BookmarkList 를 옮길 때 같이 한다.
- [ ] `CHAT_ACTION.savePartialEdit`(`ChatActions.ts:221-230`)는 브라우저가 보낸 글을 원점 확인 없이 지금 채팅의 메시지에 쓴다. 화면에서 부르는 곳은 없다. 지울지 원점 확인을 걸지 **정해야 한다.**
- [x] 부분 고치기 동작들이 메시지 번호의 범위를 본다(-1 과 0 이상 메시지 수 미만만. 검토 통과).
- [ ] 숨겨진 편집·부분 고치기 상태가 같은 채팅으로 돌아오면 다시 나타난다(원본은 컴포넌트가 없어지며 사라진다).

## 6. 확인

- [ ] 전체 테스트와 원본 교차 확인 수치(T1 이 끝난 뒤로는 T1 범위만 돌렸다)
- [x] opencode 가 옮긴 TriggerV2List 의 Sonnet 검토(23:21): 고칠 것 4건과 사소한 것 1건 — 항목 위에 놓을 때 놓이는 자리가 원본과 다름, 효과의 `indent` 값으로 CSS 를 끼워 넣을 수 있음(보안), 키 입력마다 DB 변경 처리, 고른 분류의 보정이 일부에서만 돎, 키의 기본 동작 막기 없음. 고치는 중(`node_modules/.tmp/wf/p/result-RT.md`). 값의 자리·필드 허용 목록·가져오기·내보내기·저장 로직은 원본과 같다고 확인됐다.
- [ ] 실제 브라우저로 더 써 보기: 설정 창의 모든 쪽, 사이드바의 캐릭터 설정·로어북·정규식·트리거 편집, 한글 입력기로 조합 중 Enter, 모바일 화면, 파일 올리기·내려받기, 카드 가져오기·내보내기, 플러그인 싣기, 브라우저를 끈 뒤 서버가 끝까지 처리하는지
- [ ] 운용 서버(리눅스 ARM)에 올려 돌려 보기 — **승인 없이는 하지 않는다.**

## 7. 운용 메모

- opencode 는 `node_modules/.tmp/wf/oc-run2.sh` 로 띄운다(앱에서 끄면 10초 안에 스스로 정리하고 끝난다. 시험으로 확인). 옛 `oc-run.sh` 는 앱에서 꺼도 프로세스가 남으므로 쓰지 않는다(파일은 아직 지우지 않았다).
- opencode 실행이 도중에 끊기면 그 세션은 "처리 중"으로 남아 이어 붙일 수 없다. 새 실행을 띄우고 앞 실행의 작업 메모를 읽게 해서 이어 간다(T1 을 이렇게 마무리했다).
- opencode 지시문에는 다른 작업자가 끝내야 풀리는 조건을 넣지 않는다(넣었다가 30분 넘게 멈춘 적이 있다).
- Haiku 작업자의 지시문에 "고쳐도 되는 파일"을 적을 때, 그 일이 깨뜨릴 시험 파일과 연결 파일까지 넣는다(빠뜨려서 다음 묶음으로 넘어간 일이 세 번 있었다).
- 지시문·보고·검토 결과는 `node_modules/.tmp/wf/` 아래에 있다(`k/`, `p/`, `g/`). 저장소에는 들어가지 않는다.
- git 커밋은 하지 않는다(일부러). 작업자는 git·gh 명령을 쓰지 않는다. Sonnet 검토자가 지시를 어기고 실행한 일이 두 번 있었다(`git status` 한 번, `git --version` 한 번 — 둘 다 읽기 명령, 누적 9건째). opencode 작업자는 `git status` 를 한 번 시도했는데 권한 설정이 막았다(실행되지 않음).
- `/none.webp` 는 원본 서버처럼 로그인하지 않아도 내려 준다(묻지 않고 정한 것).

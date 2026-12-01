// 설정 항목의 onChange·onClick 이 부르는 바깥 일. 원본의 설정 항목 데이터는 이런 일을 모듈 전역(alert.ts, globalApi, util.ts, gui/*, lang, 스토어)으로 불렀다.
// 서버판은 항목의 함수가 이 묶음을 인자로 받는다(AGENTS.md 구조 > 규칙: 모듈 전역 금지). 묶음은 그 동작을 일으킨 세션을 위해 연결하는 쪽(src/app/compose)이 만든다.
//
// 원본에서 부르던 것 → 여기
//   changeLanguage, language (src/lang)                            → changeLanguage, language
//   sleep (util.ts)                                                → sleep
//   alertSelect, alertNormal, alertConfirm, alertError, alertWait  → dialog (src/ports/userDialog.ts 의 UserDialog 에서 쓰는 것만)
//   downloadFile (globalApi.svelte.ts)                             → downloadFile
//   selectFileByDom (util.ts)                                      → pickFiles
//   exportLLMCacheAsJSON, importLLMCacheFromJSON, clearLLMCache    → translationCache (src/engine/contracts/translate.ts 의 같은 이름 함수)
//   updateTextThemeAndCSS (gui/colorscheme.ts), updateGuisize (gui/guisize.ts), updateAnimationSpeed (gui/animation.ts) → theme (브라우저에 적용하는 일이다)
//   changeFullscreen (util.ts)                                     → changeFullscreen
//   CustomGUISettingMenuStore (stores.svelte.ts)                   → stores.CustomGUISettingMenuStore
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import type { DownloadFile, PickedFile } from '../shared/fileTransfer'

export interface SettingEnv {
    // 지금 고른 언어의 표(원본의 모듈 전역 language). 항목의 함수가 불리는 그때의 표를 읽는다.
    readonly language: LanguageTable
    // 원본: reference/src/lang/index.ts:13 (changeLanguage). 이 서버에서 고른 언어 표를 바꾼다.
    changeLanguage(name: string): void
    // 원본: reference/src/ts/util.ts 의 sleep
    sleep(ms: number): Promise<void>
    dialog: Pick<UserDialog, 'alertSelect' | 'alertNormal' | 'alertConfirm' | 'alertError' | 'alertWait'>
    // 원본: reference/src/ts/globalApi.svelte.ts:69 (downloadFile)
    downloadFile(file: DownloadFile): Promise<void>
    // 원본: navigator.clipboard.writeText(text) (SettingsExportButtons.svelte:69). 브라우저 명령을 연결한 쪽에서 넣는다.
    copyText?(text: string): Promise<void>
    // 원본: reference/src/ts/util.ts:166-201 의 selectFileByDom(accept, multiple). 기본은 'single', 취소하면 빈 목록.
    pickFiles(accept: string[], multiple?: 'multiple' | 'single'): Promise<PickedFile[]>
    translationCache: {
        // 원본: reference/src/ts/translator/translator.ts:597
        exportLLMCacheAsJSON(): Promise<Record<string, string>>
        // 원본: reference/src/ts/translator/translator.ts:605
        importLLMCacheFromJSON(data: Record<string, string>): Promise<{ count: number, failed: number }>
        // 원본: reference/src/ts/translator/translator.ts:619
        clearLLMCache(): Promise<void>
    }
    theme: {
        // 원본: reference/src/ts/gui/colorscheme.ts 의 updateTextThemeAndCSS
        updateTextThemeAndCSS(): void
        // 원본: reference/src/ts/gui/guisize.ts:9-19 (updateGuisize)
        updateGuisize(): void
        // 원본: reference/src/ts/gui/animation.ts 의 updateAnimationSpeed
        updateAnimationSpeed(): void
    }
    // 원본: reference/src/ts/util.ts:221-230 (changeFullscreen)
    changeFullscreen(): Promise<void>
    stores: {
        CustomGUISettingMenuStore: Store<boolean>
    }
}

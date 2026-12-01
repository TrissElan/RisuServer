// 원본: reference/src/ts/setting/languageSettingsData.svelte.ts
// 항목 데이터는 그대로이다. 원본이 모듈 전역을 부르던 자리는 이렇게 돌렸다.
//   langState($state, 이 파일이 내보내던 것)  → SettingContext.langState (세션의 langState 스토어 값. src/app/session/sessionStores.ts)
//   alertSelect·alertNormal·alertConfirm·alertError·alertWait, downloadFile, selectFileByDom, sleep, changeLanguage, language,
//   exportLLMCacheAsJSON·importLLMCacheFromJSON·clearLLMCache → 항목 함수의 마지막 인자 SettingEnv (./env.ts)
// downloadFile 은 원본이 파일 이름과 바이트를 따로 받았고, 서버판은 { name, data } 이다. selectFileByDom 이 돌려주던 File 은 { name, data } 이고 글은 data 를 UTF-8 로 푼다.
// 원본 파일 이름의 .svelte 는 langState 의 룬($state) 때문이었다. 룬은 없어져 일반 파일이다.
/**
 * Language Settings Data
 * 
 * Data-driven definition for LanguageSettings page.
 * Uses `.svelte.ts` extension to support reactive `langState` via Svelte 5 runes.
 */

import type { SettingItem } from './types'
import { isTauri } from './platform'
import { languageEnglish } from '../../shared/lang/en'

export const languageSettingsItems: SettingItem[] = [
    {
        id: 'lang.header',
        type: 'header',
        labelKey: 'language',
        options: { level: 'h2' },
    },

    // UI Language
    {
        id: 'lang.uiLanguage',
        type: 'select',
        labelKey: 'UiLanguage',
        bindKey: 'language',
        classes: 'mt-4',
        options: {
            selectOptions: [
                { value: 'de', label: 'Deutsch' },
                { value: 'en', label: 'English' },
                { value: 'ko', label: '한국어' },
                { value: 'cn', label: '中文' },
                { value: 'zh-Hant', label: '中文(繁體)' },
                { value: 'vi', label: 'Tiếng Việt' },
                { value: 'translang', label: '[Translate in your own language]' },
            ],
        },
        onChange: async (val, ctx, env) => {
            if (val === 'translang') {
                const j = await env.dialog.alertSelect([
                    'Continue Translating Existing Language',
                    'Make a new language',
                ]);

                if (parseInt(j) === 0) {
                    const langs = ['de', 'ko', 'cn', 'vi', 'zh-Hant'];
                    const lang = parseInt(await env.dialog.alertSelect(langs));
                    env.changeLanguage(langs[lang]);
                    void env.downloadFile({
                        name: 'lang.json',
                        data: new TextEncoder().encode(JSON.stringify(env.language, null, 4)),
                    });
                    env.dialog.alertNormal(
                        'Downloaded JSON, translate it, and send it to the dev by discord DM and email. I will add it to the next version.',
                    );
                } else {
                    void env.downloadFile({
                        name: 'lang.json',
                        data: new TextEncoder().encode(JSON.stringify(languageEnglish, null, 4)),
                    });
                    env.dialog.alertNormal(
                        'Downloaded JSON, translate it, and send it to the dev by discord DM and email. I will add it to the next version.',
                    );
                }

                ctx.db.language = 'en';
            }

            await env.sleep(10);
            env.changeLanguage(ctx.db.language);
            ctx.langState.changed = true;
        },
    },

    {
        id: 'lang.restartWarn',
        type: 'header',
        fallbackLabel: 'Close the settings to take effect',
        options: { level: 'span' },
        classes: 'bg-red-500 text-sm',
        condition: (ctx) => ctx.langState.changed,
    },

    // Translator Base
    {
        id: 'lang.translatorLang',
        type: 'select',
        labelKey: 'translatorLanguage',
        bindKey: 'translator',
        classes: 'mt-4',
        options: {
            selectOptions: [
                { value: '', labelKey: 'disabled' },
                { value: 'ko', label: 'Korean' },
                { value: 'ru', label: 'Russian' },
                { value: 'zh', label: 'Chinese' },
                { value: 'zh-TW', label: 'Chinese (Traditional)', condition: (ctx) => ctx.db.translatorType === 'google' },
                { value: 'fa', label: 'Persian (Farsi)', condition: (ctx) => ctx.db.translatorType === 'google' },
                { value: 'ja', label: 'Japanese' },
                { value: 'fr', label: 'French' },
                { value: 'es', label: 'Spanish' },
                { value: 'pt', label: 'Portuguese' },
                { value: 'de', label: 'German' },
                { value: 'id', label: 'Indonesian' },
                { value: 'ms', label: 'Malaysian' },
                { value: 'uk', label: 'Ukranian' },
            ],
        },
    },

    {
        id: 'lang.translatorType',
        type: 'select',
        labelKey: 'translatorType',
        bindKey: 'translatorType',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator,
        options: {
            selectOptions: [
                { value: 'google', label: 'Google' },
                { value: 'deepl', label: 'DeepL' },
                { value: 'llm', label: 'Ax. Model' },
                { value: 'deeplX', label: 'DeepL X' },
                // 'bergamot'(Firefox) 선택지는 고를 수 있는 목록에서 뺐다. AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능(Bergamot 번역기)
            ],
            // 옛 세이브에 이 값이 들어 있으면 선택지 재설정이 바꾸지 않는다(판별 분기는 남긴다). 번역은 엔진(translateText)이 지원하지 않는 기능이라는 오류를 낸다.
            excludedValues: ['bergamot'],
        },
    },

    // Translator Specific Configurations
    {
        id: 'lang.deeplWebWarn',
        type: 'header',
        labelKey: 'webdeeplwarn',
        options: { level: 'warning' },
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'deepl' && !isTauri,
    },

    {
        id: 'lang.deeplKey',
        type: 'text',
        labelKey: 'deeplKey',
        bindPath: 'deeplOptions.key',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'deepl',
    },

    {
        id: 'lang.deeplFree',
        type: 'check',
        labelKey: 'deeplFreeKey',
        bindPath: 'deeplOptions.freeApi',
        classes: 'mt-2',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'deepl',
    },

    {
        id: 'lang.deeplXUrl',
        type: 'text',
        labelKey: 'deeplXUrl',
        bindPath: 'deeplXOptions.url',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'deeplX',
    },

    {
        id: 'lang.deeplXToken',
        type: 'text',
        labelKey: 'deeplXToken',
        bindPath: 'deeplXOptions.token',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'deeplX',
    },

    {
        id: 'lang.llmPresets',
        type: 'custom',
        componentId: 'TranslatorPresetSettings',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'llm',
    },

    {
        id: 'lang.googleSourceLang',
        type: 'select',
        labelKey: 'sourceLanguage',
        bindKey: 'translatorInputLanguage',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'google',
        options: {
            selectOptions: [
                { value: 'auto', label: 'Auto' },
                { value: 'en', label: 'English' },
                { value: 'zh', label: 'Chinese' },
                { value: 'ja', label: 'Japanese' },
                { value: 'ko', label: 'Korean' },
                { value: 'fr', label: 'French' },
                { value: 'es', label: 'Spanish' },
                { value: 'de', label: 'German' },
                { value: 'ru', label: 'Russian' },
            ],
        },
    },

    // 'lang.bergamotHtml'(Firefox 번역기의 HTML 번역 체크 칸) 항목은 뺐다. AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능(Bergamot 번역기)

    // General Translation Options
    // 'lang.autoTranslate'(자동 번역)과 'lang.autoTranslateCachedOnly'(캐시된 번역만 쓰기) 항목은 뺐다. AGENTS.md 제외하는 기능 > 자동 번역
    {
        id: 'lang.combineTranslation',
        type: 'check',
        labelKey: 'combineTranslation',
        bindKey: 'combineTranslation',
        helpKey: 'combineTranslation',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator,
    },

    {
        id: 'lang.legacyTranslation',
        type: 'check',
        labelKey: 'legacyTranslation',
        bindKey: 'legacyTranslation',
        helpKey: 'legacyTranslation',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator,
    },

    {
        id: 'lang.translateBeforeHTML',
        type: 'check',
        labelKey: 'translateBeforeHTMLFormatting',
        bindKey: 'translateBeforeHTMLFormatting',
        helpKey: 'translateBeforeHTMLFormatting',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'llm',
    },

    // Translation Cache
    {
        id: 'lang.exportCache',
        type: 'button',
        labelKey: 'exportTranslationCache',
        classes: 'mt-4',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'llm',
        options: {
            onClick: async (env) => {
                env.dialog.alertWait(env.language.loading);
                try {
                    const cache = await env.translationCache.exportLLMCacheAsJSON();
                    const entries = Object.keys(cache).length;
                    if (entries === 0) {
                        env.dialog.alertNormal(env.language.exportTranslationCacheEmpty);
                        return;
                    }
                    const json = JSON.stringify(cache, null, 2);
                    await env.downloadFile({ name: 'translation_cache.json', data: new TextEncoder().encode(json) });
                    env.dialog.alertNormal(env.language.exportTranslationCacheSuccess);
                } catch (e: any) {
                    env.dialog.alertError(e.message);
                }
            },
        },
    },

    {
        id: 'lang.importCache',
        type: 'button',
        labelKey: 'importTranslationCache',
        classes: 'mt-2',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'llm',
        options: {
            onClick: async (env) => {
                try {
                    const files = await env.pickFiles(['.json']);
                    if (!files || files.length === 0) return;
                    if (!files[0].name.endsWith('.json')) {
                        env.dialog.alertError('Invalid file type. Please select a .json file.');
                        return;
                    }
                    const text = new TextDecoder().decode(files[0].data);
                    const data = JSON.parse(text);
                    if (typeof data !== 'object' || Array.isArray(data)) {
                        env.dialog.alertError('Invalid JSON format');
                        return;
                    }
                    for (const [key, value] of Object.entries(data)) {
                        if (typeof key !== 'string' || typeof value !== 'string') {
                            env.dialog.alertError('Invalid JSON format');
                            return;
                        }
                    }
                    const confirmed = await env.dialog.alertConfirm(env.language.importTranslationCacheConfirm);
                    if (!confirmed) return;
                    env.dialog.alertWait(env.language.loading);
                    const { count, failed } = await env.translationCache.importLLMCacheFromJSON(
                        data as Record<string, string>,
                    );
                    if (failed > 0) {
                        env.dialog.alertError(
                            env.language.importTranslationCacheFailed
                                .replace('{0}', String(count))
                                .replace('{1}', String(failed)),
                        );
                    } else {
                        env.dialog.alertNormal(
                            env.language.importTranslationCacheSuccess.replace('{0}', String(count)),
                        );
                    }
                } catch (e: any) {
                    env.dialog.alertError(e.message);
                }
            },
        },
    },

    {
        id: 'lang.clearCache',
        type: 'button',
        labelKey: 'clearTranslationCache',
        classes: 'mt-2',
        condition: (ctx) => !!ctx.db.translator && ctx.db.translatorType === 'llm',
        options: {
            onClick: async (env) => {
                try {
                    const confirmed = await env.dialog.alertConfirm(env.language.clearTranslationCacheConfirm);
                    if (!confirmed) return;
                    env.dialog.alertWait(env.language.loading);
                    await env.translationCache.clearLLMCache();
                    env.dialog.alertNormal(env.language.clearTranslationCacheSuccess);
                } catch (e: any) {
                    env.dialog.alertError(e.message);
                }
            },
        },
    },
];

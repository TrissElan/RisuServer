// 불러온 데이터베이스를 최신 형식으로 고친다.
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import { checkCharOrder, updateLorebooks } from '../../domain/characterFormat'
import { defaultJailbreak, defaultMainPrompt, oldJailbreak, oldMainPrompt } from '../../domain/defaultPrompts'
import { defaultSdDataFunc } from '../../domain/image'
import { normalizeDatabase } from '../../domain/normalize'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import { checkNullish } from '../../shared/text'

export interface CheckNewFormatDeps {
    db: Store<Database | null>
    presetTemplate: botPreset
    clock: Clock
    ids: IdGenerator
    dialog: UserDialog
    logger: Logger
    /** 원본의 language (데이터베이스의 language 로 고른 표) */
    language: LanguageTable
}

// 원본: reference/src/ts/bootstrap.ts:338-510
export async function checkNewFormat(deps: CheckNewFormatDeps): Promise<void> {
    const { ids, dialog, logger, clock, language } = deps
    const db = deps.db.get() as Database

    // Check data integrity
    db.characters = (db.characters.map((v: any) => {
        if (!v) {
            return null;
        }
        v.chaId ??= ids.uuid();
        v.type ??= 'character';
        v.chatPage ??= 0;
        v.chats ??= [];
        v.customscript ??= [];
        v.firstMessage ??= '';
        v.globalLore ??= [];
        v.name ??= '';
        v.viewScreen ??= 'none';
        v.emotionImages = v.emotionImages ?? [];

        if (v.type === 'character') {
            v.bias ??= [];
            v.characterVersion ??= '';
            v.creator ??= '';
            v.desc ??= '';
            v.utilityBot ??= false;
            v.tags ??= [];
            v.systemPrompt ??= '';
            v.scenario ??= '';
        }
        return v;
    }) as any[]).filter((v) => {
        return v !== null;
    });

    db.modules = await Promise.all((db.modules ?? []).map(async (v) => {
        if (v?.lorebook) {
            if (!Array.isArray(v.lorebook)) {
                logger.error('Critical: Invalid lorebook format detected in module');
                logger.error('Module data:', JSON.stringify(v, null, 2));

                // Alert user about corrupted data
                dialog.alertError(language.bootstrap.dataCorruptionDetected(v.name || 'Unknown', typeof v.lorebook));
                await dialog.waitAlert();

                // Ask if user wants to report the issue
                const shouldReport = await dialog.alertConfirm(language.bootstrap.reportErrorQuestion);

                if (shouldReport) {
                    try {
                        // Collect diagnostic information (without personal data)
                        const diagnosticInfo = {
                            timestamp: new Date(clock.now()).toISOString(),
                            moduleName: v.name || 'Unknown',
                            lorebookType: typeof v.lorebook,
                            lorebookValue: JSON.stringify(v.lorebook).substring(0, 500), // First 500 chars only
                            isArray: Array.isArray(v.lorebook),
                            keys: v.lorebook ? Object.keys(v.lorebook).join(', ') : 'N/A',
                            formatVersion: db.formatversion || 'Unknown'
                        };

                        // Show the diagnostic info and allow user to copy or send
                        const reportData = JSON.stringify(diagnosticInfo, null, 2);
                        dialog.alertMd(language.bootstrap.diagnosticInformation(reportData));
                        await dialog.waitAlert();

                        logger.info('Diagnostic information for developers:', diagnosticInfo);
                    } catch (reportError) {
                        logger.error('Failed to generate diagnostic report:', reportError);
                    }
                }

                // Ask if user wants to reset the data
                const shouldReset = await dialog.alertConfirm(language.bootstrap.resetLorebookQuestion);

                if (shouldReset) {
                    v.lorebook = [];
                    logger.info('Lorebook reset to empty array by user choice');
                } else {
                    logger.warn('User chose to keep corrupted lorebook data');
                }
            } else {
                v.lorebook = updateLorebooks(v.lorebook);
            }
        }
        return v
    }));

    db.modules = db.modules.filter((v) => {
        return v !== null && v !== undefined;
    });

    db.personas = (db.personas ?? []).map((v) => {
        v.id ??= ids.uuid()
        return v
    }).filter((v) => {
        return v !== null && v !== undefined;
    });

    if (!db.formatversion) {
        const checkClean = (data: string) => {

            if (data.startsWith('assets') || (data.length < 3)) {
                return data
            }
            else {
                const d = 'assets/' + (data.replace(/\\/g, '/').split('assets/')[1])
                if (!d) {
                    return data
                }
                return d;
            }
        }

        db.customBackground = checkClean(db.customBackground);
        db.userIcon = checkClean(db.userIcon);

        for (let i = 0; i < db.characters.length; i++) {
            if (db.characters[i].image) {
                db.characters[i].image = checkClean(db.characters[i].image as string);
            }
            if (db.characters[i].emotionImages) {
                for (let i2 = 0; i2 < db.characters[i].emotionImages.length; i2++) {
                    if (db.characters[i].emotionImages[i2] && db.characters[i].emotionImages[i2].length >= 2) {
                        db.characters[i].emotionImages[i2][1] = checkClean(db.characters[i].emotionImages[i2][1]);
                    }
                }
            }
        }

        db.formatversion = 2;
    }
    if (db.formatversion < 3) {
        for (let i = 0; i < db.characters.length; i++) {
            const cha = db.characters[i];
            if (cha.type === 'character') {
                if (checkNullish(cha.sdData)) {
                    cha.sdData = defaultSdDataFunc();
                }
            }
        }

        db.formatversion = 3;
    }
    if (db.formatversion < 4) {
        //migration removed due to issues
        db.formatversion = 4;
    }
    if (db.formatversion < 5) {
        if (db.loreBookToken < 8000) {
            db.loreBookToken = 8000;
        }
        db.formatversion = 5;
    }
    if (!db.characterOrder) {
        db.characterOrder = [];
    }
    if (db.mainPrompt === oldMainPrompt) {
        db.mainPrompt = defaultMainPrompt;
    }
    if (db.mainPrompt === oldJailbreak) {
        db.mainPrompt = defaultJailbreak;
    }
    for (let i = 0; i < db.characters.length; i++) {
        const trashTime = db.characters[i].trashTime;
        const targetTrashTime = trashTime ? trashTime + 1000 * 60 * 60 * 24 * 3 : 0;
        if (trashTime && targetTrashTime < clock.now()) {
            db.characters.splice(i, 1);
            i--;
        }
    }
    deps.db.set(normalizeDatabase(db, deps.presetTemplate));
    checkCharOrder(db);
}

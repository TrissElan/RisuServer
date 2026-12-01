// hypaMemoryV3 의 두 구현(기본, 실험)이 똑같이 시작하는 부분: 비율 검사, 저장된 데이터 읽기, 요약을 이어갈 자리 찾기.
import type { OpenAIChat, Chat } from '../../../domain/chat'
import type { HypaV3Data, HypaV3Settings } from '../../../domain/memory'
import type { ChatTokenizer } from '../../contracts/tokenizer'
import { logPrefix } from './constants'
import { cleanOrphanedSummary, toHypaV3Data } from './dataFormat'
import type { HypaV3Environment, HypaV3Result } from './types'

// 원본: reference/src/ts/process/memory/hypav3.ts:191-198 (Exp), 970-977 (Main)
export function validateRatios(
    settings: HypaV3Settings,
    currentTokens: number,
    chats: OpenAIChat[]
): HypaV3Result | null {
    if (settings.recentMemoryRatio + settings.similarMemoryRatio > 1) {
        return {
            currentTokens,
            chats,
            error: `${logPrefix} The sum of Recent Memory Ratio and Similar Memory Ratio is greater than 1.`,
        };
    }

    return null;
}

// 원본: reference/src/ts/process/memory/hypav3.ts:203-208 (Exp), 982-992 (Main)
// 저장된 데이터를 읽고, 설정이 꺼 두지 않았으면 채팅에 없는 메모를 가진 요약을 지운다.
export function loadHypaV3Data(
    env: HypaV3Environment,
    chats: OpenAIChat[],
    room: Chat,
    settings: HypaV3Settings
): HypaV3Data {
    // Load existing hypa data if available
    const data: HypaV3Data = room.hypaV3Data
        ? toHypaV3Data(room.hypaV3Data)
        : {
            summaries: [],
        };

    // Clean orphaned summaries
    if (!settings.preserveOrphanedMemory) {
        cleanOrphanedSummary(env, chats, data);
    }

    return data;
}

// 원본: reference/src/ts/process/memory/hypav3.ts:215-235 (Exp), 994-1014 (Main)
// 마지막 요약이 가리키는 채팅 다음부터 요약을 이어간다. 이미 요약된 채팅의 토큰은 현재 토큰에서 뺀다.
export async function findStartIndex(
    env: HypaV3Environment,
    chats: OpenAIChat[],
    data: HypaV3Data,
    currentTokens: number,
    tokenizer: ChatTokenizer
): Promise<{ startIdx: number; currentTokens: number }> {
    // Determine starting index
    let startIdx = 0;

    if (data.summaries.length > 0) {
        const lastSummary = data.summaries.at(-1)!;
        const lastChatIndex = chats.findIndex(
            (chat) => chat.memo === [...lastSummary.chatMemos].at(-1)
        );

        if (lastChatIndex !== -1) {
            startIdx = lastChatIndex + 1;

            // Exclude tokens from summarized chats
            const summarizedChats = chats.slice(0, lastChatIndex + 1);
            for (const chat of summarizedChats) {
                currentTokens -= await tokenizer.tokenizeChat(chat);
            }
        }
    }

    env.logger?.debug(logPrefix, "Starting index:", startIdx);

    return { startIdx, currentTokens };
}

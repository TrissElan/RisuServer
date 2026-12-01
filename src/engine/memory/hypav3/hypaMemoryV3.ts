// hypaMemoryV3: 채팅이 최대 문맥을 넘으면 앞부분을 요약해 두고, 중요·최근·비슷한·무작위 요약을 토큰 비율대로 골라 채팅 앞에 붙인다.
import type { Chat, OpenAIChat } from '../../../domain/chat'
import type { ChatTokenizer } from '../../contracts/tokenizer'
import { logPrefix } from './constants'
import { hypaMemoryV3Main } from './hypaMemoryV3Main'
import { hypaMemoryV3MainExp } from './hypaMemoryV3Exp'
import { getCurrentHypaV3Preset } from './preset'
import type { HypaV3Environment, HypaV3Result } from './types'

// 원본: reference/src/ts/process/memory/hypav3.ts:122-178
// 원본의 매개변수 char(캐릭터)는 본문에서 쓰이지 않아 받지 않는다.
// 원본 finally 의 unloadEngine(브라우저 안 요약 모델 내리기)은 제외 기능이라 옮기지 않았다.
export async function hypaMemoryV3(
    env: HypaV3Environment,
    chats: OpenAIChat[],
    currentTokens: number,
    maxContextTokens: number,
    room: Chat,
    tokenizer: ChatTokenizer
): Promise<HypaV3Result> {
    const settings = getCurrentHypaV3Preset(env.getDb()).settings;

    try {
        if (settings.useExperimentalImpl) {
            env.logger?.debug(logPrefix, "Using experimental implementation.");

            return await hypaMemoryV3MainExp(
                env,
                chats,
                currentTokens,
                maxContextTokens,
                room,
                tokenizer
            );
        }

        return await hypaMemoryV3Main(
            env,
            chats,
            currentTokens,
            maxContextTokens,
            room,
            tokenizer
        );
    } catch (error) {
        if (error instanceof Error) {
            // Standard Error instance
            error.message = `${logPrefix} ${error.message}`;
            throw error;
        }

        // Fallback for non-Error object
        let errorMessage: string;

        try {
            errorMessage = JSON.stringify(error);
        } catch {
            errorMessage = String(error);
        }

        throw new Error(`${logPrefix} ${errorMessage}`);
    }
}

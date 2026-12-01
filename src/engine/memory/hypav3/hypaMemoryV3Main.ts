// hypaMemoryV3 의 기본 구현. 요약을 한 번에 하나씩 순서대로 요청하고, 비슷한 기억은 HypaProcesserEx 로 찾는다.
import type { Chat, OpenAIChat } from '../../../domain/chat'
import type { Summary } from '../../../domain/memory'
import type { ChatTokenizer } from '../../contracts/tokenizer'
import { logPrefix, memoryPromptTag, summarySeparator } from './constants'
import { toSerializableHypaV3Data, wrapWithXml } from './dataFormat'
import {
    saveSelectionMetrics,
    selectImportantSummaries,
    selectRandomSummaries,
    selectRecentSummaries,
    sortChronologically,
} from './memorySelection'
import { findStartIndex, loadHypaV3Data, validateRatios } from './prepare'
import { getCurrentHypaV3Preset } from './preset'
import { selectSimilarSummariesLegacy } from './similarSelection'
import { summarize } from './summarize'
import type { HypaV3Environment, HypaV3Result } from './types'

// 원본: reference/src/ts/process/memory/hypav3.ts:959-1622
export async function hypaMemoryV3Main(
    env: HypaV3Environment,
    chats: OpenAIChat[],
    currentTokens: number,
    maxContextTokens: number,
    room: Chat,
    tokenizer: ChatTokenizer
): Promise<HypaV3Result> {
    const db = env.getDb();
    const settings = getCurrentHypaV3Preset(db).settings;

    // Validate settings
    const invalid = validateRatios(settings, currentTokens, chats);
    if (invalid) {
        return invalid;
    }

    // Initial token correction
    currentTokens -= db.maxResponse;

    // Load existing hypa data if available
    const data = loadHypaV3Data(env, chats, room, settings);

    // Determine starting index
    const start = await findStartIndex(env, chats, data, currentTokens, tokenizer);
    let startIdx = start.startIdx;
    currentTokens = start.currentTokens;

    // Reserve memory tokens
    const emptyMemoryTokens = await tokenizer.tokenizeChat({
        role: "system",
        content: wrapWithXml(memoryPromptTag, ""),
    });
    const memoryTokens = Math.floor(
        maxContextTokens * settings.memoryTokensRatio
    );
    const shouldReserveEmptyMemoryTokens =
        data.summaries.length === 0 &&
        currentTokens + emptyMemoryTokens <= maxContextTokens;
    let availableMemoryTokens = shouldReserveEmptyMemoryTokens
        ? 0
        : memoryTokens - emptyMemoryTokens;

    if (shouldReserveEmptyMemoryTokens) {
        currentTokens += emptyMemoryTokens;
        env.logger?.debug(logPrefix, "Reserved empty memory tokens:", emptyMemoryTokens);
    } else {
        currentTokens += memoryTokens;
        env.logger?.debug(logPrefix, "Reserved max memory tokens:", memoryTokens);
    }

    // If summarization is needed
    const summarizationMode = currentTokens > maxContextTokens;
    const targetTokens =
        maxContextTokens * (1 - settings.extraSummarizationRatio);

    while (summarizationMode) {
        if (currentTokens <= targetTokens) {
            break;
        }

        if (chats.length - startIdx <= settings.queryChatCount) {
            if (currentTokens <= maxContextTokens) {
                break;
            } else {
                return {
                    currentTokens,
                    chats,
                    error: `${logPrefix} Cannot summarize further: input token count (${currentTokens}) exceeds max context size (${maxContextTokens}), but minimum ${settings.queryChatCount} messages required.`,
                    memory: toSerializableHypaV3Data(data),
                };
            }
        }

        const toSummarize: OpenAIChat[] = [];
        const endIdx = Math.min(
            startIdx + settings.maxChatsPerSummary,
            chats.length - settings.queryChatCount
        );
        let toSummarizeTokens = 0;

        env.logger?.debug(
            logPrefix,
            "Evaluating summarization batch:",
            "\nCurrent Tokens:",
            currentTokens,
            "\nMax Context Tokens:",
            maxContextTokens,
            "\nStart Index:",
            startIdx,
            "\nEnd Index:",
            endIdx,
            "\nChat Count:",
            endIdx - startIdx,
            "\nMax Chats Per Summary:",
            settings.maxChatsPerSummary
        );

        for (let i = startIdx; i < endIdx; i++) {
            const chat = chats[i];
            const chatTokens = await tokenizer.tokenizeChat(chat);

            toSummarizeTokens += chatTokens;

            if (
                chat.name === "example_user" ||
                chat.name === "example_assistant" ||
                chat.memo === "NewChatExample"
            ) {
                env.logger?.debug(logPrefix, `Skipping example chat at index ${i}`);
                continue;
            }

            if (chat.memo === "NewChat") {
                env.logger?.debug(logPrefix, `Skipping new chat at index ${i}`);
                continue;
            }

            if (chat.content.trim().length === 0) {
                env.logger?.debug(logPrefix, `Skipping empty chat at index ${i}`);
                continue;
            }

            if (settings.doNotSummarizeUserMessage && chat.role === "user") {
                env.logger?.debug(logPrefix, `Skipping user role at index ${i}`);
                continue;
            }

            toSummarize.push(chat);
        }

        // Stop summarization if further reduction would go below target tokens (unless we're over max tokens)
        if (
            currentTokens <= maxContextTokens &&
            currentTokens - toSummarizeTokens < targetTokens
        ) {
            env.logger?.debug(
                logPrefix,
                "Stopping summarization:",
                `\ncurrentTokens(${currentTokens}) - toSummarizeTokens(${toSummarizeTokens}) < targetTokens(${targetTokens})`
            );
            break;
        }

        // Attempt summarization
        if (toSummarize.length > 0) {
            env.logger?.debug(
                logPrefix,
                "Attempting summarization:",
                "\nTarget:",
                toSummarize
            );

            try {
                const summarizeResult = await summarize(env, toSummarize);

                data.summaries.push({
                    text: summarizeResult,
                    chatMemos: new Set(toSummarize.map((chat) => chat.memo as string)),
                    isImportant: false,
                    categoryId: undefined,
                    tags: [],
                });
            } catch (error) {
                env.logger?.debug(logPrefix, "Summarization failed:", `\n${error}`);

                return {
                    currentTokens,
                    chats,
                    error: `${logPrefix} Summarization failed: ${error}`,
                    memory: toSerializableHypaV3Data(data),
                };
            }
        }

        currentTokens -= toSummarizeTokens;
        startIdx = endIdx;
    }

    env.logger?.debug(
        logPrefix,
        `${summarizationMode ? "Completed" : "Skipped"} summarization phase:`,
        "\nCurrent Tokens:",
        currentTokens,
        "\nMax Context Tokens:",
        maxContextTokens,
        "\nAvailable Memory Tokens:",
        availableMemoryTokens
    );

    // Early return if no summaries
    if (data.summaries.length === 0) {
        // Generate final memory prompt
        const memory = wrapWithXml(memoryPromptTag, "");

        const newChats: OpenAIChat[] = [
            {
                role: "system",
                content: memory,
                memo: "supaMemory",
            },
            ...chats.slice(startIdx),
        ];

        env.logger?.debug(
            logPrefix,
            "Exiting function:",
            "\nCurrent Tokens:",
            currentTokens,
            "\nAll chats, including memory prompt:",
            newChats,
            "\nMemory Data:",
            data
        );

        return {
            currentTokens,
            chats: newChats,
            memory: toSerializableHypaV3Data(data),
        };
    }

    const selectedSummaries: Summary[] = [];
    const randomMemoryRatio =
        1 - settings.recentMemoryRatio - settings.similarMemoryRatio;

    // Select important summaries
    const important = await selectImportantSummaries(
        env, tokenizer, data, selectedSummaries, availableMemoryTokens
    );
    availableMemoryTokens = important.availableMemoryTokens;

    // Select recent summaries
    const recent = await selectRecentSummaries(
        env, tokenizer, data, selectedSummaries, availableMemoryTokens, settings.recentMemoryRatio
    );

    // Select similar summaries
    let reservedSimilarMemoryTokens = Math.floor(
        availableMemoryTokens * settings.similarMemoryRatio
    );
    let consumedSimilarMemoryTokens = 0;
    let selectedSimilarSummaries: Summary[] = [];

    if (settings.similarMemoryRatio > 0) {
        const similar = await selectSimilarSummariesLegacy(env, tokenizer, {
            settings,
            chats,
            data,
            selectedSummaries,
            reservedSimilarMemoryTokens,
            randomMemoryRatio,
            recent,
        });

        if ("error" in similar) {
            return {
                currentTokens,
                chats,
                error: similar.error,
                memory: toSerializableHypaV3Data(data),
            };
        }

        selectedSimilarSummaries = similar.selected;
        reservedSimilarMemoryTokens = similar.reserved;
        consumedSimilarMemoryTokens = similar.consumed;
    }

    // Select random summaries
    const random = await selectRandomSummaries(
        env, tokenizer, data, selectedSummaries, availableMemoryTokens, randomMemoryRatio,
        recent, reservedSimilarMemoryTokens, consumedSimilarMemoryTokens
    );

    // Sort selected summaries chronologically (by index)
    sortChronologically(data, selectedSummaries);

    // Generate final memory prompt
    const memory = wrapWithXml(
        memoryPromptTag,
        selectedSummaries.map((e) => e.text).join(summarySeparator)
    );
    const realMemoryTokens = await tokenizer.tokenizeChat({
        role: "system",
        content: memory,
    });

    // Release reserved memory tokens
    if (shouldReserveEmptyMemoryTokens) {
        currentTokens -= emptyMemoryTokens;
    } else {
        currentTokens -= memoryTokens;
    }

    currentTokens += realMemoryTokens;

    env.logger?.debug(
        logPrefix,
        "Final memory selection:",
        "\nSummary Count:",
        selectedSummaries.length,
        "\nSummaries:",
        selectedSummaries,
        "\nReal Memory Tokens:",
        realMemoryTokens,
        "\nAvailable Memory Tokens:",
        availableMemoryTokens
    );

    if (currentTokens > maxContextTokens) {
        throw new Error(
            `Unexpected error: input token count (${currentTokens}) exceeds max context size (${maxContextTokens})`
        );
    }

    // Save last selected summaries
    saveSelectionMetrics(
        data, important.selected, recent.selected, selectedSimilarSummaries, random.selected
    );

    const newChats: OpenAIChat[] = [
        {
            role: "system",
            content: memory,
            memo: "supaMemory",
        },
        ...chats.slice(startIdx),
    ];

    env.logger?.debug(
        logPrefix,
        "Exiting function:",
        "\nCurrent Tokens:",
        currentTokens,
        "\nAll chats, including memory prompt:",
        newChats,
        "\nMemory Data:",
        data
    );

    return {
        currentTokens,
        chats: newChats,
        memory: toSerializableHypaV3Data(data),
    };
}

// hypaMemoryV3 의 실험 구현(설정 useExperimentalImpl). 요약을 한꺼번에 모아 요청 횟수 제한 아래 동시에 요청하고, 비슷한 기억은 HypaProcessorV2 로 찾는다.
import type { Chat, OpenAIChat } from '../../../domain/chat'
import type { Summary } from '../../../domain/memory'
import { TaskRateLimiter } from '../../../shared/taskRateLimiter'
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
import { closeProgress, showSummarizingProgress } from './progress'
import { selectSimilarSummariesExp } from './similarSelection'
import { summarize } from './summarize'
import type { HypaV3Environment, HypaV3Result } from './types'

// 원본: reference/src/ts/process/memory/hypav3.ts:180-957
export async function hypaMemoryV3MainExp(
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
    const shouldReserveMemoryTokens =
        data.summaries.length > 0 || currentTokens > maxContextTokens;
    let availableMemoryTokens = shouldReserveMemoryTokens
        ? memoryTokens - emptyMemoryTokens
        : 0;

    if (shouldReserveMemoryTokens) {
        currentTokens += memoryTokens;
        env.logger?.debug(logPrefix, "Reserved memory tokens:", memoryTokens);
    }

    // If summarization is needed
    const summarizationMode = currentTokens > maxContextTokens;
    const targetTokens =
        maxContextTokens * (1 - settings.extraSummarizationRatio);
    const toSummarizeArray: OpenAIChat[][] = [];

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
        let toSummarizeTokens = 0;
        let currentIndex = startIdx;

        env.logger?.debug(
            logPrefix,
            "Evaluating summarization batch:",
            "\nCurrent Tokens:",
            currentTokens,
            "\nMax Context Tokens:",
            maxContextTokens,
            "\nStart Index:",
            startIdx,
            "\nMax Chats Per Summary:",
            settings.maxChatsPerSummary
        );

        while (
            toSummarize.length < settings.maxChatsPerSummary &&
            currentIndex < chats.length - settings.queryChatCount
        ) {
            const chat = chats[currentIndex];
            const chatTokens = await tokenizer.tokenizeChat(chat);

            toSummarizeTokens += chatTokens;

            let shouldSummarize = true;

            if (
                chat.name === "example_user" ||
                chat.name === "example_assistant" ||
                chat.memo === "NewChatExample"
            ) {
                env.logger?.debug(
                    logPrefix,
                    `Skipping example chat at index ${currentIndex}`
                );
                shouldSummarize = false;
            }

            if (chat.memo === "NewChat") {
                env.logger?.debug(logPrefix, `Skipping new chat at index ${currentIndex}`);
                shouldSummarize = false;
            }

            if (chat.content.trim().length === 0) {
                env.logger?.debug(logPrefix, `Skipping empty chat at index ${currentIndex}`);
                shouldSummarize = false;
            }

            if (settings.doNotSummarizeUserMessage && chat.role === "user") {
                env.logger?.debug(logPrefix, `Skipping user role at index ${currentIndex}`);
                shouldSummarize = false;
            }

            if (shouldSummarize) {
                toSummarize.push(chat);
            }

            currentIndex++;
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

        // Collect summarization batch
        if (toSummarize.length > 0) {
            env.logger?.debug(
                logPrefix,
                "Collecting summarization batch:",
                "\nTarget:",
                toSummarize
            );

            toSummarizeArray.push([...toSummarize]);
        }

        currentTokens -= toSummarizeTokens;
        startIdx = currentIndex;
    }

    // Process all collected summarization tasks
    if (toSummarizeArray.length > 0) {
        // Initialize rate limiter
        // Local model must be processed sequentially
        const rateLimiter = new TaskRateLimiter(() => env.clock.now(), {
            tasksPerMinute:
                settings.summarizationModel === "subModel"
                    ? settings.summarizationRequestsPerMinute
                    : 1000,
            maxConcurrentTasks:
                settings.summarizationModel === "subModel"
                    ? settings.summarizationMaxConcurrent
                    : 1,
        });

        rateLimiter.taskQueueChangeCallback = () => {
            showSummarizingProgress(env, rateLimiter.queuedTaskCount);
        };

        const summarizationTasks = toSummarizeArray.map(
            (item) => () => summarize(env, item)
        );

        // Start of performance measurement: summarize
        env.logger?.debug(
            logPrefix,
            `Starting ${toSummarizeArray.length} summarization.`
        );
        const summarizeStartTime = env.clock.now();

        const batchResult = await rateLimiter.executeBatch<string>(
            summarizationTasks
        );

        const summarizeEndTime = env.clock.now();
        env.logger?.debug(
            `${logPrefix} summarization completed in ${summarizeEndTime - summarizeStartTime}ms`
        );
        // End of performance measurement: summarize

        closeProgress(env);

        // Note:
        // We can't save some successful summaries to the DB temporarily
        // because don't know the actual summarization model name.
        // It is possible that the user can change the summarization model.
        for (let i = 0; i < batchResult.results.length; i++) {
            const result = batchResult.results[i];

            // Push consecutive successes
            if (!result.success || !result.data) {
                const errorMessage = !result.success
                    ? result.error
                    : "Empty summary returned";

                env.logger?.debug(logPrefix, "Summarization failed:", `\n${errorMessage}`);

                return {
                    currentTokens,
                    chats,
                    error: `${logPrefix} Summarization failed: ${errorMessage}`,
                    memory: toSerializableHypaV3Data(data),
                };
            }

            const summaryText = result.data;

            data.summaries.push({
                text: summaryText,
                chatMemos: new Set(toSummarizeArray[i].map((chat) => chat.memo as string)),
                isImportant: false,
                categoryId: undefined,
                tags: [],
            });
        }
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
        const newChats: OpenAIChat[] = chats.slice(startIdx);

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
        const similar = await selectSimilarSummariesExp(env, tokenizer, {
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
    if (shouldReserveMemoryTokens) {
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

// 질문(최근 채팅)과 비슷한 요약을 고르는 두 구현: 기본(HypaProcesserEx, 질문마다 하나씩 검색)과 실험(HypaProcessorV2, 요청 횟수 제한과 한꺼번에 검색).
import type { OpenAIChat } from '../../../domain/chat'
import type { HypaV3Data, HypaV3Settings, Summary } from '../../../domain/memory'
import { TaskRateLimiter } from '../../../shared/taskRateLimiter'
import type { ChatTokenizer } from '../../contracts/tokenizer'
import { HypaProcessorV2, type EmbeddingResult, type EmbeddingText } from '../embedding'
import { logPrefix } from './constants'
import { splitBySeparator } from './dataFormat'
import { selectSimilarByRank, type TokenSelection } from './memorySelection'
import { closeProgress, showSimilarityProgress } from './progress'
import { childToParentRRF, simpleCC } from './ranking'
import { summarize } from './summarize'
import { HypaProcesserEx } from './summaryChunkEmbedder'
import type { HypaV3Environment, SummaryChunk } from './types'

// 고른 결과 또는 오류 문구(오류면 부르는 쪽이 원본처럼 error 가 든 결과를 돌려준다)
export type SimilarSelectionResult =
    | { error: string }
    | { selected: Summary[]; reserved: number; consumed: number }

export interface SimilarSelectionInput {
    settings: HypaV3Settings
    chats: OpenAIChat[]
    data: HypaV3Data
    selectedSummaries: Summary[]
    // 배정된 토큰의 처음 값(floor(남은 토큰 * 비슷한 기억 비율))
    reservedSimilarMemoryTokens: number
    // 1 - 최근 비율 - 비슷한 비율
    randomMemoryRatio: number
    recent: TokenSelection
}

// 원본: reference/src/ts/process/memory/hypav3.ts:598-611 (Exp), 1316-1329 (Main) — 남은 최근 기억 토큰을 넘겨받는다.
function addUnusedRecentTokens(env: HypaV3Environment, input: SimilarSelectionInput): number {
    let reserved = input.reservedSimilarMemoryTokens;

    if (input.randomMemoryRatio <= 0) {
        const unusedRecentTokens = input.recent.reserved - input.recent.consumed;

        reserved += unusedRecentTokens;
        env.logger?.debug(
            logPrefix,
            "Additional available token space for similar memory:",
            "\nFrom recent:",
            unusedRecentTokens
        );
    }

    return reserved;
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1316-1471 (hypaMemoryV3Main 의 비슷한 기억 고르기)
export async function selectSimilarSummariesLegacy(
    env: HypaV3Environment,
    tokenizer: ChatTokenizer,
    input: SimilarSelectionInput
): Promise<SimilarSelectionResult> {
    const { settings, chats, data, selectedSummaries } = input;
    const db = env.getDb();
    const reservedSimilarMemoryTokens = addUnusedRecentTokens(env, input);

    // Target only summaries that haven't been selected yet
    const unusedSummaries = data.summaries.filter(
        (e) => !selectedSummaries.includes(e)
    );

    // Dynamically generate summary chunks
    const summaryChunks: SummaryChunk[] = [];

    unusedSummaries.forEach((summary) => {
        const splitted = splitBySeparator(summary.text, settings.summaryChunkSeparator)
            .filter((e) => e.trim().length > 0);

        summaryChunks.push(
            ...splitted.map((e) => ({
                text: e.trim(),
                summary,
            }))
        );
    });

    // Initialize embedding processor
    const processor = new HypaProcesserEx(env.embedding);

    // Add summaryChunks to processor for similarity search
    try {
        await processor.addSummaryChunks(summaryChunks);
    } catch (error) {
        return { error: `${logPrefix} Similarity search failed: ${error}` };
    }

    const recentChats = chats
        .slice(-settings.queryChatCount)
        .filter((chat) => chat.content.trim().length > 0);

    let selectedSimilarSummaries: Summary[] = [];
    let consumedSimilarMemoryTokens = 0;

    if (recentChats.length > 0) {
        // Raw recent chat search
        const queries = recentChats.map((chat) => chat.content);

        if (settings.enableSimilarityCorrection && recentChats.length > 1) {
            // Raw + Summarized recent chat search
            // Summarizing is meaningful when there are more than 2 recent chats

            // Attempt summarization
            env.logger?.debug(
                logPrefix,
                "Attempting summarization for similarity search:",
                "\nTarget:",
                recentChats
            );

            try {
                const summarizeResult = await summarize(env, recentChats);

                queries.push(summarizeResult);
            } catch (error) {
                env.logger?.debug(logPrefix, "Summarization failed:", `\n${error}`);

                return { error: `${logPrefix} Summarization failed: ${error}` };
            }
        }

        try {
            const scoredLists: [SummaryChunk, number][][] = [];

            for (let i = 0; i < queries.length; i++) {
                const query = queries[i];
                const scoredChunks = await processor.similaritySearchScoredEx(query);

                scoredLists.push(scoredChunks);
            }

            const rankedChunks = simpleCC<SummaryChunk>(
                scoredLists,
                (listIndex, totalLists) => {
                    return (listIndex + 1) / ((totalLists * (totalLists + 1)) / 2);
                }
            );

            const rankedSummaries = childToParentRRF<SummaryChunk, Summary>(
                rankedChunks,
                (chunk) => chunk.summary
            );

            const picked = await selectSimilarByRank(env, tokenizer, rankedSummaries, reservedSimilarMemoryTokens);
            selectedSimilarSummaries = picked.selected;
            consumedSimilarMemoryTokens = picked.consumed;

            selectedSummaries.push(...selectedSimilarSummaries);
        } catch (error) {
            return { error: `${logPrefix} Similarity search failed: ${error}` };
        }
    }

    env.logger?.debug(
        logPrefix,
        "After similar memory selection:",
        "\nSummary Count:",
        selectedSimilarSummaries.length,
        "\nSummaries:",
        selectedSimilarSummaries,
        "\nReserved Tokens:",
        reservedSimilarMemoryTokens,
        "\nConsumed Tokens:",
        consumedSimilarMemoryTokens
    );

    return {
        selected: selectedSimilarSummaries,
        reserved: reservedSimilarMemoryTokens,
        consumed: consumedSimilarMemoryTokens,
    };
}

// 원본: reference/src/ts/process/memory/hypav3.ts:598-808 (hypaMemoryV3MainExp 의 비슷한 기억 고르기)
export async function selectSimilarSummariesExp(
    env: HypaV3Environment,
    tokenizer: ChatTokenizer,
    input: SimilarSelectionInput
): Promise<SimilarSelectionResult> {
    const { settings, chats, data, selectedSummaries } = input;
    const reservedSimilarMemoryTokens = addUnusedRecentTokens(env, input);

    // Target only summaries that haven't been selected yet
    const unusedSummaries = data.summaries.filter(
        (e) => !selectedSummaries.includes(e)
    );

    // Dynamically generate embedding texts
    const ebdTexts: EmbeddingText<Summary>[] = unusedSummaries.flatMap(
        (summary, summaryIndex) => {
            const splitted = splitBySeparator(summary.text, settings.summaryChunkSeparator)
                .filter((e) => e.trim().length > 0);

            return splitted.map((chunk, chunkIndex) => ({
                id: `${summaryIndex}-${chunkIndex}`,
                content: chunk.trim(),
                metadata: summary,
            }));
        }
    );

    // Initialize embedding processor
    const processor = new HypaProcessorV2<Summary>(env.embedding, {
        rateLimiter: new TaskRateLimiter(() => env.clock.now(), {
            tasksPerMinute: settings.embeddingRequestsPerMinute,
            maxConcurrentTasks: settings.embeddingMaxConcurrent,
        }),
    });

    processor.progressCallback = (queuedCount) => {
        showSimilarityProgress(env, queuedCount);
    };

    try {
        // Start of performance measurement: addTexts
        env.logger?.debug(
            `${logPrefix} Starting addTexts with ${ebdTexts.length} chunks`
        );
        const addStartTime = env.clock.now();

        // Add EmbeddingTexts to processor for similarity search
        await processor.addTexts(ebdTexts);

        const addEndTime = env.clock.now();
        env.logger?.debug(
            `${logPrefix} addTexts completed in ${addEndTime - addStartTime}ms`
        );
        // End of performance measurement: addTexts
    } catch (error) {
        return { error: `${logPrefix} Similarity search failed: ${error}` };
    } finally {
        closeProgress(env);
    }

    const recentChats = chats
        .slice(-settings.queryChatCount)
        .filter((chat) => chat.content.trim().length > 0);

    const queries = recentChats
        .map((chat, index) => {
            const subQueries = chat.content
                .split("\n\n")
                .filter((e) => e.trim().length > 0);
            const weight =
                (index + 1) /
                ((recentChats.length * (recentChats.length + 1)) / 2) /
                subQueries.length;

            return subQueries.map((content) => ({
                content,
                weight,
            }));
        })
        .flat();

    let selectedSimilarSummaries: Summary[] = [];
    let consumedSimilarMemoryTokens = 0;

    if (queries.length > 0) {
        try {
            // Start of performance measurement: similarity search
            env.logger?.debug(
                `${logPrefix} Starting similarity search with ${recentChats.length} queries`
            );
            const searchStartTime = env.clock.now();

            const batchScoredResults = await processor.similaritySearchScoredBatch(
                queries.map((query) => query.content)
            );

            const searchEndTime = env.clock.now();
            env.logger?.debug(
                `${logPrefix} Similarity search completed in ${searchEndTime - searchStartTime}ms`
            );
            // End of performance measurement: similarity search

            const rankedChunks = simpleCC<EmbeddingResult<Summary>>(
                batchScoredResults,
                (listIndex) => queries[listIndex].weight
            );

            const rankedSummaries = childToParentRRF<
                EmbeddingResult<Summary>,
                Summary
            >(rankedChunks, (chunk) => chunk.metadata!);

            const picked = await selectSimilarByRank(env, tokenizer, rankedSummaries, reservedSimilarMemoryTokens);
            selectedSimilarSummaries = picked.selected;
            consumedSimilarMemoryTokens = picked.consumed;

            selectedSummaries.push(...selectedSimilarSummaries);
        } catch (error) {
            return { error: `${logPrefix} Similarity search failed: ${error}` };
        } finally {
            closeProgress(env);
        }
    }

    env.logger?.debug(
        logPrefix,
        "After similar memory selection:",
        "\nSummary Count:",
        selectedSimilarSummaries.length,
        "\nSummaries:",
        selectedSimilarSummaries,
        "\nReserved Tokens:",
        reservedSimilarMemoryTokens,
        "\nConsumed Tokens:",
        consumedSimilarMemoryTokens
    );

    return {
        selected: selectedSimilarSummaries,
        reserved: reservedSimilarMemoryTokens,
        consumed: consumedSimilarMemoryTokens,
    };
}

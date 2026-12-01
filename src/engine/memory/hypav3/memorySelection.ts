// 기억 프롬프트에 넣을 요약을 고르는 규칙 중, 두 구현(기본, 실험)이 똑같이 쓰는 것들: 중요, 최근, 무작위, 순위로 고르기, 결과 정리.
// 비슷한 것(유사도) 고르기는 similarSelection.ts 에 있다.
import type { HypaV3Data, Summary } from '../../../domain/memory'
import type { ChatTokenizer } from '../../contracts/tokenizer'
import { logPrefix, summarySeparator } from './constants'
import type { HypaV3Environment } from './types'

export interface TokenSelection {
    selected: Summary[]
    // 이 종류에 배정된 토큰
    reserved: number
    // 이 종류에서 쓴 토큰
    consumed: number
}

// 요약 하나가 기억 프롬프트에 들어갈 때의 토큰 수(원본이 같은 모양으로 여러 곳에서 셌다)
export async function tokenizeSummary(tokenizer: ChatTokenizer, summary: Summary): Promise<number> {
    return await tokenizer.tokenizeChat({
        role: "system",
        content: summary.text + summarySeparator,
    });
}

// 원본: reference/src/ts/process/memory/hypav3.ts:510-541 (hypaMemoryV3MainExp 와 hypaMemoryV3Main 이 같다)
// selectedSummaries 에 고른 요약을 덧붙이고, 남은 토큰을 돌려준다.
export async function selectImportantSummaries(
    env: HypaV3Environment,
    tokenizer: ChatTokenizer,
    data: HypaV3Data,
    selectedSummaries: Summary[],
    availableMemoryTokens: number
): Promise<{ selected: Summary[]; availableMemoryTokens: number }> {
    const selectedImportantSummaries: Summary[] = [];

    for (const summary of data.summaries) {
        if (summary.isImportant) {
            const summaryTokens = await tokenizeSummary(tokenizer, summary);

            if (summaryTokens > availableMemoryTokens) {
                break;
            }

            selectedImportantSummaries.push(summary);

            availableMemoryTokens -= summaryTokens;
        }
    }

    selectedSummaries.push(...selectedImportantSummaries);

    env.logger?.debug(
        logPrefix,
        "After important memory selection:",
        "\nSummary Count:",
        selectedImportantSummaries.length,
        "\nSummaries:",
        selectedImportantSummaries,
        "\nAvailable Memory Tokens:",
        availableMemoryTokens
    );

    return { selected: selectedImportantSummaries, availableMemoryTokens };
}

// 원본: reference/src/ts/process/memory/hypav3.ts:543-589 (Exp), 1261-1307 (Main)
export async function selectRecentSummaries(
    env: HypaV3Environment,
    tokenizer: ChatTokenizer,
    data: HypaV3Data,
    selectedSummaries: Summary[],
    availableMemoryTokens: number,
    recentMemoryRatio: number
): Promise<TokenSelection> {
    const reservedRecentMemoryTokens = Math.floor(
        availableMemoryTokens * recentMemoryRatio
    );
    let consumedRecentMemoryTokens = 0;
    const selectedRecentSummaries: Summary[] = [];

    if (recentMemoryRatio > 0) {
        // Target only summaries that haven't been selected yet
        const unusedSummaries = data.summaries.filter(
            (e) => !selectedSummaries.includes(e)
        );

        // Add one by one from the end
        for (let i = unusedSummaries.length - 1; i >= 0; i--) {
            const summary = unusedSummaries[i];
            const summaryTokens = await tokenizeSummary(tokenizer, summary);

            if (
                summaryTokens + consumedRecentMemoryTokens >
                reservedRecentMemoryTokens
            ) {
                break;
            }

            selectedRecentSummaries.push(summary);
            consumedRecentMemoryTokens += summaryTokens;
        }

        selectedSummaries.push(...selectedRecentSummaries);

        env.logger?.debug(
            logPrefix,
            "After recent memory selection:",
            "\nSummary Count:",
            selectedRecentSummaries.length,
            "\nSummaries:",
            selectedRecentSummaries,
            "\nReserved Tokens:",
            reservedRecentMemoryTokens,
            "\nConsumed Tokens:",
            consumedRecentMemoryTokens
        );
    }

    return {
        selected: selectedRecentSummaries,
        reserved: reservedRecentMemoryTokens,
        consumed: consumedRecentMemoryTokens,
    };
}

// 순위가 매겨진 요약을 앞에서부터, 배정된 토큰이 찰 때까지 고른다.
// 원본: reference/src/ts/process/memory/hypav3.ts:755-776 (Exp), 1425-1446 (Main)
export async function selectSimilarByRank(
    env: HypaV3Environment,
    tokenizer: ChatTokenizer,
    rankedSummaries: Summary[],
    reservedSimilarMemoryTokens: number
): Promise<{ selected: Summary[]; consumed: number }> {
    const selected: Summary[] = [];
    let consumedSimilarMemoryTokens = 0;

    while (rankedSummaries.length > 0) {
        const summary = rankedSummaries.shift()!;
        const summaryTokens = await tokenizeSummary(tokenizer, summary);

        if (
            summaryTokens + consumedSimilarMemoryTokens >
            reservedSimilarMemoryTokens
        ) {
            env.logger?.debug(
                logPrefix,
                "Stopping similar memory selection:",
                `\nconsumedSimilarMemoryTokens(${consumedSimilarMemoryTokens}) + summaryTokens(${summaryTokens}) > reservedSimilarMemoryTokens(${reservedSimilarMemoryTokens})`
            );
            break;
        }

        selected.push(summary);
        consumedSimilarMemoryTokens += summaryTokens;
    }

    return { selected, consumed: consumedSimilarMemoryTokens };
}

// 원본: reference/src/ts/process/memory/hypav3.ts:810-873 (Exp), 1473-1536 (Main)
export async function selectRandomSummaries(
    env: HypaV3Environment,
    tokenizer: ChatTokenizer,
    data: HypaV3Data,
    selectedSummaries: Summary[],
    availableMemoryTokens: number,
    randomMemoryRatio: number,
    recent: TokenSelection,
    reservedSimilarMemoryTokens: number,
    consumedSimilarMemoryTokens: number
): Promise<TokenSelection> {
    let reservedRandomMemoryTokens = Math.floor(
        availableMemoryTokens * randomMemoryRatio
    );
    let consumedRandomMemoryTokens = 0;
    const selectedRandomSummaries: Summary[] = [];

    if (randomMemoryRatio > 0) {
        // Utilize unused token space from recent and similar selection
        const unusedRecentTokens = recent.reserved - recent.consumed;
        const unusedSimilarTokens =
            reservedSimilarMemoryTokens - consumedSimilarMemoryTokens;

        reservedRandomMemoryTokens += unusedRecentTokens + unusedSimilarTokens;
        env.logger?.debug(
            logPrefix,
            "Additional available token space for random memory:",
            "\nFrom recent:",
            unusedRecentTokens,
            "\nFrom similar:",
            unusedSimilarTokens,
            "\nTotal added:",
            unusedRecentTokens + unusedSimilarTokens
        );

        // Target only summaries that haven't been selected yet
        const unusedSummaries = data.summaries
            .filter((e) => !selectedSummaries.includes(e))
            .sort(() => env.random.random() - 0.5); // Random shuffle

        for (const summary of unusedSummaries) {
            const summaryTokens = await tokenizeSummary(tokenizer, summary);

            if (
                summaryTokens + consumedRandomMemoryTokens >
                reservedRandomMemoryTokens
            ) {
                // Trying to select more random memory
                continue;
            }

            selectedRandomSummaries.push(summary);
            consumedRandomMemoryTokens += summaryTokens;
        }

        selectedSummaries.push(...selectedRandomSummaries);

        env.logger?.debug(
            logPrefix,
            "After random memory selection:",
            "\nSummary Count:",
            selectedRandomSummaries.length,
            "\nSummaries:",
            selectedRandomSummaries,
            "\nReserved Tokens:",
            reservedRandomMemoryTokens,
            "\nConsumed Tokens:",
            consumedRandomMemoryTokens
        );
    }

    return {
        selected: selectedRandomSummaries,
        reserved: reservedRandomMemoryTokens,
        consumed: consumedRandomMemoryTokens,
    };
}

// 고른 요약을 시간 순서(저장된 순서)로 정렬한다.
// 원본: reference/src/ts/process/memory/hypav3.ts:875-878 (Exp), 1538-1541 (Main)
export function sortChronologically(data: HypaV3Data, selectedSummaries: Summary[]): void {
    selectedSummaries.sort(
        (a, b) => data.summaries.indexOf(a) - data.summaries.indexOf(b)
    );
}

// 마지막으로 고른 요약의 번호를 데이터에 적는다.
// 원본: reference/src/ts/process/memory/hypav3.ts:916-930 (Exp), 1581-1595 (Main)
export function saveSelectionMetrics(
    data: HypaV3Data,
    important: Summary[],
    recent: Summary[],
    similar: Summary[],
    random: Summary[]
): void {
    data.metrics = {
        lastImportantSummaries: important.map((selected) =>
            data.summaries.findIndex((sum) => sum === selected)
        ),
        lastRecentSummaries: recent.map((selected) =>
            data.summaries.findIndex((sum) => sum === selected)
        ),
        lastSimilarSummaries: similar.map((selected) =>
            data.summaries.findIndex((sum) => sum === selected)
        ),
        lastRandomSummaries: random.map((selected) =>
            data.summaries.findIndex((sum) => sum === selected)
        ),
    };
}

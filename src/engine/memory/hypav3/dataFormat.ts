// hypaMemoryV3 데이터의 저장 형식(Set <-> 배열) 변환과, 요약 글을 다루는 작은 함수들.
import type { OpenAIChat } from '../../../domain/chat'
import type { HypaV3Data, SerializableHypaV3Data } from '../../../domain/memory'
import { logPrefix } from './constants'
import type { HypaV3Environment } from './types'

// 원본: reference/src/ts/process/memory/hypav3.ts:109-120
export function splitBySeparator(text: string, separator: string): string[] {
    try {
        const regexMatch = separator.match(/^\/(.+)\/([gimuy]*)$/);
        if (regexMatch) {
            const [, pattern, flags] = regexMatch;
            return text.split(new RegExp(pattern, flags));
        }
        return text.split(new RegExp(separator));
    } catch {
        return text.split("\n\n");
    }
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1624-1638
export function toHypaV3Data(serialData: SerializableHypaV3Data): HypaV3Data {
    // Remove legacy property
    const { lastSelectedSummaries, ...restData } = serialData;

    return {
        ...restData,
        summaries: serialData.summaries.map((summary) => ({
            ...summary,
            // Convert null back to undefined (JSON serialization converts undefined to null)
            chatMemos: new Set(
                summary.chatMemos.map((memo) => (memo === null ? undefined : memo)) as string[]
            ),
        })),
    };
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1640-1648
export function toSerializableHypaV3Data(data: HypaV3Data): SerializableHypaV3Data {
    return {
        ...data,
        summaries: data.summaries.map((summary) => ({
            ...summary,
            chatMemos: [...summary.chatMemos],
        })),
    };
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1650-1665
export function cleanOrphanedSummary(env: HypaV3Environment, chats: OpenAIChat[], data: HypaV3Data): void {
    // Collect all memos from current chats
    const currentChatMemos = new Set(chats.map((chat) => chat.memo));
    const originalLength = data.summaries.length;

    // Filter summaries - keep only those whose chatMemos are subset of current chat memos
    data.summaries = data.summaries.filter((summary) => {
        return isSubset(summary.chatMemos, currentChatMemos as Set<string>);
    });

    const removedCount = originalLength - data.summaries.length;

    if (removedCount > 0) {
        env.logger?.debug(logPrefix, `Cleaned ${removedCount} orphaned summaries.`);
    }
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1667-1675
export function isSubset(subset: Set<string>, superset: Set<string>): boolean {
    for (const elem of subset) {
        if (!superset.has(elem)) {
            return false;
        }
    }

    return true;
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1677-1679
export function wrapWithXml(tag: string, content: string): string {
    return `<${tag}>\n${content}\n</${tag}>`;
}

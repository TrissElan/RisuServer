// 채팅 묶음을 AI 로 요약하는 한 번의 요청(원본의 summarize).
import type { OpenAIChat } from '../../../domain/chat'
import { UnsupportedFeatureError } from '../../../shared/unsupportedFeature'
import { inlayTokenRegex, logPrefix } from './constants'
import { getCurrentHypaV3Preset } from './preset'
import type { HypaV3Environment } from './types'

// 원본: reference/src/ts/process/memory/hypav3.ts:1681-1683
export function sanitizeSummaryContent(content: string): string {
    return content.replace(inlayTokenRegex, "[Image]");
}

// 브라우저 안에서 돌리는 요약 모델은 서버판에서 뺐다(AGENTS.md 제외하는 기능).
// 원본은 reference/src/ts/process/webllm.ts 의 chatCompletion 으로 돌렸다(reference/src/ts/process/memory/hypav3.ts:1749-1776).
export function localSummarizationUnsupportedError(model: string): UnsupportedFeatureError {
    return new UnsupportedFeatureError('localSummarization', `지원하지 않는 기능: 브라우저 안에서 실행하는 요약 모델(${model})은 서버에서 쓸 수 없습니다. 요약 모델은 subModel 을 고르세요.`)
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1685-1777
export async function summarize(env: HypaV3Environment, oaiMessages: OpenAIChat[], isResummarize: boolean = false): Promise<string> {
    const db = env.getDb();
    const settings = getCurrentHypaV3Preset(db).settings;

    const strMessages = oaiMessages
        .map((chat) => `${chat.role}: ${sanitizeSummaryContent(chat.content)}`)
        .join("\n");

    const summarizationPrompt = isResummarize
        ? (settings.reSummarizationPrompt.trim() === "" ? "Re-summarize this summaries." : settings.reSummarizationPrompt)
        : settings.summarizationPrompt.trim() === ""
            ? "[Summarize the ongoing role story, It must also remove redundancy and unnecessary text and content from the output.]"
            : settings.summarizationPrompt;

    const formated: OpenAIChat[] = env.parseChatML(
        summarizationPrompt.replaceAll("{{slot}}", strMessages)
    ) ?? [
            {
                role: "user",
                content: strMessages,
            },
            {
                role: "system",
                content: summarizationPrompt,
            },
        ];

    // API
    if (settings.summarizationModel === "subModel") {
        env.logger?.debug(logPrefix, `Using ax model ${db.subModel} for summarization.`);

        const response = await env.requestChatData(
            {
                formated,
                bias: {},
                useStreaming: false,
                noMultiGen: true,
            },
            "memory"
        );

        if (response.type === "streaming" || response.type === "multiline") {
            throw new Error("Unexpected response type");
        }

        if (response.type === "fail") {
            throw new Error(response.result);
        }

        if (!response.result || response.result.trim().length === 0) {
            throw new Error("Empty summary returned");
        }

        // Remove thoughts content for API
        const thoughtsRegex = /<Thoughts>[\s\S]*?<\/Thoughts>/g;
        const result = response.result.replace(thoughtsRegex, "").trim();

        if (result.length === 0) {
            throw new Error("Empty summary after removing thoughts content");
        }

        return result;
    }

    // Local
    throw localSummarizationUnsupportedError(settings.summarizationModel);
}

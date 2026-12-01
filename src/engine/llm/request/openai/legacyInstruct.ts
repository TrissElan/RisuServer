// gpt-3.5-turbo-instruct 같은 옛 completions 주소로 보내는 요청.
import { applyAdditionalParameters, getAdditionalParameters } from '../../params/shared'
import type { RequestDataArgumentExtended, requestDataResponse } from '../types'
import type { OpenAIRequestDeps } from './types'

// 원본: reference/src/ts/process/request/openAI/requests.ts:900-970
export function createRequestOpenAILegacyInstruct(deps: OpenAIRequestDeps) {
    return async function requestOpenAILegacyInstruct(arg: RequestDataArgumentExtended): Promise<requestDataResponse> {
        const formated = arg.formated
        const db = deps.getSettings()
        const maxTokens = arg.maxTokens
        const temperature = arg.temperature
        const prompt = formated.filter(m => m.content?.trim()).map(m => {
            let author = '';

            if (m.role == 'system') {
                m.content = m.content.trim();
            }

            deps.logger?.debug(m.role + ":" + m.content);
            switch (m.role) {
                case 'user': author = 'User'; break;
                case 'assistant': author = 'Assistant'; break;
                case 'system': author = 'Instruction'; break;
                default: author = m.role; break;
            }

            return `\n## ${author}\n${m.content.trim()}`;
            //return `\n\n${author}: ${m.content.trim()}`;
        }).join("") + `\n## Response\n`;

        if (arg.previewBody) {
            return {
                type: 'success',
                result: JSON.stringify({
                    error: "This model is not supported in preview mode"
                })
            }
        }

        let body: any = {
            model: "gpt-3.5-turbo-instruct",
            prompt: prompt,
            max_tokens: maxTokens,
            temperature: temperature,
            top_p: 1,
            stop: ["User:", " User:", "user:", " user:"],
            presence_penalty: arg.PresensePenalty || (db.PresensePenalty / 100),
            frequency_penalty: arg.frequencyPenalty || (db.frequencyPenalty / 100),
        }

        const headers: any = {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + (arg.key ?? db.openAIKey)
        }

        body = applyAdditionalParameters(body, headers, getAdditionalParameters(db, arg.aiModel))

        const response = await deps.http.globalFetch(arg.customURL ?? "https://api.openai.com/v1/completions", {
            body: body,
            headers: headers,
            chatId: arg.chatId,
            abortSignal: arg.abortSignal
        });

        if (!response.ok) {
            return {
                type: 'fail',
                result: (deps.messages.httpError + `${JSON.stringify(response.data)}`)
            }
        }
        const text: string = response.data.choices[0].text
        return {
            type: 'success',
            result: text.replace(/##\n/g, '')
        }

    }
}

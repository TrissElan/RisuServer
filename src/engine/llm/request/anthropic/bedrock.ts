// AWS Bedrock 로 Claude 를 부르는 요청(서명 포함).
import { Sha256 } from '@aws-crypto/sha256-js'
import { HttpRequest } from '@smithy/protocol-http'
import { SignatureV4 } from '@smithy/signature-v4'
import { applyAdditionalParameters } from '../../params/shared'
import type { requestDataResponse } from '../types'
import { joinClaudeContents } from './contentText'
import type { AnthropicArg, AnthropicRequestDeps } from './types'

// 원본: reference/src/ts/process/request/anthropic.ts:406-561 (bedrock && aiModel !== 'reverse_proxy' 일 때)
export async function requestClaudeBedrock(
    deps: AnthropicRequestDeps,
    arg: AnthropicArg,
    body: any,
    apiKey: string,
    additionalParams: [string, string][],
): Promise<requestDataResponse> {
    const db = deps.getSettings()

    function getCredentialParts(key:string) {
        const [accessKeyId, secretAccessKey, region] = key.split(":");

        if (!accessKeyId || !secretAccessKey || !region) {
          throw new Error("The key assigned to this request is invalid.");
        }

        return { accessKeyId, secretAccessKey, region };
    }
    const { accessKeyId, secretAccessKey, region } = getCredentialParts(apiKey);

    const AMZ_HOST = "bedrock-runtime.%REGION%.amazonaws.com";
    const host = AMZ_HOST.replace("%REGION%", region);
    const stream = false;   // todo?

    // https://docs.claude.com/en/api/claude-on-amazon-bedrock#global-vs-regional-endpoints
    let useGlobal = false;

    const internalID = arg.modelInfo.internalID as string
    const datePart = Number(internalID.match(/(\d{8})/)?.[0]);
    const versionMatch = internalID.match(/claude-(?:opus-|sonnet-|haiku-)?(\d+)-(\d+)/);

    if (datePart && !isNaN(datePart)) {
        useGlobal = datePart >= 20250929;
    } else if (versionMatch) {
        const majorVersion = Number(versionMatch[1]);
        const minorVersion = Number(versionMatch[2]);
        useGlobal = (majorVersion > 4) || (majorVersion === 4 && minorVersion >= 5);
    }

    const awsModel = useGlobal
        ? "global." + internalID
        : "us." + internalID;

    const url = `https://${host}/model/${awsModel}/invoke${stream ? "-with-response-stream" : ""}`

    let params = {...body}
    params.anthropic_version = "bedrock-2023-05-31"
    delete params.model
    delete params.stream
    if (params.thinking?.type === "enabled" || params.thinking?.type === "adaptive"){
        params.temperature = 1.0
        delete params.top_k
        delete params.top_p
    }

    let bedrockHeaders: Record<string, string> = {
        ["Host"]: host,
        ["Content-Type"]: "application/json",
        ["accept"]: "application/json",
    }

    if(additionalParams.length > 0){
        params = applyAdditionalParameters(params, bedrockHeaders, additionalParams)
    }

    const rq = new HttpRequest({
        method: "POST",
        protocol: "https:",
        hostname: host,
        path: `/model/${awsModel}/invoke${stream ? "-with-response-stream" : ""}`,
        headers: bedrockHeaders,
        body: JSON.stringify(params),
    });

    const signer = new SignatureV4({
        sha256: Sha256,
        credentials: { accessKeyId, secretAccessKey },
        region,
        service: "bedrock",
    });

    // 원본은 서명 시각을 SignatureV4 가 new Date() 로 구했다. 여기서는 시계에서 구해 넘긴다.
    const signed = await signer.sign(rq, { signingDate: new Date(deps.clock.now()) });

    if(arg.previewBody){
        return {
            type: 'success',
            result: JSON.stringify({
                url: url,
                body: params,
                headers: signed.headers
            })
        }

    }

    const res = await deps.http.globalFetch(url, {
        method: "POST",
        body: params,
        headers: signed.headers,
        plainFetchForce: true,
        chatId: arg.chatId,
        interceptor: 'anthropic_bedrock'
    })

    if(!res.ok){
        return {
            type: 'fail',
            result: JSON.stringify(res.data)
        }
    }
    if(res.data.error){
        return {
            type: 'fail',
            result: JSON.stringify(res.data.error)
        }
    }
    const contents = res?.data?.content
    if(!contents || contents.length === 0){
        return {
            type: 'fail',
            result: JSON.stringify(res.data)
        }
    }
    const resText = joinClaudeContents(contents)

    if(arg.extractJson && db.jsonSchemaEnabled){
        return {
            type: 'success',
            result: deps.extractJSON(resText, db.jsonSchema)
        }
    }
    return {
        type: 'success',
        result: resText
    }
}

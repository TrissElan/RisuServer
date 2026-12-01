// 외부 MCP 서버가 401 을 주었을 때의 OAuth 로그인.
// 원본: reference/src/ts/process/mcp/mcplib.ts:607-741 (MCPClient.oauthLogin)
// 브라우저 창 열기는 UrlOpener, 인증 코드 입력은 UserDialog, 네트워크는 HttpClient 로 돌린다.
import { BrowserBuffer } from '../../../shared/browserBuffer'
import type { HttpClient } from '../../../ports/http'
import type { IdGenerator } from '../../../ports/id'
import type { UrlOpener } from '../../../ports/urlOpener'
import type { UserDialog } from '../../../ports/userDialog'
import type { McpRefreshToken } from './types'

export interface OauthLoginDeps {
    http: HttpClient
    ids: IdGenerator
    userDialog: UserDialog
    urlOpener: UrlOpener
    url: string
    getRefreshToken: (() => Promise<McpRefreshToken | undefined>) | null
    registerRefreshToken: ((arg: McpRefreshToken) => void) | null
}

// 원본이 this.accessToken 에 넣던 값을 돌려준다.
// 원본 그대로, 새로고침 토큰으로 받은 응답이 200 이 아닐 때에만 그 응답에서 토큰을 읽고 끝낸다(조건이 거꾸로인 원본 동작).
export async function oauthLogin(deps: OauthLoginDeps): Promise<string> {
    const { http, ids, userDialog, urlOpener } = deps

    if(deps.getRefreshToken){
        const refreshTokenData = await deps.getRefreshToken()
        if(refreshTokenData){
            //get access token using refresh token
            const tokenResponse = await http.fetchNative(refreshTokenData.tokenUrl, {
                method: "POST",
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded"
                },
                body: (new URLSearchParams({
                    grant_type: "refresh_token",
                    refresh_token: refreshTokenData.refreshToken,
                    client_id: refreshTokenData.clientId,
                    client_secret: refreshTokenData.clientSecret
                })).toString()
            })
            if(tokenResponse.status !== 200){
                const tokenData = await tokenResponse.json()
                return tokenData.access_token
            }
        }
    }

    const OauthDiscovery = new URL(deps.url)
    OauthDiscovery.pathname = "/.well-known/oauth-authorization-server"
    const oauthResponse = await http.fetchNative(OauthDiscovery.toString(), {
        method: "GET",
        headers: {
            "Accept": "application/json"
        }
    })

    //default discovery URLS
    let discoveryURLS = {
        'authorization_endpoint': OauthDiscovery.origin + "/authorize",
        'token_endpoint': OauthDiscovery.origin + "/token",
        'registration_endpoint': OauthDiscovery.origin + "/register",
    }

    if(oauthResponse.status === 200){
        discoveryURLS = await oauthResponse.json()
    }

    const redirectURL = "https://account.sionyw.com/oauthhelper" //Just a placeholder, should be replaced with actual redirect URL

    const registerResponse = await http.fetchNative(discoveryURLS.registration_endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Accept":  "application/json"
        },
        body: JSON.stringify({
            client_name: "RS-MCP-CLIENT",
            redirect_uris: [redirectURL],
            response_types: ["code"],
            grant_types: ["authorization_code"],
            token_endpoint_auth_method: "client_secret_basic"
        })
    })

    if(registerResponse.status !== 201){
        throw new Error("Failed to register client with OAuth server")
    }

    const clientData = await registerResponse.json()

    const code_verifier = (ids.uuid() + ids.uuid()).replace(/-/g, "")
    const sha256 = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(code_verifier))
    const code_challenge = BrowserBuffer.from(sha256 as ArrayBuffer).toString('base64').replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")

    const authUrl = new URL(discoveryURLS.authorization_endpoint)
    authUrl.searchParams.set("client_id", clientData.client_id)
    authUrl.searchParams.set("response_type", "code")
    authUrl.searchParams.set("redirect_uri", redirectURL)
    authUrl.searchParams.set("scope", "")
    authUrl.searchParams.set("state", ids.uuid())
    authUrl.searchParams.set("code_challenge", code_challenge)
    authUrl.searchParams.set("code_challenge_method", "S256")

    urlOpener.openURL(authUrl.toString())
    const code = await userDialog.alertInput("Input Authorization Code")

    const authHelperResponse = await http.fetchNative("https://account.sionyw.com/oauthhelper/api", {
        method: "POST",
        body: JSON.stringify({
            code: code,
        }),
        headers: {
            "Accept": "application/json"
        }
    })

    const authHelperResponseJson = await authHelperResponse.json()

    if(authHelperResponseJson.success !== true){
        throw new Error("Failed to get authorization code from helper")
    }

    const payload = authHelperResponseJson.payload

    const tokenResponse = await http.fetchNative(discoveryURLS.token_endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/x-www-form-urlencoded"
        },
        body: (new URLSearchParams({
            grant_type: "authorization_code",
            code: payload.code || "",
            redirect_uri: redirectURL,
            client_id: clientData.client_id,
            client_secret: clientData.client_secret,
            code_verifier: code_verifier
        })).toString()
    })

    if(tokenResponse.status !== 200){
        throw new Error("Failed to exchange authorization code for access token")
    }

    const tokenData = await tokenResponse.json()

    if(deps.registerRefreshToken){
        deps.registerRefreshToken({
            clientId: clientData.client_id,
            clientSecret: clientData.client_secret,
            refreshToken: tokenData.refresh_token,
            tokenUrl: discoveryURLS.token_endpoint
        })
    }
    return tokenData.access_token
}

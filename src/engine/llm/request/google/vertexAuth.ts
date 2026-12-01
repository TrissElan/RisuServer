// Vertex AI 서비스 계정 키로 접근 토큰을 받는다.
// 원본: reference/src/ts/process/request/google.ts:419-508 (requestGoogleCloudVertex 안의 generateToken)
import { base64url } from '../../../../shared/text'
import type { GoogleRequestDeps } from './types'

// 원본: reference/src/ts/process/request/google.ts:419-508
export async function generateVertexToken(deps: GoogleRequestDeps, email:string, key:string){
    if (!deps.subtle) {
        throw new Error("Web Crypto API is not available in this environment. Please ensure you are using HTTPS.");
    }
    const subtle = deps.subtle
    // Input validation
    if (!email.includes("gserviceaccount.com")) {
        throw new Error("Invalid Vertex client email. Must include gserviceaccount.com");
    }
    if (!key.includes("-----BEGIN PRIVATE KEY-----") ||
        !key.includes("-----END PRIVATE KEY-----")) {
        throw new Error("Invalid Vertex private key. Must include proper key markers.");
    }

    function str2ab(privateKey:string):ArrayBuffer {
        const binaryString = atob(privateKey.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\\n/g, ""));
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        return bytes.buffer;
    }

    const time = Math.floor(deps.clock.now() / 1000);

    const header = {
        alg: "RS256",
        typ: "JWT",
    };

    const claimSet = {
        iss: email,
        iat: time,
        exp: time + 3600,
        scope: "https://www.googleapis.com/auth/cloud-platform",
        aud: "https://oauth2.googleapis.com/token",
    };

    const encodedHeader = base64url(new TextEncoder().encode(JSON.stringify(header)));
    const encodedClaimSet = base64url(new TextEncoder().encode(JSON.stringify(claimSet)));

    const cryptokey = await subtle.importKey(
        "pkcs8",
        str2ab(key),
        {
            name: "RSASSA-PKCS1-v1_5",
            hash: { name: "SHA-256" },
        },
        false,
        ["sign"]
    );

    const signature = await subtle.sign(
        "RSASSA-PKCS1-v1_5",
        cryptokey,
        new TextEncoder().encode(`${encodedHeader}.${encodedClaimSet}`)
    );

    const jwt = `${encodedHeader}.${encodedClaimSet}.${base64url(new Uint8Array(signature))}`;

    // 원본은 브라우저의 fetch 를 직접 불렀다. 서버판은 HttpClient 로 보낸다.
    // 서비스 계정 JWT 가 요청 로그(Fetch Log)에 평문으로 남지 않도록 logFetch: false 를 명시한다.
    const response = await deps.http.fetchNative("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`,
        headers: {
            "Content-Type": "application/x-www-form-urlencoded",
        },
        logFetch: false,
    });

    if (!response.ok) {
        let errorText;
        try {
            errorText = JSON.stringify(await response.json());
        } catch {
            errorText = response.status.toString();
        }
        throw new Error(`Failed to refresh google access token: ${errorText}`);
    }

    const data = await response.json();
    const token = data.access_token;

    if (!token) {
        throw new Error("No google access token in the response");
    }

    const db2 = deps.getDatabase()
    db2.vertexAccessToken = token
    db2.vertexAccessTokenExpires = deps.clock.now() + 3500 * 1000
    deps.setDatabase(db2)
    return token;
}

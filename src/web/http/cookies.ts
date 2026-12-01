// 쿠키 읽기와 쓰기.

// Cookie 머리의 값들을 이름 -> 값 으로 읽는다. 같은 이름이 여러 번 있으면 처음 것을 쓴다.
export function parseCookies(header: string | undefined): Map<string, string> {
    const out = new Map<string, string>()
    if (!header) {
        return out
    }
    for (const part of header.split(';')) {
        const index = part.indexOf('=')
        if (index < 0) {
            continue
        }
        const name = part.slice(0, index).trim()
        let value = part.slice(index + 1).trim()
        if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
            value = value.slice(1, -1)
        }
        if (name && !out.has(name)) {
            out.set(name, value)
        }
    }
    return out
}

export interface CookieOptions {
    maxAgeSec?: number
    secure?: boolean
}

// HttpOnly, SameSite=Strict 쿠키. 값은 영문·숫자·-·_ 만 허용한다(토큰과 식별자만 담는다).
export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
    if (!/^[A-Za-z0-9_-]+$/.test(name) || !/^[A-Za-z0-9_-]*$/.test(value)) {
        throw new Error('쿠키 이름이나 값에 쓸 수 없는 글자가 있다')
    }
    let text = `${name}=${value}; Path=/; HttpOnly; SameSite=Strict`
    if (options.maxAgeSec !== undefined) {
        text += `; Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`
    }
    if (options.secure) {
        text += '; Secure'
    }
    return text
}

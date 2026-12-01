// 요청을 보낸 주소와 https 여부. 원본의 express 'trust proxy' 설정과 같은 뜻이다.
//
// 원본: reference/server/node/server.cjs:5-7  app.set('trust proxy', Number(v) || v)
//   express 4.22.3 의 utils.compileTrust, req.ip, req.protocol
//   -> proxy-addr 2.0.8 (compile, parseipNotation, trustSingle, alladdrs)
//   -> ipaddr.js 1.9.1 (isValid, parse, match, prefixLengthFromSubnetMask), forwarded 0.2.0 (parse)
//   (reference/pnpm-lock.yaml 의 판. 이 패키지들은 node_modules 에 없어서 아래는 그 패키지들의 동작을 글로 옮긴 것이다. 패키지와 직접 대조하지 못했다.)
import type { IncomingMessage } from 'node:http'

// 신뢰 판정 함수(express 의 'trust proxy fn'). i 는 소켓 쪽에서 센 순번(0 이 소켓의 주소)이다.
export type TrustFn = (address: string | undefined, index: number) => boolean

export type TrustProxyValue = boolean | number | string | string[] | undefined

// ---- ipaddr.js 1.9.1 ----

const IPV4_PART = '(0?\\d+|0x[a-f0-9]+)'
const IPV4_FOUR_OCTET = new RegExp(`^${IPV4_PART}\\.${IPV4_PART}\\.${IPV4_PART}\\.${IPV4_PART}$`, 'i')
const IPV4_LONG_VALUE = new RegExp(`^${IPV4_PART}$`, 'i')
const IPV6_PART = '(?:[0-9a-f]+::?)+'
const IPV6_ZONE = '%[0-9a-z]{1,}'
const IPV6_ZONE_REGEXP = new RegExp(IPV6_ZONE, 'i')
const IPV6_NATIVE = new RegExp(`^(::)?(${IPV6_PART})?([0-9a-f]+)?(::)?(${IPV6_ZONE})?$`, 'i')
const IPV6_TRANSITIONAL = new RegExp(`^((?:${IPV6_PART})|(?:::)(?:${IPV6_PART})?)${IPV4_PART}\\.${IPV4_PART}\\.${IPV4_PART}\\.${IPV4_PART}(${IPV6_ZONE})?$`, 'i')

interface Ip4 {
    kind: 'ipv4'
    octets: number[]
}

interface Ip6 {
    kind: 'ipv6'
    parts: number[]
}

type Ip = Ip4 | Ip6

function parseIntAuto(text: string): number {
    if (text[0] === '0' && text[1] !== 'x') {
        return Number.parseInt(text, 8)
    }
    return Number.parseInt(text)
}

// IPv4.parser + 생성자 검사. 올바르지 않으면 null
function parseIp4(text: string): Ip4 | null {
    let octets: number[]
    let match = IPV4_FOUR_OCTET.exec(text)
    if (match) {
        octets = match.slice(1, 5).map(parseIntAuto)
    } else {
        match = IPV4_LONG_VALUE.exec(text)
        if (!match) {
            return null
        }
        const value = parseIntAuto(match[1])
        if (value > 0xffffffff || value < 0) {
            return null
        }
        octets = []
        for (let shift = 24; shift >= 0; shift -= 8) {
            octets.push((value >> shift) & 0xff)
        }
    }
    if (octets.length !== 4 || octets.some((o) => !(o >= 0 && o <= 255))) {
        return null
    }
    return { kind: 'ipv4', octets }
}

function expandIPv6(input: string, partCount: number): number[] | null {
    let text = input
    if (text.indexOf('::') !== text.lastIndexOf('::')) {
        return null
    }
    if (IPV6_ZONE_REGEXP.test(text)) {
        text = text.replace(/%.+$/, '')
    }
    let colonCount = 0
    let lastColon = -1
    while ((lastColon = text.indexOf(':', lastColon + 1)) >= 0) {
        colonCount++
    }
    if (text.slice(0, 2) === '::') {
        colonCount--
    }
    if (text.slice(-2) === '::') {
        colonCount--
    }
    if (colonCount > partCount) {
        return null
    }
    let replacementCount = partCount - colonCount
    let replacement = ':'
    while (replacementCount--) {
        replacement += '0:'
    }
    text = text.replace('::', replacement)
    if (text[0] === ':') {
        text = text.slice(1)
    }
    if (text[text.length - 1] === ':') {
        text = text.slice(0, -1)
    }
    return text.split(':').map((part) => Number.parseInt(part, 16))
}

// IPv6.parser + 생성자 검사. 올바르지 않으면 null
function parseIp6(text: string): Ip6 | null {
    if (text.indexOf(':') === -1) {
        return null
    }
    let parts: number[] | null = null
    if (IPV6_NATIVE.test(text)) {
        parts = expandIPv6(text, 8)
    } else {
        const match = IPV6_TRANSITIONAL.exec(text)
        if (match) {
            const zone = match[6] || ''
            const expanded = expandIPv6(match[1].slice(0, -1) + zone, 6)
            if (expanded) {
                const octets = [Number.parseInt(match[2]), Number.parseInt(match[3]), Number.parseInt(match[4]), Number.parseInt(match[5])]
                if (octets.every((o) => o >= 0 && o <= 255)) {
                    expanded.push((octets[0] << 8) | octets[1])
                    expanded.push((octets[2] << 8) | octets[3])
                    parts = expanded
                }
            }
        }
    }
    if (!parts || parts.length !== 8 || parts.some((p) => !(p >= 0 && p <= 0xffff))) {
        return null
    }
    return { kind: 'ipv6', parts }
}

// ipaddr.parse: IPv6 를 먼저, 그다음 IPv4. 올바르지 않으면 null
function parseIp(text: unknown): Ip | null {
    if (typeof text !== 'string') {
        return null
    }
    return parseIp6(text) ?? parseIp4(text)
}

function isMappedIpv4(ip: Ip6): boolean {
    return ip.parts.slice(0, 5).every((p) => p === 0) && ip.parts[5] === 0xffff
}

function toIpv4(ip: Ip6): Ip4 {
    const high = ip.parts[6]
    const low = ip.parts[7]
    return { kind: 'ipv4', octets: [high >> 8, high & 0xff, low >> 8, low & 0xff] }
}

function toMappedIpv6(ip: Ip4): Ip6 {
    const [a, b, c, d] = ip.octets
    return { kind: 'ipv6', parts: [0, 0, 0, 0, 0, 0xffff, (a << 8) | b, (c << 8) | d] }
}

function matchCidr(first: number[], second: number[], partSize: number, cidrBits: number): boolean {
    let bits = cidrBits
    let part = 0
    while (bits > 0) {
        const shift = Math.max(partSize - bits, 0)
        if (first[part] >> shift !== second[part] >> shift) {
            return false
        }
        bits -= partSize
        part += 1
    }
    return true
}

const NETMASK_ZEROS: Record<number, number> = { 0: 8, 128: 7, 192: 6, 224: 5, 240: 4, 248: 3, 252: 2, 254: 1, 255: 0 }

// IPv4.prototype.prefixLengthFromSubnetMask. 이어진 넷마스크가 아니면 null
function prefixLengthFromSubnetMask(ip: Ip4): number | null {
    let cidr = 0
    let stop = false
    for (let i = 3; i >= 0; i--) {
        const octet = ip.octets[i]
        if (!(octet in NETMASK_ZEROS)) {
            return null
        }
        const zeros = NETMASK_ZEROS[octet]
        if (stop && zeros !== 0) {
            return null
        }
        if (zeros !== 8) {
            stop = true
        }
        cidr += zeros
    }
    return 32 - cidr
}

// ---- proxy-addr 2.0.8 ----

const IP_RANGES: Record<string, string[]> = {
    linklocal: ['169.254.0.0/16', 'fe80::/10'],
    loopback: ['127.0.0.1/8', '::1/128'],
    uniquelocal: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7'],
}

interface Subnet {
    ip: Ip
    range: number
}

function parseIpNotation(note: string): Subnet {
    const pos = note.lastIndexOf('/')
    const address = pos !== -1 ? note.substring(0, pos) : note
    let ip = parseIp(address)
    if (!ip) {
        throw new TypeError('invalid IP address: ' + address)
    }
    if (pos === -1 && ip.kind === 'ipv6' && isMappedIpv4(ip)) {
        ip = toIpv4(ip)
    }
    const max = ip.kind === 'ipv6' ? 128 : 32
    const text = pos !== -1 ? note.substring(pos + 1) : null
    let range: number | null
    if (text === null) {
        range = max
    } else if (/^\d+$/.test(text)) {
        range = Number.parseInt(text, 10)
    } else if (ip.kind === 'ipv4' && parseIp(text)) {
        const mask = parseIp(text)
        range = mask && mask.kind === 'ipv4' ? prefixLengthFromSubnetMask(mask) : null
    } else {
        range = null
    }
    // 원본의 'range <= 0 || range > max' 는 null 도 걸러 낸다(null <= 0 이 참).
    if (range === null || range <= 0 || range > max) {
        throw new TypeError('invalid range on address: ' + note)
    }
    return { ip, range }
}

function trustSubnet(subnet: Subnet): (address: string | undefined) => boolean {
    const subnetIsV4 = subnet.ip.kind === 'ipv4'
    return (address) => {
        let ip = parseIp(address)
        if (!ip) {
            return false
        }
        if (ip.kind !== subnet.ip.kind) {
            if (subnetIsV4 && !(ip.kind === 'ipv6' && isMappedIpv4(ip))) {
                return false
            }
            ip = subnetIsV4 ? toIpv4(ip as Ip6) : toMappedIpv6(ip as Ip4)
        }
        if (ip.kind === 'ipv4') {
            return matchCidr(ip.octets, (subnet.ip as Ip4).octets, 8, subnet.range)
        }
        return matchCidr(ip.parts, (subnet.ip as Ip6).parts, 16, subnet.range)
    }
}

// proxyaddr.compile: 이름(loopback 등)을 펼치고, 항목마다 주소·범위를 읽어 하나의 판정 함수로 만든다.
function compileList(list: readonly string[]): TrustFn {
    const entries = [...list]
    for (let i = 0; i < entries.length; i++) {
        const name = entries[i]
        if (!Object.prototype.hasOwnProperty.call(IP_RANGES, name)) {
            continue
        }
        const expanded = IP_RANGES[name]
        entries.splice(i, 1, ...expanded)
        i += expanded.length - 1
    }
    const checks = entries.map(parseIpNotation).map(trustSubnet)
    return (address) => checks.some((check) => check(address))
}

// express 의 utils.compileTrust. 잘못된 값이면 TypeError(원본에서는 서버가 뜨지 않는다).
export function compileTrust(value: TrustProxyValue): TrustFn {
    if (value === true) {
        return () => true
    }
    if (typeof value === 'number') {
        return (_address, index) => index < value
    }
    if (typeof value === 'string' && value !== '') {
        return compileList(value.split(',').map((v) => v.trim()))
    }
    if (Array.isArray(value)) {
        return compileList(value)
    }
    return () => false
}

// forwarded 0.2.0 의 parse: X-Forwarded-For 를 쉼표로 나누고 앞뒤 공백을 지운다. 오른쪽부터 읽은 순서로 돌려준다.
export function parseForwarded(header: string): string[] {
    let end = header.length
    let start = header.length
    const list: string[] = []
    for (let i = header.length - 1; i >= 0; i--) {
        switch (header.charCodeAt(i)) {
            case 0x20:
                if (start === end) {
                    start = end = i
                }
                break
            case 0x2c:
                if (start !== end) {
                    list.push(header.substring(start, end))
                }
                start = end = i
                break
            default:
                start = i
                break
        }
    }
    if (start !== end) {
        list.push(header.substring(start, end))
    }
    return list
}

// 요청을 보낸 주소(express 의 req.ip). 소켓에 주소가 없으면 undefined.
export function resolveClientAddress(req: IncomingMessage, trust: TrustFn): string | undefined {
    const header = req.headers['x-forwarded-for']
    const addresses = [req.socket.remoteAddress, ...parseForwarded(typeof header === 'string' ? header : '')]
    for (let i = 0; i < addresses.length - 1; i++) {
        if (trust(addresses[i], i)) {
            continue
        }
        addresses.length = i + 1
    }
    return addresses[addresses.length - 1]
}

// rate limit 같은 곳에 쓰는 글. 주소를 알 수 없으면 'unknown'
export function clientAddress(req: IncomingMessage, trust: TrustFn): string {
    return resolveClientAddress(req, trust) ?? 'unknown'
}

// https 로 온 요청인지(express 의 req.secure). 프록시를 믿는 소켓일 때만 X-Forwarded-Proto 를 본다.
export function isSecureRequest(req: IncomingMessage, trust: TrustFn): boolean {
    const protocol = (req.socket as { encrypted?: boolean }).encrypted ? 'https' : 'http'
    if (!trust(req.socket.remoteAddress, 0)) {
        return protocol === 'https'
    }
    const raw = req.headers['x-forwarded-proto']
    const header = (typeof raw === 'string' ? raw : '') || protocol
    const index = header.indexOf(',')
    return (index !== -1 ? header.substring(0, index).trim() : header.trim()) === 'https'
}

// 원본 테스트 reference/src/ts/storage/remoteSaveCleanup.test.ts 를 옮기고 경계값 시험을 더했다.
import { describe, expect, it } from 'vitest'

import {
    getRemoteSaveCleanupAction,
    getRemoteSavePayloadName,
    remoteSaveCleanupGraceMs,
} from './remoteSaveCleanup'

const now = 10_000_000_000

describe('getRemoteSavePayloadName', () => {
    it('extracts the character id from remote save payload files', () => {
        expect(getRemoteSavePayloadName('character-id.local.bin')).toBe('character-id')
    })

    it('ignores metadata and unrelated files', () => {
        expect(getRemoteSavePayloadName('character-id.local.bin.meta')).toBeNull()
        expect(getRemoteSavePayloadName('character-id.bin')).toBeNull()
    })

    it('returns an empty string for a file named only by the extension', () => {
        expect(getRemoteSavePayloadName('.local.bin')).toBe('')
        expect(getRemoteSavePayloadName('')).toBeNull()
    })
})

describe('getRemoteSaveCleanupAction', () => {
    it('keeps payloads for active characters', () => {
        expect(getRemoteSaveCleanupAction({
            fileName: 'active-character.local.bin',
            activeCharacterIds: new Set(['active-character']),
            hasMeta: false,
            now,
        })).toBe('keep')
    })

    it('creates metadata before deleting orphaned payloads', () => {
        expect(getRemoteSaveCleanupAction({
            fileName: 'orphan-character.local.bin',
            activeCharacterIds: new Set(),
            hasMeta: false,
            now,
        })).toBe('create-meta')
    })

    it('keeps orphaned payloads inside the cleanup grace period', () => {
        expect(getRemoteSaveCleanupAction({
            fileName: 'orphan-character.local.bin',
            activeCharacterIds: new Set(),
            hasMeta: true,
            metaLastUsed: now - remoteSaveCleanupGraceMs + 1,
            now,
        })).toBe('keep')
    })

    it('deletes orphaned payloads after the cleanup grace period', () => {
        expect(getRemoteSaveCleanupAction({
            fileName: 'orphan-character.local.bin',
            activeCharacterIds: new Set(),
            hasMeta: true,
            metaLastUsed: now - remoteSaveCleanupGraceMs - 1,
            now,
        })).toBe('delete')
    })

    it('keeps orphaned payloads with malformed metadata', () => {
        expect(getRemoteSaveCleanupAction({
            fileName: 'orphan-character.local.bin',
            activeCharacterIds: new Set(),
            hasMeta: true,
            metaLastUsed: 'not-a-number',
            now,
        })).toBe('keep')
    })

    it('keeps orphaned payloads exactly at the grace boundary (strictly greater deletes)', () => {
        expect(getRemoteSaveCleanupAction({
            fileName: 'orphan-character.local.bin',
            activeCharacterIds: new Set(),
            hasMeta: true,
            metaLastUsed: now - remoteSaveCleanupGraceMs,
            now,
        })).toBe('keep')
    })

    it('keeps orphaned payloads when metaLastUsed is not finite or missing', () => {
        for(const metaLastUsed of [Infinity, -Infinity, NaN, null, undefined]){
            expect(getRemoteSaveCleanupAction({
                fileName: 'orphan-character.local.bin',
                activeCharacterIds: new Set(),
                hasMeta: true,
                metaLastUsed,
                now,
            })).toBe('keep')
        }
    })

    it('ignores files that are not payloads, even for active ids', () => {
        expect(getRemoteSaveCleanupAction({
            fileName: 'active-character.local.bin.meta',
            activeCharacterIds: new Set(['active-character', 'active-character.local.bin.meta']),
            hasMeta: false,
            now,
        })).toBe('ignore')
    })

    it('ignores a file named only by the extension, even if the empty id is active', () => {
        // 원본: payloadName 이 빈 문자열이면 `!payloadName` 이 참이라 ignore
        expect(getRemoteSaveCleanupAction({
            fileName: '.local.bin',
            activeCharacterIds: new Set(['']),
            hasMeta: false,
            now,
        })).toBe('ignore')
    })
})

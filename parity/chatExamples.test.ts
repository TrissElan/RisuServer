// 채팅 보내기 교차 확인 4: example/ 폴더의 실제 캐릭터 카드로 한 번씩 보낸다.
// 카드는 원본의 가져오기(importCharacterProcess)로 읽어 DB 에 넣고, 같은 캐릭터(와 카드가 담은 모듈)를 양쪽에 준다.
// example/ 폴더가 없거나 카드가 없으면 이 파일의 사례는 건너뛴다. 카드의 글 내용은 어디에도 옮기지 않는다.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { msg, oaiBody } from './fixtures/chatCases'
import { MemoryAssetStore } from './helpers/assetStore'
import { originalImportCard } from './helpers/cardRun'
import { debugOutcome } from './helpers/chatDebug'
import { runOriginalChat } from './helpers/chatOriginal'
import { runProjectChat } from './helpers/chatProject'
import { describeChatOutcome, plain } from './helpers/chatWorld'
import { exampleFiles } from './helpers/examples'
import { installAlertFake } from './helpers/ui'
import { jsonRes } from './helpers/llmCoreNet'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const files = exampleFiles('캐릭터', ['.charx', '.png', '.json'])

describe('example 폴더의 캐릭터 카드', () => {
  if (files.length === 0) {
    it.skip('example/캐릭터 에 카드가 없다', () => {})
  }
  for (const file of files) {
    it(path.basename(file), async () => {
      const store = new MemoryAssetStore()
      // 카드가 낮은 수준 접근을 물으면 허락한다('yes'. 허락하지 않으면 원본은 카드를 가져오지 않는다). 알림창 가짜가 없으면 답을 기다리며 끝나지 않는다.
      await installAlertFake()
      const imported = await originalImportCard(path.basename(file), new Uint8Array(readFileSync(file)), store, { answers: ['yes', 'yes'] })
      const dbMod: any = await import('src/ts/storage/database.svelte')
      const modules = plain(dbMod.getDatabase().modules ?? [])
      expect(imported.character, '원본이 카드를 읽지 못했다: ' + (imported.threw ?? '')).toBeTruthy()
      const char = imported.character
      // 앱은 캐릭터를 읽을 때 채팅마다 fmIndex 를 채운다(원본 characters.ts:637 characterFormatUpdate)
      for (const chat of char.chats) chat.fmIndex ??= char.firstMsgIndex ?? -1
      char.chats[0].message = [...(char.chats[0].message ?? []), msg('user', 'Hello! Tell me about yourself.')]
      const sc = {
        name: 'example',
        model: 'gpt4o',
        db: { characters: [char], modules, openAIKey: 'KEY', requestRetrys: 0, maxContext: 200000 },
        responses: [jsonRes(oaiBody('A reply.'))],
      }
      const original = await runOriginalChat(sc)
if (process.env.CHAT_DEBUG) process.stderr.write('ORIGINAL-DONE' + String.fromCharCode(10))
      debugOutcome(sc.name, original)
      const project = await runProjectChat(sc)
      expect(describeChatOutcome(project)).toEqual(describeChatOutcome(original))
      // 원본이 요청을 한 번 이상 보냈는지(양쪽이 같은 이유로 일찍 끝나 우연히 같아지는 것을 막는다)
      expect(original.requests.length, '원본이 요청을 보내지 않았다: ' + JSON.stringify(original.dialog).slice(0, 200)).toBeGreaterThan(0)
    })
  }
})
